import * as THREE from 'three';
import { Pass, FullScreenQuad } from 'three/addons/postprocessing/Pass.js';
import {
  DEFAULT_TYNDALL_LIGHT,
  sanitizeTyndallLight,
} from '../config/postFxPrefsContract.js';

const WORLD_UP = new THREE.Vector3(0, 1, 0);
const ALT_UP = new THREE.Vector3(0, 0, 1);

/**
 * 根据方位角与斜射倾角计算丁达尔光源指向矢量与正交光束基底 (L, U, V)
 */
export function computeTyndallBasis(azimuthDeg, tiltDeg, outDir, outRight, outUp) {
  const azRad = THREE.MathUtils.degToRad(azimuthDeg);
  const tiltRad = THREE.MathUtils.degToRad(tiltDeg);
  const sinTilt = Math.sin(tiltRad);
  const cosTilt = Math.cos(tiltRad);

  outDir
    .set(sinTilt * Math.cos(azRad), cosTilt, sinTilt * Math.sin(azRad))
    .normalize();

  const refAxis = Math.abs(outDir.y) > 0.985 ? ALT_UP : WORLD_UP;
  outRight.crossVectors(refAxis, outDir).normalize();
  outUp.crossVectors(outDir, outRight).normalize();
}

const TyndallVolumetricShader = {
  name: 'TyndallVolumetricShader',
  uniforms: {
    tDiffuse: { value: null },
    tDepth: { value: null },
    uHasDepthTex: { value: 0.0 },
    uInvViewProj: { value: new THREE.Matrix4() },
    uCameraPos: { value: new THREE.Vector3(0, 11.46, 0.56) },
    uLightColor: { value: new THREE.Color('#ffe0a8') },
    uSecondaryColor: { value: new THREE.Color('#ffd394') },
    uLightDir: { value: new THREE.Vector3(-0.5, 0.79, -0.35).normalize() },
    uLightRight: { value: new THREE.Vector3(0.57, 0, -0.82).normalize() },
    uLightUp: { value: new THREE.Vector3(-0.65, 0.61, -0.45).normalize() },
    uTargetPos: { value: new THREE.Vector3(0.0, 0.22, 0.0) },
    uTime: { value: 0.0 },
    uIntensity: { value: 1.0 },
    uSchemeStrength: { value: 1.0 },
    uSpread: { value: 1.0 },
    uScatter: { value: 1.0 },
    uCeilingY: { value: 9.2 },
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
    uniform sampler2D tDepth;
    uniform float uHasDepthTex;
    uniform mat4 uInvViewProj;
    uniform vec3 uCameraPos;
    uniform vec3 uLightColor;
    uniform vec3 uSecondaryColor;
    uniform vec3 uLightDir;
    uniform vec3 uLightRight;
    uniform vec3 uLightUp;
    uniform vec3 uTargetPos;
    uniform float uTime;
    uniform float uIntensity;
    uniform float uSchemeStrength;
    uniform float uSpread;
    uniform float uScatter;
    uniform float uCeilingY;

    varying vec2 vUv;

    const int RAY_STEPS = 28;
    const vec3 LUMA_W = vec3(0.2126, 0.7152, 0.0722);

    float hash21(vec2 p) {
      p = fract(p * vec2(123.34, 456.21));
      p += dot(p, p + 45.32);
      return fract(p.x * p.y);
    }

    float noise2D(vec2 p) {
      vec2 i = floor(p);
      vec2 f = fract(p);
      vec2 u = f * f * (3.0 - 2.0 * f);
      float a = hash21(i);
      float b = hash21(i + vec2(1.0, 0.0));
      float c = hash21(i + vec2(0.0, 1.0));
      float d = hash21(i + vec2(1.0, 1.0));
      return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
    }

    float hash31(vec3 p) {
      p = fract(p * 0.1031);
      p += dot(p, p.yzx + 33.33);
      return fract((p.x + p.y) * p.z);
    }

    float noise3D(vec3 p) {
      vec3 i = floor(p);
      vec3 f = fract(p);
      vec3 u = f * f * (3.0 - 2.0 * f);
      float n000 = hash31(i + vec3(0.0, 0.0, 0.0));
      float n100 = hash31(i + vec3(1.0, 0.0, 0.0));
      float n010 = hash31(i + vec3(0.0, 1.0, 0.0));
      float n110 = hash31(i + vec3(1.0, 1.0, 0.0));
      float n001 = hash31(i + vec3(0.0, 0.0, 1.0));
      float n101 = hash31(i + vec3(1.0, 0.0, 1.0));
      float n011 = hash31(i + vec3(0.0, 1.0, 1.0));
      float n111 = hash31(i + vec3(1.0, 1.0, 1.0));
      float nx00 = mix(n000, n100, u.x);
      float nx10 = mix(n010, n110, u.x);
      float nx01 = mix(n001, n101, u.x);
      float nx11 = mix(n011, n111, u.x);
      float nxy0 = mix(nx00, nx10, u.y);
      float nxy1 = mix(nx01, nx11, u.y);
      return mix(nxy0, nxy1, u.z);
    }

    float fbm3D(vec3 p) {
      float sum = 0.0;
      float amp = 0.55;
      sum += amp * noise3D(p);
      p = p * 2.04 + vec3(1.7, 9.2, 4.3);
      amp *= 0.5;
      sum += amp * noise3D(p);
      return sum;
    }

    // 哥特高窗多光束横截面轮廓（在平行光线正交坐标系 (u, v) 下求值，严格保持光束轴向连贯拉丝）
    float evalShaftProfile(vec3 worldPos, out float rayStreak) {
      vec3 rel = worldPos - uTargetPos;
      float along = dot(rel, uLightDir);
      float uCoord = dot(rel, uLightRight);
      float vCoord = dot(rel, uLightUp);

      // 随光线自高窗倾泻而下微微自然扩散
      float heightProgress = 1.0 - clamp(along / 12.0, 0.0, 1.0);
      float coneScale = max(0.32, uSpread) * (0.78 + 0.34 * heightProgress);
      float uN = uCoord / coneScale;
      float vN = vCoord / (coneScale * 1.05);

      // 5 束哥特高窗丁达尔主/副光柱：uN 窄峰与暗隙间隔拉开，呈献明晰立体的斜射光柱群
      float s0 = exp(-(uN * uN) / 0.14 - (vN + 0.05) * (vN + 0.05) / 0.85) * 1.15;
      float s1 = exp(-((uN + 1.32) * (uN + 1.32)) / 0.095 - (vN + 0.22) * (vN + 0.22) / 0.72) * 0.96;
      float s2 = exp(-((uN - 1.36) * (uN - 1.36)) / 0.105 - (vN - 0.14) * (vN - 0.14) / 0.78) * 0.98;
      float s3 = exp(-((uN + 2.68) * (uN + 2.68)) / 0.070 - (vN + 0.04) * (vN + 0.04) / 0.62) * 0.72;
      float s4 = exp(-((uN - 2.74) * (uN - 2.74)) / 0.075 - (vN - 0.28) * (vN - 0.28) / 0.65) * 0.68;
      float shafts = s0 + s1 + s2 + s3 + s4;

      // 光束内部平行空气光丝（严格垂直于光轴采样，沿光线全程笔直连贯）
      float n1 = noise2D(vec2(uN * 3.4, vN * 1.8) + vec2(uTime * 0.022, -uTime * 0.014));
      float n2 = noise2D(vec2(uN * 8.2 + 3.1, vN * 3.6 - 1.7));
      float rawStreak = mix(0.28, 1.42, n1 * 0.62 + n2 * 0.38);
      float streakMix = clamp(uScatter * 0.76, 0.12, 1.35);
      rayStreak = mix(1.0, rawStreak, streakMix);

      return shafts * rayStreak;
    }

    void main() {
      vec4 texel = texture2D(tDiffuse, vUv);
      vec3 col = max(texel.rgb, vec3(0.0));

      float effIntensity = max(0.0, uIntensity * uSchemeStrength);
      if (effIntensity <= 0.0005) {
        gl_FragColor = vec4(col, texel.a);
        return;
      }

      // 1. 从屏幕 UV 与逆视图投影矩阵精确重建世界空间视线射线
      vec4 worldNearH = uInvViewProj * vec4(vUv * 2.0 - 1.0, -1.0, 1.0);
      vec4 worldFarH = uInvViewProj * vec4(vUv * 2.0 - 1.0, 1.0, 1.0);
      vec3 worldNear = worldNearH.xyz / max(abs(worldNearH.w), 0.00001);
      vec3 worldFar = worldFarH.xyz / max(abs(worldFarH.w), 0.00001);
      vec3 rd = normalize(worldFar - worldNear);
      vec3 ro = uCameraPos;

      // 2. 计算场景几何最近距离（结合 Layer 2/3 实体深度缓冲与 Layer 1 地面基准平面）
      float tFloor = (rd.y < -0.0001) ? max(0.0, (0.015 - ro.y) / rd.y) : 120.0;
      float tScene = tFloor;
      if (uHasDepthTex > 0.5) {
        float rawDepth = texture2D(tDepth, vUv).r;
        if (rawDepth < 0.99995) {
          vec4 ndcObj = vec4(vUv * 2.0 - 1.0, rawDepth * 2.0 - 1.0, 1.0);
          vec4 worldObjH = uInvViewProj * ndcObj;
          vec3 worldObj = worldObjH.xyz / max(abs(worldObjH.w), 0.00001);
          float tObj = length(worldObj - ro);
          tScene = min(tObj, tFloor + 0.06);
        }
      }

      float tStart = (ro.y > uCeilingY && rd.y < -0.0001)
        ? max(0.0, (uCeilingY - ro.y) / rd.y)
        : 0.0;
      float tEnd = min(tScene, 60.0);
      float rayLen = tEnd - tStart;
      if (rayLen <= 0.01) {
        gl_FragColor = vec4(col, texel.a);
        return;
      }

      // 3. Interleaved Gradient Noise 随机抖动步进，消除步进条纹
      float ign = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
      float stepLen = rayLen / float(RAY_STEPS);
      float dustWeight = clamp(uScatter * 0.65, 0.12, 1.25);

      float accumVolume = 0.0;
      for (int i = 0; i < RAY_STEPS; i++) {
        float t = tStart + (float(i) + ign) * stepLen;
        vec3 p = ro + rd * t;

        float streak;
        float shaft = evalShaftProfile(p, streak);
        if (shaft > 0.002) {
          float ceilingFade = smoothstep(uCeilingY, uCeilingY - 1.35, p.y);
          float heightProfile = 0.64 + 0.36 * smoothstep(0.0, 7.2, p.y);
          float radialBounds = 1.0 - smoothstep(11.0, 17.8, length(p.xz));

          vec3 dustCoord = p * 0.40 + vec3(0.16, -0.22, 0.12) * (uTime * 0.42);
          float dustDensity = fbm3D(dustCoord);
          float dustMod = mix(1.0, 0.66 + 0.74 * dustDensity, dustWeight);

          accumVolume += shaft * ceilingFade * heightProfile * radialBounds * dustMod * stepLen;
        }
      }

      // 4. Henyey-Greenstein 前向散射相位增强立体透视光柱感
      float cosTheta = dot(-rd, uLightDir);
      float g = 0.42;
      float g2 = g * g;
      float hg = (1.0 - g2) / (4.0 * 3.14159265 * pow(max(0.12, 1.0 + g2 - 2.0 * g * cosTheta), 1.5));
      float phase = clamp(0.78 + hg * 1.28, 0.68, 1.62);

      // 5. 光束照射到地面与书页/书架表面的柔和落地散射光斑
      vec3 hitPos = ro + rd * tScene;
      float hitStreak;
      float hitShaft = evalShaftProfile(hitPos, hitStreak);
      float hitBounds = 1.0 - smoothstep(10.5, 16.5, length(hitPos.xz));
      float surfaceGlow = hitShaft * hitBounds * 0.078 * effIntensity;

      float volRadiance = accumVolume * 0.072 * effIntensity * phase;
      vec3 beamTint = mix(uLightColor, uSecondaryColor, 0.32);

      // 高光肩部保护：保证亮白纸页文字与水粉细节在强丁达尔光下仍清晰锐利
      float curLuma = max(dot(col, LUMA_W), 0.0);
      float highlightGuard = 1.0 - 0.28 * smoothstep(0.65, 2.0, curLuma);
      col += beamTint * (volRadiance + surfaceGlow) * highlightGuard;
      col = clamp(col, vec3(0.0), vec3(32.0));

      gl_FragColor = vec4(col, texel.a);
    }
  `,
};

/**
 * 3D 世界空间体积丁达尔效应（Volumetric God Rays）后期通道：
 * 在线性 HDR 空间内采样场景深度缓冲，沿可调方位角与斜射倾角步进积分多束哥特高窗体积光柱，
 * 支持 360° 照射方向旋转、倾角俯仰、扩散宽窄与散射颗粒质感调节。
 */
export class TyndallVolumetricPass extends Pass {
  constructor({ camera, initialConfig = {}, lightColor = '#ffe0a8', schemeStrength = 1.0 }) {
    super();
    this.camera = camera;
    this.needsSwap = true;
    this.clear = false;

    this._config = sanitizeTyndallLight(initialConfig);
    this._schemeStrength = Number.isFinite(Number(schemeStrength)) ? Number(schemeStrength) : 1.0;

    this._invViewProj = new THREE.Matrix4();
    this._lightDir = new THREE.Vector3();
    this._lightRight = new THREE.Vector3();
    this._lightUp = new THREE.Vector3();
    this._primaryColor = new THREE.Color(lightColor);
    this._secondaryColor = new THREE.Color(lightColor).offsetHSL(-0.015, 0.06, 0.06);

    this.uniforms = THREE.UniformsUtils.clone(TyndallVolumetricShader.uniforms);
    this.material = new THREE.ShaderMaterial({
      name: TyndallVolumetricShader.name,
      uniforms: this.uniforms,
      vertexShader: TyndallVolumetricShader.vertexShader,
      fragmentShader: TyndallVolumetricShader.fragmentShader,
      depthTest: false,
      depthWrite: false,
      blending: THREE.NoBlending,
    });
    this._fsQuad = new FullScreenQuad(this.material);
    this._syncUniforms();
  }

  _syncUniforms() {
    const cfg = this._config;
    computeTyndallBasis(
      cfg.tyndallAzimuthDeg,
      cfg.tyndallTiltDeg,
      this._lightDir,
      this._lightRight,
      this._lightUp,
    );

    this.uniforms.uLightDir.value.copy(this._lightDir);
    this.uniforms.uLightRight.value.copy(this._lightRight);
    this.uniforms.uLightUp.value.copy(this._lightUp);
    this.uniforms.uIntensity.value = cfg.tyndallEnabled ? cfg.tyndallIntensity : 0.0;
    this.uniforms.uSchemeStrength.value = this._schemeStrength;
    this.uniforms.uSpread.value = cfg.tyndallSpread;
    this.uniforms.uScatter.value = cfg.tyndallScatter;
    this.uniforms.uLightColor.value.copy(this._primaryColor);
    this.uniforms.uSecondaryColor.value.copy(this._secondaryColor);

    this.enabled = Boolean(cfg.tyndallEnabled && cfg.tyndallIntensity > 0.001 && this._schemeStrength > 0.001);
  }

  setConfig(partial = {}) {
    this._config = sanitizeTyndallLight({
      ...this._config,
      ...(partial || {}),
    });
    this._syncUniforms();
    return this.getConfig();
  }

  getConfig() {
    return { ...this._config };
  }

  setLightAppearance(hexColor, schemeStrength = this._schemeStrength) {
    if (hexColor) {
      this._primaryColor.set(hexColor);
      this._secondaryColor.copy(this._primaryColor).offsetHSL(-0.015, 0.06, 0.06);
    }
    if (Number.isFinite(Number(schemeStrength))) {
      this._schemeStrength = Math.max(0, Number(schemeStrength));
    }
    this._syncUniforms();
  }

  update(elapsed = 0, camera = this.camera) {
    if (Number.isFinite(elapsed)) {
      this.uniforms.uTime.value = elapsed;
    }
    if (camera) {
      this.camera = camera;
    }
  }

  render(renderer, writeBuffer, readBuffer) {
    if (!this.enabled) return;

    this.uniforms.tDiffuse.value = readBuffer.texture;
    this.uniforms.tDepth.value = readBuffer.depthTexture || null;
    this.uniforms.uHasDepthTex.value = readBuffer.depthTexture ? 1.0 : 0.0;

    if (this.camera) {
      this.camera.updateMatrixWorld();
      this._invViewProj
        .copy(this.camera.matrixWorld)
        .multiply(this.camera.projectionMatrixInverse);
      this.uniforms.uInvViewProj.value.copy(this._invViewProj);
      this.uniforms.uCameraPos.value.copy(this.camera.position);
    }

    renderer.setRenderTarget(this.renderToScreen ? null : writeBuffer);
    if (this.clear) renderer.clear();
    this._fsQuad.render(renderer);
  }

  dispose() {
    this._fsQuad?.dispose?.();
    this.material?.dispose?.();
    this._fsQuad = null;
    this.material = null;
  }
}

export { DEFAULT_TYNDALL_LIGHT };
