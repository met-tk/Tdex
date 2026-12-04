import * as THREE from 'three';
import { resolvePublicUrl } from '../config/publicUrl.js';

const HIT_GRID_SIZE = 64;

/**
 * 安全异步加载图片：加载失败返回 null 而不抛出阻断异常，支持多方案平滑回退
 */
export function loadImageSafe(url) {
  return new Promise((resolve) => {
    if (!url) {
      resolve(null);
      return;
    }
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = resolvePublicUrl(url);
  });
}

function makeCanvas(width, height) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  return { canvas, ctx };
}

export function finalizeTexture(canvas, maxAniso = 8, isColor = true, repeat = false) {
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = isColor ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.anisotropy = Math.min(maxAniso, 16);
  tex.generateMipmaps = true;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  if (repeat) {
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
  }
  tex.needsUpdate = true;
  return tex;
}

/**
 * 裁剪透明外缘留白（保留约 3.5% 安全软边避免切伤毛边或蕾丝），
 * 同时生成 64x64 Alpha 命中栅格供异形静物实现透明区穿透射线拾取
 */
export function trimAlphaSourceToAsset(imgOrCanvas, maxAniso = 8, padRatio = 0.035) {
  const srcW = imgOrCanvas.width;
  const srcH = imgOrCanvas.height;
  const { canvas: probeCanvas, ctx: probeCtx } = makeCanvas(srcW, srcH);
  probeCtx.drawImage(imgOrCanvas, 0, 0, srcW, srcH);
  const data = probeCtx.getImageData(0, 0, srcW, srcH).data;

  let minX = srcW;
  let minY = srcH;
  let maxX = -1;
  let maxY = -1;

  for (let y = 0; y < srcH; y++) {
    const row = y * srcW * 4;
    for (let x = 0; x < srcW; x++) {
      if (data[row + x * 4 + 3] >= 18) {
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
  }

  if (maxX < minX || maxY < minY) {
    return {
      canvas: probeCanvas,
      texture: finalizeTexture(probeCanvas, maxAniso, true),
      aspect: srcW / Math.max(1, srcH),
      cropWidth: srcW,
      cropHeight: srcH,
      alphaGrid: null,
    };
  }

  const rawW = maxX - minX + 1;
  const rawH = maxY - minY + 1;
  const pad = Math.max(6, Math.round(Math.max(rawW, rawH) * padRatio));

  const cropX = Math.max(0, minX - pad);
  const cropY = Math.max(0, minY - pad);
  const cropRight = Math.min(srcW, maxX + 1 + pad);
  const cropBottom = Math.min(srcH, maxY + 1 + pad);
  const cropW = cropRight - cropX;
  const cropH = cropBottom - cropY;

  const { canvas: outCanvas, ctx: outCtx } = makeCanvas(cropW, cropH);
  outCtx.clearRect(0, 0, cropW, cropH);
  outCtx.drawImage(probeCanvas, cropX, cropY, cropW, cropH, 0, 0, cropW, cropH);

  const alphaGrid = new Uint8Array(HIT_GRID_SIZE * HIT_GRID_SIZE);
  for (let gy = 0; gy < HIT_GRID_SIZE; gy++) {
    const sy0 = cropY + Math.floor((gy / HIT_GRID_SIZE) * cropH);
    const sy1 = Math.min(cropBottom - 1, cropY + Math.floor(((gy + 1) / HIT_GRID_SIZE) * cropH));
    const syMid = (sy0 + sy1) >> 1;
    for (let gx = 0; gx < HIT_GRID_SIZE; gx++) {
      const sx0 = cropX + Math.floor((gx / HIT_GRID_SIZE) * cropW);
      const sx1 = Math.min(cropRight - 1, cropX + Math.floor(((gx + 1) / HIT_GRID_SIZE) * cropW));
      const sxMid = (sx0 + sx1) >> 1;
      const aCenter = data[(syMid * srcW + sxMid) * 4 + 3];
      const aCorner = data[(sy0 * srcW + sx0) * 4 + 3];
      alphaGrid[gy * HIT_GRID_SIZE + gx] = Math.max(aCenter, aCorner);
    }
  }

  return {
    canvas: outCanvas,
    texture: finalizeTexture(outCanvas, maxAniso, true),
    aspect: cropW / Math.max(1, cropH),
    cropWidth: cropW,
    cropHeight: cropH,
    alphaGrid,
  };
}

export function sampleTrimmedAlpha(asset, u, v) {
  if (!asset?.alphaGrid) return 255;
  const gx = Math.min(HIT_GRID_SIZE - 1, Math.max(0, Math.floor(u * HIT_GRID_SIZE)));
  const gy = Math.min(HIT_GRID_SIZE - 1, Math.max(0, Math.floor((1 - v) * HIT_GRID_SIZE)));
  return asset.alphaGrid[gy * HIT_GRID_SIZE + gx];
}

/**
 * 基于非透明实像素轮廓生成 128x170 膨胀遮罩，用于物理碰撞避让与精密点击拾取
 */
export function buildOcAlphaMask(sourceCanvas) {
  const W = 128;
  const H = 170;
  const { ctx } = makeCanvas(W, H);
  ctx.clearRect(0, 0, W, H);
  ctx.drawImage(sourceCanvas, 0, 0, W, H);
  const img = ctx.getImageData(0, 0, W, H).data;
  const raw = new Uint8Array(W * H);
  for (let i = 0; i < W * H; i++) {
    raw[i] = img[i * 4 + 3] > 28 ? 1 : 0;
  }

  const dilated = new Uint8Array(W * H);
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      let hit = 0;
      for (let dy = -1; dy <= 1 && !hit; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          const nx = x + dx;
          const ny = y + dy;
          if (nx >= 0 && nx < W && ny >= 0 && ny < H && raw[ny * W + nx]) {
            hit = 1;
            break;
          }
        }
      }
      dilated[y * W + x] = hit;
    }
  }
  return { width: W, height: H, data: dilated };
}

/**
 * 动态读取立绘 Alpha 轮廓生成双层贴合接触闭塞阴影（Contact AO），消除浮空感
 */
export function buildSilhouetteContactShadow(sourceCanvas, maxAniso = 8) {
  const W = 384;
  const H = 512;
  const { canvas: silCanvas, ctx: sCtx } = makeCanvas(W, H);
  sCtx.clearRect(0, 0, W, H);
  sCtx.drawImage(sourceCanvas, 0, 0, W, H);
  sCtx.globalCompositeOperation = 'source-in';
  sCtx.fillStyle = '#1c0f08';
  sCtx.fillRect(0, 0, W, H);

  const { canvas, ctx } = makeCanvas(W, H);
  ctx.clearRect(0, 0, W, H);

  ctx.save();
  ctx.filter = 'blur(16px)';
  ctx.globalAlpha = 0.54;
  ctx.drawImage(silCanvas, 6, 8);
  ctx.restore();

  ctx.save();
  ctx.filter = 'blur(4px)';
  ctx.globalAlpha = 0.68;
  ctx.drawImage(silCanvas, 3, 4);
  ctx.restore();

  return finalizeTexture(canvas, maxAniso, true);
}

/**
 * 基于轮廓两遍 Chamfer 距离变换 + 画面微凹凸，自动生成切线空间浮雕法线贴图与 64x64 高度场
 */
export function buildReliefMapsFromCanvas(sourceCanvas, maxAniso = 8, options = {}) {
  const {
    resolution = 224,
    bevelRadius = 16,
    bevelStrength = 1.55,
    detailStrength = 0.78,
    domePower = 0.62,
  } = options;

  const srcW = Math.max(1, sourceCanvas.width);
  const srcH = Math.max(1, sourceCanvas.height);
  const scale = resolution / Math.max(srcW, srcH);
  const w = Math.max(24, Math.round(srcW * scale));
  const h = Math.max(24, Math.round(srcH * scale));

  const { ctx } = makeCanvas(w, h);
  ctx.clearRect(0, 0, w, h);
  ctx.drawImage(sourceCanvas, 0, 0, w, h);
  const data = ctx.getImageData(0, 0, w, h).data;

  const len = w * h;
  const dist = new Float32Array(len);
  const lum = new Float32Array(len);
  const opaque = new Uint8Array(len);
  const INF = 1e6;

  for (let i = 0; i < len; i++) {
    const a = data[i * 4 + 3];
    if (a >= 28) {
      opaque[i] = 1;
      dist[i] = INF;
      lum[i] = (0.299 * data[i * 4] + 0.587 * data[i * 4 + 1] + 0.114 * data[i * 4 + 2]) / 255;
    } else {
      opaque[i] = 0;
      dist[i] = 0;
      lum[i] = 0;
    }
  }

  // 画布边界外侧也视为 0 距离背景
  for (let x = 0; x < w; x++) {
    dist[x] = Math.min(dist[x], opaque[x] ? 1 : 0);
    dist[(h - 1) * w + x] = Math.min(dist[(h - 1) * w + x], opaque[(h - 1) * w + x] ? 1 : 0);
  }
  for (let y = 0; y < h; y++) {
    dist[y * w] = Math.min(dist[y * w], opaque[y * w] ? 1 : 0);
    dist[y * w + (w - 1)] = Math.min(dist[y * w + (w - 1)], opaque[y * w + (w - 1)] ? 1 : 0);
  }

  // 两遍 Chamfer (3x3) 距离变换
  const dDiag = 1.41421356;
  for (let y = 1; y < h; y++) {
    for (let x = 1; x < w - 1; x++) {
      const i = y * w + x;
      if (!opaque[i]) continue;
      let d = dist[i];
      d = Math.min(d, dist[i - 1] + 1);
      d = Math.min(d, dist[i - w] + 1);
      d = Math.min(d, dist[i - w - 1] + dDiag);
      d = Math.min(d, dist[i - w + 1] + dDiag);
      dist[i] = d;
    }
  }
  for (let y = h - 2; y >= 0; y--) {
    for (let x = w - 2; x >= 1; x--) {
      const i = y * w + x;
      if (!opaque[i]) continue;
      let d = dist[i];
      d = Math.min(d, dist[i + 1] + 1);
      d = Math.min(d, dist[i + w] + 1);
      d = Math.min(d, dist[i + w - 1] + dDiag);
      d = Math.min(d, dist[i + w + 1] + dDiag);
      dist[i] = d;
    }
  }

  // 为透明像素渗透邻近亮度以防求导出现边缘黑沟
  const safeLum = new Float32Array(lum);
  for (let y = 1; y < h - 1; y++) {
    for (let x = 1; x < w - 1; x++) {
      const i = y * w + x;
      if (opaque[i]) continue;
      let acc = 0;
      let cnt = 0;
      for (let dy = -2; dy <= 2; dy++) {
        for (let dx = -2; dx <= 2; dx++) {
          const sy = Math.max(0, Math.min(h - 1, y + dy));
          const sx = Math.max(0, Math.min(w - 1, x + dx));
          const ni = sy * w + sx;
          if (opaque[ni]) {
            acc += lum[ni];
            cnt++;
          }
        }
      }
      if (cnt > 0) safeLum[i] = acc / cnt;
    }
  }

  // 合成归一化高度场并执行 3x3 平滑
  const rawH = new Float32Array(len);
  const rawBevel = new Float32Array(len);
  for (let i = 0; i < len; i++) {
    if (!opaque[i]) continue;
    const t = Math.max(0, Math.min(1, dist[i] / bevelRadius));
    const bevel = Math.pow(t, domePower);
    rawBevel[i] = bevel;
    rawH[i] = Math.max(0, Math.min(1, bevel * 0.78 + bevel * safeLum[i] * 0.22));
  }

  const smoothH = new Float32Array(len);
  const smoothLum = new Float32Array(len);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      let sh = 0;
      let sl = 0;
      let sw = 0;
      for (let dy = -1; dy <= 1; dy++) {
        const sy = Math.max(0, Math.min(h - 1, y + dy));
        for (let dx = -1; dx <= 1; dx++) {
          const sx = Math.max(0, Math.min(w - 1, x + dx));
          const kw = (dx === 0 ? 2 : 1) * (dy === 0 ? 2 : 1);
          const ni = sy * w + sx;
          sh += rawH[ni] * kw;
          sl += safeLum[ni] * kw;
          sw += kw;
        }
      }
      const idx = y * w + x;
      smoothH[idx] = sh / sw;
      smoothLum[idx] = sl / sw;
    }
  }

  // 生成切线空间 Normal Map（匹配 CanvasTexture flipY=true + PlaneGeometry.rotateX(-PI/2)）
  const { canvas: normalCanvas, ctx: nCtx } = makeCanvas(w, h);
  const nImg = nCtx.createImageData(w, h);
  const nd = nImg.data;

  for (let y = 0; y < h; y++) {
    const ym = Math.max(0, y - 1);
    const yp = Math.min(h - 1, y + 1);
    for (let x = 0; x < w; x++) {
      const xm = Math.max(0, x - 1);
      const xp = Math.min(w - 1, x + 1);
      const i = y * w + x;
      const outI = i * 4;

      if (!opaque[i]) {
        nd[outI] = 128;
        nd[outI + 1] = 128;
        nd[outI + 2] = 255;
        nd[outI + 3] = 255;
        continue;
      }

      const dhdx = (smoothH[y * w + xp] - smoothH[y * w + xm]) * 0.5;
      const dhdy = (smoothH[yp * w + x] - smoothH[ym * w + x]) * 0.5;
      const dldx = (smoothLum[y * w + xp] - smoothLum[y * w + xm]) * 0.5;
      const dldy = (smoothLum[yp * w + x] - smoothLum[ym * w + x]) * 0.5;
      const bv = rawBevel[i];

      let nx = -(dhdx * bevelStrength + dldx * detailStrength * bv);
      let ny = dhdy * bevelStrength + dldy * detailStrength * bv;
      let nz = 1.0;
      const inv = 1.0 / Math.max(1e-5, Math.hypot(nx, ny, nz));
      nx *= inv;
      ny *= inv;
      nz *= inv;

      nd[outI] = Math.max(0, Math.min(255, Math.round((nx * 0.5 + 0.5) * 255)));
      nd[outI + 1] = Math.max(0, Math.min(255, Math.round((ny * 0.5 + 0.5) * 255)));
      nd[outI + 2] = Math.max(0, Math.min(255, Math.round((nz * 0.5 + 0.5) * 255)));
      nd[outI + 3] = 255;
    }
  }
  nCtx.putImageData(nImg, 0, 0);

  // 下采样 64x64 高度场网格用于几何顶点拱起
  const gridSize = 64;
  const heightGrid = new Float32Array(gridSize * gridSize);
  for (let gy = 0; gy < gridSize; gy++) {
    const fy = (gy / (gridSize - 1)) * (h - 1);
    const y0 = Math.floor(fy);
    const y1 = Math.min(h - 1, y0 + 1);
    const ty = fy - y0;
    for (let gx = 0; gx < gridSize; gx++) {
      const fx = (gx / (gridSize - 1)) * (w - 1);
      const x0 = Math.floor(fx);
      const x1 = Math.min(w - 1, x0 + 1);
      const tx = fx - x0;
      const v00 = smoothH[y0 * w + x0];
      const v10 = smoothH[y0 * w + x1];
      const v01 = smoothH[y1 * w + x0];
      const v11 = smoothH[y1 * w + x1];
      heightGrid[gy * gridSize + gx] =
        (v00 * (1 - tx) + v10 * tx) * (1 - ty) + (v01 * (1 - tx) + v11 * tx) * ty;
    }
  }

  return {
    normalMap: finalizeTexture(normalCanvas, maxAniso, false),
    heightGrid,
    gridSize,
  };
}

export function sampleReliefHeight(reliefData, u, v) {
  if (!reliefData?.heightGrid) return 0;
  const g = reliefData.gridSize || 64;
  const gx = Math.min(g - 1, Math.max(0, Math.round(u * (g - 1))));
  const gy = Math.min(g - 1, Math.max(0, Math.round((1 - v) * (g - 1))));
  return reliefData.heightGrid[gy * g + gx];
}

/**
 * 构建双层居中轮廓阴影（底层窄紧贴 Contact AO + 可随太阳方位偏移拉伸的柔和 Cast Shadow）
 */
export function buildDualContactShadows(sourceCanvas, maxAniso = 8) {
  const W = 384;
  const H = 512;
  const marginRatio = 0.08;
  const innerX = Math.round(W * marginRatio);
  const innerY = Math.round(H * marginRatio);
  const innerW = W - innerX * 2;
  const innerH = H - innerY * 2;

  const { canvas: silCanvas, ctx: sCtx } = makeCanvas(W, H);
  sCtx.clearRect(0, 0, W, H);
  sCtx.drawImage(sourceCanvas, innerX, innerY, innerW, innerH);
  sCtx.globalCompositeOperation = 'source-in';
  sCtx.fillStyle = '#190e07';
  sCtx.fillRect(0, 0, W, H);

  const { canvas: aoCanvas, ctx: aoCtx } = makeCanvas(W, H);
  aoCtx.clearRect(0, 0, W, H);
  aoCtx.save();
  aoCtx.filter = 'blur(7px)';
  aoCtx.globalAlpha = 0.42;
  aoCtx.drawImage(silCanvas, 0, 0);
  aoCtx.restore();
  aoCtx.save();
  aoCtx.filter = 'blur(3px)';
  aoCtx.globalAlpha = 0.76;
  aoCtx.drawImage(silCanvas, 0, 0);
  aoCtx.restore();

  const { canvas: castCanvas, ctx: cCtx } = makeCanvas(W, H);
  cCtx.clearRect(0, 0, W, H);
  cCtx.save();
  cCtx.filter = 'blur(13px)';
  cCtx.globalAlpha = 0.62;
  cCtx.drawImage(silCanvas, 0, 0);
  cCtx.restore();
  cCtx.save();
  cCtx.filter = 'blur(6px)';
  cCtx.globalAlpha = 0.34;
  cCtx.drawImage(silCanvas, 0, 0);
  cCtx.restore();

  return {
    aoMap: finalizeTexture(aoCanvas, maxAniso, true),
    castShadowMap: finalizeTexture(castCanvas, maxAniso, true),
    shadowPlaneScale: 1 / (1 - marginRatio * 2),
  };
}
