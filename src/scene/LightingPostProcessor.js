import * as THREE from 'three';
import gsap from 'gsap';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { Pass } from 'three/addons/postprocessing/Pass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { SMAAPass } from 'three/addons/postprocessing/SMAAPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import {
  DEFAULT_PIXEL_FX,
  DEFAULT_POST_FX_TUNING,
  DEFAULT_TYNDALL_LIGHT,
  sanitizePixelFx,
  sanitizePostFxTuning,
  sanitizeTyndallLight,
} from '../config/postFxPrefsContract.js';
import { TyndallVolumetricPass } from './TyndallVolumetricPass.js';
import { PixelDitherPass } from './PixelDitherPass.js';
import { OverheadWaterCausticsProjector } from '../entities/fauna/WaterCausticsOverlay.js';

const DEFAULT_POST_FX = {
  saturation: 1.1,
  vibrance: 0.16,
  contrast: 1.03,
  midtoneLift: 0.012,
  shadowTint: '#786e88',
  highlightTint: '#fff1d4',
  splitStrength: 0.15,
  bloomStrength: 0.14,
  bloomRadius: 0.65,
  bloomThreshold: 1.15,
  sunWashColor: '#ffe3ae',
  sunWashIntensity: 0.045,
  tyndallColor: '#ffe0a8',
  tyndallSchemeStrength: 1.0,
};

const TYNDALL_SCHEME_STRENGTH_MAP = {
  afternoon: 1.0,
  dusk: 1.15,
  night: 0.8,
  morning: 0.88,
};

function finiteOr(val, fallback) {
  const num = Number(val);
  return Number.isFinite(num) ? num : fallback;
}

function normalizePostFxConfig(scheme) {
  const src = scheme?.postFx && typeof scheme.postFx === 'object' ? scheme.postFx : {};
  const light = scheme?.lighting && typeof scheme.lighting === 'object' ? scheme.lighting : {};
  const schemeId = scheme?.id || 'afternoon';
  const defaultTyndallStrength = TYNDALL_SCHEME_STRENGTH_MAP[schemeId] ?? DEFAULT_POST_FX.tyndallSchemeStrength;
  return {
    saturation: finiteOr(src.saturation, DEFAULT_POST_FX.saturation),
    vibrance: finiteOr(src.vibrance, DEFAULT_POST_FX.vibrance),
    contrast: finiteOr(src.contrast, DEFAULT_POST_FX.contrast),
    midtoneLift: finiteOr(src.midtoneLift, DEFAULT_POST_FX.midtoneLift),
    shadowTint: src.shadowTint || DEFAULT_POST_FX.shadowTint,
    highlightTint: src.highlightTint || DEFAULT_POST_FX.highlightTint,
    splitStrength: finiteOr(src.splitStrength, DEFAULT_POST_FX.splitStrength),
    bloomStrength: finiteOr(src.bloomStrength, DEFAULT_POST_FX.bloomStrength),
    bloomRadius: finiteOr(src.bloomRadius, DEFAULT_POST_FX.bloomRadius),
    bloomThreshold: finiteOr(src.bloomThreshold, DEFAULT_POST_FX.bloomThreshold),
    sunWashColor: src.sunWashColor || light.sunbeamColor || DEFAULT_POST_FX.sunWashColor,
    sunWashIntensity: finiteOr(src.sunWashIntensity, DEFAULT_POST_FX.sunWashIntensity),
    tyndallColor: light.sunbeamColor || src.sunWashColor || DEFAULT_POST_FX.tyndallColor,
    tyndallSchemeStrength: finiteOr(src.tyndallSchemeStrength, defaultTyndallStrength),
  };
}

/**
 * 四通道零穿模分层渲染 Pass：
 * 完整复刻 SceneManager 原四层深度语义（Layer 1 背景与书页海 -> clearDepth -> Layer 2 实体/OC -> Layer 3 上层页 -> Layer 4 拖拽与氛围特效），
 * 写入非 MSAA 的 HalfFloat 线性 HDR 缓冲（readBuffer），确保零穿模、零驱动清屏黑屏风险。
 */
class LayeredScenePass extends Pass {
  constructor(scene, camera, bgColor, waterCaustics = null) {
    super();
    this.scene = scene;
    this.camera = camera;
    this.bgColor = bgColor;
    this.waterCaustics = waterCaustics;
    this.needsSwap = false;
    this.clear = false;
  }

  render(renderer, writeBuffer, readBuffer) {
    const oldAutoClear = renderer.autoClear;
    renderer.autoClear = false;
    const useOverheadCaustics = Boolean(
      this.waterCaustics?.isActive?.() &&
        !this.renderToScreen &&
        renderer.capabilities?.isWebGL2 &&
        writeBuffer?.depthTexture &&
        readBuffer,
    );

    renderer.setRenderTarget(useOverheadCaustics ? writeBuffer : this.renderToScreen ? null : readBuffer);

    try {
      renderer.shadowMap.needsUpdate = true;

      // Pass 1: 地板与底层书页海（含场景底色，完整清空颜色/深度/模板缓冲）
      this.scene.background = this.bgColor;
      this.camera.layers.set(1);
      renderer.clear(true, true, true);
      renderer.render(this.scene, this.camera);

      // Pass 2: 落定态 3D 古籍、书架、书桌、手绘器物、植物与中央 OC（仅清深度，零穿模叠加于纸海之上）
      this.scene.background = null;
      this.camera.layers.set(2);
      renderer.clearDepth();
      renderer.render(this.scene, this.camera);

      // Pass 3: 松手后上层落定书页（复用 Pass 2 深度，不 clearDepth）
      this.camera.layers.set(3);
      renderer.render(this.scene, this.camera);

      // Pass 3.5: 自上而下全场景 3D 表面水波投影（覆盖地板、纸海、书架、书桌、物件、书本、人物与植物，
      //           并通过 gl_FragDepth 原样透传 Layer 2/3 硬件深度给 Pass 4，不重复叠加到 Layer 4 鱼群）
      if (useOverheadCaustics) {
        this.waterCaustics.render(renderer, writeBuffer, readBuffer, this.camera);
      }

      // Pass 4: 手持悬浮、翻页、游鱼/蝴蝶/羽毛与斜阳光束/流萤微尘层（复用 Pass 2/3 深度，不 clearDepth）
      this.camera.layers.set(4);
      renderer.render(this.scene, this.camera);
    } finally {
      this.camera.layers.enableAll();
      this.scene.background = this.bgColor;
      renderer.autoClear = oldAutoClear;
    }
  }
}

/**
 * 线性 HDR 空间水粉画级柔和调色着色器：
 * - 严格保留 >1.0 HDR 高光动态范围进入 OutputPass（不 clamp 截断）
 * - 高光纸页保护 + 暗部黑曜石底噪保护下的柔和饱和度 & 智能自然饱和度
 * - 18% 线性中灰支点柔对比度与中间调空气感提亮
 * - 严格保亮度冷暖分离调色（Split Toning），拖动强度时明暗不漂移
 * - 随光源屏幕投影方位联动的柔和向阳空气雾纱（Directional Sun-Wash Veil）
 */
const AtmosphericGradingShader = {
  name: 'AtmosphericGradingShader',
  uniforms: {
    tDiffuse: { value: null },
    uSaturation: { value: 1.0 },
    uVibrance: { value: 0.0 },
    uContrast: { value: 1.0 },
    uMidtoneLift: { value: 0.0 },
    uShadowTint: { value: new THREE.Color(DEFAULT_POST_FX.shadowTint) },
    uHighlightTint: { value: new THREE.Color(DEFAULT_POST_FX.highlightTint) },
    uSplitStrength: { value: 0.0 },
    uSunScreenUv: { value: new THREE.Vector2(0.14, 0.78) },
    uSunWashColor: { value: new THREE.Color(DEFAULT_POST_FX.sunWashColor) },
    uSunWashIntensity: { value: 0.0 },
    uAtmosphereFactor: { value: 1.0 },
    uTime: { value: 0.0 },
    uAspect: { value: 1.6 },
  },
  vertexShader: /* glsl */ `
    varying vec2 vUv;

    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse;
    uniform float uSaturation;
    uniform float uVibrance;
    uniform float uContrast;
    uniform float uMidtoneLift;
    uniform vec3 uShadowTint;
    uniform vec3 uHighlightTint;
    uniform float uSplitStrength;
    uniform vec2 uSunScreenUv;
    uniform vec3 uSunWashColor;
    uniform float uSunWashIntensity;
    uniform float uAtmosphereFactor;
    uniform float uTime;
    uniform float uAspect;

    varying vec2 vUv;

    const vec3 LUMA_WEIGHTS = vec3(0.2126, 0.7152, 0.0722);

    void main() {
      vec4 texel = texture2D(tDiffuse, vUv);
      // 仅防负值，绝不截断 >1.0 线性 HDR 高光
      vec3 col = max(texel.rgb, vec3(0.0));

      // 1. 感知压缩亮度代理 pY ∈ [0, 1) 与高光/暗部保护遮罩
      float luma = max(dot(col, LUMA_WEIGHTS), 0.0);
      float pY = luma / (1.0 + luma);
      float hiProtect = 1.0 - smoothstep(0.45, 0.80, pY);
      float loProtect = smoothstep(0.008, 0.065, pY);
      float chromaGuard = hiProtect * loProtect;

      // 2. 柔和饱和度 + 智能自然饱和度（低饱和水粉与皮面优先润色，保护羊皮纸与纯黑格）
      float maxC = max(col.r, max(col.g, col.b));
      float minC = min(col.r, min(col.g, col.b));
      float curSat = (maxC - minC) / (maxC + 0.0001);

      float satDelta = uSaturation >= 1.0
        ? (uSaturation - 1.0) * (0.35 + 0.65 * chromaGuard)
        : (uSaturation - 1.0);
      float vibScale = clamp(uSaturation, 0.0, 1.0);
      float vibDelta = uVibrance * vibScale * (1.0 - smoothstep(0.18, 0.88, curSat)) * chromaGuard;
      float totalSat = clamp(1.0 + satDelta + vibDelta, 0.0, 2.25);
      col = max(mix(vec3(luma), col, totalSat), vec3(0.0));

      // 3. 18% 线性中灰支点柔对比度（高光肩部柔化保真）+ 暗部/中间调透气微提亮
      float pivot = 0.18;
      float cPow = clamp(uContrast, 0.70, 1.48);
      float contrastWeight = 1.0 - 0.55 * smoothstep(0.55, 0.92, pY);
      float effPow = mix(1.0, cPow, contrastWeight);
      vec3 contrasted = pivot * pow(max(col / pivot, vec3(0.00001)), vec3(effPow));
      col = mix(col, contrasted, smoothstep(0.0, 0.004, luma));

      float midLuma = max(dot(col, LUMA_WEIGHTS), 0.0);
      float midPy = midLuma / (1.0 + midLuma);
      float liftBell = smoothstep(0.01, 0.12, midPy) * (1.0 - smoothstep(0.30, 0.72, midPy));
      vec3 liftHueDir = mix(vec3(1.0), col / max(midLuma, 0.001), 0.45);
      col = max(col + liftHueDir * (uMidtoneLift * liftBell), vec3(0.0));

      // 4. 严格保亮度冷暖分离调色（Luminance-Preserving Split Toning）
      float lumaBeforeSplit = max(dot(col, LUMA_WEIGHTS), 0.0);
      float pySplit = lumaBeforeSplit / (1.0 + lumaBeforeSplit);
      vec3 shadowNorm = uShadowTint / max(dot(uShadowTint, LUMA_WEIGHTS), 0.001);
      vec3 highlightNorm = uHighlightTint / max(dot(uHighlightTint, LUMA_WEIGHTS), 0.001);
      float splitBalance = smoothstep(0.08, 0.62, pySplit);
      vec3 splitTint = mix(shadowNorm, highlightNorm, splitBalance);

      float splitMask = smoothstep(0.006, 0.055, pySplit) * (1.0 - 0.55 * smoothstep(0.58, 0.90, pySplit));
      float splitAmt = clamp(uSplitStrength * splitMask, 0.0, 0.65);
      vec3 tinted = col * mix(vec3(1.0), splitTint, splitAmt);
      float lumaAfterSplit = max(dot(tinted, LUMA_WEIGHTS), 0.0);
      if (lumaAfterSplit > 0.00001) {
        tinted *= (lumaBeforeSplit / lumaAfterSplit);
      }
      col = max(tinted, vec3(0.0));

      // 5. 随光源方位投影的屏幕向阳空气雾纱（Directional Sun-Wash Veil）
      float washStrength = uSunWashIntensity * uAtmosphereFactor;
      if (washStrength > 0.0001) {
        vec2 aspectScale = vec2(max(uAspect, 0.5), 1.0);
        vec2 sunToFrag = (vUv - uSunScreenUv) * aspectScale;
        float dist = length(sunToFrag);
        float radialVeil = exp(-dist * 1.45);
        vec2 sunAxis = normalize((vec2(0.5) - uSunScreenUv) * aspectScale + vec2(0.0001));
        float dirProj = dot(normalize(sunToFrag + vec2(0.0001)), sunAxis);
        float directionalFan = 0.68 + 0.32 * smoothstep(-0.25, 0.95, dirProj);
        float breathe = 1.0 + 0.035 * sin(uTime * 0.42 + dist * 1.8);
        float falloff = radialVeil * directionalFan * breathe;

        float curLuma = max(dot(col, LUMA_WEIGHTS), 0.0);
        float curPy = curLuma / (1.0 + curLuma);
        float veilGuard = 1.0 - 0.55 * smoothstep(0.42, 0.85, curPy);
        col += uSunWashColor * (washStrength * falloff * veilGuard);
      }

      col = clamp(col, vec3(0.0), vec3(32.0));
      gl_FragColor = vec4(col, 1.0);
    }
  `,
};

/**
 * 随四时光照自适应的 HDR 线性后期渲染管线：
 * LayeredScenePass -> UnrealBloomPass -> AtmosphericGradingPass -> SMAAPass (浏览器环境) -> OutputPass
 */
export class LightingPostProcessor {
  constructor({
    renderer,
    scene,
    camera,
    bgColor,
    initialScheme = null,
    width = 1,
    height = 1,
    intensity = 1.0,
    atmosphereEnabled = true,
    tuning = null,
    tyndallConfig = null,
    pixelConfig = null,
  }) {
    this.renderer = renderer;
    this.scene = scene;
    this.camera = camera;
    this.bgColor = bgColor;
    this._disposed = false;
    this._currentSchemeId = initialScheme?.id || 'afternoon';

    const parsedIntensity = Number(intensity);
    this.intensity = THREE.MathUtils.clamp(Number.isFinite(parsedIntensity) ? parsedIntensity : 1.0, 0, 2);
    this._tuning = sanitizePostFxTuning({
      ...DEFAULT_POST_FX_TUNING,
      ...(tuning || {}),
      postFxIntensity: this.intensity,
    });
    this._tyndallConfig = sanitizeTyndallLight({
      ...DEFAULT_TYNDALL_LIGHT,
      ...(tyndallConfig || {}),
    });
    this._pixelConfig = sanitizePixelFx({
      ...DEFAULT_PIXEL_FX,
      ...(pixelConfig || {}),
    });
    this.intensity = this._tuning.postFxIntensity;
    this.atmosphereEnabled = Boolean(atmosphereEnabled);

    const initFx = normalizePostFxConfig(initialScheme);
    this._baseParams = {
      saturation: initFx.saturation,
      vibrance: initFx.vibrance,
      contrast: initFx.contrast,
      midtoneLift: initFx.midtoneLift,
      splitStrength: initFx.splitStrength,
      bloomStrength: initFx.bloomStrength,
      bloomRadius: initFx.bloomRadius,
      bloomThreshold: initFx.bloomThreshold,
      sunWashIntensity: initFx.sunWashIntensity,
      tyndallSchemeStrength: initFx.tyndallSchemeStrength,
    };
    this._baseShadowTint = new THREE.Color(initFx.shadowTint);
    this._baseHighlightTint = new THREE.Color(initFx.highlightTint);
    this._baseSunWashColor = new THREE.Color(initFx.sunWashColor);
    this._baseTyndallColor = new THREE.Color(initFx.tyndallColor);

    this._sunScreenUv = new THREE.Vector2(0.14, 0.78);
    this._tmpSunDir = new THREE.Vector3();
    this._tmpViewDir = new THREE.Vector3();
    this._savedClearColor = new THREE.Color(0x000000);

    const safeW = Math.max(32, Math.round(width || 32));
    const safeH = Math.max(32, Math.round(height || 32));
    const pixelRatio = renderer.getPixelRatio ? renderer.getPixelRatio() : 1;

    // 关键 WebGL2 约束：必须设置 HalfFloatType + samples: 0，避免多通道分层绘制触发 MSAA resolve 清空前序层；
    // 附带 DepthTexture 供 TyndallVolumetricPass 精确识别书架/梯子/书本遮挡高度。
    const depthTexture = new THREE.DepthTexture(safeW, safeH, THREE.UnsignedIntType);
    depthTexture.format = THREE.DepthFormat;
    depthTexture.minFilter = THREE.NearestFilter;
    depthTexture.magFilter = THREE.NearestFilter;

    const renderTarget = new THREE.WebGLRenderTarget(safeW, safeH, {
      type: THREE.HalfFloatType,
      samples: 0,
      depthBuffer: true,
      stencilBuffer: false,
      depthTexture,
    });
    renderTarget.texture.name = 'LightingPostProcessor.rt1';

    this.composer = new EffectComposer(renderer, renderTarget);
    this.composer.setPixelRatio(pixelRatio);
    this.composer.setSize(safeW, safeH);

    // 1. 四通道零穿模分层场景绘制（内置 Layer 1~3 -> 3D 表面投影水波 -> Layer 4 管线）
    this.waterCaustics = new OverheadWaterCausticsProjector();
    this.layeredPass = new LayeredScenePass(scene, camera, bgColor, this.waterCaustics);
    this.composer.addPass(this.layeredPass);

    // 1.5. 3D 体积丁达尔斜射光柱通道（线性 HDR 空间，支持 360° 方向/倾角/扩散/散射实时调节）
    this.tyndallPass = new TyndallVolumetricPass({
      camera,
      initialConfig: this._tyndallConfig,
      lightColor: initFx.tyndallColor,
      schemeStrength: this._baseParams.tyndallSchemeStrength,
    });
    this.composer.addPass(this.tyndallPass);

    // 2. 线性空间柔和泛光（宽肩柔膝平滑响应，兼顾木质/纸面/金属高光，避免局部高光爆闪）
    this.bloomPass = new UnrealBloomPass(
      new THREE.Vector2(safeW * pixelRatio, safeH * pixelRatio),
      this._baseParams.bloomStrength,
      this._baseParams.bloomRadius,
      this._baseParams.bloomThreshold,
    );
    if (this.bloomPass.highPassUniforms?.smoothWidth) {
      this.bloomPass.highPassUniforms.smoothWidth.value = 0.52;
    }
    this.composer.addPass(this.bloomPass);

    // 3. 线性 HDR 水粉级调色与向阳雾纱
    this.gradingPass = new ShaderPass(AtmosphericGradingShader);
    this.gradingPass.material.depthTest = false;
    this.gradingPass.material.depthWrite = false;
    this.gradingPass.uniforms.uAspect.value = safeW / safeH;
    this.composer.addPass(this.gradingPass);

    // 4. 线性空间 SMAA 抗锯齿（仅浏览器环境挂载，兼容纯 Node 测试环境）
    this.smaaPass = null;
    if (typeof Image !== 'undefined') {
      this.smaaPass = new SMAAPass();
      // SMAAEdgesShader 对非边缘像素执行 discard，必须开启 clear 清理内部 edges/weights RT
      this.smaaPass.clear = true;
      for (const mat of [this.smaaPass._materialEdges, this.smaaPass._materialWeights, this.smaaPass._materialBlend]) {
        if (mat) {
          mat.depthTest = false;
          mat.depthWrite = false;
        }
      }
      this.composer.addPass(this.smaaPass);
    }

    // 5. 唯一色调映射（ACESFilmic）与 sRGB 色彩空间转换出口
    this.outputPass = new OutputPass();
    this.outputPass.material.depthTest = false;
    this.outputPass.material.depthWrite = false;
    this.outputPass.material.blending = THREE.NoBlending;
    this.composer.addPass(this.outputPass);

    // 6. 感知 sRGB 空间像素化与高斯颗粒散点通道（紧随 OutputPass 之后，关闭时零损耗旁路）
    this.pixelPass = new PixelDitherPass({
      initialConfig: this._pixelConfig,
      width: safeW * pixelRatio,
      height: safeH * pixelRatio,
      pixelRatio,
    });
    this.composer.addPass(this.pixelPass);

    // 统一按逻辑分辨率与像素比对齐全部已挂载 Pass
    this.composer.setSize(safeW, safeH);
    this._syncEffectiveUniforms();
  }

  _syncEffectiveUniforms() {
    if (this._disposed) return;
    const k = this.intensity;
    const t = this._tuning;
    const active = k > 0.001;
    const atmoFactor = this.atmosphereEnabled ? 1.0 : 0.0;
    const bloomAtmoMult = this.atmosphereEnabled ? 1.0 : 0.45;

    if (this.tyndallPass) {
      this.tyndallPass.setLightAppearance(this._baseTyndallColor, this._baseParams.tyndallSchemeStrength);
    }

    if (this.bloomPass) {
      const bloomBoost = Math.max(0, t.fxBloom - 1.0);
      const effBloomStrength = Math.max(0, this._baseParams.bloomStrength * k * bloomAtmoMult * t.fxBloom);
      const effThreshold = Math.max(0.36, this._baseParams.bloomThreshold * 0.8 - bloomBoost * 0.28);
      const effRadius = THREE.MathUtils.clamp(this._baseParams.bloomRadius + bloomBoost * 0.14, 0.1, 1.0);
      this.bloomPass.strength = effBloomStrength;
      this.bloomPass.radius = effRadius;
      this.bloomPass.threshold = effThreshold;
      if (this.bloomPass.highPassUniforms?.smoothWidth) {
        this.bloomPass.highPassUniforms.smoothWidth.value = 0.5 + bloomBoost * 0.14;
      }
      this.bloomPass.enabled = active && effBloomStrength > 0.0005;
    }

    if (this.gradingPass) {
      const u = this.gradingPass.uniforms;
      const baseSat = 1.0 + (this._baseParams.saturation - 1.0) * k;
      u.uSaturation.value = t.fxSaturation <= 1.0 ? baseSat * t.fxSaturation : baseSat + (t.fxSaturation - 1.0) * 0.65;
      u.uVibrance.value = this._baseParams.vibrance * k * t.fxVibrance;
      const baseContrast = 1.0 + (this._baseParams.contrast - 1.0) * k;
      u.uContrast.value = THREE.MathUtils.clamp(baseContrast * t.fxContrast, 0.70, 1.48);
      u.uMidtoneLift.value = this._baseParams.midtoneLift * k * (2.0 - THREE.MathUtils.clamp(t.fxContrast, 0.75, 1.35));
      u.uShadowTint.value.copy(this._baseShadowTint);
      u.uHighlightTint.value.copy(this._baseHighlightTint);
      u.uSplitStrength.value = this._baseParams.splitStrength * k * t.fxSplitTone;
      u.uSunWashColor.value.copy(this._baseSunWashColor);
      u.uSunWashIntensity.value = this._baseParams.sunWashIntensity * k * t.fxSunbeam;
      u.uAtmosphereFactor.value = atmoFactor;
      this.gradingPass.enabled = active;
    }
  }

  setIntensity(val) {
    if (this._disposed) return;
    const isInvalid = val === null || val === undefined || val === '' || typeof val === 'boolean';
    const num = isInvalid ? Number.NaN : Number(val);
    this.intensity = THREE.MathUtils.clamp(Number.isFinite(num) ? num : 1.0, 0, 2);
    this._tuning.postFxIntensity = this.intensity;
    this._syncEffectiveUniforms();
  }

  setTuning(partial = {}) {
    if (this._disposed) return this.getTuning();
    this._tuning = sanitizePostFxTuning({
      ...this._tuning,
      ...(partial || {}),
    });
    if (partial && partial.postFxIntensity !== undefined) {
      this.intensity = this._tuning.postFxIntensity;
    }
    this._syncEffectiveUniforms();
    return this.getTuning();
  }

  getTuning() {
    return { ...this._tuning };
  }

  setAtmosphereEnabled(enabled) {
    if (this._disposed) return;
    this.atmosphereEnabled = Boolean(enabled);
    this._syncEffectiveUniforms();
  }

  setTyndallConfig(partial = {}) {
    if (this._disposed) return this.getTyndallConfig();
    this._tyndallConfig = sanitizeTyndallLight({
      ...this._tyndallConfig,
      ...(partial || {}),
    });
    this.tyndallPass?.setConfig?.(this._tyndallConfig);
    return this.getTyndallConfig();
  }

  getTyndallConfig() {
    return { ...this._tyndallConfig };
  }

  setWaterCausticsConfig(cfg = {}) {
    if (this._disposed || !this.waterCaustics) return;
    this.waterCaustics.setConfig(cfg);
  }

  supportsOverheadWaterCaustics() {
    return Boolean(
      !this._disposed &&
        this.waterCaustics &&
        this.renderer?.capabilities?.isWebGL2 &&
        this.composer?.renderTarget2?.depthTexture,
    );
  }

  setPixelConfig(partial = {}) {
    if (this._disposed) return this.getPixelConfig();
    this._pixelConfig = sanitizePixelFx({
      ...this._pixelConfig,
      ...(partial || {}),
    });
    this.pixelPass?.setConfig?.(this._pixelConfig);
    return this.getPixelConfig();
  }

  getPixelConfig() {
    return { ...this._pixelConfig };
  }

  applyScheme(scheme, immediate = false) {
    if (this._disposed) return;
    const fx = normalizePostFxConfig(scheme);
    if (scheme?.id) {
      this._currentSchemeId = scheme.id;
    }

    const targetShadow = new THREE.Color(fx.shadowTint);
    const targetHighlight = new THREE.Color(fx.highlightTint);
    const targetSunWash = new THREE.Color(fx.sunWashColor);
    const targetTyndall = new THREE.Color(fx.tyndallColor);

    gsap.killTweensOf([
      this._baseParams,
      this._baseShadowTint,
      this._baseHighlightTint,
      this._baseSunWashColor,
      this._baseTyndallColor,
    ]);

    if (immediate) {
      this._baseParams.saturation = fx.saturation;
      this._baseParams.vibrance = fx.vibrance;
      this._baseParams.contrast = fx.contrast;
      this._baseParams.midtoneLift = fx.midtoneLift;
      this._baseParams.splitStrength = fx.splitStrength;
      this._baseParams.bloomStrength = fx.bloomStrength;
      this._baseParams.bloomRadius = fx.bloomRadius;
      this._baseParams.bloomThreshold = fx.bloomThreshold;
      this._baseParams.sunWashIntensity = fx.sunWashIntensity;
      this._baseParams.tyndallSchemeStrength = fx.tyndallSchemeStrength;
      this._baseShadowTint.copy(targetShadow);
      this._baseHighlightTint.copy(targetHighlight);
      this._baseSunWashColor.copy(targetSunWash);
      this._baseTyndallColor.copy(targetTyndall);
      this._syncEffectiveUniforms();
      return;
    }

    const dur = 0.65;
    const ease = 'power2.inOut';
    const onUpdate = () => this._syncEffectiveUniforms();

    gsap.to(this._baseParams, {
      saturation: fx.saturation,
      vibrance: fx.vibrance,
      contrast: fx.contrast,
      midtoneLift: fx.midtoneLift,
      splitStrength: fx.splitStrength,
      bloomStrength: fx.bloomStrength,
      bloomRadius: fx.bloomRadius,
      bloomThreshold: fx.bloomThreshold,
      sunWashIntensity: fx.sunWashIntensity,
      tyndallSchemeStrength: fx.tyndallSchemeStrength,
      duration: dur,
      ease,
      onUpdate,
    });
    gsap.to(this._baseShadowTint, {
      r: targetShadow.r,
      g: targetShadow.g,
      b: targetShadow.b,
      duration: dur,
      ease,
      onUpdate,
    });
    gsap.to(this._baseHighlightTint, {
      r: targetHighlight.r,
      g: targetHighlight.g,
      b: targetHighlight.b,
      duration: dur,
      ease,
      onUpdate,
    });
    gsap.to(this._baseSunWashColor, {
      r: targetSunWash.r,
      g: targetSunWash.g,
      b: targetSunWash.b,
      duration: dur,
      ease,
      onUpdate,
    });
    gsap.to(this._baseTyndallColor, {
      r: targetTyndall.r,
      g: targetTyndall.g,
      b: targetTyndall.b,
      duration: dur,
      ease,
      onUpdate,
    });
  }

  update(dt, elapsed = 0, camera = this.camera, sunLight = null) {
    if (this._disposed) return;

    this.waterCaustics?.setTime?.(elapsed);
    this.tyndallPass?.update?.(elapsed, camera || this.camera);
    if (!this.gradingPass) return;

    if (Number.isFinite(elapsed)) {
      this.gradingPass.uniforms.uTime.value = elapsed;
    }

    if (camera && sunLight?.position) {
      // 以相机视空间方向投影主光源入射方位，彻底避免近景拉近时光源位于相机后方导致的屏幕 UV 翻转
      this._tmpSunDir.copy(sunLight.position);
      if (sunLight.target?.position) {
        this._tmpSunDir.sub(sunLight.target.position);
      }
      if (this._tmpSunDir.lengthSq() > 1e-6) {
        this._tmpSunDir.normalize();
        camera.updateMatrixWorld();
        this._tmpViewDir.copy(this._tmpSunDir).transformDirection(camera.matrixWorldInverse);
        const len2 = Math.hypot(this._tmpViewDir.x, this._tmpViewDir.y);
        if (len2 > 1e-4) {
          const nx = this._tmpViewDir.x / len2;
          const ny = this._tmpViewDir.y / len2;
          const edgeReach = THREE.MathUtils.clamp(0.42 + len2 * 0.16, 0.42, 0.56);
          const u = THREE.MathUtils.clamp(0.5 + nx * edgeReach, 0.0, 1.0);
          const v = THREE.MathUtils.clamp(0.5 + ny * edgeReach, 0.0, 1.0);
          this._sunScreenUv.set(u, v);
          this.gradingPass.uniforms.uSunScreenUv.value.copy(this._sunScreenUv);
        }
      }
    }
  }

  render(delta = 0.016) {
    if (this._disposed || !this.composer) return;
    this.renderer.getClearColor(this._savedClearColor);
    const savedClearAlpha = this.renderer.getClearAlpha();
    const savedAutoClear = this.renderer.autoClear;
    try {
      // 确保 SMAA 等中间通道清理内部 RenderTarget 时始终使用纯零 (0, 0, 0, 0)
      this.renderer.setClearColor(0x000000, 0);
      this.composer.render(delta);
    } finally {
      this.renderer.setClearColor(this._savedClearColor, savedClearAlpha);
      this.renderer.autoClear = savedAutoClear;
    }
  }

  setSize(width, height, pixelRatio = null) {
    if (this._disposed || !this.composer) return;
    const safeW = Math.max(32, Math.round(width || 32));
    const safeH = Math.max(32, Math.round(height || 32));
    const pr =
      Number.isFinite(pixelRatio) && pixelRatio > 0
        ? pixelRatio
        : this.renderer?.getPixelRatio?.() || 1;
    if (this.composer._pixelRatio !== pr) {
      this.composer.setPixelRatio(pr);
    }
    this.composer.setSize(safeW, safeH);
    this.pixelPass?.setPixelRatio?.(pr);
    if (this.gradingPass?.uniforms?.uAspect) {
      this.gradingPass.uniforms.uAspect.value = safeW / safeH;
    }
  }

  getStateSnapshot() {
    const u = this.gradingPass?.uniforms;
    return {
      schemeId: this._currentSchemeId,
      intensity: Number(this.intensity.toFixed(4)),
      atmosphereEnabled: Boolean(this.atmosphereEnabled),
      smaaActive: Boolean(this.smaaPass?.enabled),
      bloomEnabled: Boolean(this.bloomPass?.enabled),
      gradingEnabled: Boolean(this.gradingPass?.enabled),
      bloomStrength: Number((this.bloomPass?.strength ?? 0).toFixed(4)),
      bloomRadius: Number((this.bloomPass?.radius ?? 0).toFixed(4)),
      bloomThreshold: Number((this.bloomPass?.threshold ?? 0).toFixed(4)),
      saturation: Number((u?.uSaturation?.value ?? 1).toFixed(4)),
      vibrance: Number((u?.uVibrance?.value ?? 0).toFixed(4)),
      contrast: Number((u?.uContrast?.value ?? 1).toFixed(4)),
      midtoneLift: Number((u?.uMidtoneLift?.value ?? 0).toFixed(4)),
      splitStrength: Number((u?.uSplitStrength?.value ?? 0).toFixed(4)),
      sunWashIntensity: Number((u?.uSunWashIntensity?.value ?? 0).toFixed(4)),
      sunScreenUv: {
        u: Number(this._sunScreenUv.x.toFixed(4)),
        v: Number(this._sunScreenUv.y.toFixed(4)),
      },
      tyndallEnabled: Boolean(this.tyndallPass?.enabled),
      tyndall: this.getTyndallConfig(),
      pixelEnabled: Boolean(this.pixelPass?.enabled),
      pixel: this.getPixelConfig(),
      tuning: this.getTuning(),
    };
  }

  dispose() {
    if (this._disposed) return;
    this._disposed = true;

    gsap.killTweensOf([
      this._baseParams,
      this._baseShadowTint,
      this._baseHighlightTint,
      this._baseSunWashColor,
      this._baseTyndallColor,
    ]);

    this.layeredPass?.dispose?.();
    this.waterCaustics?.dispose?.();
    this.tyndallPass?.dispose?.();
    // UnrealBloomPass.dispose() 在 three@0.183 中未释放 materialHighPassFilter，在此显式补全清理
    this.bloomPass?.materialHighPassFilter?.dispose?.();
    this.bloomPass?.dispose?.();
    this.gradingPass?.dispose?.();
    this.smaaPass?.dispose?.();
    this.outputPass?.dispose?.();
    this.pixelPass?.dispose?.();
    this.composer?.renderTarget1?.depthTexture?.dispose?.();
    this.composer?.renderTarget2?.depthTexture?.dispose?.();
    this.composer?.dispose?.();

    this.layeredPass = null;
    this.waterCaustics = null;
    this.tyndallPass = null;
    this.bloomPass = null;
    this.gradingPass = null;
    this.smaaPass = null;
    this.outputPass = null;
    this.pixelPass = null;
    this.composer = null;
  }
}
