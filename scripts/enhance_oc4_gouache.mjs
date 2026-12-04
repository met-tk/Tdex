import fs from 'node:fs';
import path from 'node:path';
import { PNG } from 'pngjs';

function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

function lerp(a, b, t) {
  return a + (b - a) * t;
}

function smoothstep(e0, e1, x) {
  const t = clamp((x - e0) / (e1 - e0), 0, 1);
  return t * t * (3 - 2 * t);
}

function hash2D(ix, iy) {
  let n = Math.imul(ix, 374761393) + Math.imul(iy, 668265263);
  n = (n ^ (n >>> 13)) >>> 0;
  n = Math.imul(n, 1274126177) >>> 0;
  return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
}

function valueNoise2D(x, y) {
  const xi = Math.floor(x);
  const yi = Math.floor(y);
  const xf = x - xi;
  const yf = y - yi;
  const u = xf * xf * (3 - 2 * xf);
  const v = yf * yf * (3 - 2 * yf);
  const n00 = hash2D(xi, yi);
  const n10 = hash2D(xi + 1, yi);
  const n01 = hash2D(xi, yi + 1);
  const n11 = hash2D(xi + 1, yi + 1);
  return lerp(lerp(n00, n10, u), lerp(n01, n11, u), v);
}

function computeOpaqueBounds(png, alphaThresh = 4, pad = 20) {
  const { width: w, height: h, data } = png;
  let minX = w;
  let minY = h;
  let maxX = -1;
  let maxY = -1;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      if (data[(y * w + x) * 4 + 3] >= alphaThresh) {
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
  }
  const bx0 = Math.max(0, minX - pad);
  const by0 = Math.max(0, minY - pad);
  const bx1 = Math.min(w - 1, maxX + pad);
  const by1 = Math.min(h - 1, maxY + pad);
  return {
    minX,
    minY,
    maxX,
    maxY,
    bx0,
    by0,
    bx1,
    by1,
    bw: bx1 - bx0 + 1,
    bh: by1 - by0 + 1,
  };
}

function extractCropBuffers(png, bounds) {
  const { width: w, data } = png;
  const { bx0, by0, bw, bh } = bounds;
  const len = bw * bh;
  const r = new Float32Array(len);
  const g = new Float32Array(len);
  const b = new Float32Array(len);
  const a = new Float32Array(len);

  for (let y = 0; y < bh; y++) {
    const sy = by0 + y;
    for (let x = 0; x < bw; x++) {
      const sx = bx0 + x;
      const si = (sy * w + sx) * 4;
      const di = y * bw + x;
      r[di] = data[si] / 255;
      g[di] = data[si + 1] / 255;
      b[di] = data[si + 2] / 255;
      a[di] = data[si + 3] / 255;
    }
  }
  return { r, g, b, a, bw, bh };
}

/**
 * 将实心像素颜色向外扩展渗透至透明边缘区，防止后续卷积与 Kuwahara 采样带入透明黑边/灰边
 */
function bleedColorsIntoTransparent(buf, iters = 10) {
  const { bw, bh } = buf;
  const valid = new Uint8Array(bw * bh);
  for (let i = 0; i < bw * bh; i++) {
    valid[i] = buf.a[i] >= 0.14 ? 1 : 0;
  }

  let curR = new Float32Array(buf.r);
  let curG = new Float32Array(buf.g);
  let curB = new Float32Array(buf.b);
  let curValid = new Uint8Array(valid);

  for (let it = 0; it < iters; it++) {
    const nextR = new Float32Array(curR);
    const nextG = new Float32Array(curG);
    const nextB = new Float32Array(curB);
    const nextValid = new Uint8Array(curValid);

    for (let y = 1; y < bh - 1; y++) {
      for (let x = 1; x < bw - 1; x++) {
        const i = y * bw + x;
        if (curValid[i]) continue;
        let sr = 0;
        let sg = 0;
        let sb = 0;
        let cnt = 0;
        for (let dy = -1; dy <= 1; dy++) {
          for (let dx = -1; dx <= 1; dx++) {
            const ni = (y + dy) * bw + (x + dx);
            if (curValid[ni]) {
              sr += curR[ni];
              sg += curG[ni];
              sb += curB[ni];
              cnt++;
            }
          }
        }
        if (cnt > 0) {
          nextR[i] = sr / cnt;
          nextG[i] = sg / cnt;
          nextB[i] = sb / cnt;
          nextValid[i] = 1;
        }
      }
    }
    curR = nextR;
    curG = nextG;
    curB = nextB;
    curValid = nextValid;
  }

  buf.r = curR;
  buf.g = curG;
  buf.b = curB;
}

/**
 * 色线融合与外圈细铅笔线柔化
 */
function meltChromaticLineart(buf, detailKeep, { internalMelt = 0.55, outerEdgeMelt = 0.48 } = {}) {
  const { bw, bh, r, g, b, a } = buf;
  const outR = new Float32Array(r);
  const outG = new Float32Array(g);
  const outB = new Float32Array(b);
  const lum = new Float32Array(bw * bh);
  for (let i = 0; i < bw * bh; i++) {
    lum[i] = 0.299 * r[i] + 0.587 * g[i] + 0.114 * b[i];
  }

  const rad = 5;
  for (let y = rad; y < bh - rad; y++) {
    for (let x = rad; x < bw - rad; x++) {
      const i = y * bw + x;
      if (a[i] < 0.04) continue;

      let minNeighborA = 1.0;
      let fillW = 0;
      let fillR = 0;
      let fillG = 0;
      let fillB = 0;
      let fillLum = 0;
      let innerSumW = 0;
      let innerR = 0;
      let innerG = 0;
      let innerB = 0;

      for (let dy = -rad; dy <= rad; dy++) {
        for (let dx = -rad; dx <= rad; dx++) {
          const d2 = dx * dx + dy * dy;
          if (d2 > rad * rad) continue;
          const ni = (y + dy) * bw + (x + dx);
          if (d2 <= 9 && a[ni] < minNeighborA) minNeighborA = a[ni];
          if (a[ni] < 0.3) continue;

          const ln = lum[ni];
          const wBright = 0.08 + ln * ln * 2.2;
          fillR += r[ni] * wBright;
          fillG += g[ni] * wBright;
          fillB += b[ni] * wBright;
          fillLum += ln * wBright;
          fillW += wBright;

          if (d2 <= 16 && a[ni] > 0.85 && ln > lum[i]) {
            innerR += r[ni];
            innerG += g[ni];
            innerB += b[ni];
            innerSumW += 1;
          }
        }
      }

      if (fillW < 1e-4) continue;
      fillR /= fillW;
      fillG /= fillW;
      fillB /= fillW;
      fillLum /= fillW;

      const drop = fillLum - lum[i];
      if (drop > 14 / 255) {
        const lineStr = clamp((drop - 14 / 255) / (42 / 255), 0, 1);
        const dk = detailKeep ? detailKeep[i] : 0;
        const mixWeight = internalMelt * (1 - 0.6 * dk) * lineStr;

        const targetR = lerp(fillR * 0.60, 56 / 255, 0.32);
        const targetG = lerp(fillG * 0.50, 38 / 255, 0.32);
        const targetB = lerp(fillB * 0.45, 32 / 255, 0.32);

        outR[i] = lerp(r[i], targetR, mixWeight);
        outG[i] = lerp(g[i], targetG, mixWeight);
        outB[i] = lerp(b[i], targetB, mixWeight);
      }

      // 柔化外圈偏硬的深色铅笔轮廓线（对受保护的飘逸细发梢保留轻盈清晰度）
      if (minNeighborA < 0.72 && innerSumW >= 2 && drop > 8 / 255) {
        const ir = innerR / innerSumW;
        const ig = innerG / innerSumW;
        const ib = innerB / innerSumW;
        const dk = detailKeep ? detailKeep[i] : 0;
        const tipGuard = dk > 0.65 ? Math.max(0.25, 1 - dk * 0.75) : 1.0;
        const edgeWeight = outerEdgeMelt * tipGuard * clamp((drop - 8 / 255) / 0.16, 0, 1);
        outR[i] = lerp(outR[i], ir * 0.82, edgeWeight);
        outG[i] = lerp(outG[i], ig * 0.8, edgeWeight);
        outB[i] = lerp(outB[i], ib * 0.78, edgeWeight);
      }
    }
  }

  buf.r = outR;
  buf.g = outG;
  buf.b = outB;
}

/**
 * 计算 Sobel 梯度 -> 二维可分离高斯平滑结构张量 (sigma = 3.0) -> 切向流场与各向异性度
 */
function computeStructureTensorFlow(buf, sigma = 3.0) {
  const { bw, bh, r, g, b } = buf;
  const len = bw * bh;
  const lum = new Float32Array(len);
  for (let i = 0; i < len; i++) {
    lum[i] = 0.299 * r[i] + 0.587 * g[i] + 0.114 * b[i];
  }

  const jxx = new Float32Array(len);
  const jxy = new Float32Array(len);
  const jyy = new Float32Array(len);

  for (let y = 1; y < bh - 1; y++) {
    for (let x = 1; x < bw - 1; x++) {
      const i = y * bw + x;
      const tl = lum[(y - 1) * bw + (x - 1)];
      const tc = lum[(y - 1) * bw + x];
      const tr = lum[(y - 1) * bw + (x + 1)];
      const ml = lum[y * bw + (x - 1)];
      const mr = lum[y * bw + (x + 1)];
      const bl = lum[(y + 1) * bw + (x - 1)];
      const bc = lum[(y + 1) * bw + x];
      const br = lum[(y + 1) * bw + (x + 1)];

      const gx = (tr + 2 * mr + br - (tl + 2 * ml + bl)) * 0.25;
      const gy = (bl + 2 * bc + br - (tl + 2 * tc + tr)) * 0.25;

      jxx[i] = gx * gx;
      jxy[i] = gx * gy;
      jyy[i] = gy * gy;
    }
  }

  const kr = Math.ceil(sigma * 2.1);
  const kernel = new Float32Array(kr * 2 + 1);
  let ksum = 0;
  for (let k = -kr; k <= kr; k++) {
    const w = Math.exp(-(k * k) / (2 * sigma * sigma));
    kernel[k + kr] = w;
    ksum += w;
  }
  for (let k = 0; k < kernel.length; k++) kernel[k] /= ksum;

  const tmpXX = new Float32Array(len);
  const tmpXY = new Float32Array(len);
  const tmpYY = new Float32Array(len);

  // 横向一维高斯平滑
  for (let y = 0; y < bh; y++) {
    const row = y * bw;
    for (let x = 0; x < bw; x++) {
      let sxx = 0;
      let sxy = 0;
      let syy = 0;
      for (let k = -kr; k <= kr; k++) {
        const sx = clamp(x + k, 0, bw - 1);
        const w = kernel[k + kr];
        const idx = row + sx;
        sxx += jxx[idx] * w;
        sxy += jxy[idx] * w;
        syy += jyy[idx] * w;
      }
      const dst = row + x;
      tmpXX[dst] = sxx;
      tmpXY[dst] = sxy;
      tmpYY[dst] = syy;
    }
  }

  // 纵向一维高斯平滑并提取切向向量与各向异性度
  const tx = new Float32Array(len);
  const ty = new Float32Array(len);
  const aniso = new Float32Array(len);

  for (let y = 0; y < bh; y++) {
    for (let x = 0; x < bw; x++) {
      let sxx = 0;
      let sxy = 0;
      let syy = 0;
      for (let k = -kr; k <= kr; k++) {
        const sy = clamp(y + k, 0, bh - 1);
        const w = kernel[k + kr];
        const idx = sy * bw + x;
        sxx += tmpXX[idx] * w;
        sxy += tmpXY[idx] * w;
        syy += tmpYY[idx] * w;
      }
      const trace = sxx + syy;
      const diff = sxx - syy;
      const disc = Math.sqrt(diff * diff + 4 * sxy * sxy);
      const l1 = 0.5 * (trace + disc);
      const l2 = 0.5 * (trace - disc);

      // 沿特征走向切线方向
      const gradAngle = 0.5 * Math.atan2(2 * sxy, diff);
      const i = y * bw + x;
      tx[i] = -Math.sin(gradAngle);
      ty[i] = Math.cos(gradAngle);
      aniso[i] = trace > 1e-5 ? clamp((l1 - l2) / trace, 0, 1) : 0;
    }
  }

  return { tx, ty, aniso };
}

function buildDiskKernelTaps() {
  const taps = [];
  const step = 0.25;
  for (let dy = -1; dy <= 1 + 1e-6; dy += step) {
    for (let dx = -1; dx <= 1 + 1e-6; dx += step) {
      const r2 = dx * dx + dy * dy;
      if (r2 > 1.02) continue;
      const r = Math.sqrt(r2);
      const ang = Math.atan2(dy, dx);
      const radialW = Math.exp(-r2 * 1.45);
      const sectorWeights = new Float32Array(8);
      if (r < 0.06) {
        sectorWeights.fill(0.125);
      } else {
        let sum = 0;
        for (let k = 0; k < 8; k++) {
          const ca = (k * Math.PI) / 4;
          const cw = Math.max(0, Math.cos(ang - ca));
          const w = cw * cw * cw * cw;
          sectorWeights[k] = w;
          sum += w;
        }
        const inv = sum > 1e-6 ? 1 / sum : 0.125;
        for (let k = 0; k < 8; k++) sectorWeights[k] *= inv;
      }
      taps.push({ dx, dy, radialW, sectorWeights });
    }
  }
  return taps;
}

const DISK_TAPS = buildDiskKernelTaps();

function sampleBilinearRGB(buf, fx, fy) {
  const { bw, bh, r, g, b } = buf;
  const x0 = clamp(Math.floor(fx), 0, bw - 2);
  const y0 = clamp(Math.floor(fy), 0, bh - 2);
  const tx = clamp(fx - x0, 0, 1);
  const ty = clamp(fy - y0, 0, 1);
  const i00 = y0 * bw + x0;
  const i10 = i00 + 1;
  const i01 = i00 + bw;
  const i11 = i01 + 1;
  const w00 = (1 - tx) * (1 - ty);
  const w10 = tx * (1 - ty);
  const w01 = (1 - tx) * ty;
  const w11 = tx * ty;
  return [
    r[i00] * w00 + r[i10] * w10 + r[i01] * w01 + r[i11] * w11,
    g[i00] * w00 + g[i10] * w10 + g[i01] * w01 + g[i11] * w11,
    b[i00] * w00 + b[i10] * w10 + b[i01] * w01 + b[i11] * w11,
  ];
}

/**
 * 8 扇区 Kyprianidis 各向异性椭圆 Kuwahara 厚涂块面滤波
 */
function applyAnisotropicKuwaharaPass(buf, flow, detailKeep, { baseRadius = 5.5, minRadius = 1.6 } = {}) {
  const { bw, bh, a } = buf;
  const { tx, ty, aniso } = flow;
  const outR = new Float32Array(buf.r);
  const outG = new Float32Array(buf.g);
  const outB = new Float32Array(buf.b);

  const mR = new Float64Array(8);
  const mG = new Float64Array(8);
  const mB = new Float64Array(8);
  const m2 = new Float64Array(8);
  const wSum = new Float64Array(8);

  for (let y = 0; y < bh; y++) {
    for (let x = 0; x < bw; x++) {
      const i = y * bw + x;
      if (a[i] < 0.015) continue;

      const dk = detailKeep ? detailKeep[i] : 0;
      const rad = lerp(baseRadius, minRadius, dk);
      const ans = aniso[i];
      const radAlong = rad * (1.0 + 2.0 * ans);
      const radCross = rad / (1.0 + 1.5 * ans);
      const ftx = tx[i];
      const fty = ty[i];

      mR.fill(0);
      mG.fill(0);
      mB.fill(0);
      m2.fill(0);
      wSum.fill(0);

      for (let t = 0; t < DISK_TAPS.length; t++) {
        const tap = DISK_TAPS[t];
        const sx = x + tap.dx * radAlong * ftx - tap.dy * radCross * fty;
        const sy = y + tap.dx * radAlong * fty + tap.dy * radCross * ftx;
        const [sr, sg, sb] = sampleBilinearRGB(buf, sx, sy);
        const lumSq = sr * sr + sg * sg + sb * sb;

        for (let k = 0; k < 8; k++) {
          const w = tap.radialW * tap.sectorWeights[k];
          if (w < 1e-5) continue;
          mR[k] += sr * w;
          mG[k] += sg * w;
          mB[k] += sb * w;
          m2[k] += lumSq * w;
          wSum[k] += w;
        }
      }

      let finalR = 0;
      let finalG = 0;
      let finalB = 0;
      let totalAlpha = 0;

      for (let k = 0; k < 8; k++) {
        if (wSum[k] < 1e-6) continue;
        const invW = 1 / wSum[k];
        const meanR = mR[k] * invW;
        const meanG = mG[k] * invW;
        const meanB = mB[k] * invW;
        const meanSq = meanR * meanR + meanG * meanG + meanB * meanB;
        const variance = Math.max(0, m2[k] * invW - meanSq);
        const ak = 1.0 / Math.pow(0.00018 + variance, 4);
        finalR += meanR * ak;
        finalG += meanG * ak;
        finalB += meanB * ak;
        totalAlpha += ak;
      }

      if (totalAlpha > 0) {
        outR[i] = finalR / totalAlpha;
        outG[i] = finalG / totalAlpha;
        outB[i] = finalB / totalAlpha;
      }
    }
  }

  buf.r = outR;
  buf.g = outG;
  buf.b = outB;
}

/**
 * 沿结构张量切向积分多频噪声生成水粉猪鬃微肌理（屏蔽皮肤护面区）
 */
function applyFlowAlignedBristleLic(buf, flow, bristleMask, strength = 0.036) {
  const { bw, bh, r, g, b, a } = buf;
  const { tx, ty, aniso } = flow;
  const len = bw * bh;

  const noise = new Float32Array(len);
  for (let y = 0; y < bh; y++) {
    for (let x = 0; x < bw; x++) {
      const nFine = valueNoise2D(x * 0.44, y * 0.44) - 0.5;
      const nMid = valueNoise2D(x * 0.21 + 17.3, y * 0.21 - 11.7) - 0.5;
      noise[y * bw + x] = nFine * 0.65 + nMid * 0.35;
    }
  }

  for (let y = 0; y < bh; y++) {
    for (let x = 0; x < bw; x++) {
      const i = y * bw + x;
      if (a[i] < 0.05) continue;
      const maskW = bristleMask ? bristleMask[i] : 1.0;
      if (maskW < 0.02) continue;

      let acc = noise[i];
      let taps = 1;
      for (const dir of [-1, 1]) {
        let cx = x;
        let cy = y;
        for (let step = 1; step <= 3; step++) {
          const ci = clamp(Math.round(cy), 0, bh - 1) * bw + clamp(Math.round(cx), 0, bw - 1);
          cx += tx[ci] * 1.4 * dir;
          cy += ty[ci] * 1.4 * dir;
          const sx = clamp(Math.round(cx), 0, bw - 1);
          const sy = clamp(Math.round(cy), 0, bh - 1);
          acc += noise[sy * bw + sx];
          taps++;
        }
      }

      const licVal = (acc / taps) * 2.1;
      const lum = 0.299 * r[i] + 0.587 * g[i] + 0.114 * b[i];
      const midWeight = 0.45 + 0.55 * (1 - Math.abs(lum * 2 - 1));
      const factor = 1 + licVal * strength * (0.45 + 0.55 * aniso[i]) * midWeight * maskW;
      r[i] = clamp(r[i] * factor, 0, 1);
      g[i] = clamp(g[i] * factor, 0, 1);
      b[i] = clamp(b[i] * factor, 0, 1);
    }
  }
}

/**
 * 2 号同等 Mate 暖阳明暗体积塑形：稳住暗部锚点、保护皮肤/面庞清透、提亮左上暖阳受光边
 */
function applyMateSunlightVolume(buf, bounds, faceProtectMask) {
  const { bw, bh, r, g, b, a } = buf;
  const lum = new Float32Array(bw * bh);
  for (let i = 0; i < bw * bh; i++) {
    lum[i] = 0.299 * r[i] + 0.587 * g[i] + 0.114 * b[i];
  }

  for (let y = 0; y < bh; y++) {
    const oy = y + bounds.by0;
    const ny = clamp((oy - bounds.minY) / Math.max(1, bounds.maxY - bounds.minY), 0, 1);
    const hairYBand = 1 - smoothstep(465, 488, oy);
    for (let x = 0; x < bw; x++) {
      const i = y * bw + x;
      if (a[i] < 0.02) continue;

      const nx = clamp((x + bounds.bx0 - bounds.minX) / Math.max(1, bounds.maxX - bounds.minX), 0, 1);
      const sunSide = clamp(1.0 - (nx * 0.56 + ny * 0.44), 0, 1);

      // 计算局部 9px 平均亮度判断折痕凹槽深度
      let nLum = 0;
      let nCnt = 0;
      for (let dy = -6; dy <= 6; dy += 3) {
        for (let dx = -6; dx <= 6; dx += 3) {
          const sy = clamp(y + dy, 0, bh - 1);
          const sx = clamp(x + dx, 0, bw - 1);
          const ni = sy * bw + sx;
          if (a[ni] > 0.4) {
            nLum += lum[ni];
            nCnt++;
          }
        }
      }
      const localMean = nCnt > 0 ? nLum / nCnt : lum[i];
      const creaseDepth = clamp((localMean - lum[i]) / 0.15, 0, 1);

      const cr = r[i];
      const cg = g[i];
      const cb = b[i];
      const l = lum[i];
      const faceP = faceProtectMask ? faceProtectMask[i] : 0;

      // 识别柔和肤色（防止面部与双手被沉重压暗）
      const isSkin =
        cr > 0.68 &&
        cg > 0.52 &&
        cb > 0.42 &&
        cr - cb > 0.10 &&
        cr - cg > 0.04 &&
        cr - cg < 0.22;

      // 识别头肩区域暖栗色长发像素及半透明发梢，保护分缕透亮层次不被压成死黑
      const isHairColor = !isSkin && l < 0.58 && cr > cb * 1.05;
      const isHairAlpha = !isSkin && a[i] < 0.88 && l < 0.66 && cr > cb * 1.03;
      const hairKeep = hairYBand > 0 && (isHairColor || isHairAlpha) ? (isHairColor ? 0.74 : 0.66) * hairYBand : 0;

      const skinKeep = isSkin ? 0.85 : faceP * 0.72;
      const toneKeep = Math.max(skinKeep, hairKeep);

      // 适度下潜暗部与褶皱沟壑至水粉级厚实层次，同时保留脸部清透与发丝栗茶层次
      const shadowAnchor = smoothstep(0.62, 0.22, l);
      const shadeMul = lerp(
        1.0 - shadowAnchor * 0.28 - creaseDepth * 0.14 - (1 - sunSide) * 0.11,
        1.0 - shadowAnchor * 0.06 - creaseDepth * 0.03,
        toneKeep,
      );

      // 右下冷暖交替微倾向 + 左上暖杏阳边缘辉光 + 受光发丝微暖栗光
      const warmRim = sunSide * smoothstep(0.32, 0.86, l) * (1 - toneKeep * 0.55);
      const coolSlateShift = (1 - sunSide) * smoothstep(0.56, 0.24, l) * (1 - toneKeep);

      let rr = cr * shadeMul * (1 + warmRim * 0.055 + sunSide * 0.035 * hairKeep) - coolSlateShift * 0.018;
      let gg = cg * shadeMul * (1 + warmRim * 0.028 + sunSide * 0.015 * hairKeep) - coolSlateShift * 0.012;
      let bb = cb * shadeMul * (1 - warmRim * 0.025) + coolSlateShift * 0.022;

      // S 曲线微对比增强并约束哑光水粉上限（对头发放宽对比压缩以保持透亮度）
      const sCurve = (v) => {
        const adj = lerp(0.5 + (v - 0.5) * 1.14, v, toneKeep * 0.75);
        return clamp(adj, 0.05, 0.945);
      };

      // 对面部叠加微温润红晕提神
      if (faceP > 0.2 && isSkin) {
        rr = lerp(rr, Math.min(0.95, rr * 1.035), faceP * 0.5);
        gg = lerp(gg, Math.min(0.92, gg * 1.01), faceP * 0.5);
      }

      r[i] = sCurve(rr);
      g[i] = sCurve(gg);
      b[i] = sCurve(bb);
    }
  }
}

/**
 * 独立软枕头陷落闭塞暗部与蓬松亚麻厚涂光影塑形
 */
function applyCushionGouacheSculpt(buf, bounds) {
  const { bw, bh, r, g, b, a } = buf;
  for (let y = 0; y < bh; y++) {
    const ny = clamp((y + bounds.by0 - bounds.minY) / Math.max(1, bounds.maxY - bounds.minY), 0, 1);
    for (let x = 0; x < bw; x++) {
      const i = y * bw + x;
      if (a[i] < 0.02) continue;
      const nx = clamp((x + bounds.bx0 - bounds.minX) / Math.max(1, bounds.maxX - bounds.minX), 0, 1);

      const sunCorner = clamp(1.0 - (nx * 0.54 + ny * 0.46), 0, 1);
      // 头部与发丝受压陷落中心（匹配居中对准的头部坐标）
      const dx = (nx - 0.5) / 0.36;
      const dy = (ny - 0.52) / 0.30;
      const cradleDist2 = dx * dx + dy * dy;
      const cradleAO = Math.exp(-cradleDist2 * 1.45);
      // 枕边折叠阴影带
      const edgeFalloff = smoothstep(0.32, 0.96, Math.hypot((nx - 0.5) * 1.5, (ny - 0.5) * 1.65));

      const mul =
        0.93 +
        sunCorner * 0.095 -
        cradleAO * 0.135 -
        edgeFalloff * (1 - sunCorner * 0.65) * 0.11;

      // 暖燕麦亚麻色素偏移（压暗处带入温润褐棕感而不发灰青）
      const warmLinen = clamp(cradleAO * 0.55 + edgeFalloff * 0.45, 0, 1);
      r[i] = clamp(r[i] * mul * (1 + sunCorner * 0.012), 0.12, 0.93);
      g[i] = clamp(g[i] * mul * (1 - warmLinen * 0.03), 0.10, 0.90);
      b[i] = clamp(b[i] * mul * (1 - warmLinen * 0.075 - sunCorner * 0.015), 0.08, 0.85);
    }
  }
}

function writeCropBackAndSave(origPng, buf, bounds, outPath) {
  const outPng = new PNG({ width: origPng.width, height: origPng.height });
  origPng.data.copy(outPng.data);

  const { bx0, by0 } = bounds;
  const { bw, bh, r, g, b, a } = buf;
  for (let y = 0; y < bh; y++) {
    const sy = by0 + y;
    for (let x = 0; x < bw; x++) {
      const sx = bx0 + x;
      const srcI = y * bw + x;
      const dstI = (sy * origPng.width + sx) * 4;
      if (a[srcI] <= 0.002) {
        outPng.data[dstI] = 0;
        outPng.data[dstI + 1] = 0;
        outPng.data[dstI + 2] = 0;
        outPng.data[dstI + 3] = 0;
      } else {
        outPng.data[dstI] = clamp(Math.round(r[srcI] * 255), 0, 255);
        outPng.data[dstI + 1] = clamp(Math.round(g[srcI] * 255), 0, 255);
        outPng.data[dstI + 2] = clamp(Math.round(b[srcI] * 255), 0, 255);
        outPng.data[dstI + 3] = origPng.data[dstI + 3];
      }
    }
  }

  fs.mkdirSync(path.dirname(outPath), { recursive: true });
  fs.writeFileSync(outPath, PNG.sync.write(outPng));

  // 输出量化色阶统计供校准确认
  const lums = [];
  let rSum = 0;
  let gSum = 0;
  let bSum = 0;
  let cnt = 0;
  for (let i = 0; i < outPng.data.length; i += 4) {
    if (outPng.data[i + 3] > 128) {
      const rv = outPng.data[i];
      const gv = outPng.data[i + 1];
      const bv = outPng.data[i + 2];
      rSum += rv;
      gSum += gv;
      bSum += bv;
      cnt++;
      if (cnt % 17 === 0) lums.push(0.299 * rv + 0.587 * gv + 0.114 * bv);
    }
  }
  lums.sort((u, v) => u - v);
  console.log(path.basename(outPath), {
    w: outPng.width,
    h: outPng.height,
    opaque: cnt,
    meanRGB: [Math.round(rSum / cnt), Math.round(gSum / cnt), Math.round(bSum / cnt)],
    p05: Math.round(lums[Math.floor(lums.length * 0.05)]),
    p50: Math.round(lums[Math.floor(lums.length * 0.5)]),
    p95: Math.round(lums[Math.floor(lums.length * 0.95)]),
  });
}

function buildOcDetailAndBristleMasks(bounds, ocBuf) {
  const { bx0, by0, bw, bh } = bounds;
  const len = bw * bh;
  const detailKeep = new Float32Array(len);
  const faceProtect = new Float32Array(len);
  const bristleMask = new Float32Array(len);

  for (let y = 0; y < bh; y++) {
    const oy = by0 + y;
    const hairYBand = 1 - smoothstep(465, 488, oy);
    for (let x = 0; x < bw; x++) {
      const ox = bx0 + x;
      const df2 = Math.pow((ox - 538) / 66, 2) + Math.pow((oy - 332) / 76, 2);
      const dh2 = Math.pow((ox - 536) / 68, 2) + Math.pow((oy - 598) / 42, 2);
      const faceW = Math.exp(-df2 * 1.15);
      const handsW = Math.exp(-dh2 * 1.25);

      const i = y * bw + x;
      let keep = Math.max(faceW * 0.86, handsW * 0.84);

      if (ocBuf && hairYBand > 0) {
        const cr = ocBuf.r[i];
        const cg = ocBuf.g[i];
        const cb = ocBuf.b[i];
        const ca = ocBuf.a[i];
        const lum = 0.299 * cr + 0.587 * cg + 0.114 * cb;
        const isSkin =
          cr > 0.68 &&
          cg > 0.52 &&
          cb > 0.42 &&
          cr - cb > 0.10 &&
          cr - cg > 0.04 &&
          cr - cg < 0.22;

        if (!isSkin && ca > 0.02) {
          if (ca < 0.88) {
            keep = Math.max(keep, 0.82 * hairYBand);
          } else if (lum < 0.58 && cr > cb * 1.06) {
            keep = Math.max(keep, 0.68 * hairYBand);
          }
        }
      }

      detailKeep[i] = Math.min(0.86, keep);
      faceProtect[i] = Math.min(1.0, Math.max(faceW, handsW * 0.78));
      // 面庞与手指光滑不叠猪鬃条纹，服饰与长发充分呈现流向刷痕
      bristleMask[i] = clamp(1.0 - Math.max(faceW * 1.15, handsW * 0.95), 0, 1);
    }
  }
  return { detailKeep, faceProtect, bristleMask };
}

function main() {
  const t0 = Date.now();
  const rootDir = process.cwd();
  const ocInPath = path.join(rootDir, 'public/assets/stage1/oc-placeholder.png');
  const cushionInPath = path.join(rootDir, 'public/assets/stage1/prop-cushion-soft.png');
  const ocOutPath = path.join(rootDir, 'public/assets/schemes/oc_scheme_atelier_gouache.png');
  const cushionOutPath = path.join(rootDir, 'public/assets/schemes/cushion_atelier_gouache.png');

  // 1. 4 号角色重塑
  const ocPng = PNG.sync.read(fs.readFileSync(ocInPath));
  const ocBounds = computeOpaqueBounds(ocPng, 4, 22);
  const ocBuf = extractCropBuffers(ocPng, ocBounds);
  const { detailKeep, faceProtect, bristleMask } = buildOcDetailAndBristleMasks(ocBounds, ocBuf);

  bleedColorsIntoTransparent(ocBuf, 10);
  meltChromaticLineart(ocBuf, detailKeep, { internalMelt: 0.56, outerEdgeMelt: 0.48 });

  const flow1 = computeStructureTensorFlow(ocBuf, 3.0);
  applyAnisotropicKuwaharaPass(ocBuf, flow1, detailKeep, { baseRadius: 5.5, minRadius: 1.6 });

  const flow2 = computeStructureTensorFlow(ocBuf, 2.8);
  applyAnisotropicKuwaharaPass(ocBuf, flow2, detailKeep, { baseRadius: 3.6, minRadius: 1.3 });

  applyFlowAlignedBristleLic(ocBuf, flow2, bristleMask, 0.036);
  applyMateSunlightVolume(ocBuf, ocBounds, faceProtect);
  writeCropBackAndSave(ocPng, ocBuf, ocBounds, ocOutPath);

  // 2. 独立亚麻软枕同步重塑
  const cushionPng = PNG.sync.read(fs.readFileSync(cushionInPath));
  const cushionBounds = computeOpaqueBounds(cushionPng, 4, 22);
  const cushionBuf = extractCropBuffers(cushionPng, cushionBounds);

  bleedColorsIntoTransparent(cushionBuf, 10);
  meltChromaticLineart(cushionBuf, null, { internalMelt: 0.52, outerEdgeMelt: 0.58 });

  const cFlow1 = computeStructureTensorFlow(cushionBuf, 3.2);
  applyAnisotropicKuwaharaPass(cushionBuf, cFlow1, null, { baseRadius: 5.2, minRadius: 4.0 });

  const cFlow2 = computeStructureTensorFlow(cushionBuf, 2.8);
  applyAnisotropicKuwaharaPass(cushionBuf, cFlow2, null, { baseRadius: 3.5, minRadius: 3.0 });

  applyFlowAlignedBristleLic(cushionBuf, cFlow2, null, 0.028);
  applyCushionGouacheSculpt(cushionBuf, cushionBounds);
  writeCropBackAndSave(cushionPng, cushionBuf, cushionBounds, cushionOutPath);

  console.log(`Completed OC #4 + Cushion Mate gouache enhancement in ${Date.now() - t0} ms.`);
}

main();
