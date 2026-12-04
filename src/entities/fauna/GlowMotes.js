import * as THREE from 'three';
import { CRUISE_SECONDS, cruisePoint } from './faunaMotion.js';

const MOTE_COUNT = 30;
const _pt = new THREE.Vector3();

/**
 * 伴随领游鱼群尾迹漂浮的深度测试柔光珠尘：
 * 随昼夜光照切换色彩，并受右侧树叶真实深度遮挡。
 */
export class GlowMotes extends THREE.Points {
  constructor() {
    const geometry = new THREE.BufferGeometry();
    const seeds = Float32Array.from({ length: MOTE_COUNT }, (_, i) => i * 2.39996323);
    geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(MOTE_COUNT * 3), 3));
    geometry.setAttribute('seed', new THREE.BufferAttribute(seeds, 1));

    const material = new THREE.ShaderMaterial({
      uniforms: {
        uTime: { value: 0 },
        uPixelRatio: { value: 1 },
        uOpacity: { value: 0.58 },
        uTint: { value: new THREE.Color('#ffd0e8') },
      },
      vertexShader: `
        attribute float seed;
        uniform float uTime;
        uniform float uPixelRatio;
        varying float sparkle;
        void main() {
          sparkle = 0.36 + 0.64 * pow(max(0.0, 0.5 + 0.5 * sin(uTime * 0.85 + seed)), 3.0);
          vec4 viewPosition = modelViewMatrix * vec4(position, 1.0);
          gl_Position = projectionMatrix * viewPosition;
          gl_PointSize = clamp((54.0 + 18.0 * sin(seed)) * uPixelRatio / max(1.0, -viewPosition.z), 2.0, 20.0 * uPixelRatio);
        }`,
      fragmentShader: `
        uniform float uOpacity;
        uniform vec3 uTint;
        varying float sparkle;
        void main() {
          float r = length(gl_PointCoord - 0.5) * 2.0;
          if (r > 1.0) discard;
          float glow = exp(-r * r * 6.0) * (1.0 - smoothstep(0.65, 1.0, r));
          gl_FragColor = vec4(uTint * 2.35, glow * sparkle * uOpacity);
        }`,
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });

    super(geometry, material);
    this.name = 'school-pearl-motes';
    this.layers.set(4);
    this.frustumCulled = false;

    this._specs = Array.from({ length: MOTE_COUNT }, (_, i) => ({
      // 一半聚拢在鱼群尾迹附近，一半轻盈散布在八字形光廊中
      lag: i < 16 ? (i / 16) * 0.22 : (i - 16) / 14,
      radX: Math.sin(i * 1.93) * 0.72,
      radZ: Math.cos(i * 2.47) * 0.72,
      radY: Math.sin(i * 3.17) * 0.38,
      phase: i * 1.37,
    }));
  }

  setPixelRatio(pixelRatio) {
    this.material.uniforms.uPixelRatio.value = Math.max(1, Number(pixelRatio) || 1);
  }

  setAppearance(opacity, tintHex = '#ffd0e8') {
    this.material.uniforms.uOpacity.value = THREE.MathUtils.clamp(opacity, 0, 1.4);
    if (tintHex) {
      this.material.uniforms.uTint.value.set(tintHex);
    }
  }

  update(swimTime, elapsed = swimTime) {
    this.material.uniforms.uTime.value = Number.isFinite(elapsed) ? elapsed : 0;
    const pos = this.geometry.attributes.position;
    for (let i = 0; i < MOTE_COUNT; i++) {
      const sp = this._specs[i];
      const u = swimTime / CRUISE_SECONDS - sp.lag;
      cruisePoint(u, _pt);
      const rightAtten = 1 - THREE.MathUtils.smoothstep(_pt.x, 1.8, 4.6) * 0.45;
      const swayX = Math.sin(elapsed * 0.48 + sp.phase) * 0.22;
      const swayZ = Math.cos(elapsed * 0.4 + sp.phase * 1.3) * 0.22;
      const swayY = Math.sin(elapsed * 0.65 + sp.phase * 0.9) * 0.16;
      const y = Math.max(0.95, _pt.y + (sp.radY + swayY) * rightAtten);
      pos.setXYZ(i, _pt.x + (sp.radX + swayX) * rightAtten, y, _pt.z + (sp.radZ + swayZ) * rightAtten);
    }
    pos.needsUpdate = true;
  }
}
