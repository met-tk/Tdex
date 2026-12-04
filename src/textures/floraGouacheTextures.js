import * as THREE from 'three';
import { finalizeTexture } from './alphaTrimTexture.js';

export function floraRng(seed) {
  let state = seed >>> 0;
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 4294967296;
  };
}

function hash(x, y, seed) {
  let n = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ seed;
  n = Math.imul(n ^ (n >>> 13), 1274126177);
  return ((n ^ (n >>> 16)) >>> 0) / 4294967295;
}

function noise(x, y, seed) {
  const ix = Math.floor(x), iy = Math.floor(y);
  const fx = x - ix, fy = y - iy;
  const u = fx * fx * (3 - 2 * fx), v = fy * fy * (3 - 2 * fy);
  const a = hash(ix, iy, seed), b = hash(ix + 1, iy, seed);
  const c = hash(ix, iy + 1, seed), d = hash(ix + 1, iy + 1, seed);
  return a + (b - a) * u + (c - a + (a - b - c + d) * u) * v;
}

function fbm(x, y, seed) {
  return noise(x, y, seed) * 0.56 + noise(x * 2.13, y * 2.13, seed + 31) * 0.28 + noise(x * 4.37, y * 4.37, seed + 73) * 0.16;
}

const palette = {
  palm: ['#0f2d24', '#1e5840', '#3f8754', '#bdd46a'],
  monstera: ['#102d30', '#266059', '#5ca18b', '#b5c8a0'],
  crimson: ['#36101b', '#7e1e2f', '#c84b36', '#f0b56a'],
  coral: ['#281645', '#683a96', '#ba5a98', '#f4d0e6'],
  hydrangea: ['#4662ad', '#5e81d4', '#7e9ee9', '#9ab6f5', '#cfe0fc'],
  lily: ['#691916', '#d84e28', '#f29d42', '#fbe29a'],
  lotus: ['#381e10', '#cf8320', '#eeb946', '#fae38c'],
  bellLantern: ['#244c51', '#4d8e8b', '#9bc5bb', '#e3e9d3'],
  garland: ['#213f32', '#638158', '#b3a2bd', '#e5c4d3', '#f3e4db'],
  groundGrass: ['#163022', '#2b5636', '#568149', '#9ab465'],
};

function canvas2D(w, h) {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  return [canvas, canvas.getContext('2d', { willReadFrequently: true })];
}

function stroke(ctx, x, y, tx, ty, color, width = 1) {
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  ctx.beginPath();
  ctx.moveTo(x, y);
  ctx.quadraticCurveTo((x + tx) * 0.5 + 2, (y + ty) * 0.5 - 3, tx, ty);
  ctx.stroke();
}

function petal(ctx, x, y, angle, length, width, colors, rng, veins = true) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(angle);
  const g = ctx.createLinearGradient(0, 0, length, 0);
  colors.forEach((c, i) => g.addColorStop(i / (colors.length - 1), c));
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.bezierCurveTo(length * 0.34, -width * 0.52, length * 0.72, -width * 0.66, length, -width * 0.03);
  ctx.bezierCurveTo(length * 0.82, width * 0.35, length * 0.37, width * 0.65, 0, 0);
  ctx.fill();
  ctx.save();
  ctx.clip();
  for (let j = 0; j < 24; j++) {
    const px = rng() * length, py = (rng() - 0.5) * width;
    ctx.globalAlpha = 0.08 + rng() * 0.16;
    stroke(ctx, px, py, px + 4 + rng() * length * 0.18, py + rng() * 3, colors[1 + j % (colors.length - 1)], 1 + rng() * 3);
  }
  ctx.restore();
  if (veins) {
    stroke(ctx, 0, 0, length * 0.94, 0, colors[colors.length - 1] + 'a0', 1.25);
    for (let j = 1; j < 13; j++) {
      const px = length * j / 15;
      const span = width * 0.33 * Math.sin(j / 15 * Math.PI);
      for (const s of [-1, 1]) stroke(ctx, px, 0, px + length * 0.13, span * s, colors[2] + '88', 0.65);
    }
  }
  ctx.restore();
}

function flower(ctx, x, y, r, colors, rng, count = 5) {
  const a = rng() * Math.PI * 2;
  for (let k = 0; k < count; k++) petal(ctx, x, y, a + k * Math.PI * 2 / count, r * (0.8 + rng() * 0.3), r * 0.85, colors, rng, r > 12);
  ctx.fillStyle = '#d8b57a';
  ctx.beginPath();
  ctx.arc(x, y, Math.max(0.9, r * 0.1), 0, Math.PI * 2);
  ctx.fill();
}

function paintHydrangeaFloret(ctx, x, y, r, colors, rng, count = 4) {
  const baseAngle = rng() * Math.PI * 2;
  for (let k = 0; k < count; k++) {
    const ang = baseAngle + (k * Math.PI * 2) / count + (rng() - 0.5) * 0.14;
    const len = r * (0.86 + rng() * 0.22);
    const wid = len * (count === 5 ? 0.92 : 1.08);
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(ang);
    const g = ctx.createLinearGradient(0, 0, len, 0);
    colors.forEach((c, idx) => g.addColorStop(idx / Math.max(1, colors.length - 1), c));
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.bezierCurveTo(len * 0.24, -wid * 0.42, len * 0.88, -wid * 0.62, len, 0);
    ctx.bezierCurveTo(len * 0.88, wid * 0.62, len * 0.24, wid * 0.42, 0, 0);
    ctx.closePath();
    ctx.fill();

    ctx.save();
    ctx.clip();
    for (let j = 0; j < 7; j++) {
      const px = len * (0.15 + rng() * 0.65);
      const py = (rng() - 0.5) * wid * 0.7;
      ctx.globalAlpha = 0.08 + rng() * 0.14;
      stroke(ctx, px, py, px + len * 0.22, py + (rng() - 0.5) * 3, colors[Math.min(colors.length - 1, 1 + (j % colors.length))], 1.2 + rng() * 1.8);
    }
    ctx.restore();

    ctx.strokeStyle = colors[colors.length - 1] + '99';
    ctx.lineWidth = Math.max(0.75, r * 0.055);
    ctx.stroke();

    ctx.globalAlpha = 0.52;
    stroke(ctx, len * 0.14, 0, len * 0.82, 0, colors[colors.length - 1] + '88', 0.85);
    ctx.restore();
  }
  ctx.fillStyle = '#eef3d6';
  ctx.beginPath();
  ctx.arc(x, y, Math.max(1.2, r * 0.12), 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#d7be78';
  ctx.beginPath();
  ctx.arc(x, y, Math.max(0.8, r * 0.068), 0, Math.PI * 2);
  ctx.fill();
}

function paintHydrangeaCluster(ctx, w, h, c, rng) {
  const lavenders = ['#5c5ea8', '#7f7dd6', '#a7a4ee', '#d6d4fb'];
  const cx = w * 0.5;
  const cy = h * 0.5;
  const GOLDEN = 2.399963;

  const drawAtopShadow = (sx, sy, sr) => {
    ctx.save();
    ctx.globalCompositeOperation = 'source-atop';
    const sg = ctx.createRadialGradient(sx + 3, sy + 4, sr * 0.15, sx + 3, sy + 4, sr * 1.18);
    sg.addColorStop(0, 'rgba(52, 74, 145, 0.32)');
    sg.addColorStop(0.65, 'rgba(52, 74, 145, 0.14)');
    sg.addColorStop(1, 'rgba(52, 74, 145, 0)');
    ctx.fillStyle = sg;
    ctx.beginPath();
    ctx.arc(sx + 3, sy + 4, sr * 1.18, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  };

  // Layer 0: Base scalloped cushion (no dark backing disc)
  for (let j = 0; j < 48; j++) {
    const ang = j * GOLDEN + (rng() - 0.5) * 0.14;
    const rad = (0.04 + Math.sqrt((j + 0.5) / 48) * 0.34 + (rng() - 0.5) * 0.015) * w;
    const fx = cx + Math.cos(ang) * rad;
    const fy = cy + Math.sin(ang) * rad;
    const fr = 21 + rng() * 7;
    const colors = j % 7 < 2 ? [lavenders[0], lavenders[1], lavenders[2]] : [c[0], c[1], c[3]];
    paintHydrangeaFloret(ctx, fx, fy, fr, colors, rng, j % 4 === 0 ? 5 : 4);
  }

  // Layer 1: Mid overlapping florets with source-atop soft inter-floret shadows
  for (let j = 0; j < 44; j++) {
    const ang = j * GOLDEN + 1.08 + (rng() - 0.5) * 0.14;
    const rad = (0.05 + Math.sqrt((j + 0.5) / 44) * 0.27 + (rng() - 0.5) * 0.015) * w;
    const fx = cx + Math.cos(ang) * rad;
    const fy = cy + Math.sin(ang) * rad;
    const fr = 19 + rng() * 6;
    drawAtopShadow(fx, fy, fr);
    const colors = j % 4 === 0 ? [lavenders[1], lavenders[2], lavenders[3]] : [c[1], c[2], c[4]];
    paintHydrangeaFloret(ctx, fx, fy, fr, colors, rng, j % 5 === 0 ? 5 : 4);
  }

  // Layer 2: Sunlit crown florets
  for (let j = 0; j < 30; j++) {
    const ang = j * GOLDEN + 2.24 + (rng() - 0.5) * 0.16;
    const rad = Math.sqrt((j + 0.4) / 30) * w * 0.22;
    const fx = cx + Math.cos(ang) * rad;
    const fy = cy + Math.sin(ang) * rad;
    const fr = 17 + rng() * 6;
    drawAtopShadow(fx, fy, fr);
    const colors = j % 4 === 0 ? [lavenders[2], lavenders[3], '#f2f0ff'] : [c[2], c[3], '#eaf2ff'];
    paintHydrangeaFloret(ctx, fx, fy, fr, colors, rng, j % 4 === 0 ? 5 : 4);
  }
}

function paintGrassBlade(ctx, x0, y0, tipX, tipY, ctrlX, ctrlY, baseHalfW, colors, rng) {
  const dx = tipX - x0;
  const dy = tipY - y0;
  const len = Math.max(1, Math.hypot(dx, dy));
  const nx = -dy / len;
  const ny = dx / len;
  const midHalfW = baseHalfW * 0.52;

  const grad = ctx.createLinearGradient(x0, y0, tipX, tipY);
  colors.forEach((col, idx) => grad.addColorStop(idx / Math.max(1, colors.length - 1), col));
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.moveTo(x0 - nx * baseHalfW, y0 - ny * baseHalfW);
  ctx.quadraticCurveTo(ctrlX - nx * midHalfW, ctrlY - ny * midHalfW, tipX, tipY);
  ctx.quadraticCurveTo(ctrlX + nx * midHalfW, ctrlY + ny * midHalfW, x0 + nx * baseHalfW, y0 + ny * baseHalfW);
  ctx.closePath();
  ctx.fill();

  ctx.save();
  ctx.globalAlpha = 0.34;
  ctx.strokeStyle = colors[colors.length - 1];
  ctx.lineWidth = Math.max(0.7, baseHalfW * 0.22);
  ctx.beginPath();
  ctx.moveTo(x0, y0);
  ctx.quadraticCurveTo(ctrlX + (rng() - 0.5) * 2, ctrlY, tipX, tipY);
  ctx.stroke();
  ctx.restore();
}

function paintGroundGrassTuft(ctx, w, h, c, rng) {
  const baseY = h + 2;
  // Layer 1: Deep mossy shadow sedge blades forming soft dense base
  for (let i = 0; i < 14; i++) {
    const t = (i + 0.5) / 14;
    const x0 = w * (0.14 + t * 0.72) + (rng() - 0.5) * 14;
    const spread = (t - 0.5) * 2;
    const bladeH = h * (0.48 + (1 - Math.abs(spread) * 0.45) * 0.34 + rng() * 0.12);
    const lean = spread * w * (0.16 + rng() * 0.14) + (rng() - 0.5) * 20;
    const tipX = Math.max(10, Math.min(w - 10, x0 + lean));
    const tipY = Math.max(12, baseY - bladeH);
    const ctrlX = x0 + lean * 0.36;
    const ctrlY = baseY - bladeH * 0.62;
    paintGrassBlade(ctx, x0, baseY, tipX, tipY, ctrlX, ctrlY, 6.2 + rng() * 3.4, [c[0], c[1], c[2]], rng);
  }

  // Layer 2: Slender graceful painterly conservatory grass blades
  for (let i = 0; i < 20; i++) {
    const t = (i + 0.5) / 20;
    const x0 = w * (0.12 + t * 0.76) + (rng() - 0.5) * 10;
    const spread = (t - 0.5) * 2;
    const bladeH = h * (0.42 + (1 - Math.abs(spread) * 0.38) * 0.46 + rng() * 0.14);
    const lean = spread * w * (0.18 + rng() * 0.15) + (rng() - 0.5) * 22;
    const tipX = Math.max(8, Math.min(w - 8, x0 + lean));
    const tipY = Math.max(8, baseY - bladeH);
    const ctrlX = x0 + lean * 0.34;
    const ctrlY = baseY - bladeH * 0.66;
    const warmTip = i % 7 === 0 ? '#b7b36b' : c[3];
    paintGrassBlade(ctx, x0, baseY, tipX, tipY, ctrlX, ctrlY, 4.2 + rng() * 2.4, [c[0], c[1], c[2], warmTip], rng);
  }

  // Layer 3: Low velvety moss-shoots & tender sunlit foreground sprouts
  for (let i = 0; i < 16; i++) {
    const t = (i + 0.5) / 16;
    const x0 = w * (0.16 + t * 0.68) + (rng() - 0.5) * 12;
    const spread = (t - 0.5) * 2;
    const bladeH = h * (0.24 + rng() * 0.32);
    const lean = spread * w * (0.14 + rng() * 0.12) + (rng() - 0.5) * 18;
    const tipX = Math.max(10, Math.min(w - 10, x0 + lean));
    const tipY = Math.max(24, baseY - bladeH);
    const ctrlX = x0 + lean * 0.42;
    const ctrlY = baseY - bladeH * 0.64;
    paintGrassBlade(ctx, x0, baseY, tipX, tipY, ctrlX, ctrlY, 4.0 + rng() * 2.2, [c[1], c[2], '#aec474'], rng);
  }
}

function paintBotanical(ctx, w, h, kind, rng) {
  const c = palette[kind];
  ctx.lineCap = 'round';
  if (kind === 'palm') {
    stroke(ctx, w / 2, h - 4, w / 2, 18, c[0], 7);
    for (let j = 0; j < 26; j++) {
      const t = j / 26, y = h * (0.93 - t * 0.87);
      const len = w * (0.055 + 0.43 * Math.sin(Math.pow(1 - t, 0.72) * 2.8));
      for (const s of [-1, 1]) petal(ctx, w / 2 + s * 2, y, s < 0 ? -2.82 : -0.32, len, 17 + 8 * (1 - t), c, rng);
    }
    stroke(ctx, w / 2 + 2, h - 12, w / 2 + 1, 24, '#bdc982', 1.8);
  } else if (kind === 'monstera') {
    for (let j = 0; j < 8; j++) {
      const t = j / 8;
      for (const s of [-1, 1]) {
        const len = w * (0.15 + 0.31 * Math.sin((t + 0.12) * Math.PI));
        petal(ctx, w * 0.5, h * (0.88 - t * 0.73), (s < 0 ? -2.6 + t * 0.25 : -0.54 - t * 0.28) + (rng() - 0.5) * 0.07, len * (0.93 + rng() * 0.12), h * (0.11 - t * 0.04), c, rng);
      }
    }
    petal(ctx, w / 2, h * 0.4, -Math.PI / 2, h * 0.37, w * 0.23, c, rng);
    ctx.globalCompositeOperation = 'destination-out';
    for (let i = 0; i < 11; i++) {
      const s = i % 2 ? 1 : -1;
      ctx.beginPath();
      ctx.ellipse(w * 0.5 + s * (28 + rng() * 23), h * (0.23 + i * 0.049), 5 + rng() * 7, 13 + rng() * 12, s * 0.5, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalCompositeOperation = 'source-over';
    stroke(ctx, w / 2, h * 0.97, w / 2, h * 0.05, '#a7cbb4', 3.2);
  } else if (kind === 'crimson') {
    for (let layer = 0; layer < 2; layer++) for (let j = 0; j < 9; j++) {
      const a = -Math.PI / 2 + (j - 4) * 0.34 + layer * 0.13;
      petal(ctx, w * 0.5, h * 0.68, a, h * (0.28 + 0.31 * Math.cos((j - 4) * 0.28)) * (layer ? 0.76 : 1), w * 0.105, c, rng);
    }
    stroke(ctx, w / 2, h * 0.98, w / 2, h * 0.63, c[1], 6);
  } else if (kind === 'coral') {
    for (let b = -2; b <= 2; b++) {
      const tipX = w * (0.5 + b * 0.18), tipY = h * (0.06 + Math.abs(b) * 0.15);
      stroke(ctx, w * 0.5, h * 0.97, tipX, tipY, '#44324a', 5);
      for (let j = 0; j < 65; j++) {
        const t = j / 65;
        const x = w * 0.5 + (tipX - w * 0.5) * t + (rng() - 0.5) * 48 * Math.sin(t * Math.PI);
        const y = h * 0.89 + (tipY - h * 0.89) * t;
        flower(ctx, x, y, 5 + (1 - t) * 9, j % 3 ? c.slice(0, 3) : c.slice(1), rng, 4);
      }
    }
  } else if (kind === 'hydrangea') {
    paintHydrangeaCluster(ctx, w, h, c, rng);
  } else if (kind === 'lily' || kind === 'lotus') {
    const count = kind === 'lily' ? 6 : 24;
    for (let layer = 0; layer < 2; layer++) for (let j = 0; j < count; j++) {
      petal(ctx, w * 0.5, h * 0.5, j * Math.PI * 2 / count + layer * Math.PI / count, w * (layer ? 0.39 : 0.46), w * (kind === 'lily' ? 0.21 : 0.083), c, rng);
    }
    if (kind === 'lotus') {
      for (let j = 0; j < 400; j++) {
        const a = j * 2.399963, r = Math.sqrt(j / 400) * w * 0.18;
        ctx.fillStyle = j % 3 ? '#381e10' : '#6b3a19';
        ctx.beginPath(); ctx.ellipse(w / 2 + Math.cos(a) * r, h / 2 + Math.sin(a) * r, 2.2, 3.1, a, 0, Math.PI * 2); ctx.fill();
        stroke(ctx, w / 2 + Math.cos(a) * r, h / 2 + Math.sin(a) * r, w / 2 + Math.cos(a) * r + 1, h / 2 + Math.sin(a) * r - 1.5, '#bf9250', 0.8);
      }
    } else {
      for (let j = 0; j < 95; j++) {
        const a = rng() * 6.28, r = rng() * w * 0.16;
        ctx.fillStyle = '#691916'; ctx.beginPath(); ctx.arc(w / 2 + Math.cos(a) * r, h / 2 + Math.sin(a) * r, 1 + rng() * 2, 0, 6.28); ctx.fill();
      }
      for (let j = 0; j < 6; j++) {
        const a = j * Math.PI / 3, tx = w / 2 + Math.cos(a) * w * 0.19, ty = h / 2 + Math.sin(a) * h * 0.19;
        stroke(ctx, w / 2, h / 2, tx, ty, '#fbe29a', 3);
        ctx.fillStyle = '#8b4222'; ctx.beginPath(); ctx.ellipse(tx, ty, 8, 3, a, 0, 6.28); ctx.fill();
      }
    }
  } else if (kind === 'groundGrass') {
    paintGroundGrassTuft(ctx, w, h, c, rng);
  } else {
    stroke(ctx, w / 2, h * 0.97, w / 2, h * 0.05, c[0], 4);
    for (let j = 0; j < 13; j++) {
      const y = h * (0.1 + j * 0.063), s = j % 2 ? 1 : -1, x = w * (0.5 + s * 0.24);
      stroke(ctx, w / 2, y - 12, x, y + 9, c[1], 2);
      if (kind === 'garland') {
        petal(ctx, w / 2, y, s > 0 ? -0.4 : -2.74, w * 0.25, 24, c.slice(0, 2).concat('#9aa971'), rng);
        for (let k = 0; k < 3; k++) flower(ctx, x + (rng() - 0.5) * 30, y + rng() * 20, 10 + rng() * 6, c.slice(2), rng);
      } else {
        ctx.fillStyle = c[2]; ctx.beginPath(); ctx.moveTo(x - 17, y);
        ctx.bezierCurveTo(x - 26, y + 9, x - 10, y + 30, x - 30, y + 35);
        ctx.quadraticCurveTo(x, y + 48, x + 30, y + 35);
        ctx.bezierCurveTo(x + 10, y + 30, x + 26, y + 9, x + 17, y); ctx.fill();
        for (let k = -2; k <= 2; k++) stroke(ctx, x + k * 5, y + 4, x + k * 8, y + 34, k % 2 ? c[1] : c[3], 2);
        stroke(ctx, x - 27, y + 35, x + 27, y + 35, c[3], 3);
      }
    }
  }
}

function paintSurface(ctx, w, h, kind, rng) {
  const colors = kind === 'bark' ? ['#30271d', '#69523a', '#957752', '#354832']
    : kind === 'soil' ? ['#21231a', '#313624', '#394f30', '#5a6d42']
      : kind === 'gold' ? ['#806746', '#b5904f', '#c7a362', '#d0ba86'] : ['#96856e', '#cfc0a6', '#e3d7c1', '#a4a58a'];
  ctx.fillStyle = colors[1]; ctx.fillRect(0, 0, w, h);
  for (let j = 0; j < 1900; j++) {
    ctx.globalAlpha = 0.1 + rng() * 0.23;
    const x = rng() * w, y = rng() * h;
    stroke(ctx, x, y, x + 2 + rng() * 16, y + 2 + rng() * (kind === 'bark' ? 90 : 12), colors[j % 4], 1 + rng() * 10);
  }
  ctx.globalAlpha = 1;
  if (kind === 'bark') {
    for (let j = 0; j < 64; j++) {
      const x = j / 64 * w;
      stroke(ctx, x, -5, x + Math.sin(j) * 12, h + 5, '#281f18aa', 1 + rng() * 3);
    }
    for (let j = 0; j < 12; j++) {
      const x = rng() * w, y = rng() * h;
      for (let r = 1; r < 5; r++) {
        ctx.strokeStyle = r % 2 ? '#34281f' : '#9a7952'; ctx.lineWidth = 1.3;
        ctx.beginPath(); ctx.ellipse(x, y, r * 3, r * 8, 0.1, 0, 6.28); ctx.stroke();
      }
    }
  } else if (kind === 'gold') {
    for (let j = 0; j < 6; j++) for (let s = -1; s <= 1; s += 2) {
      const x = w * (j + 0.5) / 6;
      for (let k = 0; k < 6; k++) petal(ctx, x, h * (0.18 + k * 0.12), s > 0 ? -0.7 : -2.44, w * 0.08, 13, colors, rng);
    }
  } else if (kind === 'soil') {
    // Velvet moss patches softening the loam beneath the short grass tufts
    for (let j = 0; j < 42; j++) {
      const mx = rng() * w, my = rng() * h, mr = 14 + rng() * 34;
      const mg = ctx.createRadialGradient(mx, my, 2, mx, my, mr);
      mg.addColorStop(0, j % 2 === 0 ? 'rgba(62, 92, 48, 0.42)' : 'rgba(38, 62, 34, 0.36)');
      mg.addColorStop(1, 'rgba(38, 62, 34, 0)');
      ctx.fillStyle = mg;
      ctx.beginPath(); ctx.arc(mx, my, mr, 0, Math.PI * 2); ctx.fill();
    }
    for (let j = 0; j < 20; j++) petal(ctx, rng() * w, rng() * h, rng() * 6.28, 4 + rng() * 7, 3.6, ['#7d6768', '#b89f97'], rng, false);
  } else {
    for (let j = 0; j < 22; j++) {
      const x = rng() * w, y = rng() * h;
      stroke(ctx, x, y, x + 24 + rng() * 80, y + rng() * 40, '#96856e50', 0.65);
    }
  }
}

function dilateAlphaRgb(data, w, h, alphaThreshold = 96) {
  const total = w * h;
  const visited = new Uint8Array(total);
  const queue = new Int32Array(total);
  let head = 0;
  let tail = 0;
  for (let p = 0; p < total; p++) {
    if (data[p * 4 + 3] >= alphaThreshold) {
      visited[p] = 1;
      queue[tail++] = p;
    }
  }
  if (tail === 0) return;
  while (head < tail) {
    const p = queue[head++];
    const x = p % w;
    const y = (p - x) / w;
    const pi = p * 4;
    const r = data[pi];
    const g = data[pi + 1];
    const b = data[pi + 2];
    if (x > 0) {
      const np = p - 1;
      if (!visited[np]) { visited[np] = 1; queue[tail++] = np; const ni = np * 4; data[ni] = r; data[ni + 1] = g; data[ni + 2] = b; }
    }
    if (x + 1 < w) {
      const np = p + 1;
      if (!visited[np]) { visited[np] = 1; queue[tail++] = np; const ni = np * 4; data[ni] = r; data[ni + 1] = g; data[ni + 2] = b; }
    }
    if (y > 0) {
      const np = p - w;
      if (!visited[np]) { visited[np] = 1; queue[tail++] = np; const ni = np * 4; data[ni] = r; data[ni + 1] = g; data[ni + 2] = b; }
    }
    if (y + 1 < h) {
      const np = p + w;
      if (!visited[np]) { visited[np] = 1; queue[tail++] = np; const ni = np * 4; data[ni] = r; data[ni + 1] = g; data[ni + 2] = b; }
    }
  }
}

function finishSurface(canvas, ctx, kind, seed, maxAniso) {
  const w = canvas.width, h = canvas.height;
  const color = ctx.getImageData(0, 0, w, h), heights = new Float32Array(w * h);
  const [normalCanvas, normalCtx] = canvas2D(w, h), [roughCanvas, roughCtx] = canvas2D(w, h);
  const normals = normalCtx.createImageData(w, h), rough = roughCtx.createImageData(w, h);
  const isHydrangea = kind === 'hydrangea';
  const isGroundGrass = kind === 'groundGrass';
  const usesAlphaDilate = isHydrangea || isGroundGrass;
  const leafy = ['palm', 'monstera', 'crimson', 'bellLantern', 'garland', 'groundGrass'].includes(kind);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const p = y * w + x, i = p * 4;
    const cloud = fbm(x / 47, y / 47, seed), bristle = noise(x / 2.3, y / 19, seed + 77);
    const grain = hash(x, y, seed + 167);
    const luminance = (color.data[i] * 0.25 + color.data[i + 1] * 0.6 + color.data[i + 2] * 0.15) / 255;
    if (isHydrangea) {
      if (color.data[i + 3] > 0) {
        const hPigment = (cloud - 0.5) * 18 + (grain - 0.5) * 7;
        for (let k = 0; k < 3; k++) {
          color.data[i + k] = Math.max(0, Math.min(255, Math.round(color.data[i + k] + hPigment)));
        }
      }
      heights[p] = color.data[i + 3] >= 64 ? luminance * 0.52 + cloud * 0.22 + grain * 0.03 : 0;
      const matte = Math.max(0.88, Math.min(0.98, 0.96 - luminance * 0.08 + (cloud - 0.5) * 0.04));
      for (let k = 0; k < 3; k++) rough.data[i + k] = Math.round(matte * 255);
      rough.data[i + 3] = 255;
    } else if (isGroundGrass) {
      if (color.data[i + 3] > 0) {
        const gPigment = (cloud - 0.5) * 20 + (bristle - 0.5) * 10 + (grain - 0.5) * 7;
        for (let k = 0; k < 3; k++) {
          color.data[i + k] = Math.max(0, Math.min(255, Math.round(color.data[i + k] + gPigment)));
        }
      }
      heights[p] = color.data[i + 3] >= 64 ? luminance * 0.45 + cloud * 0.22 + bristle * 0.08 : 0;
      const matte = Math.max(0.68, Math.min(0.9, 0.86 - luminance * 0.16 + (cloud - 0.5) * 0.05));
      for (let k = 0; k < 3; k++) rough.data[i + k] = Math.round(matte * 255);
      rough.data[i + 3] = 255;
    } else {
      const pigment = (cloud - 0.5) * 30 + (bristle - 0.5) * 13 + (grain - 0.5) * 9;
      for (let k = 0; k < 3; k++) color.data[i + k] += pigment;
      if (kind === 'bark' && y > h * 0.63 && cloud > 0.51) {
        const moss = (y / h - 0.63) * (cloud - 0.51) * 3.5;
        color.data[i] *= 1 - moss * 0.5;
        color.data[i + 1] += moss * 28;
        color.data[i + 2] *= 1 - moss * 0.2;
      }
      heights[p] = luminance * 0.43 + cloud * 0.25 + bristle * 0.08 + grain * 0.035;
      const value = leafy ? 0.82 - luminance * 0.43 + (cloud - 0.5) * 0.09 : 0.91 - luminance * 0.17;
      const dew = leafy && grain > 0.9992 && luminance > 0.23;
      for (let k = 0; k < 3; k++) rough.data[i + k] = (dew ? 0.43 : Math.max(0.42, Math.min(0.92, value))) * 255;
      rough.data[i + 3] = 255;
      if (dew && color.data[i + 3] > 160) for (let k = 0; k < 3; k++) color.data[i + k] = Math.min(250, color.data[i + k] + 35);
    }
  }
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const p = y * w + x, i = p * 4;
    const leftIdx = y * w + Math.max(0, x - 1);
    const rightIdx = y * w + Math.min(w - 1, x + 1);
    const downIdx = Math.min(h - 1, y + 1) * w + x;
    const upIdx = Math.max(0, y - 1) * w + x;
    let dx;
    let dy;
    if (usesAlphaDilate) {
      const hC = heights[p];
      const hL = color.data[leftIdx * 4 + 3] >= 64 ? heights[leftIdx] : hC;
      const hR = color.data[rightIdx * 4 + 3] >= 64 ? heights[rightIdx] : hC;
      const hD = color.data[downIdx * 4 + 3] >= 64 ? heights[downIdx] : hC;
      const hU = color.data[upIdx * 4 + 3] >= 64 ? heights[upIdx] : hC;
      dx = (hL - hR) * (isHydrangea ? 2.45 : 2.15);
      dy = (hD - hU) * (isHydrangea ? 2.45 : 2.15);
    } else {
      dx = (heights[leftIdx] - heights[rightIdx]) * 2.1;
      dy = (heights[downIdx] - heights[upIdx]) * 2.1;
    }
    const inv = 1 / Math.hypot(dx, dy, 1);
    normals.data[i] = (dx * inv * 0.5 + 0.5) * 255;
    normals.data[i + 1] = (dy * inv * 0.5 + 0.5) * 255;
    normals.data[i + 2] = (inv * 0.5 + 0.5) * 255;
    normals.data[i + 3] = 255;
  }
  if (usesAlphaDilate) {
    dilateAlphaRgb(color.data, w, h, 96);
    const dataTex = new THREE.DataTexture(new Uint8Array(color.data), w, h, THREE.RGBAFormat, THREE.UnsignedByteType);
    dataTex.colorSpace = THREE.SRGBColorSpace;
    dataTex.flipY = true;
    dataTex.anisotropy = Math.min(maxAniso, 16);
    dataTex.generateMipmaps = true;
    dataTex.minFilter = THREE.LinearMipmapLinearFilter;
    dataTex.magFilter = THREE.LinearFilter;
    dataTex.needsUpdate = true;
    normalCtx.putImageData(normals, 0, 0);
    roughCtx.putImageData(rough, 0, 0);
    return {
      map: dataTex,
      normalMap: finalizeTexture(normalCanvas, maxAniso, false),
      roughnessMap: finalizeTexture(roughCanvas, maxAniso, false),
    };
  }
  ctx.putImageData(color, 0, 0); normalCtx.putImageData(normals, 0, 0); roughCtx.putImageData(rough, 0, 0);
  return { map: finalizeTexture(canvas, maxAniso, true), normalMap: finalizeTexture(normalCanvas, maxAniso, false), roughnessMap: finalizeTexture(roughCanvas, maxAniso, false) };
}

export function buildFloraGouacheTextures(maxAniso = 8) {
  const result = { ownedTextures: [] };
  const sizes = { palm: [512, 768], monstera: [512, 640], crimson: [512, 512], coral: [384, 640], hydrangea: [512, 512], lily: [512, 512], lotus: [384, 384], bellLantern: [384, 640], garland: [384, 640], groundGrass: [384, 256], bark: [256, 512], soil: [512, 256], stone: [512, 256], gold: [256, 256] };
  Object.entries(sizes).forEach(([kind, [w, h]], i) => {
    const seed = 821 + i * 317, rng = floraRng(seed), [canvas, ctx] = canvas2D(w, h);
    if (palette[kind]) paintBotanical(ctx, w, h, kind, rng);
    else paintSurface(ctx, w, h, kind, rng);
    result[kind] = finishSurface(canvas, ctx, kind, seed, maxAniso);
    result.ownedTextures.push(...Object.values(result[kind]));
  });
  return result;
}
