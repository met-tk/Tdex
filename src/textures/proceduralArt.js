import * as THREE from 'three';
import { STAGE_ASSET_URLS } from '../config/theme.js';
import {
  CHARACTER_PRESETS,
  CHECKERBOARD_FLOOR_PALETTE,
  TIME_LIGHTING_PRESETS,
} from '../config/visualSchemes.js';
import {
  buildDualContactShadows,
  buildOcAlphaMask,
  buildReliefMapsFromCanvas,
  buildSilhouetteContactShadow,
  finalizeTexture,
  loadImageSafe,
  trimAlphaSourceToAsset,
} from './alphaTrimTexture.js';
import { BOOK_VARIANT_IDS } from '../entities/bookAnatomy.js';

function createRng(seed) {
  let a = seed >>> 0;
  return function rng() {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function hash01(seed) {
  let x = (seed ^ 0x9e3779b9) >>> 0;
  x = Math.imul(x ^ (x >>> 16), 0x85ebca6b) >>> 0;
  x = Math.imul(x ^ (x >>> 13), 0xc2b2ae35) >>> 0;
  return ((x ^ (x >>> 16)) >>> 0) / 4294967296;
}

function valueNoise2D(x, y, seed) {
  const xi = Math.floor(x);
  const yi = Math.floor(y);
  const xf = x - xi;
  const yf = y - yi;
  const u = xf * xf * (3 - 2 * xf);
  const v = yf * yf * (3 - 2 * yf);
  const n00 = hash01(Math.imul(xi, 374761393) + Math.imul(yi, 668265263) + seed);
  const n10 = hash01(Math.imul(xi + 1, 374761393) + Math.imul(yi, 668265263) + seed);
  const n01 = hash01(Math.imul(xi, 374761393) + Math.imul(yi + 1, 668265263) + seed);
  const n11 = hash01(Math.imul(xi + 1, 374761393) + Math.imul(yi + 1, 668265263) + seed);
  return n00 + (n10 - n00) * u + (n01 - n00 + (n00 - n10 - n01 + n11) * u) * v;
}

function fbm2D(x, y, seed) {
  return (
    valueNoise2D(x, y, seed) * 0.55 +
    valueNoise2D(x * 2.13, y * 2.13, seed + 101) * 0.28 +
    valueNoise2D(x * 4.37, y * 4.37, seed + 307) * 0.17
  );
}

function makeCanvas(width, height) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  return { canvas, ctx };
}

function hexToRgb(hex) {
  const clean = hex.replace('#', '');
  const num = parseInt(clean, 16);
  return [(num >> 16) & 255, (num >> 8) & 255, num & 255];
}

/**
 * 构建手绘石纹斜角棋盘格贴图与砖缝凹凸贴图（随视觉方案调色，无刺眼反光白）
 */
function buildSchemeCheckerboardFloor(floorCfg, maxAniso) {
  const S = 1024;
  const tiles = 4;
  const tileSize = S / tiles;
  const { canvas: colorCanvas, ctx } = makeCanvas(S, S);
  const { canvas: bumpCanvas, ctx: bCtx } = makeCanvas(S, S);
  const rng = createRng(8848);

  const [lr, lg, lb] = hexToRgb(floorCfg.checkerLight);
  const [dr, dg, db] = hexToRgb(floorCfg.checkerDark);

  bCtx.fillStyle = '#c8c8c8';
  bCtx.fillRect(0, 0, S, S);

  for (let row = 0; row < tiles; row++) {
    for (let col = 0; col < tiles; col++) {
      const isLight = (row + col) % 2 === 0;
      const x = col * tileSize;
      const y = row * tileSize;

      const grad = ctx.createLinearGradient(x, y, x + tileSize, y + tileSize);
      if (isLight) {
        grad.addColorStop(0, `rgb(${Math.min(255, lr + 8)},${Math.min(255, lg + 7)},${Math.min(255, lb + 5)})`);
        grad.addColorStop(0.55, `rgb(${lr},${lg},${lb})`);
        grad.addColorStop(1, `rgb(${Math.max(0, lr - 16)},${Math.max(0, lg - 16)},${Math.max(0, lb - 16)})`);
      } else {
        grad.addColorStop(0, `rgb(${Math.min(255, dr + 10)},${Math.min(255, dg + 9)},${Math.min(255, db + 9)})`);
        grad.addColorStop(0.55, `rgb(${dr},${dg},${db})`);
        grad.addColorStop(1, `rgb(${Math.max(0, dr - 8)},${Math.max(0, dg - 8)},${Math.max(0, db - 8)})`);
      }
      ctx.fillStyle = grad;
      ctx.fillRect(x, y, tileSize, tileSize);

      ctx.save();
      ctx.beginPath();
      ctx.rect(x, y, tileSize, tileSize);
      ctx.clip();

      // 手绘水粉石材块面肌理与微裂纹（呼应《插圖22.jpg》黑白石砖微裂痕质感）
      for (let m = 0; m < 8; m++) {
        const cx = x + rng() * tileSize;
        const cy = y + rng() * tileSize;
        const rad = 36 + rng() * 110;
        const rg = ctx.createRadialGradient(cx, cy, 4, cx, cy, rad);
        if (isLight) {
          rg.addColorStop(0, rng() > 0.5 ? 'rgba(255, 248, 232, 0.14)' : 'rgba(110, 88, 64, 0.12)');
        } else {
          rg.addColorStop(0, rng() > 0.5 ? 'rgba(84, 76, 72, 0.16)' : 'rgba(8, 7, 10, 0.28)');
        }
        rg.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = rg;
        ctx.fillRect(x, y, tileSize, tileSize);
      }

      for (let v = 0; v < 4; v++) {
        let vx = x + rng() * tileSize;
        let vy = y;
        ctx.strokeStyle = isLight ? 'rgba(104, 84, 62, 0.18)' : 'rgba(154, 140, 120, 0.11)';
        ctx.lineWidth = 0.7 + rng() * 1.2;
        ctx.beginPath();
        ctx.moveTo(vx, vy);
        for (let step = 1; step <= 6; step++) {
          vx += (rng() - 0.45) * 40;
          vy = y + (step / 6) * tileSize;
          ctx.lineTo(vx, vy);
        }
        ctx.stroke();
      }

      ctx.strokeStyle = isLight ? 'rgba(255, 245, 224, 0.24)' : 'rgba(116, 104, 96, 0.16)';
      ctx.lineWidth = 3.5;
      ctx.strokeRect(x + 2, y + 2, tileSize - 4, tileSize - 4);
      ctx.restore();

      bCtx.fillStyle = isLight ? '#d4d4d4' : '#c2c2c2';
      bCtx.fillRect(x + 4, y + 4, tileSize - 8, tileSize - 8);
      for (let n = 0; n < 140; n++) {
        bCtx.fillStyle = rng() > 0.5 ? 'rgba(255,255,255,0.08)' : 'rgba(0,0,0,0.08)';
        bCtx.fillRect(x + 4 + rng() * (tileSize - 8), y + 4 + rng() * (tileSize - 8), 6 + rng() * 14, 6 + rng() * 14);
      }
    }
  }

  for (let i = 0; i <= tiles; i++) {
    const pos = i * tileSize;
    ctx.strokeStyle = 'rgba(22, 16, 12, 0.85)';
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.moveTo(pos, 0);
    ctx.lineTo(pos, S);
    ctx.moveTo(0, pos);
    ctx.lineTo(S, pos);
    ctx.stroke();

    ctx.strokeStyle = floorCfg.checkerGrout;
    ctx.globalAlpha = 0.32;
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(pos + 2, 0);
    ctx.lineTo(pos + 2, S);
    ctx.moveTo(0, pos + 2);
    ctx.lineTo(S, pos + 2);
    ctx.stroke();
    ctx.globalAlpha = 1;

    bCtx.strokeStyle = '#383838';
    bCtx.lineWidth = 6;
    bCtx.beginPath();
    bCtx.moveTo(pos, 0);
    ctx.lineTo(pos, S);
    bCtx.moveTo(0, pos);
    ctx.lineTo(S, pos);
    bCtx.stroke();
  }

  const floorMap = finalizeTexture(colorCanvas, maxAniso, true, true);
  floorMap.repeat.set(28.5, 22.1);
  const floorBumpMap = finalizeTexture(bumpCanvas, maxAniso, false, true);
  floorBumpMap.repeat.set(28.5, 22.1);
  return { floorMap, floorBumpMap };
}

/**
 * 构建大图书馆级别的古典缎面胡桃木纹理与凹凸贴图（温润红棕胡桃木+山纹年轮）
 */
function buildAntiqueWalnutTextures(maxAniso) {
  const S = 1024;
  const { canvas: colorCanvas, ctx } = makeCanvas(S, S);
  const { canvas: bumpCanvas, ctx: bCtx } = makeCanvas(S, S);
  const rng = createRng(1892);

  // 温润古典胡桃木/红木底色（告别死黑盒感，保留缎面木质层次）
  const grad = ctx.createLinearGradient(0, 0, S, S * 0.85);
  grad.addColorStop(0, '#664732');
  grad.addColorStop(0.35, '#593d2b');
  grad.addColorStop(0.7, '#513726');
  grad.addColorStop(1, '#4e3524');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, S, S);

  bCtx.fillStyle = '#848484';
  bCtx.fillRect(0, 0, S, S);

  // 纵向直纹木质纤维（深褐色导管与暖调木质亮纹交替）
  for (let i = 0; i < 920; i++) {
    const x = rng() * S;
    const w = 1.0 + rng() * 4.2;
    const dark = rng() > 0.44;
    ctx.fillStyle = dark
      ? `rgba(40, 25, 17, ${(0.1 + rng() * 0.18).toFixed(3)})`
      : `rgba(125, 90, 64, ${(0.08 + rng() * 0.14).toFixed(3)})`;
    ctx.fillRect(x, 0, w, S);
    const bl = dark ? 94 : 162;
    bCtx.fillStyle = `rgba(${bl}, ${bl}, ${bl}, 0.25)`;
    bCtx.fillRect(x, 0, w, S);
  }

  // 古典家具常见山纹年轮（Cathedral grain arches）
  for (let arch = 0; arch < 9; arch++) {
    const cx = S * (0.08 + arch * 0.11 + (rng() - 0.5) * 0.04);
    const cy = S * (0.25 + rng() * 0.55);
    const rx = 28 + rng() * 46;
    const ry = 180 + rng() * 240;
    for (let ring = 0; ring < 7; ring++) {
      const rr = 0.22 + ring * 0.13;
      ctx.strokeStyle = ring % 2 === 0 ? 'rgba(40, 25, 17, 0.22)' : 'rgba(125, 90, 64, 0.14)';
      ctx.lineWidth = 1.2 + rng() * 1.4;
      ctx.beginPath();
      ctx.ellipse(cx, cy, rx * rr, ry * rr, (rng() - 0.5) * 0.08, 0, Math.PI * 2);
      ctx.stroke();

      const bVal = ring % 2 === 0 ? 102 : 154;
      bCtx.strokeStyle = `rgba(${bVal}, ${bVal}, ${bVal}, 0.34)`;
      bCtx.lineWidth = 1.4;
      bCtx.beginPath();
      bCtx.ellipse(cx, cy, rx * rr, ry * rr, 0, 0, Math.PI * 2);
      bCtx.stroke();
    }
  }

  // 细腻短木髓管丝与微光润饰
  for (let i = 0; i < 4600; i++) {
    const gx = rng() * S;
    const gy = rng() * S;
    const len = 14 + rng() * 54;
    const isHighlight = rng() > 0.56;
    ctx.strokeStyle = isHighlight ? 'rgba(125, 90, 64, 0.16)' : 'rgba(40, 25, 17, 0.24)';
    ctx.lineWidth = 0.7 + rng() * 1.2;
    ctx.beginPath();
    ctx.moveTo(gx, gy);
    ctx.quadraticCurveTo(gx + (rng() - 0.5) * 5, gy + len * 0.5, gx + (rng() - 0.5) * 3, gy + len);
    ctx.stroke();

    const bl = isHighlight ? 152 : 104;
    bCtx.strokeStyle = `rgba(${bl}, ${bl}, ${bl}, 0.22)`;
    bCtx.lineWidth = 0.9;
    bCtx.beginPath();
    bCtx.moveTo(gx, gy);
    bCtx.lineTo(gx + (rng() - 0.5) * 2, gy + len);
    bCtx.stroke();
  }

  // 法式抛光虫胶缎面渐变晕彩（提升立体反光层次）
  const satin = ctx.createRadialGradient(S * 0.45, S * 0.35, S * 0.08, S * 0.5, S * 0.5, S * 0.68);
  satin.addColorStop(0, 'rgba(138, 100, 72, 0.14)');
  satin.addColorStop(1, 'rgba(32, 20, 14, 0.16)');
  ctx.fillStyle = satin;
  ctx.fillRect(0, 0, S, S);

  const walnutWoodMap = finalizeTexture(colorCanvas, maxAniso, true, true);
  walnutWoodMap.repeat.set(1.6, 2.4);
  const walnutWoodBumpMap = finalizeTexture(bumpCanvas, maxAniso, false, true);
  walnutWoodBumpMap.repeat.set(1.6, 2.4);
  return { walnutWoodMap, walnutWoodBumpMap };
}

function buildPaperBumpTexture(maxAniso) {
  const S = 512;
  const { canvas, ctx } = makeCanvas(S, S);
  const rng = createRng(993);
  ctx.fillStyle = '#828282';
  ctx.fillRect(0, 0, S, S);
  for (let i = 0; i < 4200; i++) {
    const lum = rng() > 0.5 ? 168 + Math.floor(rng() * 45) : 95 + Math.floor(rng() * 35);
    ctx.fillStyle = `rgba(${lum},${lum},${lum},0.26)`;
    ctx.fillRect(rng() * S, rng() * S, 1 + rng() * 3, 1 + rng() * 3);
  }
  return finalizeTexture(canvas, maxAniso, false);
}

function buildLeatherBumpTexture(maxAniso) {
  const W = 512;
  const H = 680;
  const { canvas, ctx } = makeCanvas(W, H);
  const rng = createRng(404);
  ctx.fillStyle = '#7c7c7c';
  ctx.fillRect(0, 0, W, H);
  for (let i = 0; i < 4800; i++) {
    const lum = rng() > 0.5 ? 156 : 88;
    ctx.fillStyle = `rgba(${lum},${lum},${lum},0.3)`;
    ctx.beginPath();
    ctx.arc(rng() * W, rng() * H, 1 + rng() * 1.4, 0, Math.PI * 2);
    ctx.fill();
  }
  // 极克制单线压凹边框（彻底去浮夸亮金大花纹）
  ctx.strokeStyle = '#bcbcbc';
  ctx.lineWidth = 2.5;
  ctx.strokeRect(48, 34, W - 76, H - 68);
  return finalizeTexture(canvas, maxAniso, false);
}

/**
 * 构建近景精装古籍封面叠加用的可平铺摩洛哥细粒皮革肌理图
 */
function buildLeatherGrainDataUrl() {
  const S = 256;
  const { canvas, ctx } = makeCanvas(S, S);
  const img = ctx.createImageData(S, S);
  const d = img.data;
  for (let y = 0; y < S; y++) {
    for (let x = 0; x < S; x++) {
      const n1 = fbm2D(x * 0.14, y * 0.14, 701);
      const n2 = fbm2D(x * 0.36, y * 0.36, 919);
      const pebble = n1 * 0.62 + n2 * 0.38;
      const p = (y * S + x) * 4;
      const isHighlight = pebble > 0.52;
      d[p] = isHighlight ? 255 : 18;
      d[p + 1] = isHighlight ? 240 : 12;
      d[p + 2] = isHighlight ? 212 : 8;
      d[p + 3] = Math.min(72, Math.round(Math.abs(pebble - 0.5) * 145));
    }
  }
  ctx.putImageData(img, 0, 0);
  return canvas.toDataURL('image/webp', 0.86);
}

/**
 * 从异形裁切后的《个人网站》手绘散页提取中景棉纸纤维色，将中心远景假字迹柔化为极淡底纹，
 * 完整保留外圈不规则手撕毛边与四角信物（丝带、干叶试色、黄铜曲别针、火漆印等），供子页面真纸使用。
 */
function buildStationeryDataUrlFromTrimmed(srcCanvas, seed = 101) {
  const W = srcCanvas.width;
  const H = srcCanvas.height;
  const { canvas: dest, ctx } = makeCanvas(W, H);
  const { canvas: srcSample, ctx: sCtx } = makeCanvas(W, H);
  sCtx.drawImage(srcCanvas, 0, 0);
  const imgData = sCtx.getImageData(0, 0, W, H);
  const pixels = imgData.data;

  // 采样中腹区域的暖棉纸原色（避开中心深色墨迹和四角信物），取明亮分位平均值
  const candidates = [];
  for (let y = Math.floor(H * 0.18); y < Math.floor(H * 0.82); y += 5) {
    for (let x = Math.floor(W * 0.18); x < Math.floor(W * 0.82); x += 5) {
      const p = (y * W + x) * 4;
      const a = pixels[p + 3];
      if (a < 228) continue;
      const r = pixels[p];
      const g = pixels[p + 1];
      const b = pixels[p + 2];
      const lum = r * 0.299 + g * 0.587 + b * 0.114;
      if (lum > 148 && r >= b - 10) {
        candidates.push([r, g, b, lum]);
      }
    }
  }

  let baseR = 236;
  let baseG = 221;
  let baseB = 194;
  let baseLum = 222;
  if (candidates.length > 12) {
    candidates.sort((a, b) => a[3] - b[3]);
    const slice = candidates.slice(Math.floor(candidates.length * 0.44), Math.floor(candidates.length * 0.86));
    let sr = 0;
    let sg = 0;
    let sb = 0;
    for (const c of slice) {
      sr += c[0];
      sg += c[1];
      sb += c[2];
    }
    baseR = Math.round(sr / slice.length);
    baseG = Math.round(sg / slice.length);
    baseB = Math.round(sb / slice.length);
    baseLum = baseR * 0.299 + baseG * 0.587 + baseB * 0.114;
  }

  const smoothstep = (e0, e1, x) => {
    const t = Math.max(0, Math.min(1, (x - e0) / Math.max(1e-5, e1 - e0)));
    return t * t * (3 - 2 * t);
  };

  // 在安全腹地内选择性柔和淡化中性深色假字迹（约保留 8% 古旧底纹），同时 100% 保护手撕毛边与彩色/页角信物
  const out = new Uint8ClampedArray(pixels);
  for (let y = 0; y < H; y++) {
    const v = y / Math.max(1, H - 1);
    const vy = Math.min(smoothstep(0.055, 0.14, v), smoothstep(0.055, 0.14, 1 - v));
    if (vy <= 0.001) continue;
    for (let x = 0; x < W; x++) {
      const u = x / Math.max(1, W - 1);
      const vx = Math.min(smoothstep(0.06, 0.15, u), smoothstep(0.06, 0.15, 1 - u));
      let mask = vx * vy;
      if (mask <= 0.001) continue;

      // 四角信物连续圆滑保护（左上回形针、右上丝带、右下火漆与植物叶），杜绝硬切接缝
      const dTL = Math.hypot(u, v);
      const dTR = Math.hypot(1 - u, v);
      const dBR = Math.hypot(1 - u, 1 - v);
      const cornerKeep = Math.min(
        smoothstep(0.16, 0.34, dTL),
        smoothstep(0.18, 0.36, dTR),
        smoothstep(0.18, 0.36, dBR),
      );
      mask *= 0.14 + 0.86 * cornerKeep;

      const p = (y * W + x) * 4;
      const a = pixels[p + 3];
      if (a < 180) continue;

      const r = pixels[p];
      const g = pixels[p + 1];
      const b = pixels[p + 2];
      // 以棉纸基色作归一化色偏比对：灰褐墨线与纸同色系(hueDeviation极小)被柔和洗淡，而丝带/水彩/红蜡/黄铜高色偏原样保留
      const relR = r / Math.max(1, baseR);
      const relG = g / Math.max(1, baseG);
      const relB = b / Math.max(1, baseB);
      const hueDeviation = Math.max(relR, relG, relB) - Math.min(relR, relG, relB);
      const inkWeight = 0.94 - 0.84 * smoothstep(0.11, 0.24, hueDeviation);
      const lum = r * 0.299 + g * 0.587 + b * 0.114;
      const tonePull = 0.78 + 0.16 * smoothstep(baseLum - 3, baseLum - 26, lum);
      const blend = Math.min(0.94, mask * inkWeight * tonePull);

      out[p] = Math.round(r * (1 - blend) + baseR * blend);
      out[p + 1] = Math.round(g * (1 - blend) + baseG * blend);
      out[p + 2] = Math.round(b * (1 - blend) + baseB * blend);
    }
  }

  const outData = new ImageData(out, W, H);
  ctx.putImageData(outData, 0, 0);

  // 点缀细微棉纸纤维纹理增强近景纸感
  const rng = createRng(seed);
  ctx.save();
  for (let i = 0; i < 650; i++) {
    const fx = W * (0.12 + rng() * 0.76);
    const fy = H * (0.12 + rng() * 0.76);
    ctx.fillStyle =
      rng() > 0.5
        ? `rgba(${Math.min(255, baseR + 18)}, ${Math.min(255, baseG + 16)}, ${Math.min(255, baseB + 12)}, 0.14)`
        : `rgba(${Math.max(0, baseR - 24)}, ${Math.max(0, baseG - 26)}, ${Math.max(0, baseB - 26)}, 0.1)`;
    ctx.fillRect(fx, fy, 1 + rng() * 2.5, 1 + rng() * 2);
  }
  ctx.restore();

  // 严格按原图的透明通道裁剪，100% 保留手撕毛边轮廓
  ctx.globalCompositeOperation = 'destination-in';
  ctx.drawImage(srcCanvas, 0, 0);
  ctx.globalCompositeOperation = 'source-over';

  return dest.toDataURL('image/webp', 0.9);
}

function paintUtilitySwatches(ctx) {
  // 1. 档案馆羊皮标签色块 (u: 0.004..0.036, v: 0.58..0.96 -> canvas x: 1..15, y: 16..218)
  const labelGrad = ctx.createLinearGradient(1, 16, 15, 218);
  labelGrad.addColorStop(0, '#eee5d2');
  labelGrad.addColorStop(0.5, '#e5d8bd');
  labelGrad.addColorStop(1, '#d7c6a5');
  ctx.fillStyle = labelGrad;
  ctx.fillRect(1, 16, 14, 202);
  ctx.strokeStyle = '#8b3b32';
  ctx.lineWidth = 1.4;
  ctx.strokeRect(2.5, 22, 11, 190);
  ctx.fillStyle = 'rgba(72, 48, 36, 0.58)';
  ctx.fillRect(5, 68, 6, 10);
  ctx.fillRect(5, 118, 6, 22);

  // 2. 古典磨砂古铜角饰与浮雕金属色块 (u: 0.004..0.036, v: 0.04..0.42 -> canvas x: 1..15, y: 292..494)
  const brassGrad = ctx.createLinearGradient(1, 292, 15, 494);
  brassGrad.addColorStop(0, '#8f7242');
  brassGrad.addColorStop(0.45, '#be9f64');
  brassGrad.addColorStop(1, '#6f562e');
  ctx.fillStyle = brassGrad;
  ctx.fillRect(1, 292, 14, 202);
  ctx.strokeStyle = 'rgba(46, 32, 16, 0.48)';
  ctx.lineWidth = 1;
  ctx.strokeRect(2, 294, 12, 198);
}

function paintBookCoverVariantOverlay(baseCanvas, spec, variantId) {
  const W = baseCanvas.width;
  const H = baseCanvas.height;
  const { canvas, ctx } = makeCanvas(W, H);
  ctx.drawImage(baseCanvas, 0, 0);

  if (variantId === 'quarter_bound') {
    const splitX = 120;
    const clothGrad = ctx.createLinearGradient(splitX, 0, W, H);
    clothGrad.addColorStop(0, 'rgba(218, 208, 186, 0.84)');
    clothGrad.addColorStop(0.55, 'rgba(208, 196, 172, 0.82)');
    clothGrad.addColorStop(1, 'rgba(192, 178, 152, 0.86)');
    ctx.fillStyle = clothGrad;
    ctx.fillRect(splitX, 0, W - splitX, H);

    // 亚麻布细经纬纹理
    ctx.strokeStyle = 'rgba(130, 116, 94, 0.14)';
    ctx.lineWidth = 1;
    for (let x = splitX + 6; x < W; x += 7) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, H);
      ctx.stroke();
    }

    // 皮革包角三角形（上下外角保留与书脊一致的皮质深色与金压边）
    const cornerSize = 60;
    const darkCss = `rgb(${spec.dark[0]}, ${spec.dark[1]}, ${spec.dark[2]})`;
    ctx.fillStyle = darkCss;
    ctx.beginPath();
    ctx.moveTo(W - cornerSize, 0);
    ctx.lineTo(W, 0);
    ctx.lineTo(W, cornerSize);
    ctx.closePath();
    ctx.fill();

    ctx.beginPath();
    ctx.moveTo(W - cornerSize, H);
    ctx.lineTo(W, H);
    ctx.lineTo(W, H - cornerSize);
    ctx.closePath();
    ctx.fill();

    ctx.strokeStyle = spec.rule;
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.moveTo(splitX, 0);
    ctx.lineTo(splitX, H);
    ctx.moveTo(W - cornerSize, 0);
    ctx.lineTo(W, cornerSize);
    ctx.moveTo(W - cornerSize, H);
    ctx.lineTo(W, H - cornerSize);
    ctx.stroke();
  } else if (variantId === 'slim_chapbook') {
    ctx.fillStyle = 'rgba(244, 236, 222, 0.22)';
    ctx.fillRect(16, 0, W - 16, H);

    ctx.strokeStyle = spec.rule;
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(46, 72);
    ctx.lineTo(W - 32, 72);
    ctx.moveTo(46, 80);
    ctx.lineTo(W - 32, 80);
    ctx.moveTo(46, H - 80);
    ctx.lineTo(W - 32, H - 80);
    ctx.moveTo(46, H - 72);
    ctx.lineTo(W - 32, H - 72);
    ctx.stroke();

    // 偏置小签框与手工脊线缝钉
    ctx.strokeRect(166, 152, 126, 76);
    ctx.fillStyle = 'rgba(236, 226, 206, 0.65)';
    for (const sy of [120, 210, 302, 392]) {
      ctx.fillRect(34, sy, 4, 16);
    }
  } else if (variantId === 'grimoire_medallion') {
    ctx.strokeStyle = spec.rule;
    ctx.lineWidth = 2.0;
    ctx.strokeRect(48, 28, W - 76, H - 56);
    ctx.lineWidth = 1.2;
    ctx.strokeRect(62, 42, W - 104, H - 84);

    // 法阵星芒与同心圆（正封面中心）
    const cx = Math.round(W * 0.56);
    const cy = Math.round(H * 0.5);
    ctx.fillStyle = 'rgba(18, 12, 10, 0.18)';
    ctx.beginPath();
    ctx.arc(cx, cy, 78, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = spec.rule;
    for (const r of [76, 66, 46, 24]) {
      ctx.lineWidth = r === 76 ? 2.1 : 1.2;
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      ctx.stroke();
    }

    // 八芒星交错方阵
    for (const baseAng of [0, Math.PI * 0.25]) {
      ctx.beginPath();
      for (let i = 0; i <= 4; i++) {
        const a = baseAng + (i * Math.PI) / 2;
        const px = cx + Math.cos(a) * 63;
        const py = cy + Math.sin(a) * 63;
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.stroke();
    }
  } else if (variantId === 'archival_label') {
    ctx.strokeStyle = spec.rule;
    ctx.lineWidth = 1.8;
    ctx.strokeRect(48, 28, W - 76, H - 56);
    ctx.lineWidth = 1.1;
    ctx.strokeRect(58, 38, W - 96, H - 76);

    // 封面偏上档案馆索引标牌暗框
    ctx.fillStyle = 'rgba(234, 224, 202, 0.16)';
    ctx.fillRect(142, 84, 152, 54);
    ctx.strokeRect(142, 84, 152, 54);

    // 书脊区域横筋装饰线
    for (const yBar of [56, 198, 344, 452]) {
      ctx.beginPath();
      ctx.moveTo(18, yBar);
      ctx.lineTo(44, yBar);
      ctx.stroke();
    }
  } else {
    // classic_ribbed
    ctx.strokeStyle = spec.rule;
    ctx.lineWidth = 1.6;
    ctx.strokeRect(48, 28, W - 76, H - 56);
  }

  // 书脊暗带从 u=0.045 (x=17) 开始绘制，绝不覆盖最左侧专用色块条
  const spineStrength = variantId === 'slim_chapbook' ? 0.24 : 0.42;
  const spineGrad = ctx.createLinearGradient(16, 0, 52, 0);
  spineGrad.addColorStop(0, `rgba(0,0,0,${spineStrength})`);
  spineGrad.addColorStop(0.65, 'rgba(255,235,200,0.06)');
  spineGrad.addColorStop(1, 'rgba(0,0,0,0.2)');
  ctx.fillStyle = spineGrad;
  ctx.fillRect(16, 0, 36, H);

  paintUtilitySwatches(ctx);
  return canvas;
}

/**
 * 哑光水粉/亚麻绒面古籍封面生成器（随当前方案与 5 种装帧变体实时统合染色）
 */
function buildSchemeBookCovers(bookPalettes, maxAniso = 8) {
  const covers = {};
  const entries = Object.entries(bookPalettes);

  for (let idx = 0; idx < entries.length; idx++) {
    const [key, spec] = entries[idx];
    const W = 384;
    const H = 512;
    const { canvas, ctx } = makeCanvas(W, H);
    const { canvas: roughCanvas, ctx: rCtx } = makeCanvas(W, H);
    const seed = 17 + idx * 41;

    const img = ctx.createImageData(W, H);
    const data = img.data;
    const rImg = rCtx.createImageData(W, H);
    const rd = rImg.data;

    for (let y = 0; y < H; y++) {
      const v = y / (H - 1);
      const ny = v - 0.5;
      for (let x = 0; x < W; x++) {
        const u = x / (W - 1);
        const nx = u - 0.5;

        const wash = fbm2D(u * 6.2, v * 8.0, seed);
        const fine = fbm2D(u * 22.0, v * 28.0, seed + 409);
        const weave = Math.sin(x * 1.55) * 1.4 + Math.cos(y * 1.75) * 1.4 + (fine - 0.5) * 13;

        const edgeDistX = Math.min(u, 1 - u);
        const edgeDistY = Math.min(v, 1 - v);
        const minEdge = Math.min(edgeDistX, edgeDistY);
        const cornerDist = Math.hypot(edgeDistX, edgeDistY);

        // 法式书脊压槽（-X 侧）与微暗边缘晕染
        const groove =
          Math.exp(-((u - 0.085) ** 2) / 0.00024) * 0.3 -
          Math.exp(-((u - 0.102) ** 2) / 0.00018) * 0.1;
        const vignette = Math.min(1, (nx * nx + ny * ny) * 1.45 + groove);
        const mottleMix = Math.min(1, Math.max(0, (1 - wash) * 0.44 + vignette * 0.36));

        const scuffMask =
          Math.max(
            0,
            (1 - minEdge / 0.032) * (0.45 + fine * 0.65),
            (1 - cornerDist / 0.085) * (0.55 + wash * 0.55),
          ) * 0.55;

        let r = spec.base[0] * (1 - mottleMix) + spec.dark[0] * mottleMix + weave;
        let g = spec.base[1] * (1 - mottleMix) + spec.dark[1] * mottleMix + weave * 0.92;
        let b = spec.base[2] * (1 - mottleMix) + spec.dark[2] * mottleMix + weave * 0.86;

        r = r * (1 - scuffMask) + spec.worn[0] * scuffMask;
        g = g * (1 - scuffMask) + spec.worn[1] * scuffMask;
        b = b * (1 - scuffMask) + spec.worn[2] * scuffMask;

        const p = (y * W + x) * 4;
        data[p] = Math.max(0, Math.min(255, Math.round(r)));
        data[p + 1] = Math.max(0, Math.min(255, Math.round(g)));
        data[p + 2] = Math.max(0, Math.min(255, Math.round(b)));
        data[p + 3] = 255;

        const roughVal = Math.max(185, Math.min(245, Math.round(218 - scuffMask * 25 + (fine - 0.5) * 18)));
        rd[p] = roughVal;
        rd[p + 1] = roughVal;
        rd[p + 2] = roughVal;
        rd[p + 3] = 255;
      }
    }

    ctx.putImageData(img, 0, 0);
    rCtx.putImageData(rImg, 0, 0);

    const roughnessMap = finalizeTexture(roughCanvas, maxAniso, false);
    const variants = {};
    for (let vIdx = 0; vIdx < BOOK_VARIANT_IDS.length; vIdx++) {
      const variantId = BOOK_VARIANT_IDS[vIdx];
      const variantCanvas = paintBookCoverVariantOverlay(canvas, spec, variantId);
      variants[variantId] = {
        map: finalizeTexture(variantCanvas, maxAniso, true),
        roughnessMap,
      };
    }

    covers[key] = {
      map: variants.classic_ribbed.map,
      roughnessMap,
      variants,
    };
  }
  return covers;
}

function traceOrganicPaperPath(ctx, x, y, w, h, radius, rng, jitter = 3.2) {
  const steps = 20;
  const pts = [];
  const pushCorner = (cx, cy, r, startAng, endAng) => {
    for (let i = 0; i <= 3; i++) {
      const a = startAng + ((endAng - startAng) * i) / 3;
      const jr = r + (rng() - 0.5) * jitter * 0.4;
      pts.push([cx + Math.cos(a) * jr, cy + Math.sin(a) * jr]);
    }
  };
  pushCorner(x + radius, y + radius, radius, Math.PI, Math.PI * 1.5);
  for (let i = 1; i < steps; i++) pts.push([x + radius + (w - 2 * radius) * (i / steps), y + (rng() - 0.5) * jitter]);
  pushCorner(x + w - radius, y + radius, radius, Math.PI * 1.5, Math.PI * 2);
  for (let i = 1; i < steps; i++) pts.push([x + w + (rng() - 0.5) * jitter, y + radius + (h - 2 * radius) * (i / steps)]);
  pushCorner(x + w - radius, y + h - radius, radius, 0, Math.PI * 0.5);
  for (let i = 1; i < steps; i++) pts.push([x + w - radius - (w - 2 * radius) * (i / steps), y + h + (rng() - 0.5) * jitter]);
  pushCorner(x + radius, y + h - radius, radius, Math.PI * 0.5, Math.PI);
  for (let i = 1; i < steps; i++) pts.push([x + (rng() - 0.5) * jitter, y + h - radius - (h - 2 * radius) * (i / steps)]);

  ctx.beginPath();
  ctx.moveTo(pts[0][0], pts[0][1]);
  for (let i = 1; i < pts.length; i++) {
    const prev = pts[i - 1];
    const curr = pts[i];
    ctx.quadraticCurveTo(prev[0], prev[1], (prev[0] + curr[0]) * 0.5, (prev[1] + curr[1]) * 0.5);
  }
  ctx.closePath();
}

function paintCottonPaperBase(ctx, w, h, tone, rng, showThrough = true) {
  const grad = ctx.createLinearGradient(0, 0, w * 0.85, h);
  grad.addColorStop(0, tone.light);
  grad.addColorStop(0.54, tone.mid);
  grad.addColorStop(1, tone.edge);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);

  for (let i = 0; i < 20; i++) {
    const cx = rng() * w;
    const cy = rng() * h;
    const r = (0.14 + rng() * 0.32) * Math.max(w, h);
    const rg = ctx.createRadialGradient(cx, cy, r * 0.05, cx, cy, r);
    rg.addColorStop(0, rng() > 0.45 ? 'rgba(255, 245, 222, 0.11)' : 'rgba(118, 82, 48, 0.075)');
    rg.addColorStop(1, 'rgba(118, 82, 48, 0)');
    ctx.fillStyle = rg;
    ctx.fillRect(0, 0, w, h);
  }

  if (showThrough) {
    ctx.save();
    ctx.fillStyle = 'rgba(92, 62, 38, 0.028)';
    for (let y = 110; y < h - 100; y += 26) {
      ctx.fillRect(82 + rng() * 18, y, (0.45 + rng() * 0.38) * (w - 164), 4);
    }
    ctx.restore();
  }

  const edgeWash = ctx.createRadialGradient(w * 0.48, h * 0.45, Math.min(w, h) * 0.25, w * 0.5, h * 0.5, Math.max(w, h) * 0.72);
  edgeWash.addColorStop(0, 'rgba(0,0,0,0)');
  edgeWash.addColorStop(0.7, 'rgba(104, 70, 38, 0.075)');
  edgeWash.addColorStop(1, 'rgba(66, 38, 18, 0.22)');
  ctx.fillStyle = edgeWash;
  ctx.fillRect(0, 0, w, h);
}

function paintAbstractInkParagraphs(ctx, x, y, width, lines, rng, inkColor = 'rgba(72, 50, 34, 0.62)', lineGap = 24) {
  ctx.save();
  ctx.strokeStyle = inkColor;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  for (let l = 0; l < lines; l++) {
    const ly = y + l * lineGap;
    const isParaBreak = l > 0 && l % 6 === 0;
    if (isParaBreak) continue;
    const isEnd = l % 6 === 5 || l === lines - 1;
    const endX = x + width * (isEnd ? 0.38 + rng() * 0.34 : 0.85 + rng() * 0.13);
    let cx = x + (l % 6 === 0 ? 18 : 0);
    while (cx < endX) {
      const segW = 20 + rng() * 48;
      const wEnd = Math.min(cx + segW, endX);
      ctx.lineWidth = 1.4 + rng() * 0.7;
      ctx.beginPath();
      ctx.moveTo(cx, ly + (rng() - 0.5) * 1.6);
      const hops = Math.max(3, Math.floor((wEnd - cx) / 10));
      for (let h = 1; h <= hops; h++) {
        const hx = cx + ((wEnd - cx) * h) / hops;
        const midX = cx + ((wEnd - cx) * (h - 0.5)) / hops;
        ctx.quadraticCurveTo(midX, ly + (rng() - 0.5) * 5.2, hx, ly + (rng() - 0.5) * 2.6);
      }
      ctx.stroke();
      cx = wEnd + 9 + rng() * 8;
    }
  }
  ctx.restore();
}

function paintCircleOfFifthsDiagram(ctx, cx, cy, radius) {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.strokeStyle = 'rgba(46, 30, 20, 0.82)';
  ctx.fillStyle = 'rgba(138, 108, 92, 0.18)';
  ctx.lineWidth = 3.2;
  ctx.beginPath();
  ctx.arc(0, 0, radius, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  ctx.lineWidth = 2.0;
  ctx.beginPath();
  ctx.arc(0, 0, radius * 0.66, 0, Math.PI * 2);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(0, 0, radius * 0.36, 0, Math.PI * 2);
  ctx.stroke();

  for (let i = 0; i < 12; i++) {
    const a = (i * Math.PI * 2) / 12 - Math.PI / 2;
    ctx.beginPath();
    ctx.moveTo(Math.cos(a) * radius * 0.36, Math.sin(a) * radius * 0.36);
    ctx.lineTo(Math.cos(a) * radius, Math.sin(a) * radius);
    ctx.stroke();

    // 每格内用极简短抽象符替代真实字母，保持无真实可读文字规则
    const midA = a + Math.PI / 12;
    const rx = Math.cos(midA) * radius * 0.81;
    const ry = Math.sin(midA) * radius * 0.81;
    ctx.fillStyle = 'rgba(44, 28, 18, 0.78)';
    ctx.fillRect(rx - 7, ry - 3, 14, 6);
  }

  // 负和声对称轴斜线（致敬用户画作 111.png）
  ctx.strokeStyle = 'rgba(116, 42, 34, 0.76)';
  ctx.lineWidth = 2.4;
  ctx.beginPath();
  ctx.moveTo(-radius * 0.92, -radius * 0.45);
  ctx.lineTo(radius * 0.92, radius * 0.45);
  ctx.moveTo(-radius * 0.25, radius * 0.95);
  ctx.lineTo(radius * 0.25, -radius * 0.95);
  ctx.stroke();
  ctx.restore();
}

function paintCelestialCompassArt(ctx, cx, cy, radius) {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.strokeStyle = 'rgba(52, 34, 22, 0.74)';
  ctx.lineWidth = 2.4;
  ctx.beginPath();
  ctx.arc(0, 0, radius, 0, Math.PI * 2);
  ctx.stroke();
  ctx.lineWidth = 1.8;
  ctx.beginPath();
  ctx.arc(0, 0, radius * 0.72, 0, Math.PI * 2);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(0, 0, radius * 0.34, 0, Math.PI * 2);
  ctx.stroke();
  for (let i = 0; i < 8; i++) {
    const a = (i * Math.PI) / 4;
    ctx.beginPath();
    ctx.moveTo(Math.cos(a) * radius * 0.2, Math.sin(a) * radius * 0.2);
    ctx.lineTo(Math.cos(a) * radius, Math.sin(a) * radius);
    ctx.stroke();
  }
  ctx.restore();
}

function paintBotanicalSketch(ctx, cx, cy, scale) {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.scale(scale, scale);
  ctx.strokeStyle = 'rgba(74, 58, 40, 0.56)';
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.moveTo(0, 92);
  ctx.bezierCurveTo(-14, 28, 16, -24, 4, -86);
  ctx.stroke();
  for (let i = 0; i < 8; i++) {
    const t = i / 7;
    const py = 65 - t * 130;
    const side = i % 2 === 0 ? 1 : -1;
    const len = (1 - t * 0.35) * 34;
    ctx.save();
    ctx.translate(0, py);
    ctx.rotate(side * 0.55);
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.quadraticCurveTo(side * len * 0.5, -10, side * len, -2);
    ctx.quadraticCurveTo(side * len * 0.5, 9, 0, 0);
    ctx.stroke();
    ctx.restore();
  }
  ctx.restore();
}

/**
 * 构建 6 套低调极繁个人图书馆立体翻页跨页（含五度圈负和声乐理手稿、星轨图谱、植物志等）
 */
function buildLibraryBookSpreads(maxAniso) {
  const buildSpread = (variant, tone, seedBase) => {
    const makePage = (isRight, seed) => {
      const W = 768;
      const H = 960;
      const { canvas, ctx } = makeCanvas(W, H);
      const rng = createRng(seed);
      paintCottonPaperBase(ctx, W, H, tone, rng, true);

      if (variant === 'negative_harmony') {
        if (isRight) {
          paintCircleOfFifthsDiagram(ctx, W * 0.5, H * 0.44, 178);
          paintAbstractInkParagraphs(ctx, 92, H * 0.72, W - 184, 7, rng, 'rgba(66, 44, 28, 0.6)', 24);
        } else {
          paintAbstractInkParagraphs(ctx, 88, 108, W - 176, 12, rng, 'rgba(64, 42, 28, 0.64)', 24);
          ctx.strokeStyle = 'rgba(88, 60, 38, 0.36)';
          ctx.lineWidth = 1.3;
          for (let st = 0; st < 3; st++) {
            const sy = 480 + st * 124;
            for (let l = 0; l < 5; l++) {
              ctx.beginPath();
              ctx.moveTo(88, sy + l * 10);
              ctx.lineTo(W - 88, sy + l * 10);
              ctx.stroke();
            }
            for (let n = 0; n < 7; n++) {
              ctx.fillStyle = 'rgba(58, 38, 24, 0.62)';
              ctx.beginPath();
              ctx.ellipse(122 + n * 76, sy + Math.floor(rng() * 5) * 10 - 3, 6, 4.2, -0.35, 0, Math.PI * 2);
              ctx.fill();
            }
          }
        }
      } else if (variant === 'celestial_atlas') {
        if (isRight) {
          paintAbstractInkParagraphs(ctx, 92, 98, W - 184, 7, rng, 'rgba(64, 44, 28, 0.62)', 24);
          paintCelestialCompassArt(ctx, W * 0.5, H * 0.54, 152);
          paintAbstractInkParagraphs(ctx, 92, H * 0.77, W - 184, 5, rng, 'rgba(64, 44, 28, 0.58)', 24);
        } else {
          paintAbstractInkParagraphs(ctx, 84, 104, (W - 200) * 0.48, 28, rng, 'rgba(64, 44, 28, 0.62)', 24);
          paintAbstractInkParagraphs(ctx, W * 0.52, 104, (W - 200) * 0.48, 28, rng, 'rgba(64, 44, 28, 0.62)', 24);
        }
      } else if (variant === 'botanical_journal') {
        if (isRight) {
          paintAbstractInkParagraphs(ctx, 92, 104, W - 184, 8, rng, 'rgba(64, 44, 28, 0.62)', 24);
          paintBotanicalSketch(ctx, W * 0.52, H * 0.57, 2.25);
          paintAbstractInkParagraphs(ctx, 92, H * 0.78, W - 184, 5, rng, 'rgba(64, 44, 28, 0.58)', 24);
        } else {
          paintAbstractInkParagraphs(ctx, 88, 110, W - 176, 28, rng, 'rgba(64, 44, 28, 0.64)', 25);
        }
      } else if (variant === 'poetry_folio') {
        paintAbstractInkParagraphs(ctx, 136, 128, W - 272, 26, rng, 'rgba(68, 46, 30, 0.62)', 27);
      } else if (variant === 'marginalia_archive') {
        paintAbstractInkParagraphs(ctx, 84, 112, W - 246, 28, rng, 'rgba(62, 42, 28, 0.64)', 25);
        paintAbstractInkParagraphs(ctx, W - 144, 180, 88, 9, rng, 'rgba(116, 48, 36, 0.46)', 24);
      } else {
        // epistle_seal
        paintAbstractInkParagraphs(ctx, 94, 124, W - 188, 24, rng, 'rgba(66, 44, 28, 0.62)', 27);
      }

      const gutter = ctx.createLinearGradient(isRight ? 0 : W - 82, 0, isRight ? 82 : W, 0);
      if (isRight) {
        gutter.addColorStop(0, 'rgba(42, 24, 12, 0.44)');
        gutter.addColorStop(1, 'rgba(42, 24, 12, 0)');
        ctx.fillStyle = gutter;
        ctx.fillRect(0, 0, 82, H);
      } else {
        gutter.addColorStop(0, 'rgba(42, 24, 12, 0)');
        gutter.addColorStop(1, 'rgba(42, 24, 12, 0.44)');
        ctx.fillStyle = gutter;
        ctx.fillRect(W - 82, 0, 82, H);
      }
      return finalizeTexture(canvas, maxAniso, true);
    };
    return { leftPage: makePage(false, seedBase), rightPage: makePage(true, seedBase + 1) };
  };

  const t0 = { light: '#f1e4cc', mid: '#e3cea9', edge: '#cbb087' };
  const t1 = { light: '#ebdcb8', mid: '#dcc299', edge: '#c19f74' };
  const t2 = { light: '#e6d5b8', mid: '#d5b98f', edge: '#b89468' };

  return [
    buildSpread('negative_harmony', t0, 910),
    buildSpread('celestial_atlas', t1, 920),
    buildSpread('botanical_journal', t0, 930),
    buildSpread('poetry_folio', t2, 940),
    buildSpread('marginalia_archive', t1, 950),
    buildSpread('epistle_seal', t0, 960),
  ];
}

/**
 * 构建 8 款同笔触程序化手稿散页，与《个人网站》10 张毛边水彩散页混合组成 18 种高密度书海池
 */
function buildProceduralCompanionPages(maxAniso) {
  const tones = [
    { light: '#f4ebd9', mid: '#e8d8bd', edge: '#d3ba96' },
    { light: '#ece0ca', mid: '#dec8a5', edge: '#c3a47a' },
    { light: '#dfcbb0', mid: '#ceb28c', edge: '#af8d64' },
    { light: '#cbb18f', mid: '#b6946c', edge: '#96724c' },
  ];

  const specs = [
    { id: 'proc_two_col', label: '双栏印刷纸', tone: tones[0], kind: 'two_col', seed: 401 },
    { id: 'proc_marginalia', label: '旁注红线纸', tone: tones[1], kind: 'marginalia', seed: 402 },
    { id: 'proc_harmony', label: '五度圈草稿', tone: tones[1], kind: 'harmony', seed: 403 },
    { id: 'proc_compass', label: '星图草稿', tone: tones[2], kind: 'compass', seed: 404 },
    { id: 'proc_botanical', label: '植物草稿', tone: tones[2], kind: 'botanical', seed: 405 },
    { id: 'proc_poetry', label: '诗行稿纸', tone: tones[0], kind: 'poetry', seed: 406 },
    { id: 'proc_archive_tea', label: '茶色旧纸', tone: tones[3], kind: 'archive', seed: 407 },
    { id: 'proc_music_draft', label: '五线谱纸', tone: tones[1], kind: 'music', seed: 408 },
  ];

  return specs.map((spec) => {
    const W = 512;
    const H = 682;
    const pad = 16;
    const { canvas, ctx } = makeCanvas(W, H);
    const rng = createRng(spec.seed);

    ctx.clearRect(0, 0, W, H);
    ctx.save();
    traceOrganicPaperPath(ctx, pad, pad, W - pad * 2, H - pad * 2, 8, rng, 3.2);
    ctx.clip();

    paintCottonPaperBase(ctx, W, H, spec.tone, rng, true);

    if (spec.kind === 'two_col') {
      paintAbstractInkParagraphs(ctx, 52, 74, (W - 124) * 0.48, 22, rng, 'rgba(64, 44, 28, 0.56)', 22);
      paintAbstractInkParagraphs(ctx, W * 0.52, 74, (W - 124) * 0.48, 22, rng, 'rgba(64, 44, 28, 0.56)', 22);
    } else if (spec.kind === 'marginalia') {
      paintAbstractInkParagraphs(ctx, 56, 74, W - 170, 22, rng, 'rgba(64, 44, 28, 0.58)', 22);
      paintAbstractInkParagraphs(ctx, W - 100, 120, 56, 8, rng, 'rgba(116, 48, 36, 0.44)', 22);
    } else if (spec.kind === 'harmony') {
      paintCircleOfFifthsDiagram(ctx, W * 0.5, H * 0.36, 98);
      paintAbstractInkParagraphs(ctx, 64, H * 0.62, W - 128, 8, rng, 'rgba(64, 44, 28, 0.56)', 22);
    } else if (spec.kind === 'compass') {
      paintAbstractInkParagraphs(ctx, 58, 72, W - 116, 12, rng, 'rgba(64, 44, 28, 0.54)', 22);
      paintCelestialCompassArt(ctx, W * 0.34, H * 0.72, 72);
      paintAbstractInkParagraphs(ctx, W * 0.52, H * 0.58, W * 0.36, 9, rng, 'rgba(64, 44, 28, 0.5)', 22);
    } else if (spec.kind === 'botanical') {
      paintAbstractInkParagraphs(ctx, 58, 72, W - 116, 12, rng, 'rgba(64, 44, 28, 0.54)', 22);
      paintBotanicalSketch(ctx, W * 0.7, H * 0.72, 1.05);
    } else if (spec.kind === 'poetry') {
      paintAbstractInkParagraphs(ctx, 112, 118, W - 224, 18, rng, 'rgba(68, 46, 30, 0.55)', 24);
    } else if (spec.kind === 'archive') {
      paintAbstractInkParagraphs(ctx, 58, 80, W - 116, 22, rng, 'rgba(54, 34, 20, 0.6)', 22);
    } else {
      ctx.strokeStyle = 'rgba(88, 60, 38, 0.28)';
      ctx.lineWidth = 1.1;
      for (let st = 0; st < 5; st++) {
        const sy = 88 + st * 102;
        for (let l = 0; l < 5; l++) {
          ctx.beginPath();
          ctx.moveTo(56, sy + l * 8);
          ctx.lineTo(W - 56, sy + l * 8);
          ctx.stroke();
        }
      }
    }

    ctx.strokeStyle = 'rgba(84, 58, 36, 0.34)';
    ctx.lineWidth = 2.0;
    traceOrganicPaperPath(ctx, pad + 1, pad + 1, W - (pad + 1) * 2, H - (pad + 1) * 2, 8, createRng(spec.seed), 3.2);
    ctx.stroke();
    ctx.restore();

    // 同步生成同轮廓近景阅读专用信笺（无中心深色假字，保留轻淡纸纹水印与真毛边）
    const { canvas: stCanvas, ctx: stCtx } = makeCanvas(W, H);
    const stRng = createRng(spec.seed);
    stCtx.clearRect(0, 0, W, H);
    stCtx.save();
    traceOrganicPaperPath(stCtx, pad, pad, W - pad * 2, H - pad * 2, 8, stRng, 3.2);
    stCtx.clip();
    paintCottonPaperBase(stCtx, W, H, spec.tone, createRng(spec.seed + 7), true);

    if (spec.kind === 'two_col') {
      stCtx.strokeStyle = 'rgba(92, 62, 36, 0.14)';
      stCtx.lineWidth = 1.1;
      stCtx.beginPath();
      stCtx.moveTo(W * 0.5, 64);
      stCtx.lineTo(W * 0.5, H - 64);
      stCtx.moveTo(56, 76);
      stCtx.lineTo(W - 56, 76);
      stCtx.stroke();
    } else if (spec.kind === 'marginalia') {
      stCtx.strokeStyle = 'rgba(138, 52, 40, 0.22)';
      stCtx.lineWidth = 1.3;
      stCtx.beginPath();
      stCtx.moveTo(W - 108, 48);
      stCtx.lineTo(W - 108, H - 48);
      stCtx.stroke();
      stCtx.strokeStyle = 'rgba(116, 86, 56, 0.09)';
      stCtx.lineWidth = 0.8;
      for (let ly = 86; ly < H - 64; ly += 28) {
        stCtx.beginPath();
        stCtx.moveTo(54, ly);
        stCtx.lineTo(W - 54, ly);
        stCtx.stroke();
      }
    } else if (spec.kind === 'harmony') {
      stCtx.save();
      stCtx.globalAlpha = 0.14;
      paintCircleOfFifthsDiagram(stCtx, W * 0.68, H * 0.74, 86);
      stCtx.restore();
    } else if (spec.kind === 'compass') {
      stCtx.save();
      stCtx.globalAlpha = 0.16;
      paintCelestialCompassArt(stCtx, W * 0.28, H * 0.76, 74);
      stCtx.restore();
    } else if (spec.kind === 'botanical') {
      stCtx.save();
      stCtx.globalAlpha = 0.22;
      paintBotanicalSketch(stCtx, W * 0.76, H * 0.75, 1.05);
      stCtx.restore();
    } else if (spec.kind === 'poetry') {
      stCtx.strokeStyle = 'rgba(128, 92, 52, 0.2)';
      stCtx.lineWidth = 1.1;
      stCtx.strokeRect(52, 56, W - 104, H - 112);
      stCtx.strokeStyle = 'rgba(128, 92, 52, 0.1)';
      stCtx.strokeRect(58, 62, W - 116, H - 124);
    } else if (spec.kind === 'archive') {
      const stain = stCtx.createRadialGradient(W * 0.78, H * 0.2, 6, W * 0.78, H * 0.2, 82);
      stain.addColorStop(0, 'rgba(92, 56, 28, 0.18)');
      stain.addColorStop(0.65, 'rgba(92, 56, 28, 0.08)');
      stain.addColorStop(1, 'rgba(92, 56, 28, 0)');
      stCtx.fillStyle = stain;
      stCtx.fillRect(0, 0, W, H);
    } else {
      stCtx.strokeStyle = 'rgba(88, 60, 38, 0.13)';
      stCtx.lineWidth = 0.9;
      for (let st = 0; st < 6; st++) {
        const sy = 88 + st * 92;
        for (let l = 0; l < 5; l++) {
          stCtx.beginPath();
          stCtx.moveTo(56, sy + l * 8);
          stCtx.lineTo(W - 56, sy + l * 8);
          stCtx.stroke();
        }
      }
    }

    stCtx.strokeStyle = 'rgba(84, 58, 36, 0.34)';
    stCtx.lineWidth = 2.0;
    traceOrganicPaperPath(stCtx, pad + 1, pad + 1, W - (pad + 1) * 2, H - (pad + 1) * 2, 8, createRng(spec.seed), 3.2);
    stCtx.stroke();
    stCtx.restore();

    return {
      id: spec.id,
      skinId: spec.id,
      skinLabel: spec.label,
      skinDataUrl: canvas.toDataURL('image/webp', 0.88),
      stationeryDataUrl: stCanvas.toDataURL('image/webp', 0.9),
      aspect: 0.75,
      texture: finalizeTexture(canvas, maxAniso, true),
    };
  });
}

function buildSoftShadowTexture(maxAniso) {
  const W = 256;
  const H = 320;
  const { canvas, ctx } = makeCanvas(W, H);
  for (let i = 0; i < 16; i++) {
    const t = i / 15;
    const inset = 6 + t * 32;
    const alpha = 0.024 + Math.pow(t, 1.35) * 0.04;
    ctx.fillStyle = `rgba(18, 10, 6, ${alpha.toFixed(3)})`;
    ctx.beginPath();
    ctx.roundRect(inset, inset, W - inset * 2, H - inset * 2, 28 - t * 14);
    ctx.fill();
  }
  const cw = ctx.createRadialGradient(W * 0.5, H * 0.5, 12, W * 0.5, H * 0.5, W * 0.46);
  cw.addColorStop(0, 'rgba(18, 10, 6, 0.2)');
  cw.addColorStop(1, 'rgba(18, 10, 6, 0)');
  ctx.fillStyle = cw;
  ctx.fillRect(0, 0, W, H);
  return finalizeTexture(canvas, maxAniso, true);
}

function buildRoundShadowTexture(maxAniso) {
  const S = 256;
  const { canvas, ctx } = makeCanvas(S, S);
  const grad = ctx.createRadialGradient(S * 0.5, S * 0.5, 10, S * 0.5, S * 0.5, S * 0.48);
  grad.addColorStop(0, 'rgba(16, 9, 5, 0.54)');
  grad.addColorStop(0.55, 'rgba(16, 9, 5, 0.22)');
  grad.addColorStop(1, 'rgba(16, 9, 5, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, S, S);
  return finalizeTexture(canvas, maxAniso, true);
}

function buildOceanFloorShadowTexture(maxAniso) {
  const W = 512;
  const H = 384;
  const { canvas, ctx } = makeCanvas(W, H);
  const grad = ctx.createRadialGradient(W * 0.5, H * 0.5, W * 0.16, W * 0.5, H * 0.5, W * 0.49);
  grad.addColorStop(0, 'rgba(14, 8, 5, 0.48)');
  grad.addColorStop(0.6, 'rgba(14, 8, 5, 0.24)');
  grad.addColorStop(1, 'rgba(14, 8, 5, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, W, H);
  return finalizeTexture(canvas, maxAniso, true);
}

function buildBookPageEdgeTexture(maxAniso) {
  const W = 256;
  const H = 128;
  const { canvas, ctx } = makeCanvas(W, H);
  const rng = createRng(551);
  ctx.fillStyle = '#dec9a5';
  ctx.fillRect(0, 0, W, H);
  for (let y = 0; y < H; y += 2.2) {
    ctx.fillStyle = rng() > 0.5 ? 'rgba(116, 82, 48, 0.32)' : 'rgba(255, 246, 224, 0.24)';
    ctx.fillRect(0, y, W, 1.1);
  }
  const edgeAO = ctx.createLinearGradient(0, H * 0.7, 0, H);
  edgeAO.addColorStop(0, 'rgba(42, 24, 12, 0)');
  edgeAO.addColorStop(1, 'rgba(42, 24, 12, 0.3)');
  ctx.fillStyle = edgeAO;
  ctx.fillRect(0, H * 0.7, W, H * 0.3);
  return finalizeTexture(canvas, maxAniso, true);
}

function buildDustTexture() {
  const S = 128;
  const { canvas, ctx } = makeCanvas(S, S);
  const grad = ctx.createRadialGradient(S * 0.5, S * 0.5, 1, S * 0.5, S * 0.5, S * 0.48);
  grad.addColorStop(0, 'rgba(255, 244, 210, 0.88)');
  grad.addColorStop(0.24, 'rgba(255, 224, 156, 0.48)');
  grad.addColorStop(0.58, 'rgba(235, 182, 98, 0.14)');
  grad.addColorStop(1, 'rgba(235, 182, 98, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, S, S);
  return finalizeTexture(canvas, 4, true);
}

/**
 * 构建柔和斜射入幽暗个人图书馆的丁达尔暖光束贴图（致敬用户画作《插圖22.jpg》斜射光感）
 */
function buildSunbeamWashTexture(maxAniso) {
  const W = 512;
  const H = 512;
  const { canvas, ctx } = makeCanvas(W, H);
  ctx.clearRect(0, 0, W, H);

  const rays = [
    { x0: -40, y0: -40, x1: 380, y1: 420, w: 150, alpha: 0.24 },
    { x0: 70, y0: -60, x1: 480, y1: 390, w: 195, alpha: 0.34 },
    { x0: 170, y0: -50, x1: 520, y1: 320, w: 120, alpha: 0.2 },
  ];

  for (const r of rays) {
    ctx.save();
    const grad = ctx.createLinearGradient(r.x0, r.y0, r.x1, r.y1);
    grad.addColorStop(0, `rgba(255, 240, 200, ${r.alpha})`);
    grad.addColorStop(0.55, `rgba(255, 228, 174, ${(r.alpha * 0.55).toFixed(3)})`);
    grad.addColorStop(1, 'rgba(255, 224, 168, 0)');
    ctx.strokeStyle = grad;
    ctx.lineWidth = r.w;
    ctx.lineCap = 'round';
    ctx.filter = 'blur(26px)';
    ctx.beginPath();
    ctx.moveTo(r.x0, r.y0);
    ctx.lineTo(r.x1, r.y1);
    ctx.stroke();
    ctx.restore();
  }

  return finalizeTexture(canvas, maxAniso, true);
}

/**
 * 加载公共基础美术资源包并预生成角色预设、固定石纹棋盘格及昼夜古籍封面资产
 */
export async function createUnifiedArtPack(renderer, portalEntries, onProgress = null) {
  const maxAniso = renderer.capabilities?.getMaxAnisotropy?.() ?? 8;
  const reportProgress = (ratio) => {
    if (typeof onProgress === 'function') {
      onProgress(Math.max(0, Math.min(1, ratio)));
    }
  };
  const yieldFrame = () =>
    new Promise((resolve) => {
      let done = false;
      const finish = () => {
        if (done) return;
        done = true;
        resolve();
      };
      if (typeof requestAnimationFrame === 'function') {
        requestAnimationFrame(finish);
      }
      setTimeout(finish, 32);
    });

  const propUrlEntries = Object.entries(STAGE_ASSET_URLS.props);
  const charImageTasks = CHARACTER_PRESETS.map((charCfg) => ({
    id: charCfg.id,
    primaryUrl: charCfg.primaryUrl,
    cushionUrl: charCfg.cushionEnabled && charCfg.cushionUrl ? charCfg.cushionUrl : null,
  }));
  const totalImages =
    2 +
    STAGE_ASSET_URLS.plainPages.length +
    portalEntries.length +
    propUrlEntries.length +
    2 +
    charImageTasks.reduce((acc, item) => acc + 1 + (item.cushionUrl ? 1 : 0), 0);
  let loadedImages = 0;
  const loadTrackedImage = async (url) => {
    const img = await loadImageSafe(url);
    loadedImages++;
    reportProgress((loadedImages / Math.max(1, totalImages)) * 0.72);
    return img;
  };

  // 1. 全量并行加载公共图片与全部角色方案贴图（实时推进进度）
  const [
    ocOrigImg,
    cushionOrigImg,
    plainImgs,
    portalImgs,
    propEntries,
    vfxRippleImg,
    vfxStarlightImg,
    characterRawImgs,
  ] = await Promise.all([
    loadTrackedImage(STAGE_ASSET_URLS.ocOriginal),
    loadTrackedImage(STAGE_ASSET_URLS.cushionOriginal),
    Promise.all(STAGE_ASSET_URLS.plainPages.map((u) => loadTrackedImage(u))),
    Promise.all(portalEntries.map(async (e) => ({ id: e.id, img: await loadTrackedImage(e.textureUrl) }))),
    Promise.all(propUrlEntries.map(async ([k, u]) => [k, await loadTrackedImage(u)])),
    loadTrackedImage(STAGE_ASSET_URLS.vfx.rippleGlow),
    loadTrackedImage(STAGE_ASSET_URLS.vfx.starlightMotes),
    Promise.all(
      charImageTasks.map(async (item) => {
        const [primaryImg, customCushionImg] = await Promise.all([
          loadTrackedImage(item.primaryUrl),
          item.cushionUrl ? loadTrackedImage(item.cushionUrl) : Promise.resolve(null),
        ]);
        return [item.id, { primaryImg, customCushionImg }];
      }),
    ),
  ]);
  const characterImgMap = Object.fromEntries(characterRawImgs);
  await yieldFrame();

  // 2. 裁切《个人网站》10 张毛边散页并与 8 款同笔触程序化手稿散页混合（同步保留视觉皮肤元数据）
  const stage1SkinLabels = [
    '横格纸',
    '米白信纸',
    '网格手账',
    '茶色方格纸',
    '双栏抄写纸',
    '旁注纸',
    '浅赭纸',
    '折角旧纸',
    '密行书页',
    '茶斑纸',
  ];
  const portalSkinLabels = {
    about: '丝带页',
    gallery: '干叶试色页',
    notes: '回形针页',
    contact: '火漆信纸',
  };

  const stage1Pages = plainImgs
    .map((img, idx) => {
      if (!img) return null;
      const trimmed = trimAlphaSourceToAsset(img, maxAniso, 0.025);
      const skinId = `stage1_page_${idx + 1}`;
      return {
        id: skinId,
        skinId,
        skinLabel: stage1SkinLabels[idx] || `纸张 ${idx + 1}`,
        skinDataUrl: trimmed.canvas.toDataURL('image/webp', 0.88),
        stationeryDataUrl: buildStationeryDataUrlFromTrimmed(trimmed.canvas, 1301 + idx * 37),
        aspect: trimmed.aspect,
        texture: trimmed.texture,
      };
    })
    .filter(Boolean);

  const procPages = buildProceduralCompanionPages(maxAniso);
  const allPages = [...stage1Pages, ...procPages];

  // 3. 加工 4 张页角信物入口书页（保持与普通散页完全同源的手绘毛边质感）
  const portalSheets = portalImgs.map(({ id, img }, pIdx) => {
    const trimmed = trimAlphaSourceToAsset(img, maxAniso, 0.025);
    const skinId = `portal-${id}`;
    return {
      id,
      skinId,
      skinLabel: portalSkinLabels[id] || `信物书页 ${id}`,
      skinDataUrl: trimmed.canvas.toDataURL('image/webp', 0.88),
      stationeryDataUrl: buildStationeryDataUrlFromTrimmed(trimmed.canvas, 2103 + pIdx * 41),
      aspect: trimmed.aspect,
      texture: trimmed.texture,
      alphaGrid: trimmed.alphaGrid,
    };
  });

  const skinCatalog = [...portalSheets, ...allPages].map((item) => ({
    skinId: item.skinId,
    skinLabel: item.skinLabel,
    skinDataUrl: item.skinDataUrl,
    stationeryDataUrl: item.stationeryDataUrl || item.skinDataUrl,
    aspect: item.aspect,
    texture: item.texture,
  }));
  const skinMap = Object.fromEntries(skinCatalog.map((s) => [s.skinId, s]));
  reportProgress(0.78);
  await yieldFrame();

  // 4. 加工 8 件《个人网站》手绘水彩器物（自动裁剪 + 64x64 穿透栅格 + SDF 法线/高度场 + 双层阴影）
  const propsAssets = {};
  for (const [key, img] of propEntries) {
    if (!img) continue;
    const trimmed = trimAlphaSourceToAsset(img, maxAniso, 0.03);
    const dualShadow = buildDualContactShadows(trimmed.canvas, maxAniso);
    const relief = buildReliefMapsFromCanvas(trimmed.canvas, maxAniso, {
      resolution: 224,
      bevelRadius: 14,
      bevelStrength: 1.7,
      detailStrength: 0.9,
      domePower: 0.62,
    });
    propsAssets[key] = {
      ...trimmed,
      relief,
      dualShadow,
      contactShadowMap: buildSilhouetteContactShadow(trimmed.canvas, maxAniso),
    };
  }

  reportProgress(0.85);
  await yieldFrame();

  // 5. 构建四套独立角色资产（含 4 号厚涂软枕拼接、SDF 浮雕法线与双层阴影）
  const characterAssets = {};
  const ocOriginalTrimmed = ocOrigImg ? trimAlphaSourceToAsset(ocOrigImg, maxAniso, 0.03) : null;
  const cushionOriginalTrimmed = cushionOrigImg
    ? trimAlphaSourceToAsset(cushionOrigImg, maxAniso, 0.03)
    : null;

  for (const charCfg of CHARACTER_PRESETS) {
    const preloadedChar = characterImgMap[charCfg.id] || {};
    const primaryImg = preloadedChar.primaryImg || null;
    const ocFinalAsset = primaryImg ? trimAlphaSourceToAsset(primaryImg, maxAniso, 0.03) : ocOriginalTrimmed;
    let isStandaloneCushion = false;
    let cushionAsset = null;

    if (charCfg.cushionEnabled) {
      const customCushionImg = preloadedChar.customCushionImg || null;
      const chosenCushion = customCushionImg
        ? trimAlphaSourceToAsset(customCushionImg, maxAniso, 0.03)
        : cushionOriginalTrimmed;
      if (chosenCushion) {
        isStandaloneCushion = true;
        cushionAsset = {
          ...chosenCushion,
          relief: buildReliefMapsFromCanvas(chosenCushion.canvas, maxAniso, {
            resolution: 224,
            bevelRadius: 18,
            bevelStrength: 1.15,
            detailStrength: 0.62,
            domePower: 0.6,
          }),
          dualShadow: buildDualContactShadows(chosenCushion.canvas, maxAniso),
          contactShadowMap: buildSilhouetteContactShadow(chosenCushion.canvas, maxAniso),
        };
      }
    }

    if (ocFinalAsset) {
      characterAssets[charCfg.id] = {
        texture: ocFinalAsset.texture,
        aspect: ocFinalAsset.aspect,
        alphaMask: buildOcAlphaMask(ocFinalAsset.canvas),
        relief: buildReliefMapsFromCanvas(ocFinalAsset.canvas, maxAniso, {
          resolution: 256,
          bevelRadius: 22,
          bevelStrength: 0.68,
          detailStrength: 0.26,
          domePower: 0.62,
        }),
        dualShadow: buildDualContactShadows(ocFinalAsset.canvas, maxAniso),
        contactShadowMap: buildSilhouetteContactShadow(ocFinalAsset.canvas, maxAniso),
        isStandaloneCushion,
        cushionAsset,
      };
    }
  }

  reportProgress(0.92);
  await yieldFrame();

  // 6. 构建固定石纹黑白格地面、古典书架胡桃木纹理与四套昼夜时间光影古籍封面
  const { floorMap, floorBumpMap } = buildSchemeCheckerboardFloor(CHECKERBOARD_FLOOR_PALETTE, maxAniso);
  const { walnutWoodMap, walnutWoodBumpMap } = buildAntiqueWalnutTextures(maxAniso);
  const timeAssets = {};
  for (const timePreset of TIME_LIGHTING_PRESETS) {
    timeAssets[timePreset.id] = {
      covers: buildSchemeBookCovers(timePreset.bookPalettes, maxAniso),
    };
  }
  reportProgress(1);

  return {
    pages: allPages,
    stage1PagesCount: stage1Pages.length,
    portalSheets,
    skinCatalog,
    skinMap,
    propsAssets,
    characterAssets,
    timeAssets,
    floorMap,
    floorBumpMap,
    walnutWoodMap,
    walnutWoodBumpMap,
    bookSpreads: buildLibraryBookSpreads(maxAniso),
    paperBumpMap: buildPaperBumpTexture(maxAniso),
    leatherBumpMap: buildLeatherBumpTexture(maxAniso),
    leatherGrainDataUrl: buildLeatherGrainDataUrl(),
    pageEdgeMap: buildBookPageEdgeTexture(maxAniso),
    shadowMap: buildSoftShadowTexture(maxAniso),
    roundShadowMap: buildRoundShadowTexture(maxAniso),
    oceanFloorShadowMap: buildOceanFloorShadowTexture(maxAniso),
    dustMap: buildDustTexture(),
    sunbeamMap: buildSunbeamWashTexture(maxAniso),
    vfxRippleMap: vfxRippleImg ? finalizeTexture(vfxRippleImg, maxAniso, true) : null,
    vfxStarlightMap: vfxStarlightImg ? finalizeTexture(vfxStarlightImg, maxAniso, true) : null,
  };
}
