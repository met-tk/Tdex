import * as THREE from 'three';
import gsap from 'gsap';
import { SCENE_CONFIG } from '../config/theme.js';
import {
  DEFAULT_PIXEL_FX,
  DEFAULT_POST_FX_TUNING,
  DEFAULT_TYNDALL_LIGHT,
  sanitizePixelFx,
  sanitizePostFxTuning,
  sanitizeTyndallLight,
} from '../config/postFxPrefsContract.js';
import { LightingPostProcessor } from './LightingPostProcessor.js';
import { computeTyndallBasis } from './TyndallVolumetricPass.js';

/**
 * 将物体及其子树绑定到全局阴影/射线层（Layer 0）与指定渲染通道：
 * 1=地板与底层书页海，2=落定态3D古籍/手绘道具与中央OC，3=松手后上层落定书页，4=手持悬浮与翻页/斜阳流尘层
 */
export function setObjectLayerPass(rootObj, passLayer) {
  if (!rootObj) return;
  rootObj.traverse((node) => {
    node.layers.set(0);
    node.layers.enable(passLayer);
  });
}

export function sanitizeCameraViewSpec(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const focalCfg = SCENE_CONFIG.camera.focalLength || { defaultMm: 50, minMm: 24, maxMm: 135 };
  const radius = Number(raw.radius);
  const pitchDeg = Number(raw.pitchDeg);
  const yawDeg = Number(raw.yawDeg);
  const manualPanX = Number(raw.manualPanX);
  const manualPanZ = Number(raw.manualPanZ);
  const focalMm = Number(raw.focalMm);
  if (![radius, pitchDeg, yawDeg, manualPanX, manualPanZ].every(Number.isFinite)) {
    return null;
  }
  let normYaw = ((yawDeg + 180) % 360 + 360) % 360 - 180;
  if (normYaw === -180 && yawDeg > 0) normYaw = 180;
  return {
    radius: Number(THREE.MathUtils.clamp(radius, 4.8, 42.0).toFixed(3)),
    pitchDeg: Number(THREE.MathUtils.clamp(pitchDeg, 34.0, 89.0).toFixed(2)),
    yawDeg: Number(normYaw.toFixed(2)),
    manualPanX: Number(THREE.MathUtils.clamp(manualPanX, -10000, 10000).toFixed(3)),
    manualPanZ: Number(THREE.MathUtils.clamp(manualPanZ, -10000, 10000).toFixed(3)),
    focalMm: Number(
      THREE.MathUtils.clamp(
        Number.isFinite(focalMm) ? focalMm : focalCfg.defaultMm,
        focalCfg.minMm,
        focalCfg.maxMm,
      ).toFixed(1),
    ),
  };
}

/**
 * 管理 2.5D Three.js 四通道零穿模渲染器、自适应防万向锁俯视相机与随方案切换的暖光氛围系统
 */
export class SceneManager {
  constructor(container, initialScheme) {
    this.container = container;
    this.width = container.clientWidth || window.innerWidth;
    this.height = container.clientHeight || window.innerHeight;

    this.bgColor = new THREE.Color(initialScheme.lighting.bgHex);
    this.scene = new THREE.Scene();
    this.scene.background = this.bgColor;
    this.scene.fog = new THREE.FogExp2(initialScheme.lighting.fogHex, initialScheme.lighting.fogDensity);
    this.scene.layers.enableAll();

    this.renderer = new THREE.WebGLRenderer({
      antialias: true,
      powerPreference: 'high-performance',
      preserveDrawingBuffer: true,
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.setSize(this.width, this.height);
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = initialScheme.lighting.exposure;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.renderer.shadowMap.autoUpdate = false;
    this.renderer.autoClear = false;

    container.appendChild(this.renderer.domElement);

    const { fov, near, far } = SCENE_CONFIG.camera;
    this.camera = new THREE.PerspectiveCamera(fov, this.width / this.height, near, far);
    this.camera.up.set(0, 1, 0);

    this.baseCameraPos = new THREE.Vector3(
      SCENE_CONFIG.camera.basePosition.x,
      SCENE_CONFIG.camera.basePosition.y,
      SCENE_CONFIG.camera.basePosition.z,
    );
    this.baseLookAt = new THREE.Vector3(
      SCENE_CONFIG.camera.lookAt.x,
      SCENE_CONFIG.camera.lookAt.y,
      SCENE_CONFIG.camera.lookAt.z,
    );

    this.focusOffset = new THREE.Vector3(0, 0, 0);
    this.pointerNdc = new THREE.Vector2(0, 0);
    this.parallaxEnabled = true;

    const orbitCfg = SCENE_CONFIG.camera.orbit;
    const focalCfg = SCENE_CONFIG.camera.focalLength || { defaultMm: 50, minMm: 24, maxMm: 135, wheelStepMm: 4 };
    this._framingScale = 1.0;
    this.defaultFocalMm = focalCfg.defaultMm;
    this.minFocalMm = focalCfg.minMm;
    this.maxFocalMm = focalCfg.maxMm;
    this.focalWheelStepMm = focalCfg.wheelStepMm;
    this.targetFocalMm = this.defaultFocalMm;
    this.smoothFocalMm = this.defaultFocalMm;
    this._baseTanHalfFov = Math.tan(THREE.MathUtils.degToRad(SCENE_CONFIG.camera.fov) * 0.5);
    this.defaultRadius = orbitCfg.defaultRadius;
    this.defaultPitch = THREE.MathUtils.degToRad(orbitCfg.defaultPitchDeg);
    this.targetRadius = this.defaultRadius;
    this.smoothRadius = this.defaultRadius;
    this.targetPitch = this.defaultPitch;
    this.smoothPitch = this.defaultPitch;
    this.targetYaw = 0;
    this.smoothYaw = 0;
    this.zoomPanTarget = new THREE.Vector2(0, 0);
    this.smoothZoomPan = new THREE.Vector2(0, 0);
    this.manualPanTarget = new THREE.Vector2(0, 0);
    this.smoothManualPan = new THREE.Vector2(0, 0);
    this._factoryDefaultView = {
      radius: orbitCfg.defaultRadius,
      pitchDeg: orbitCfg.defaultPitchDeg,
      yawDeg: 0,
      manualPanX: 0,
      manualPanZ: 0,
      focalMm: this.defaultFocalMm,
    };
    this._savedDefaultView = null;
    this.freeCameraMode = false;
    this.baseFogDensity = (initialScheme.lighting.fogDensity || 0.015) * 0.94;
    this._postFxTuning = { ...DEFAULT_POST_FX_TUNING };
    this._tyndallConfig = { ...DEFAULT_TYNDALL_LIGHT };
    this._pixelConfig = { ...DEFAULT_PIXEL_FX };
    this._tyndallSpotBaseIntensity = 4.6;
    this._sunOffset = new THREE.Vector3(...initialScheme.lighting.sunPos);
    this._tyndallSpotOffset = new THREE.Vector3();
    this._tyndallTmpDir = new THREE.Vector3();
    this._tyndallTmpRight = new THREE.Vector3();
    this._tyndallTmpUp = new THREE.Vector3();
    this._postFxIntensity = this._postFxTuning.postFxIntensity;
    this._atmosphereVfxEnabled = true;
    this._lastElapsed = 0;
    this.postProcessor = null;

    this._setupLighting(initialScheme.lighting);
    this.applyLightingScheme(initialScheme, true);
    this.updateCameraFraming();

    try {
      this.postProcessor = new LightingPostProcessor({
        renderer: this.renderer,
        scene: this.scene,
        camera: this.camera,
        bgColor: this.bgColor,
        initialScheme,
        width: this.width,
        height: this.height,
        intensity: this._postFxIntensity,
        atmosphereEnabled: this._atmosphereVfxEnabled,
        tuning: this._postFxTuning,
        tyndallConfig: this._tyndallConfig,
        pixelConfig: this._pixelConfig,
      });
      this.postProcessor.update(0, 0, this.camera, this.sunLight);
    } catch (err) {
      console.warn('[SceneManager] LightingPostProcessor fallback to native multi-pass:', err);
      this.postProcessor = null;
    }

    this._onResize = this._handleResize.bind(this);
    window.addEventListener('resize', this._onResize);
  }

  _setupLighting(lightCfg) {
    this.hemiLight = new THREE.HemisphereLight(lightCfg.hemiSky, lightCfg.hemiGround, lightCfg.hemiIntensity);
    this.hemiLight.layers.enableAll();
    this.scene.add(this.hemiLight);

    this.sunLight = new THREE.DirectionalLight(lightCfg.sunColor, lightCfg.sunIntensity);
    this.sunLight.position.set(...lightCfg.sunPos);
    this.sunLight.castShadow = true;
    this.sunLight.shadow.mapSize.set(2048, 2048);
    this.sunLight.shadow.camera.near = 1.0;
    this.sunLight.shadow.camera.far = 34;
    const d = 13.6;
    this.sunLight.shadow.camera.left = -d;
    this.sunLight.shadow.camera.right = d;
    this.sunLight.shadow.camera.top = d;
    this.sunLight.shadow.camera.bottom = -d;
    this.sunLight.shadow.bias = -0.0005;
    this.sunLight.shadow.normalBias = 0.018;
    this.sunLight.layers.enableAll();
    this.sunLight.target.layers.enableAll();
    this.scene.add(this.sunLight);
    this.scene.add(this.sunLight.target);

    this.fillLight = new THREE.DirectionalLight(lightCfg.fillColor, lightCfg.fillIntensity);
    this.fillLight.position.set(...lightCfg.fillPos);
    this.fillLight.layers.enableAll();
    this.scene.add(this.fillLight);

    this.centerSpot = new THREE.PointLight(lightCfg.spotColor, lightCfg.spotIntensity, 19, 1.45);
    this.centerSpot.position.set(...lightCfg.spotPos);
    this.centerSpot.layers.enableAll();
    this.scene.add(this.centerSpot);

    this.tyndallSpotLight = new THREE.SpotLight(
      lightCfg.sunbeamColor || lightCfg.sunColor,
      0,
      38,
      0.44,
      0.92,
      1.0,
    );
    this.tyndallSpotLight.castShadow = false;
    this.tyndallSpotLight.target.position.set(0, 0.25, 0);
    this.tyndallSpotLight.layers.enableAll();
    this.tyndallSpotLight.target.layers.enableAll();
    this.scene.add(this.tyndallSpotLight);
    this.scene.add(this.tyndallSpotLight.target);
    this._syncTyndallSpotLight();
  }

  _syncTyndallSpotLight() {
    if (!this.tyndallSpotLight) return;
    const cfg = this._tyndallConfig;
    computeTyndallBasis(
      cfg.tyndallAzimuthDeg,
      cfg.tyndallTiltDeg,
      this._tyndallTmpDir,
      this._tyndallTmpRight,
      this._tyndallTmpUp,
    );
    const radius = 13.5;
    this._tyndallSpotOffset.set(
      this._tyndallTmpDir.x * radius,
      0.25 + this._tyndallTmpDir.y * radius,
      this._tyndallTmpDir.z * radius,
    );
    this.tyndallSpotLight.angle = THREE.MathUtils.clamp(0.42 * cfg.tyndallSpread, 0.16, 0.88);
    this.tyndallSpotLight.intensity = cfg.tyndallEnabled
      ? cfg.tyndallIntensity * this._tyndallSpotBaseIntensity
      : 0.0;
    this._syncDynamicLightsToLook?.();
  }

  applyLightingScheme(scheme, immediate = false) {
    const cfg = scheme.lighting;
    const vig = scheme.vignette;
    const rootStyle = document.documentElement.style;
    rootStyle.setProperty('--vignette-center-glow', vig.centerGlow);
    rootStyle.setProperty('--vignette-outer-mid', vig.outerMid);
    rootStyle.setProperty('--vignette-outer-edge', vig.outerEdge);

    const targetBg = new THREE.Color(cfg.bgHex);
    const targetFog = new THREE.Color(cfg.fogHex);
    const targetHemiSky = new THREE.Color(cfg.hemiSky);
    const targetHemiGround = new THREE.Color(cfg.hemiGround);
    const targetSun = new THREE.Color(cfg.sunColor);
    const targetFill = new THREE.Color(cfg.fillColor);
    const targetSpot = new THREE.Color(cfg.spotColor);
    const targetTyndallSpot = new THREE.Color(cfg.sunbeamColor || cfg.sunColor);
    const tyndallBaseMap = { afternoon: 4.5, dusk: 5.8, night: 4.8, morning: 3.8 };
    const targetTyndallBase = tyndallBaseMap[scheme?.id] ?? 4.5;

    const scaledFogDensity = cfg.fogDensity * 0.94;

    if (immediate) {
      this.bgColor.copy(targetBg);
      this.scene.fog.color.copy(targetFog);
      this.baseFogDensity = scaledFogDensity;
      this.scene.fog.density = scaledFogDensity;
      this.renderer.toneMappingExposure = cfg.exposure;
      this.hemiLight.color.copy(targetHemiSky);
      this.hemiLight.groundColor.copy(targetHemiGround);
      this.hemiLight.intensity = cfg.hemiIntensity;
      this.sunLight.color.copy(targetSun);
      this.sunLight.intensity = cfg.sunIntensity;
      this._sunOffset.set(...cfg.sunPos);
      this._syncDynamicLightsToLook();
      this.fillLight.color.copy(targetFill);
      this.fillLight.intensity = cfg.fillIntensity;
      this.fillLight.position.set(...cfg.fillPos);
      this.centerSpot.color.copy(targetSpot);
      this.centerSpot.intensity = cfg.spotIntensity;
      this.centerSpot.position.set(...cfg.spotPos);
      if (this.tyndallSpotLight) {
        this.tyndallSpotLight.color.copy(targetTyndallSpot);
      }
      this._tyndallSpotBaseIntensity = targetTyndallBase;
      this._syncTyndallSpotLight();
      this.postProcessor?.applyScheme(scheme, true);
      this.postProcessor?.update(0, this._lastElapsed, this.camera, this.sunLight);
      return;
    }

    const dur = 0.65;
    const ease = 'power2.inOut';
    gsap.killTweensOf(this, 'baseFogDensity,_tyndallSpotBaseIntensity');
    gsap.killTweensOf([
      this.bgColor,
      this.scene.fog.color,
      this.scene.fog,
      this.renderer,
      this.hemiLight,
      this.hemiLight.color,
      this.hemiLight.groundColor,
      this.sunLight,
      this.sunLight.color,
      this._sunOffset,
      this.fillLight,
      this.fillLight.color,
      this.fillLight.position,
      this.centerSpot,
      this.centerSpot.color,
      this.centerSpot.position,
      this.tyndallSpotLight?.color,
    ].filter(Boolean));

    gsap.to(this.bgColor, { r: targetBg.r, g: targetBg.g, b: targetBg.b, duration: dur, ease });
    gsap.to(this.scene.fog.color, { r: targetFog.r, g: targetFog.g, b: targetFog.b, duration: dur, ease });
    gsap.to(this, { baseFogDensity: scaledFogDensity, duration: dur, ease });
    gsap.to(this.renderer, { toneMappingExposure: cfg.exposure, duration: dur, ease });

    gsap.to(this.hemiLight.color, { r: targetHemiSky.r, g: targetHemiSky.g, b: targetHemiSky.b, duration: dur, ease });
    gsap.to(this.hemiLight.groundColor, {
      r: targetHemiGround.r,
      g: targetHemiGround.g,
      b: targetHemiGround.b,
      duration: dur,
      ease,
    });
    gsap.to(this.hemiLight, { intensity: cfg.hemiIntensity, duration: dur, ease });

    gsap.to(this.sunLight.color, { r: targetSun.r, g: targetSun.g, b: targetSun.b, duration: dur, ease });
    gsap.to(this.sunLight, { intensity: cfg.sunIntensity, duration: dur, ease });
    gsap.to(this._sunOffset, { x: cfg.sunPos[0], y: cfg.sunPos[1], z: cfg.sunPos[2], duration: dur, ease });

    gsap.to(this.fillLight.color, { r: targetFill.r, g: targetFill.g, b: targetFill.b, duration: dur, ease });
    gsap.to(this.fillLight, { intensity: cfg.fillIntensity, duration: dur, ease });
    gsap.to(this.fillLight.position, { x: cfg.fillPos[0], y: cfg.fillPos[1], z: cfg.fillPos[2], duration: dur, ease });

    gsap.to(this.centerSpot.color, { r: targetSpot.r, g: targetSpot.g, b: targetSpot.b, duration: dur, ease });
    gsap.to(this.centerSpot, { intensity: cfg.spotIntensity, duration: dur, ease });
    gsap.to(this.centerSpot.position, { x: cfg.spotPos[0], y: cfg.spotPos[1], z: cfg.spotPos[2], duration: dur, ease });
    if (this.tyndallSpotLight) {
      gsap.to(this.tyndallSpotLight.color, {
        r: targetTyndallSpot.r,
        g: targetTyndallSpot.g,
        b: targetTyndallSpot.b,
        duration: dur,
        ease,
      });
    }
    gsap.to(this, {
      _tyndallSpotBaseIntensity: targetTyndallBase,
      duration: dur,
      ease,
      onUpdate: () => this._syncTyndallSpotLight(),
    });
    this.postProcessor?.applyScheme(scheme, false);
  }

  setTyndallLight(partial = {}) {
    this._tyndallConfig = sanitizeTyndallLight({ ...this._tyndallConfig, ...(partial || {}) });
    this._syncTyndallSpotLight();
    this.postProcessor?.setTyndallConfig?.(this._tyndallConfig);
    return this.getTyndallLight();
  }

  getTyndallLight() {
    return { ...this._tyndallConfig };
  }

  setPixelFx(partial = {}) {
    this._pixelConfig = sanitizePixelFx({ ...this._pixelConfig, ...(partial || {}) });
    this.postProcessor?.setPixelConfig?.(this._pixelConfig);
    return this.getPixelFx();
  }

  getPixelFx() {
    return { ...this._pixelConfig };
  }

  setWaterCausticsConfig(cfg = {}) {
    this.postProcessor?.setWaterCausticsConfig?.(cfg);
  }

  supportsOverheadWaterCaustics() {
    return Boolean(this.postProcessor?.supportsOverheadWaterCaustics?.());
  }

  setPostFxTuning(partial = {}) {
    this._postFxTuning = sanitizePostFxTuning({ ...this._postFxTuning, ...(partial || {}) });
    this._postFxIntensity = this._postFxTuning.postFxIntensity;
    this.postProcessor?.setIntensity?.(this._postFxIntensity);
    this.postProcessor?.setTuning?.(this._postFxTuning);
    return this.getPostFxTuning();
  }

  getPostFxTuning() {
    return { ...this._postFxTuning };
  }

  setPostFxIntensity(val) {
    this.setPostFxTuning({ postFxIntensity: val });
    return this.getPostFxIntensity();
  }

  getPostFxIntensity() {
    return Number(this._postFxIntensity.toFixed(3));
  }

  setAtmosphereVfxEnabled(enabled) {
    this._atmosphereVfxEnabled = Boolean(enabled);
    this.postProcessor?.setAtmosphereEnabled(this._atmosphereVfxEnabled);
    return this._atmosphereVfxEnabled;
  }

  getPostFxState() {
    if (!this.postProcessor) {
      return {
        active: false,
        intensity: this.getPostFxIntensity(),
        atmosphereEnabled: this._atmosphereVfxEnabled,
        tyndall: this.getTyndallLight(),
        pixel: this.getPixelFx(),
        tuning: this.getPostFxTuning(),
      };
    }
    return {
      active: true,
      ...this.postProcessor.getStateSnapshot(),
      tyndall: this.getTyndallLight(),
      pixel: this.getPixelFx(),
      tuning: this.getPostFxTuning(),
    };
  }

  nudgeFocusAt(worldX, worldZ) {
    const lookCfg = SCENE_CONFIG.camera.lookAt;
    const relX = worldX - (lookCfg.x + this.manualPanTarget.x);
    const relZ = worldZ - (lookCfg.z + this.manualPanTarget.y);
    gsap.killTweensOf(this.focusOffset);
    gsap.to(this.focusOffset, {
      x: relX * 0.16,
      y: -0.62,
      z: relZ * 0.16,
      duration: 0.34,
      ease: 'power2.out',
      onComplete: () => {
        gsap.to(this.focusOffset, {
          x: 0,
          y: 0,
          z: 0,
          duration: 0.65,
          ease: 'power3.inOut',
        });
      },
    });
  }

  focusOnWorldPoint(worldX, worldZ, zoomDepth = -1.65) {
    const lookCfg = SCENE_CONFIG.camera.lookAt;
    const relX = worldX - (lookCfg.x + this.manualPanTarget.x);
    const relZ = worldZ - (lookCfg.z + this.manualPanTarget.y);
    gsap.killTweensOf(this.focusOffset);
    gsap.to(this.focusOffset, {
      x: THREE.MathUtils.clamp(relX * 0.42, -2.4, 2.4),
      y: zoomDepth,
      z: THREE.MathUtils.clamp(relZ * 0.42, -1.6, 1.6),
      duration: 0.56,
      ease: 'power3.out',
    });
  }

  releaseFocus() {
    gsap.killTweensOf(this.focusOffset);
    gsap.to(this.focusOffset, {
      x: 0,
      y: 0,
      z: 0,
      duration: 0.52,
      ease: 'power3.inOut',
    });
  }

  projectWorldToScreen(worldX, worldY, worldZ) {
    const v = new THREE.Vector3(worldX, worldY, worldZ);
    v.project(this.camera);
    const rect = this.renderer.domElement.getBoundingClientRect();
    return {
      x: rect.left + (v.x * 0.5 + 0.5) * rect.width,
      y: rect.top + (-v.y * 0.5 + 0.5) * rect.height,
    };
  }

  updateCameraFraming() {
    const aspect = this.width / Math.max(1, this.height);
    const zoomAdjust = aspect < 1.35 ? 1.35 / Math.max(aspect, 0.72) : 1.0;
    const scale = THREE.MathUtils.clamp(zoomAdjust, 1.0, 1.42);
    this._framingScale = scale;

    this.baseCameraPos.set(
      SCENE_CONFIG.camera.basePosition.x,
      SCENE_CONFIG.camera.basePosition.y * scale,
      SCENE_CONFIG.camera.basePosition.z * scale,
    );
    this._syncCameraPose();
  }

  _computeEffectiveDollyScale(focalMm) {
    const scale = this._framingScale || 1.0;
    const safeFocal = THREE.MathUtils.clamp(focalMm || this.defaultFocalMm, this.minFocalMm, this.maxFocalMm);
    const rawDolly = safeFocal / Math.max(1, this.defaultFocalMm);
    const baseEffRadius = Math.max(4.0, this.smoothRadius * scale + this.focusOffset.y * 0.32);
    const minSafeDolly = 4.65 / Math.max(0.2, baseEffRadius * Math.sin(this.smoothPitch));
    return { dollyScale: Math.max(rawDolly, minSafeDolly), baseEffRadius };
  }

  _applyDollyScaleToCamera(dollyScale) {
    const scale = this._framingScale || 1.0;
    const fovDeg = THREE.MathUtils.radToDeg(2 * Math.atan(this._baseTanHalfFov / dollyScale));
    const near = Math.max(0.22, SCENE_CONFIG.camera.near * Math.min(1, dollyScale * 0.85));
    const far = SCENE_CONFIG.camera.far * scale * Math.max(1, dollyScale * 1.45);
    if (
      Math.abs(this.camera.fov - fovDeg) > 1e-4 ||
      Math.abs(this.camera.near - near) > 1e-4 ||
      Math.abs(this.camera.far - far) > 1e-4
    ) {
      this.camera.fov = fovDeg;
      this.camera.near = near;
      this.camera.far = far;
      this.camera.updateProjectionMatrix();
    }
  }

  _syncDynamicLightsToLook(lookX = null, lookZ = null) {
    const lookCfg = SCENE_CONFIG.camera.lookAt;
    const lx = lookX ?? lookCfg.x + this.smoothZoomPan.x + this.smoothManualPan.x + this.focusOffset.x;
    const lz = lookZ ?? lookCfg.z + this.smoothZoomPan.y + this.smoothManualPan.y + this.focusOffset.z;
    if (this.sunLight && this._sunOffset) {
      this.sunLight.target.position.set(lx, 0, lz);
      this.sunLight.position.set(lx + this._sunOffset.x, this._sunOffset.y, lz + this._sunOffset.z);
      this.sunLight.target.updateMatrixWorld();
      const d = THREE.MathUtils.clamp(13.6 * Math.max(1, this.smoothRadius / 13.0), 13.6, 28.0);
      if (Math.abs(this.sunLight.shadow.camera.right - d) > 0.05) {
        this.sunLight.shadow.camera.left = -d;
        this.sunLight.shadow.camera.right = d;
        this.sunLight.shadow.camera.top = d;
        this.sunLight.shadow.camera.bottom = -d;
        this.sunLight.shadow.camera.updateProjectionMatrix();
      }
    }
    if (this.tyndallSpotLight && this._tyndallSpotOffset) {
      this.tyndallSpotLight.target.position.set(lx, 0.25, lz);
      this.tyndallSpotLight.position.set(
        lx + this._tyndallSpotOffset.x,
        this._tyndallSpotOffset.y,
        lz + this._tyndallSpotOffset.z,
      );
      this.tyndallSpotLight.target.updateMatrixWorld();
    }
  }

  _syncCameraPose() {
    const lookCfg = SCENE_CONFIG.camera.lookAt;
    const { dollyScale, baseEffRadius } = this._computeEffectiveDollyScale(this.smoothFocalMm);
    this._applyDollyScaleToCamera(dollyScale);

    const effRadius = baseEffRadius * dollyScale;
    const horiz = effRadius * Math.cos(this.smoothPitch);
    const vert = effRadius * Math.sin(this.smoothPitch);

    const lookX = lookCfg.x + this.smoothZoomPan.x + this.smoothManualPan.x + this.focusOffset.x;
    const lookY = lookCfg.y;
    const lookZ = lookCfg.z + this.smoothZoomPan.y + this.smoothManualPan.y + this.focusOffset.z;

    this.camera.position.set(
      lookX + horiz * Math.sin(this.smoothYaw),
      lookY + vert,
      lookZ + horiz * Math.cos(this.smoothYaw),
    );
    this.camera.lookAt(lookX, lookY, lookZ);
    this._syncDynamicLightsToLook(lookX, lookZ);

    const fogAtten =
      this.defaultRadius /
      Math.max(this.defaultRadius, THREE.MathUtils.lerp(this.defaultRadius, this.smoothRadius, 0.58));
    if (this.scene.fog) {
      this.scene.fog.density = (this.baseFogDensity * fogAtten) / dollyScale;
    }
  }

  setFreeCameraMode(enabled) {
    const prev = this.freeCameraMode;
    this.freeCameraMode = Boolean(enabled);
    if (prev && !this.freeCameraMode) {
      this.clampTargetToBrowseConstraints();
    }
    return this.freeCameraMode;
  }

  clampTargetToBrowseConstraints() {
    const c0 = this._getBrowseViewConstraints(this.targetRadius);
    this.targetRadius = THREE.MathUtils.clamp(this.targetRadius, c0.minRadius, c0.maxRadius);
    const c = this._getBrowseViewConstraints(this.targetRadius);
    const twoPi = Math.PI * 2;
    const branchCenterYaw = c.defYawRad + Math.round((this.targetYaw - c.defYawRad) / twoPi) * twoPi;
    const relYaw = THREE.MathUtils.clamp(this.targetYaw - branchCenterYaw, -c.maxYawSpanRad, c.maxYawSpanRad);
    this.targetYaw = branchCenterYaw + relYaw;
    this.targetPitch = THREE.MathUtils.clamp(this.targetPitch, c.minPitchRad, c.maxPitchRad);
    this.manualPanTarget.set(
      THREE.MathUtils.clamp(this.manualPanTarget.x, c.minPanX, c.maxPanX),
      THREE.MathUtils.clamp(this.manualPanTarget.y, c.minPanZ, c.maxPanZ),
    );
    this.zoomPanTarget.set(
      THREE.MathUtils.clamp(this.zoomPanTarget.x, -0.8, 0.8),
      THREE.MathUtils.clamp(this.zoomPanTarget.y, -0.55, 0.55),
    );
    this.targetFocalMm = THREE.MathUtils.clamp(this.targetFocalMm, c.minFocalMm, c.maxFocalMm);
  }

  getZoomRadiusRange() {
    if (this.freeCameraMode) {
      return { minRadius: 4.8, maxRadius: 42.0 };
    }
    const c = this._getBrowseViewConstraints(this.targetRadius);
    return { minRadius: c.minRadius, maxRadius: c.maxRadius };
  }

  setZoomRadiusInteractive(radius) {
    const parsed = Number(radius);
    if (!Number.isFinite(parsed)) return this.targetRadius;
    const { minRadius, maxRadius } = this.getZoomRadiusRange();
    this.targetRadius = THREE.MathUtils.clamp(parsed, minRadius, maxRadius);
    return this.targetRadius;
  }

  setSavedDefaultView(viewSpec) {
    this._savedDefaultView = sanitizeCameraViewSpec(viewSpec);
    return this.getEffectiveDefaultView();
  }

  hasCustomDefaultView() {
    return Boolean(this._savedDefaultView);
  }

  getEffectiveDefaultView() {
    return { ...(this._savedDefaultView || this._factoryDefaultView) };
  }

  captureCurrentViewAsSpec() {
    const mergedPanX = THREE.MathUtils.clamp(this.manualPanTarget.x + this.zoomPanTarget.x, -10000, 10000);
    const mergedPanZ = THREE.MathUtils.clamp(this.manualPanTarget.y + this.zoomPanTarget.y, -10000, 10000);
    this.manualPanTarget.set(mergedPanX, mergedPanZ);
    this.smoothManualPan.x += this.smoothZoomPan.x;
    this.smoothManualPan.y += this.smoothZoomPan.y;
    this.zoomPanTarget.set(0, 0);
    this.smoothZoomPan.set(0, 0);

    const rawYawDeg = THREE.MathUtils.radToDeg(this.targetYaw);
    let normYawDeg = ((rawYawDeg + 180) % 360 + 360) % 360 - 180;
    if (normYawDeg === -180 && rawYawDeg > 0) normYawDeg = 180;
    return sanitizeCameraViewSpec({
      radius: this.targetRadius,
      pitchDeg: THREE.MathUtils.radToDeg(this.targetPitch),
      yawDeg: normYawDeg,
      manualPanX: mergedPanX,
      manualPanZ: mergedPanZ,
      focalMm: this.targetFocalMm,
    });
  }

  setFocalLengthMm(mm, immediate = false) {
    const parsed = Number(mm);
    const clamped = THREE.MathUtils.clamp(
      Number.isFinite(parsed) ? parsed : this.defaultFocalMm,
      this.minFocalMm,
      this.maxFocalMm,
    );
    this.targetFocalMm = clamped;
    if (immediate) {
      this.smoothFocalMm = clamped;
      this._syncCameraPose();
    }
    return this.getFocalLengthMm();
  }

  getFocalLengthMm() {
    return Number(this.targetFocalMm.toFixed(1));
  }

  _getBrowseViewConstraints(radius = this.targetRadius) {
    const orbitCfg = SCENE_CONFIG.camera.orbit;
    const def = this.getEffectiveDefaultView();
    const defYawRad = THREE.MathUtils.degToRad(def.yawDeg);
    const maxYawSpanRad = THREE.MathUtils.degToRad(22.0);
    const defPitchRad = THREE.MathUtils.degToRad(def.pitchDeg);
    const baseMaxPitch = THREE.MathUtils.degToRad(orbitCfg.maxPitchDeg || 88.5);
    const minPitchRad = Math.max(
      THREE.MathUtils.degToRad(34.0),
      defPitchRad - THREE.MathUtils.degToRad(10.0),
    );
    const maxPitchRad = Math.min(
      THREE.MathUtils.degToRad(89.0),
      Math.max(baseMaxPitch, defPitchRad),
    );
    const minRadius = Number(THREE.MathUtils.clamp(def.radius * 0.84, 5.4, 38.0).toFixed(3));
    const maxRadius = Number(THREE.MathUtils.clamp(def.radius * 1.12, 6.2, 40.0).toFixed(3));
    const maxPanXSpan = 2.2;
    const maxPanZSpan = 1.6;
    return {
      def,
      defYawRad,
      maxYawSpanRad,
      minPitchRad,
      maxPitchRad,
      minRadius,
      maxRadius,
      minPanX: def.manualPanX - maxPanXSpan,
      maxPanX: def.manualPanX + maxPanXSpan,
      minPanZ: def.manualPanZ - maxPanZSpan,
      maxPanZ: def.manualPanZ + maxPanZSpan,
      minFocalMm: Math.max(this.minFocalMm, Math.round(def.focalMm - 10)),
      maxFocalMm: Math.min(this.maxFocalMm, Math.round(def.focalMm + 10)),
    };
  }

  adjustFocalLengthInteractive(deltaMm) {
    const parsedDelta = Number(deltaMm);
    const nextRaw = this.targetFocalMm + (Number.isFinite(parsedDelta) ? parsedDelta : 0);
    if (this.freeCameraMode) {
      return this.setFocalLengthMm(nextRaw);
    }
    const c = this._getBrowseViewConstraints();
    return this.setFocalLengthMm(THREE.MathUtils.clamp(nextRaw, c.minFocalMm, c.maxFocalMm));
  }

  adjustFocalLengthByWheel(ticksDelta) {
    return this.adjustFocalLengthInteractive(ticksDelta * this.focalWheelStepMm);
  }

  setPointerNdc(x, y) {
    this.pointerNdc.set(x, y);
  }

  setParallaxEnabled(enabled) {
    this.parallaxEnabled = Boolean(enabled);
  }

  rotateOrbitByPixels(dxPx, dyPx) {
    const orbitCfg = SCENE_CONFIG.camera.orbit;
    if (this.freeCameraMode) {
      const minPitch = THREE.MathUtils.degToRad(34.0);
      const maxPitch = THREE.MathUtils.degToRad(89.0);
      this.targetYaw = this.targetYaw + dxPx * orbitCfg.rotateSpeedYaw;
      this.targetPitch = THREE.MathUtils.clamp(
        this.targetPitch + dyPx * orbitCfg.rotateSpeedPitch,
        minPitch,
        maxPitch,
      );
      return;
    }

    const c = this._getBrowseViewConstraints(this.targetRadius);
    const twoPi = Math.PI * 2;
    const branchCenterYaw = c.defYawRad + Math.round((this.targetYaw - c.defYawRad) / twoPi) * twoPi;
    const curRelYaw = this.targetYaw - branchCenterYaw;
    const nextRelYaw = curRelYaw + dxPx * orbitCfg.rotateSpeedYaw;
    this.targetYaw = branchCenterYaw + THREE.MathUtils.clamp(nextRelYaw, -c.maxYawSpanRad, c.maxYawSpanRad);

    this.targetPitch = THREE.MathUtils.clamp(
      this.targetPitch + dyPx * orbitCfg.rotateSpeedPitch,
      c.minPitchRad,
      c.maxPitchRad,
    );
  }

  adjustPitchByWheel(ticksDelta) {
    if (this.freeCameraMode) {
      const minPitch = THREE.MathUtils.degToRad(34.0);
      const maxPitch = THREE.MathUtils.degToRad(89.0);
      this.targetPitch = THREE.MathUtils.clamp(
        this.targetPitch + ticksDelta * THREE.MathUtils.degToRad(2.4),
        minPitch,
        maxPitch,
      );
      return Number(THREE.MathUtils.radToDeg(this.targetPitch).toFixed(2));
    }

    const c = this._getBrowseViewConstraints(this.targetRadius);
    this.targetPitch = THREE.MathUtils.clamp(
      this.targetPitch + ticksDelta * THREE.MathUtils.degToRad(2.4),
      c.minPitchRad,
      c.maxPitchRad,
    );
    return Number(THREE.MathUtils.radToDeg(this.targetPitch).toFixed(2));
  }

  panHorizontalByPixels(dxPx, dyPx) {
    if (!Number.isFinite(dxPx) || !Number.isFinite(dyPx)) return;
    if (dxPx === 0 && dyPx === 0) return;

    const orbitCfg = SCENE_CONFIG.camera.orbit;
    const speedMult = orbitCfg.panSpeedMultiplier ?? 1.0;

    // Because Dolly-Zoom satisfies effRadius * tan(fov/2) === baseEffRadius * _baseTanHalfFov identically,
    // using baseEffRadius * _baseTanHalfFov is exact across 24mm-135mm and immune to stale camera.fov.
    const { baseEffRadius } = this._computeEffectiveDollyScale(this.smoothFocalMm);
    const worldPerPx = (2 * baseEffRadius * this._baseTanHalfFov) / Math.max(1, this.height);

    const sinPitch = Math.max(0.35, Math.sin(this.smoothPitch));
    const worldX = dxPx * worldPerPx * speedMult;
    const worldY = (dyPx * worldPerPx * speedMult) / sinPitch;

    const cosYaw = Math.cos(this.smoothYaw);
    const sinYaw = Math.sin(this.smoothYaw);

    // Grab-and-drag feel aligned with current yaw:
    // Drag right (+dxPx) shifts camera along -Right (-cosYaw, 0, +sinYaw);
    // Drag down (+dyPx) shifts camera along +ScreenUpGround (-sinYaw, 0, -cosYaw).
    const deltaX = -worldX * cosYaw - worldY * sinYaw;
    const deltaZ = worldX * sinYaw - worldY * cosYaw;

    const curX = this.manualPanTarget.x;
    const curZ = this.manualPanTarget.y;

    if (this.freeCameraMode) {
      this.manualPanTarget.set(
        THREE.MathUtils.clamp(curX + deltaX, -10000, 10000),
        THREE.MathUtils.clamp(curZ + deltaZ, -10000, 10000),
      );
      return;
    }

    const c = this._getBrowseViewConstraints(this.targetRadius);
    this.manualPanTarget.set(
      THREE.MathUtils.clamp(curX + deltaX, c.minPanX, c.maxPanX),
      THREE.MathUtils.clamp(curZ + deltaZ, c.minPanZ, c.maxPanZ),
    );
  }

  getCameraPan() {
    return {
      x: Number(this.manualPanTarget.x.toFixed(3)),
      z: Number(this.manualPanTarget.y.toFixed(3)),
    };
  }

  applyWheelZoom(ticksDelta, cursorWorldX = 0, cursorWorldZ = 0) {
    const orbitCfg = SCENE_CONFIG.camera.orbit;
    const browseC = this.freeCameraMode ? null : this._getBrowseViewConstraints(this.targetRadius);
    const refRadius = browseC ? browseC.def.radius : this.getEffectiveDefaultView().radius;
    const step = orbitCfg.zoomStep || 0.56;
    const adaptiveStep =
      step * THREE.MathUtils.clamp(0.82 + 0.28 * (this.targetRadius / this.defaultRadius), 0.85, 2.2);

    const minR = this.freeCameraMode ? 4.8 : browseC.minRadius;
    const maxR = this.freeCameraMode ? 42.0 : browseC.maxRadius;

    this.targetRadius = THREE.MathUtils.clamp(
      this.targetRadius - ticksDelta * adaptiveStep,
      minR,
      maxR,
    );

    const pitchBounds = this.freeCameraMode ? null : this._getBrowseViewConstraints(this.targetRadius);
    const minPitch = this.freeCameraMode
      ? THREE.MathUtils.degToRad(34.0)
      : pitchBounds.minPitchRad;
    const maxPitch = this.freeCameraMode
      ? THREE.MathUtils.degToRad(89.0)
      : pitchBounds.maxPitchRad;
    this.targetPitch = THREE.MathUtils.clamp(this.targetPitch, minPitch, maxPitch);

    if (this.targetRadius < refRadius - 0.05) {
      const lookCfg = SCENE_CONFIG.camera.lookAt;
      const relCursorX = cursorWorldX - (lookCfg.x + this.manualPanTarget.x);
      const relCursorZ = cursorWorldZ - (lookCfg.z + this.manualPanTarget.y);
      const span = Math.max(0.01, refRadius - minR);
      const closeT = THREE.MathUtils.clamp((refRadius - this.targetRadius) / span, 0, 1);
      const maxZoomPanX = this.freeCameraMode ? 2.2 : 0.8;
      const maxZoomPanZ = this.freeCameraMode ? 1.4 : 0.55;
      const clampX = THREE.MathUtils.clamp(relCursorX * 0.42, -maxZoomPanX, maxZoomPanX);
      const clampZ = THREE.MathUtils.clamp(relCursorZ * 0.4, -maxZoomPanZ, maxZoomPanZ);
      if (ticksDelta > 0) {
        this.zoomPanTarget.lerp(new THREE.Vector2(clampX * closeT, clampZ * closeT), 0.34);
      } else {
        this.zoomPanTarget.multiplyScalar(closeT);
      }
    } else {
      this.zoomPanTarget.set(0, 0);
    }
  }

  resetToDefaultView(immediate = false) {
    const view = this.getEffectiveDefaultView();
    const desiredYaw = THREE.MathUtils.degToRad(view.yawDeg);
    const yawDiff = Math.atan2(
      Math.sin(desiredYaw - this.smoothYaw),
      Math.cos(desiredYaw - this.smoothYaw),
    );
    this.targetRadius = view.radius;
    this.targetPitch = THREE.MathUtils.degToRad(view.pitchDeg);
    this.targetYaw = immediate ? desiredYaw : this.smoothYaw + yawDiff;
    this.zoomPanTarget.set(0, 0);
    this.manualPanTarget.set(view.manualPanX, view.manualPanZ);
    this.setFocalLengthMm(view.focalMm, immediate);
    if (immediate) {
      this.smoothRadius = this.targetRadius;
      this.smoothPitch = this.targetPitch;
      this.smoothYaw = this.targetYaw;
      this.smoothZoomPan.copy(this.zoomPanTarget);
      this.smoothManualPan.copy(this.manualPanTarget);
      this.smoothFocalMm = this.targetFocalMm;
      this._syncCameraPose();
      this.postProcessor?.update(0, this._lastElapsed, this.camera, this.sunLight);
    }
    return view;
  }

  resetToFactoryDefaultView(immediate = false) {
    this._savedDefaultView = null;
    return this.resetToDefaultView(immediate);
  }

  setCameraView({ radius, pitchDeg, yawDeg, panX, panZ, manualPanX, manualPanZ, focalMm } = {}, immediate = false) {
    if (radius !== undefined) {
      this.targetRadius = THREE.MathUtils.clamp(Number(radius) || this.defaultRadius, 4.8, 42.0);
    }
    if (pitchDeg !== undefined) {
      const minP = THREE.MathUtils.degToRad(34.0);
      const maxP = THREE.MathUtils.degToRad(89.0);
      this.targetPitch = THREE.MathUtils.clamp(THREE.MathUtils.degToRad(Number(pitchDeg)), minP, maxP);
    }
    if (yawDeg !== undefined) {
      this.targetYaw = THREE.MathUtils.degToRad(Number(yawDeg) || 0);
    }
    if (panX !== undefined || panZ !== undefined) {
      this.zoomPanTarget.set(
        panX !== undefined ? THREE.MathUtils.clamp(Number(panX) || 0, -6.5, 6.5) : this.zoomPanTarget.x,
        panZ !== undefined ? THREE.MathUtils.clamp(Number(panZ) || 0, -4.5, 4.5) : this.zoomPanTarget.y,
      );
    }
    if (manualPanX !== undefined || manualPanZ !== undefined) {
      this.manualPanTarget.set(
        manualPanX !== undefined
          ? THREE.MathUtils.clamp(Number(manualPanX) || 0, -10000, 10000)
          : this.manualPanTarget.x,
        manualPanZ !== undefined
          ? THREE.MathUtils.clamp(Number(manualPanZ) || 0, -10000, 10000)
          : this.manualPanTarget.y,
      );
    }
    if (focalMm !== undefined) {
      this.setFocalLengthMm(focalMm, immediate);
    }
    if (immediate) {
      this.smoothRadius = this.targetRadius;
      this.smoothPitch = this.targetPitch;
      this.smoothYaw = this.targetYaw;
      this.smoothZoomPan.copy(this.zoomPanTarget);
      this.smoothManualPan.copy(this.manualPanTarget);
      this.smoothFocalMm = this.targetFocalMm;
      this._syncCameraPose();
      this.postProcessor?.update(0, this._lastElapsed, this.camera, this.sunLight);
    }
  }

  update(delta, elapsed = null) {
    const dt = Math.min(Math.max(0, Number(delta) || 0), 0.05);
    if (Number.isFinite(elapsed)) {
      this._lastElapsed = elapsed;
    } else {
      this._lastElapsed += dt;
    }
    const orbitRate = 1 - Math.exp(-8.5 * dt);
    const panRate = 1 - Math.exp(-13.5 * dt);
    this.smoothRadius = THREE.MathUtils.lerp(this.smoothRadius, this.targetRadius, orbitRate);
    this.smoothPitch = THREE.MathUtils.lerp(this.smoothPitch, this.targetPitch, orbitRate);
    this.smoothYaw = THREE.MathUtils.lerp(this.smoothYaw, this.targetYaw, orbitRate);
    this.smoothZoomPan.x = THREE.MathUtils.lerp(this.smoothZoomPan.x, this.zoomPanTarget.x, orbitRate);
    this.smoothZoomPan.y = THREE.MathUtils.lerp(this.smoothZoomPan.y, this.zoomPanTarget.y, orbitRate);
    this.smoothManualPan.x = THREE.MathUtils.lerp(this.smoothManualPan.x, this.manualPanTarget.x, panRate);
    this.smoothManualPan.y = THREE.MathUtils.lerp(this.smoothManualPan.y, this.manualPanTarget.y, panRate);
    this.smoothFocalMm = THREE.MathUtils.lerp(this.smoothFocalMm, this.targetFocalMm, orbitRate);
    this._syncCameraPose();
    this.postProcessor?.update(dt, this._lastElapsed, this.camera, this.sunLight);
  }

  _renderNativeLayered() {
    this.renderer.shadowMap.needsUpdate = true;

    this.scene.background = this.bgColor;
    this.camera.layers.set(1);
    this.renderer.clear(true, true, true);
    this.renderer.render(this.scene, this.camera);

    this.scene.background = null;
    this.camera.layers.set(2);
    this.renderer.clearDepth();
    this.renderer.render(this.scene, this.camera);

    this.camera.layers.set(3);
    this.renderer.render(this.scene, this.camera);

    this.camera.layers.set(4);
    this.renderer.render(this.scene, this.camera);

    this.camera.layers.enableAll();
    this.scene.background = this.bgColor;
  }

  render(delta = 0.016) {
    if (this.postProcessor) {
      this.postProcessor.render(delta);
      return;
    }
    this._renderNativeLayered();
  }

  _handleResize() {
    this.width = this.container.clientWidth || window.innerWidth;
    this.height = this.container.clientHeight || window.innerHeight;
    this.camera.aspect = this.width / Math.max(1, this.height);
    this.camera.updateProjectionMatrix();
    this.updateCameraFraming();
    const pixelRatio = Math.min(window.devicePixelRatio || 1, 2);
    this.renderer.setPixelRatio(pixelRatio);
    this.renderer.setSize(this.width, this.height);
    this.postProcessor?.setSize(this.width, this.height, pixelRatio);
    this.postProcessor?.update(0, this._lastElapsed, this.camera, this.sunLight);
  }

  dispose() {
    window.removeEventListener('resize', this._onResize);
    gsap.killTweensOf(this, 'baseFogDensity,_tyndallSpotBaseIntensity');
    gsap.killTweensOf(this._sunOffset);
    if (this.tyndallSpotLight?.color) {
      gsap.killTweensOf(this.tyndallSpotLight.color);
    }
    this.postProcessor?.dispose();
    this.postProcessor = null;
    this.renderer.dispose();
  }
}
