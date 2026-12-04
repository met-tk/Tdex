import * as THREE from 'three';
import { OC_SANCTUARY } from '../config/theme.js';

function smoothMin(a, b, k) {
  const h = Math.max(k - Math.abs(a - b), 0) / k;
  return Math.min(a, b) - h * h * k * 0.25;
}

/**
 * 个人图书馆书巢环形地形高度与四阶海拔明暗场：
 * - 中央为平缓低窝托住沉睡人物，向外逐步形成层叠书丘；
 * - 穿插两条平缓蜿蜒露底低谷，留出约 12%-15% 可见斜角地面砖格作视觉高度参照；
 * - 返回极柔和的局部纸面基底抬升（[0 .. 0.055]）与精确四阶海拔冷暖色阶，避免斜角硬插穿模。
 */
export function createMoundField(seed = 20261201) {
  const phase = ((seed >>> 0) * 0.61803398875) % (Math.PI * 2);

  const sampleValleyMask = (x, z) => {
    const dx = x - OC_SANCTUARY.x;
    const dz = z - OC_SANCTUARY.z;
    const radial = Math.hypot(dx / 3.45, dz / 2.85);
    if (radial < 1.32) return 0;

    const winding = 0.34 * Math.sin(x * 0.72 + phase);
    const d1 = Math.hypot(z - 0.35 * x - winding, 0.04);
    const d2 = Math.hypot(z + 0.32 * x + winding * 0.85, 0.04);
    const dist = smoothMin(d1, d2, 0.16);
    const valley = 1 - THREE.MathUtils.smoothstep(dist, 0.24, 0.76);
    return valley * THREE.MathUtils.smoothstep(radial, 1.32, 2.18);
  };

  const sampleElevationNorm = (x, z) => {
    const dx = x - OC_SANCTUARY.x;
    const dz = z - OC_SANCTUARY.z;
    const normR = Math.hypot(dx / 3.65, dz / 2.95);

    // 中央书巢保持高受光平台感（约 0.78），过渡圈先微降再向四周书山抬起，外沿沉入暗调边缘
    const innerNest = 0.76 * (1 - THREE.MathUtils.smoothstep(normR, 0.55, 1.35));
    const midMound =
      0.86 *
      THREE.MathUtils.smoothstep(normR, 0.9, 1.95) *
      (1 - 0.42 * THREE.MathUtils.smoothstep(normR, 2.25, 3.1));

    const driftWave =
      0.14 * Math.sin(0.68 * x + phase) * Math.cos(0.74 * z - phase * 0.7) +
      0.08 * Math.cos(1.18 * x - phase * 0.4) * Math.sin(1.08 * z + phase);

    const valley = sampleValleyMask(x, z);
    let elev = Math.max(innerNest, midMound) + driftWave * THREE.MathUtils.smoothstep(normR, 0.75, 1.8);
    elev = THREE.MathUtils.lerp(elev, 0.06, valley * 0.88);
    return THREE.MathUtils.clamp(elev, 0.04, 1.0);
  };

  const sampleBaseHeight = (x, z) => {
    return sampleElevationNorm(x, z) * 0.052;
  };

  const sampleElevationColor = (x, z, stops, targetColor = new THREE.Color()) => {
    const norm = sampleElevationNorm(x, z);
    const prog = Math.min(2.9999, norm * 3);
    const idx = Math.floor(prog);
    const frac = prog - idx;
    const cA = new THREE.Color(stops[idx]);
    const cB = new THREE.Color(stops[idx + 1]);
    return targetColor.copy(cA).lerp(cB, frac);
  };

  return {
    sampleValleyMask,
    sampleElevationNorm,
    sampleBaseHeight,
    sampleElevationColor,
  };
}
