import fs from 'node:fs';
import path from 'node:path';
import { PNG } from 'pngjs';

/**
 * 基于外边界连通域 BFS 泛洪 + 边缘去白雾色域解混（Color Decontamination）+ 安全裁切，
 * 将纯白背景生成图转化为边缘干净、无白边毛刺的标准 RGBA 透明通道立绘。
 */
function processOcPng(inputPath, outputPath, options = {}) {
  const {
    bgThreshold = 242,
    softBand = 26,
    bgChromaTol = 18,
    padRatio = 0.035,
  } = options;

  const rawBuf = fs.readFileSync(inputPath);
  const src = PNG.sync.read(rawBuf);
  const { width, height, data } = src;
  const total = width * height;

  // 1. 计算每个像素与纯白背景的接近度，判定潜在可通行外部背景节点
  const isNearWhite = (idx) => {
    const p = idx * 4;
    const a = data[p + 3];
    if (a < 16) return true;
    const r = data[p];
    const g = data[p + 1];
    const b = data[p + 2];
    const minC = Math.min(r, g, b);
    const maxC = Math.max(r, g, b);
    return minC >= bgThreshold - softBand && maxC - minC <= bgChromaTol + 10;
  };

  // 2. 从四条图像边界发起 BFS，仅标记与外界连通的背景区域，100% 保护人物内部亮白区域
  const exterior = new Uint8Array(total);
  const queue = new Int32Array(total);
  let head = 0;
  let tail = 0;

  const trySeed = (x, y) => {
    const idx = y * width + x;
    if (exterior[idx] === 0 && isNearWhite(idx)) {
      exterior[idx] = 1;
      queue[tail++] = idx;
    }
  };

  for (let x = 0; x < width; x++) {
    trySeed(x, 0);
    trySeed(x, height - 1);
  }
  for (let y = 1; y < height - 1; y++) {
    trySeed(0, y);
    trySeed(width - 1, y);
  }

  while (head < tail) {
    const curr = queue[head++];
    const cx = curr % width;
    const cy = (curr - cx) / width;

    const neighbors = [
      cx > 0 ? curr - 1 : -1,
      cx < width - 1 ? curr + 1 : -1,
      cy > 0 ? curr - width : -1,
      cy < height - 1 ? curr + width : -1,
    ];
    for (let i = 0; i < 4; i++) {
      const nb = neighbors[i];
      if (nb >= 0 && exterior[nb] === 0 && isNearWhite(nb)) {
        exterior[nb] = 1;
        queue[tail++] = nb;
      }
    }
  }

  // 3. 检测是否邻近外部纯白透明区，对过渡边界执行平滑 Alpha 羽化与去白边反解混
  const outRgba = Buffer.from(data);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const idx = y * width + x;
      const p = idx * 4;
      const origA = data[p + 3];
      if (origA === 0) continue;

      const r = data[p];
      const g = data[p + 1];
      const b = data[p + 2];
      const minC = Math.min(r, g, b);
      const maxC = Math.max(r, g, b);
      const chroma = maxC - minC;
      const lum = 0.299 * r + 0.587 * g + 0.114 * b;

      if (exterior[idx] === 1) {
        // 外部区域：越靠近阈值越平滑过渡，纯白直接归零
        if (minC >= bgThreshold && chroma <= bgChromaTol) {
          outRgba[p + 3] = 0;
        } else {
          // 边缘半透明过渡像素：计算前景覆盖率并扣除白色底色污染
          const whiteDist = Math.max(0, 255 - minC);
          const chromaBoost = Math.max(0, chroma - 6) * 2.2;
          const cov = Math.min(1, Math.max(0, (whiteDist + chromaBoost) / (softBand + 20)));
          if (cov < 0.06) {
            outRgba[p + 3] = 0;
          } else {
            const newA = Math.round(origA * cov);
            // 反解纯白混合：C_fg = (C_mix - (1 - cov) * 255) / cov
            const invCov = 1 / Math.max(0.22, cov);
            outRgba[p] = Math.max(0, Math.min(255, Math.round((r - (1 - cov) * 255) * invCov)));
            outRgba[p + 1] = Math.max(0, Math.min(255, Math.round((g - (1 - cov) * 255) * invCov)));
            outRgba[p + 2] = Math.max(0, Math.min(255, Math.round((b - (1 - cov) * 255) * invCov)));
            outRgba[p + 3] = newA;
          }
        }
      } else {
        // 实心前景边缘像素若紧邻已穿透的外部区域，轻微压抑泛白轮廓
        let touchesExt = false;
        if (x > 0 && exterior[idx - 1]) touchesExt = true;
        else if (x < width - 1 && exterior[idx + 1]) touchesExt = true;
        else if (y > 0 && exterior[idx - width]) touchesExt = true;
        else if (y < height - 1 && exterior[idx + width]) touchesExt = true;

        if (touchesExt && lum > 224 && chroma < 24) {
          const factor = Math.max(0.35, 1 - (lum - 224) / 38);
          outRgba[p + 3] = Math.round(origA * factor);
          outRgba[p] = Math.max(0, Math.round(r * 0.88));
          outRgba[p + 1] = Math.max(0, Math.round(g * 0.86));
          outRgba[p + 2] = Math.max(0, Math.round(b * 0.84));
        }
      }
    }
  }

  // 4. 寻找非透明内容包围盒并保留安全软边距裁切
  let minX = width;
  let minY = height;
  let maxX = -1;
  let maxY = -1;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (outRgba[(y * width + x) * 4 + 3] >= 18) {
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
  }

  if (maxX < minX || maxY < minY) {
    throw new Error(`No opaque foreground detected in ${inputPath}`);
  }

  const rawW = maxX - minX + 1;
  const rawH = maxY - minY + 1;
  const pad = Math.max(12, Math.round(Math.max(rawW, rawH) * padRatio));
  const cropX = Math.max(0, minX - pad);
  const cropY = Math.max(0, minY - pad);
  const cropW = Math.min(width, maxX + 1 + pad) - cropX;
  const cropH = Math.min(height, maxY + 1 + pad) - cropY;

  const dst = new PNG({ width: cropW, height: cropH, colorType: 6 });
  for (let y = 0; y < cropH; y++) {
    for (let x = 0; x < cropW; x++) {
      const sp = ((cropY + y) * width + (cropX + x)) * 4;
      const dp = (y * cropW + x) * 4;
      dst.data[dp] = outRgba[sp];
      dst.data[dp + 1] = outRgba[sp + 1];
      dst.data[dp + 2] = outRgba[sp + 2];
      dst.data[dp + 3] = outRgba[sp + 3];
    }
  }

  fs.mkdirSync(path.dirname(outputPath), { recursive: true });
  fs.writeFileSync(outputPath, PNG.sync.write(dst));
  return { srcWidth: width, srcHeight: height, cropW, cropH };
}

const args = process.argv.slice(2);
for (let i = 0; i + 1 < args.length; i += 2) {
  const inFile = args[i];
  const outFile = args[i + 1];
  const stats = processOcPng(inFile, outFile);
  console.log(`Processed ${path.basename(inFile)} -> ${outFile}`, stats);
}
