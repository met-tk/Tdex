import * as THREE from 'three';
import { Pass, FullScreenQuad } from 'three/addons/postprocessing/Pass.js';
import {
  DEFAULT_PIXEL_FX,
  PIXEL_FX_MODES,
  sanitizePixelFx,
} from '../config/postFxPrefsContract.js';

const PIXEL_MODE_INDEX = Object.freeze({
  gaussian: 0.0,
  bayer: 1.0,
  stipple: 2.0,
});

const PixelDitherShader = {
  name: 'PixelDitherShader',
  uniforms: {
    tDiffuse: { value: null },
    uResolution: { value: new THREE.Vector2(1, 1) },
    uPixelRatio: { value: 1.0 },
    uMode: { value: 0.0 },
    uPixelSize: { value: DEFAULT_PIXEL_FX.pixelSize },
    uScatter: { value: DEFAULT_PIXEL_FX.pixelScatter },
    uGrain: { value: DEFAULT_PIXEL_FX.pixelGrain },
    uColorDepth: { value: DEFAULT_PIXEL_FX.pixelColorDepth },
    uGrid: { value: DEFAULT_PIXEL_FX.pixelGrid },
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
    uniform vec2 uResolution;
    uniform float uPixelRatio;
    uniform float uMode;
    uniform float uPixelSize;
    uniform float uScatter;
    uniform float uGrain;
    uniform float uColorDepth;
    uniform float uGrid;

    varying vec2 vUv;

    vec2 hash22(vec2 p) {
      vec3 p3 = fract(vec3(p.xyx) * vec3(0.1031, 0.1030, 0.0973));
      p3 += dot(p3, p3.yzx + 33.33);
      return fract((p3.xx + p3.yz) * p3.zy);
    }

    vec2 gaussian2D(vec2 p) {
      vec2 u = hash22(p);
      float r = min(sqrt(-2.0 * log(max(u.x, 0.0005))), 2.6);
      float theta = 6.28318530718 * u.y;
      return vec2(cos(theta), sin(theta)) * r;
    }

    float ign(vec2 p) {
      return fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715))));
    }

    float bayer2(vec2 a) {
      a = mod(floor(a), 2.0);
      return fract(a.x * 0.5 + a.y * a.y * 0.75);
    }

    float bayer8(vec2 p) {
      vec2 p8 = mod(floor(p), 8.0);
      return (bayer2(p8) + bayer2(floor(p8 * 0.5)) * 0.25 + bayer2(floor(p8 * 0.25)) * 0.0625) + 0.5 / 64.0;
    }

    vec3 sampleCellBase(vec2 centerUv, vec2 boxUvSize, float cellPx) {
      if (cellPx <= 1.25) {
        return texture2D(tDiffuse, centerUv).rgb;
      }
      vec2 off = boxUvSize * 0.24;
      vec3 c0 = texture2D(tDiffuse, clamp(centerUv + vec2(-off.x, -off.y), vec2(0.0005), vec2(0.9995))).rgb;
      vec3 c1 = texture2D(tDiffuse, clamp(centerUv + vec2( off.x, -off.y), vec2(0.0005), vec2(0.9995))).rgb;
      vec3 c2 = texture2D(tDiffuse, clamp(centerUv + vec2(-off.x,  off.y), vec2(0.0005), vec2(0.9995))).rgb;
      vec3 c3 = texture2D(tDiffuse, clamp(centerUv + vec2( off.x,  off.y), vec2(0.0005), vec2(0.9995))).rgb;
      return (c0 + c1 + c2 + c3) * 0.25;
    }

    void main() {
      float cellPx = max(1.0, uPixelSize * uPixelRatio);
      vec2 invRes = 1.0 / max(uResolution, vec2(1.0));
      vec2 fragPx = vUv * uResolution;
      vec2 cellIdx = floor(fragPx / cellPx);
      vec2 cellLocal = fract(fragPx / cellPx);
      vec2 cellUvSize = cellPx * invRes;
      vec2 cellCenterUv = clamp((cellIdx + 0.5) * cellUvSize, vec2(0.0005), vec2(0.9995));

      vec3 col = vec3(0.0);
      float ditherVal = 0.0;

      if (uMode < 0.5) {
        vec2 gOff = gaussian2D(cellIdx);
        vec2 scatterUv = clamp(cellCenterUv + gOff * cellUvSize * (uScatter * 0.58), vec2(0.0005), vec2(0.9995));
        col = sampleCellBase(scatterUv, cellUvSize * 0.85, cellPx);
        ditherVal = clamp(gaussian2D(cellIdx + vec2(17.3, 31.7)).x * 0.28, -0.5, 0.5);
      } else if (uMode < 1.5) {
        col = sampleCellBase(cellCenterUv, cellUvSize, cellPx);
        ditherVal = bayer8(cellIdx) - 0.5;
      } else {
        vec2 jitter = (hash22(cellIdx + vec2(5.1, 13.7)) - 0.5) * cellUvSize * (uScatter * 0.22);
        col = sampleCellBase(clamp(cellCenterUv + jitter, vec2(0.0005), vec2(0.9995)), cellUvSize, cellPx);
        ditherVal = (ign(cellIdx) + ign(cellIdx + vec2(37.0, 17.0)) - 1.0) * 0.85;
      }

      float quantMix = 1.0 - smoothstep(30.5, 32.0, uColorDepth);
      if (quantMix > 0.001) {
        float steps = max(2.0, uColorDepth - 1.0);
        float ditherAmp = (uMode < 0.5 ? (0.45 + uScatter * 0.75) : uScatter) / steps;
        vec3 qCol = floor((col + vec3(ditherVal) * ditherAmp) * steps + 0.5) / steps;
        col = mix(col, clamp(qCol, 0.0, 1.0), quantMix);
      } else if (uMode >= 0.5 && uScatter > 0.01) {
        col += vec3(ditherVal) * (uScatter * 0.025);
      }

      if (uGrain > 0.001) {
        vec2 gNoise = gaussian2D(cellIdx + vec2(91.7, 43.1));
        float luma = dot(col, vec3(0.2126, 0.7152, 0.0722));
        float grainMask = 0.45 + 0.55 * (1.0 - abs(luma * 2.0 - 1.0));
        vec3 grainDelta = vec3(gNoise.x) * 0.085 + vec3(gNoise.y, -gNoise.y * 0.5, -gNoise.y * 0.5) * 0.018;
        col += grainDelta * (uGrain * grainMask);
      }

      float gridFade = smoothstep(1.8, 3.2, cellPx) * uGrid;
      if (gridFade > 0.001) {
        vec2 edgeDist = min(cellLocal, 1.0 - cellLocal);
        float borderMask = smoothstep(0.0, 0.18, min(edgeDist.x, edgeDist.y));
        float dotDist = length(cellLocal - 0.5);
        float cellShade = mix(0.76, 1.04, borderMask * (1.0 - dotDist * 0.22));
        col *= mix(1.0, cellShade, gridFade);
      }

      gl_FragColor = vec4(clamp(col, 0.0, 1.0), 1.0);
    }
  `,
};

/**
 * 感知 sRGB 空间像素化与高斯颗粒散点/抖动后期通道：
 * 挂载于 OutputPass 之后，支持高斯颗粒散点、8x8 Bayer 有序网点与蓝噪近似点彩散点三种模式。
 */
export class PixelDitherPass extends Pass {
  constructor({ initialConfig = null, width = 1, height = 1, pixelRatio = 1 } = {}) {
    super();
    this.needsSwap = true;
    this.clear = false;

    this._config = sanitizePixelFx(initialConfig || {});

    this.uniforms = THREE.UniformsUtils.clone(PixelDitherShader.uniforms);
    this.material = new THREE.ShaderMaterial({
      name: PixelDitherShader.name,
      uniforms: this.uniforms,
      vertexShader: PixelDitherShader.vertexShader,
      fragmentShader: PixelDitherShader.fragmentShader,
      depthTest: false,
      depthWrite: false,
      blending: THREE.NoBlending,
      toneMapped: false,
    });
    this._fsQuad = new FullScreenQuad(this.material);

    this.setSize(width, height);
    this.setPixelRatio(pixelRatio);
    this._syncUniforms();
  }

  _syncUniforms() {
    const cfg = this._config;
    const modeKey = PIXEL_FX_MODES.includes(cfg.pixelMode) ? cfg.pixelMode : DEFAULT_PIXEL_FX.pixelMode;
    this.uniforms.uMode.value = PIXEL_MODE_INDEX[modeKey] ?? 0.0;
    this.uniforms.uPixelSize.value = cfg.pixelSize;
    this.uniforms.uScatter.value = cfg.pixelScatter;
    this.uniforms.uGrain.value = cfg.pixelGrain;
    this.uniforms.uColorDepth.value = cfg.pixelColorDepth;
    this.uniforms.uGrid.value = cfg.pixelGrid;
    this.enabled = Boolean(cfg.pixelEnabled);
  }

  setConfig(partial = {}) {
    this._config = sanitizePixelFx({
      ...this._config,
      ...(partial || {}),
    });
    this._syncUniforms();
    return this.getConfig();
  }

  getConfig() {
    return { ...this._config };
  }

  setPixelRatio(pr) {
    const parsed = Number(pr);
    this.uniforms.uPixelRatio.value = Number.isFinite(parsed) && parsed > 0 ? Math.max(1, parsed) : 1.0;
  }

  setSize(width, height) {
    const w = Number(width);
    const h = Number(height);
    this.uniforms.uResolution.value.set(
      Number.isFinite(w) && w > 0 ? Math.max(1, w) : 1,
      Number.isFinite(h) && h > 0 ? Math.max(1, h) : 1,
    );
  }

  render(renderer, writeBuffer, readBuffer) {
    if (!this.enabled) return;

    this.uniforms.tDiffuse.value = readBuffer.texture;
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
