import * as THREE from 'three';
import {
  BOOKSHELF_FINISH_PALETTES,
  BOOKSHELF_LIMITS,
} from './bookshelfCustomContract.js';
import { setObjectLayerPass } from '../scene/SceneManager.js';

/**
 * 构建古铜色典籍分类铭牌纹理（用于每层书格前端护条铭牌）
 */
function buildBronzePlaqueTexture(finishId = 'walnut') {
  if (typeof document === 'undefined') return null;
  const W = 256;
  const H = 64;
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  const isIvory = finishId === 'ivory';
  const isEbony = finishId === 'ebony';
  const grad = ctx.createLinearGradient(0, 0, W, H);
  if (isIvory) {
    grad.addColorStop(0, '#a88749');
    grad.addColorStop(0.5, '#cfb06e');
    grad.addColorStop(1, '#927239');
  } else if (isEbony) {
    grad.addColorStop(0, '#8a6b38');
    grad.addColorStop(0.5, '#b9934f');
    grad.addColorStop(1, '#6f5328');
  } else {
    grad.addColorStop(0, '#7c6139');
    grad.addColorStop(0.5, '#9d7d4d');
    grad.addColorStop(1, '#68502e');
  }
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, W, H);

  ctx.strokeStyle = 'rgba(34, 23, 13, 0.72)';
  ctx.lineWidth = 3;
  ctx.strokeRect(7, 7, W - 14, H - 14);

  ctx.strokeStyle = 'rgba(235, 208, 152, 0.48)';
  ctx.lineWidth = 1.5;
  ctx.strokeRect(12, 12, W - 24, H - 24);

  for (const [rx, ry] of [
    [18, 18],
    [W - 18, 18],
    [18, H - 18],
    [W - 18, H - 18],
  ]) {
    ctx.fillStyle = '#3b2b18';
    ctx.beginPath();
    ctx.arc(rx, ry, 3, 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.strokeStyle = 'rgba(42, 28, 15, 0.65)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(46, H * 0.5);
  ctx.lineTo(W - 46, H * 0.5);
  ctx.stroke();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/**
 * 合并同一材质桶的静态建筑几何（统一转为非索引 + position/normal/uv，并释放中间几何）
 */
function mergeBucketGeometries(rawList) {
  if (!rawList || rawList.length === 0) return null;
  const normalized = [];
  let totalVerts = 0;

  for (let i = 0; i < rawList.length; i++) {
    const src = rawList[i];
    if (!src) continue;
    const g = src.index ? src.toNonIndexed() : src;
    if (g !== src) src.dispose();
    const pos = g.getAttribute('position');
    if (!pos || pos.count === 0) {
      g.dispose();
      continue;
    }
    if (!g.getAttribute('normal')) g.computeVertexNormals();
    if (!g.getAttribute('uv')) {
      const uvs = new Float32Array(pos.count * 2);
      for (let k = 0; k < pos.count; k++) {
        uvs[k * 2] = pos.getX(k) * 0.35 + pos.getZ(k) * 0.35;
        uvs[k * 2 + 1] = pos.getY(k) * 0.35;
      }
      g.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
    }
    normalized.push(g);
    totalVerts += pos.count;
  }

  if (totalVerts === 0) return null;

  const positions = new Float32Array(totalVerts * 3);
  const normals = new Float32Array(totalVerts * 3);
  const uvs = new Float32Array(totalVerts * 2);

  let offset = 0;
  for (let i = 0; i < normalized.length; i++) {
    const g = normalized[i];
    const p = g.getAttribute('position');
    const n = g.getAttribute('normal');
    const u = g.getAttribute('uv');
    const cnt = p.count;
    for (let k = 0; k < cnt; k++) {
      const i3 = (offset + k) * 3;
      const i2 = (offset + k) * 2;
      positions[i3] = p.getX(k);
      positions[i3 + 1] = p.getY(k);
      positions[i3 + 2] = p.getZ(k);
      normals[i3] = n.getX(k);
      normals[i3 + 1] = n.getY(k);
      normals[i3 + 2] = n.getZ(k);
      uvs[i2] = u.getX(k);
      uvs[i2 + 1] = u.getY(k);
    }
    offset += cnt;
    g.dispose();
  }

  const merged = new THREE.BufferGeometry();
  merged.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  merged.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
  merged.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  merged.computeBoundingBox();
  merged.computeBoundingSphere();
  return merged;
}

function createBoxPart(w, h, d, x, y, z, rotX = 0, rotY = 0, rotZ = 0) {
  const g = new THREE.BoxGeometry(w, h, d);
  if (rotX) g.rotateX(rotX);
  if (rotY) g.rotateY(rotY);
  if (rotZ) g.rotateZ(rotZ);
  g.translate(x, y, z);
  return g;
}

function createCylPart(rTop, rBot, h, segs, x, y, z, rotX = 0, rotZ = 0) {
  const g = new THREE.CylinderGeometry(rTop, rBot, h, segs);
  if (rotX) g.rotateX(rotX);
  if (rotZ) g.rotateZ(rotZ);
  g.translate(x, y, z);
  return g;
}

function createSpherePart(r, wSeg, hSeg, x, y, z) {
  const g = new THREE.SphereGeometry(r, wSeg, hSeg);
  g.translate(x, y, z);
  return g;
}

/**
 * 构建开间顶部装饰拱券拱肩（留出足够顶部净空，绝不遮挡或穿插格内精装书）
 * mode: 'gothic' (哥特尖拱) | 'baroque' (古典半圆拱) | 'conservatory' (弧角花窗拱)
 */
function createBayArchValance(spanW, dropCorner, dropCrown, depth, mode = 'gothic') {
  const hw = spanW * 0.5;
  const shape = new THREE.Shape();
  shape.moveTo(-hw, 0);
  shape.lineTo(hw, 0);
  shape.lineTo(hw, -dropCorner);

  const steps = 16;
  if (mode === 'gothic') {
    // 经典双圆心哥特尖券（lancet arch）轮廓
    for (let i = 0; i <= steps; i++) {
      const t = i / steps; // 0 -> 1 from right to center
      const x = hw * (1 - t);
      const archRise = Math.pow(Math.sin(t * Math.PI * 0.5), 0.72);
      const y = -dropCorner + (dropCorner - dropCrown) * archRise;
      shape.lineTo(x, y);
    }
    for (let i = 1; i <= steps; i++) {
      const t = i / steps; // 0 -> 1 from center to left
      const x = -hw * t;
      const archRise = Math.pow(Math.cos(t * Math.PI * 0.5), 0.72);
      const y = -dropCorner + (dropCorner - dropCrown) * archRise;
      shape.lineTo(x, y);
    }
  } else if (mode === 'baroque') {
    // 柔美古典三心/半圆拱券
    for (let i = 0; i <= steps * 2; i++) {
      const t = i / (steps * 2);
      const ang = t * Math.PI;
      const x = hw * Math.cos(ang);
      const y = -dropCorner + (dropCorner - dropCrown) * Math.sin(ang);
      shape.lineTo(x, y);
    }
  } else {
    // 植物园花窗法式扁拱（segmental conservatory arch）
    for (let i = 0; i <= steps * 2; i++) {
      const t = i / (steps * 2);
      const ang = t * Math.PI;
      const x = hw * Math.cos(ang);
      const y = -dropCorner + (dropCorner - dropCrown) * Math.pow(Math.sin(ang), 0.58);
      shape.lineTo(x, y);
    }
  }

  shape.closePath();
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth,
    bevelEnabled: false,
    curveSegments: 10,
  });
  geo.translate(0, 0, -depth * 0.5);
  return geo;
}

/**
 * 构建哥特尖顶山花（GOSICK 圣玛格丽特学园尖顶三角山墙 + 中央镂空四叶玫瑰孔）
 */
function createGothicGablePediment(width, height, depth) {
  const hw = width * 0.5;
  const shape = new THREE.Shape();
  shape.moveTo(-hw, 0);
  shape.lineTo(hw, 0);
  shape.quadraticCurveTo(hw * 0.44, height * 0.52, 0, height);
  shape.quadraticCurveTo(-hw * 0.44, height * 0.52, -hw, 0);
  shape.closePath();

  // 中央镂空圆玫瑰窗孔
  const roseR = Math.min(height * 0.24, width * 0.08);
  if (roseR >= 0.08) {
    const hole = new THREE.Path();
    hole.absarc(0, height * 0.36, roseR, 0, Math.PI * 2, true);
    shape.holes.push(hole);
  }

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth,
    bevelEnabled: true,
    bevelThickness: 0.018,
    bevelSize: 0.016,
    bevelSegments: 2,
    curveSegments: 12,
  });
  geo.translate(0, 0, -depth * 0.5);
  return geo;
}

/**
 * 构建巴洛克断山花涡卷侧翼（左右对称天鹅颈弧形山墙）
 */
function createBaroqueSwanWing(sideSign, innerX, outerX, baseH, peakH, depth) {
  const s = sideSign;
  const shape = new THREE.Shape();
  shape.moveTo(s * outerX, 0);
  shape.lineTo(s * innerX, 0);
  shape.lineTo(s * innerX, peakH * 0.86);
  shape.bezierCurveTo(
    s * (innerX + (outerX - innerX) * 0.22),
    peakH * 1.12,
    s * (innerX + (outerX - innerX) * 0.62),
    peakH * 0.58,
    s * outerX,
    baseH,
  );
  shape.closePath();

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth,
    bevelEnabled: true,
    bevelThickness: 0.016,
    bevelSize: 0.014,
    bevelSegments: 2,
    curveSegments: 14,
  });
  geo.translate(0, 0, -depth * 0.5);
  return geo;
}

/**
 * 创建与饰面绑定的古典木质/金属材质套组
 */
export function createBookshelfMaterials(textures, finishId = 'walnut', plaqueTex = null) {
  const pal = BOOKSHELF_FINISH_PALETTES[finishId] || BOOKSHELF_FINISH_PALETTES.walnut;
  const woodMap = textures?.walnutWoodMap || null;
  const woodBump = textures?.walnutWoodBumpMap || null;

  const wood = new THREE.MeshStandardMaterial({
    map: woodMap,
    bumpMap: woodBump,
    bumpScale: finishId === 'ivory' ? 0.014 : 0.032,
    color: pal.wood,
    roughness: pal.woodRoughness,
    metalness: 0.05,
  });

  const trim = new THREE.MeshStandardMaterial({
    map: woodMap,
    bumpMap: woodBump,
    bumpScale: finishId === 'ivory' ? 0.012 : 0.024,
    color: pal.trim,
    roughness: pal.trimRoughness,
    metalness: finishId === 'ivory' ? 0.08 : 0.06,
  });

  const darkInlay = new THREE.MeshStandardMaterial({
    color: pal.darkInlay,
    roughness: 0.78,
    metalness: 0.04,
  });

  const backPanel = new THREE.MeshStandardMaterial({
    map: woodMap,
    color: pal.backPanel,
    roughness: 0.88,
    metalness: 0.02,
  });

  const brass = new THREE.MeshStandardMaterial({
    color: pal.brass,
    roughness: 0.44,
    metalness: 0.64,
  });

  const bronze = new THREE.MeshStandardMaterial({
    color: pal.bronze,
    roughness: 0.50,
    metalness: 0.50,
  });

  const accent = new THREE.MeshStandardMaterial({
    color: pal.accent,
    roughness: 0.48,
    metalness: 0.62,
  });

  const plaque = new THREE.MeshStandardMaterial({
    map: plaqueTex,
    roughness: 0.38,
    metalness: 0.58,
  });

  return { wood, trim, darkInlay, backPanel, brass, bronze, accent, plaque };
}

/**
 * 构建 4 套欧式古典 / GOSICK 哥特风格书架建筑主体，合并为低 DrawCall 材质桶并挂入 targetGroup
 */
export function buildBookshelfArchitectureMeshes({
  targetGroup,
  textures,
  dims,
  styleId = 'imperial',
  finishId = 'walnut',
  hasRail = true,
}) {
  const { width: W, depth: D, height: H, shelfYs, sideThick, dividerThick, compartmentSpans, dividerXs } = dims;
  const bodyBottom = shelfYs[0];
  const bodyTop = shelfYs[shelfYs.length - 1];
  const bodyH = bodyTop - bodyBottom;
  const bodyCenterY = bodyBottom + bodyH * 0.5;
  const effectiveStyle = ['imperial', 'gothic_spire', 'baroque_arch', 'conservatory_low'].includes(styleId)
    ? styleId
    : 'imperial';

  const plaqueTex = buildBronzePlaqueTexture(finishId);
  const mats = createBookshelfMaterials(textures, finishId, plaqueTex);

  // 1. 底座柔焦地面接触闭塞阴影
  const baseAo = new THREE.Mesh(
    new THREE.PlaneGeometry(W * 1.18, D * 1.52),
    new THREE.MeshBasicMaterial({
      map: textures?.roundShadowMap || null,
      color: '#120a06',
      transparent: true,
      opacity: 0.72,
      depthWrite: false,
      depthTest: true,
    }),
  );
  baseAo.rotation.x = -Math.PI / 2;
  baseAo.position.set(0.06, 0.004, 0.09);
  baseAo.renderOrder = 8;
  targetGroup.add(baseAo);

  // 材质分桶（合并后每座书架建筑主体仅 ~7-8 个 draw call）
  const buckets = {
    wood: [],
    trim: [],
    darkInlay: [],
    backPanel: [],
    brass: [],
    bronze: [],
    accent: [],
    plaque: [],
    railBrass: [],
    railBronze: [],
  };

  const addBox = (bucket, w, h, d, x, y, z, rx = 0, ry = 0, rz = 0) => {
    buckets[bucket].push(createBoxPart(w, h, d, x, y, z, rx, ry, rz));
  };
  const addCyl = (bucket, rTop, rBot, h, segs, x, y, z, rx = 0, rz = 0) => {
    buckets[bucket].push(createCylPart(rTop, rBot, h, segs, x, y, z, rx, rz));
  };
  const addSphere = (bucket, r, x, y, z) => {
    buckets[bucket].push(createSpherePart(r, 10, 8, x, y, z));
  };

  // ==================== 2. 底座台基与护墙板裙座 (y: 0 -> 0.48) ====================
  addBox('darkInlay', W + 0.18, 0.12, D + 0.14, 0, 0.06, 0.02);
  addBox('wood', W + 0.11, 0.1, D + 0.08, 0, 0.17, 0.01);
  addBox('trim', W + 0.02, 0.22, D + 0.01, 0, 0.33, 0);

  for (let b = 0; b < compartmentSpans.length; b++) {
    const comp = compartmentSpans[b];
    const px = comp.midX;
    const panelW = Math.max(0.6, comp.width * 0.84);
    addBox('darkInlay', panelW, 0.14, 0.032, px, 0.32, D * 0.5 + 0.014);
    addBox('wood', panelW - 0.09, 0.095, 0.038, px, 0.32, D * 0.5 + 0.022);
    if (effectiveStyle === 'gothic_spire') {
      // 哥特三连盲拱裙座竖棂
      const ribs = 4;
      for (let r = 0; r < ribs; r++) {
        const rx = px + ((r / (ribs - 1)) - 0.5) * (panelW - 0.24);
        addBox('accent', 0.022, 0.105, 0.026, rx, 0.32, D * 0.5 + 0.042);
      }
    } else if (effectiveStyle === 'baroque_arch') {
      // 巴洛克描金双框与中心菱花徽扣
      addBox('accent', panelW - 0.14, 0.018, 0.018, px, 0.365, D * 0.5 + 0.042);
      addBox('accent', panelW - 0.14, 0.018, 0.018, px, 0.275, D * 0.5 + 0.042);
      addBox('brass', 0.072, 0.072, 0.022, px, 0.32, D * 0.5 + 0.044, 0, 0, Math.PI * 0.25);
    } else if (effectiveStyle === 'conservatory_low') {
      // 植物园纤细青铜花窗裙格
      addBox('bronze', panelW - 0.12, 0.018, 0.02, px, 0.32, D * 0.5 + 0.042);
      addBox('brass', 0.052, 0.052, 0.022, px, 0.32, D * 0.5 + 0.044, 0, 0, Math.PI * 0.25);
    } else {
      addBox('bronze', 0.06, 0.042, 0.02, px, 0.32, D * 0.5 + 0.042);
    }
  }

  // ==================== 3. 侧立板、中隔板与背板 ====================
  addBox('wood', sideThick, bodyH, D, -W * 0.5 + sideThick * 0.5, bodyCenterY, 0);
  addBox('wood', sideThick, bodyH, D, W * 0.5 - sideThick * 0.5, bodyCenterY, 0);
  for (let i = 0; i < dividerXs.length; i++) {
    addBox('wood', dividerThick, bodyH, D - 0.04, dividerXs[i], bodyCenterY, -0.01);
  }

  // 两侧外壁装饰板（按 4 种风格分化）
  for (const side of [-1, 1]) {
    const outerX = side * (W * 0.5 + 0.008);
    for (let tier = 0; tier < shelfYs.length - 1; tier++) {
      const y0 = shelfYs[tier] + 0.14;
      const y1 = shelfYs[tier + 1] - 0.14;
      const ph = y1 - y0;
      const py = (y0 + y1) * 0.5;
      if (effectiveStyle === 'conservatory_low') {
        // 植物园法式/哥特铁艺花窗格栅侧壁
        addBox('darkInlay', 0.022, ph, D * 0.74, outerX, py, -0.02);
        addBox('bronze', 0.032, ph - 0.08, 0.032, side * (W * 0.5 + 0.015), py, -0.02);
        addBox('bronze', 0.032, 0.032, D * 0.66, side * (W * 0.5 + 0.015), py, -0.02);
        // 侧壁交叉菱形花窗铁艺格
        addBox('accent', 0.022, ph * 0.62, 0.024, side * (W * 0.5 + 0.018), py, -0.02, 0.42, 0, 0);
        addBox('accent', 0.022, ph * 0.62, 0.024, side * (W * 0.5 + 0.018), py, -0.02, -0.42, 0, 0);
      } else if (effectiveStyle === 'gothic_spire') {
        // 哥特尖券侧壁护板
        addBox('darkInlay', 0.026, ph, D * 0.72, outerX, py, -0.02);
        addBox('trim', 0.032, ph - 0.14, D * 0.52, side * (W * 0.5 + 0.012), py, -0.02);
        addBox('accent', 0.024, ph - 0.24, 0.026, side * (W * 0.5 + 0.022), py, -0.02);
        addBox('accent', 0.024, 0.09, 0.09, side * (W * 0.5 + 0.022), y1 - 0.16, -0.02, Math.PI * 0.25, 0, 0);
      } else if (effectiveStyle === 'baroque_arch') {
        addBox('darkInlay', 0.024, ph, D * 0.72, outerX, py, -0.02);
        addBox('trim', 0.03, ph - 0.14, D * 0.56, side * (W * 0.5 + 0.012), py, -0.02);
        addBox('accent', 0.022, ph - 0.28, 0.022, side * (W * 0.5 + 0.02), py, -D * 0.22);
        addBox('accent', 0.022, ph - 0.28, 0.022, side * (W * 0.5 + 0.02), py, D * 0.18);
      } else {
        addBox('darkInlay', 0.024, ph, D * 0.72, outerX, py, -0.02);
        addBox('trim', 0.03, ph - 0.14, D * 0.56, side * (W * 0.5 + 0.012), py, -0.02);
      }
    }
  }

  // 背板与竖向护墙木条
  const backZ = -D * 0.5 + 0.036;
  addBox('backPanel', W - sideThick * 1.1, bodyH, 0.056, 0, bodyCenterY, backZ);
  for (let rx = -W * 0.44; rx <= W * 0.44; rx += 0.36) {
    if (dividerXs.some((dx) => Math.abs(rx - dx) < 0.12)) continue;
    addBox('darkInlay', 0.035, bodyH - 0.04, 0.024, rx, bodyCenterY, backZ + 0.032);
  }
  if (effectiveStyle === 'conservatory_low') {
    // 植物园背板细横棂，增强花窗阁通透层次
    for (let tier = 0; tier < shelfYs.length - 1; tier++) {
      const midY = (shelfYs[tier] + shelfYs[tier + 1]) * 0.5;
      addBox('bronze', W - sideThick * 2.1, 0.026, 0.024, 0, midY, backZ + 0.038);
    }
  }

  // ==================== 4. 正面古典壁柱 / 哥特束柱 / 巴洛克柱头 ====================
  const pilasterXs = [-W * 0.5 + sideThick * 0.52, ...dividerXs, W * 0.5 - sideThick * 0.52];
  const pilasterW = effectiveStyle === 'conservatory_low' ? 0.125 : 0.16;

  for (const px of pilasterXs) {
    if (effectiveStyle === 'gothic_spire') {
      // 哥特束柱（中央主柱 + 左右修长圆柱附柱 + 哥特环箍）
      addBox('trim', pilasterW * 0.88, bodyH, 0.072, px, bodyCenterY, D * 0.5 + 0.024);
      addCyl('trim', 0.034, 0.036, bodyH - 0.14, 10, px - 0.056, bodyCenterY, D * 0.5 + 0.05);
      addCyl('trim', 0.034, 0.036, bodyH - 0.14, 10, px + 0.056, bodyCenterY, D * 0.5 + 0.05);
      addCyl('accent', 0.018, 0.018, bodyH - 0.24, 8, px, bodyCenterY, D * 0.5 + 0.066);
      // 柱基与柱头叠级棱线
      addBox('wood', pilasterW + 0.048, 0.18, 0.108, px, bodyBottom + 0.09, D * 0.5 + 0.038);
      addBox('wood', pilasterW + 0.052, 0.16, 0.112, px, bodyTop - 0.08, D * 0.5 + 0.04);
      for (let ti = 1; ti < shelfYs.length; ti++) {
        const sy = shelfYs[ti];
        addBox('accent', pilasterW + 0.042, 0.046, 0.118, px, sy - 0.03, D * 0.5 + 0.044);
        addBox('wood', pilasterW + 0.024, 0.12, 0.098, px, sy - 0.11, D * 0.5 + 0.036);
      }
    } else if (effectiveStyle === 'baroque_arch') {
      // 巴洛克描金科林斯壁柱 + 双卷涡柱头
      addBox('trim', pilasterW, bodyH, 0.072, px, bodyCenterY, D * 0.5 + 0.024);
      addBox('accent', 0.018, bodyH - 0.34, 0.022, px - 0.052, bodyCenterY, D * 0.5 + 0.058);
      addBox('accent', 0.018, bodyH - 0.34, 0.022, px + 0.052, bodyCenterY, D * 0.5 + 0.058);
      addBox('wood', pilasterW + 0.046, 0.17, 0.096, px, bodyBottom + 0.085, D * 0.5 + 0.036);
      addBox('brass', pilasterW + 0.062, 0.065, 0.112, px, bodyTop - 0.055, D * 0.5 + 0.044);
      // 柱头左右鎏金涡卷圆球饰
      addSphere('accent', 0.036, px - 0.085, bodyTop - 0.095, D * 0.5 + 0.068);
      addSphere('accent', 0.036, px + 0.085, bodyTop - 0.095, D * 0.5 + 0.068);
      for (let ti = 1; ti < shelfYs.length; ti++) {
        const sy = shelfYs[ti];
        addBox('wood', pilasterW + 0.028, 0.13, 0.104, px, sy - 0.085, D * 0.5 + 0.038);
        addBox('accent', pilasterW + 0.038, 0.026, 0.112, px, sy - 0.018, D * 0.5 + 0.044);
      }
    } else if (effectiveStyle === 'conservatory_low') {
      // 植物园纤细古铜包边立柱 + 花蕾节箍
      addBox('trim', pilasterW, bodyH, 0.062, px, bodyCenterY, D * 0.5 + 0.02);
      addCyl('bronze', 0.02, 0.02, bodyH - 0.12, 8, px, bodyCenterY, D * 0.5 + 0.052);
      addBox('wood', pilasterW + 0.032, 0.14, 0.084, px, bodyBottom + 0.07, D * 0.5 + 0.028);
      addBox('bronze', pilasterW + 0.04, 0.11, 0.092, px, bodyTop - 0.055, D * 0.5 + 0.032);
      for (let ti = 1; ti < shelfYs.length; ti++) {
        const sy = shelfYs[ti];
        addBox('bronze', pilasterW + 0.028, 0.052, 0.086, px, sy - 0.035, D * 0.5 + 0.034);
      }
    } else {
      // 经典圣殿凹槽壁柱（100% 忠实原始设计）
      addBox('trim', pilasterW, bodyH, 0.068, px, bodyCenterY, D * 0.5 + 0.024);
      addBox('wood', pilasterW + 0.036, 0.16, 0.088, px, bodyBottom + 0.08, D * 0.5 + 0.032);
      addBox('wood', pilasterW + 0.042, 0.15, 0.092, px, bodyTop - 0.075, D * 0.5 + 0.034);
      for (const fx of [-0.038, 0, 0.038]) {
        addBox('darkInlay', 0.014, bodyH - 0.36, 0.018, px + fx, bodyCenterY, D * 0.5 + 0.054);
      }
      for (let ti = 1; ti < shelfYs.length; ti++) {
        const sy = shelfYs[ti];
        addBox('wood', pilasterW + 0.024, 0.14, 0.1, px, sy - 0.09, D * 0.5 + 0.036);
        addBox('trim', pilasterW - 0.02, 0.1, 0.064, px, sy - 0.19, D * 0.5 + 0.026);
      }
    }
  }

  // ==================== 5. 搁板 + 古铜铭牌 + 风格化顶拱与角撑 ====================
  const innerSpanW = W - sideThick * 2 + 0.04;
  for (let i = 0; i < shelfYs.length; i++) {
    const sy = shelfYs[i];
    addBox('wood', innerSpanW, 0.088, D - 0.02, 0, sy, 0.006);
    addBox('trim', innerSpanW + 0.05, 0.068, 0.052, 0, sy + 0.008, D * 0.5 + 0.014);
    addBox('darkInlay', innerSpanW + 0.02, 0.026, 0.04, 0, sy - 0.032, D * 0.5 + 0.008);

    for (let b = 0; b < compartmentSpans.length; b++) {
      const comp = compartmentSpans[b];
      addBox('bronze', 0.46, 0.064, 0.018, comp.midX, sy + 0.008, D * 0.5 + 0.042);
      addBox('plaque', 0.42, 0.05, 0.012, comp.midX, sy + 0.008, D * 0.5 + 0.048);
    }

    if (i > 0) {
      const isTopRowCeiling = i === shelfYs.length - 1;
      for (let b = 0; b < compartmentSpans.length; b++) {
        const comp = compartmentSpans[b];
        if (effectiveStyle === 'gothic_spire') {
          // 每一层均配纤巧哥特尖券拱肩（顶层更显赫，绝不低于 ceilingY - 0.24，零穿书）
          const dropCorner = isTopRowCeiling ? 0.25 : 0.17;
          const dropCrown = isTopRowCeiling ? 0.055 : 0.032;
          const archGeo = createBayArchValance(comp.width + 0.02, dropCorner, dropCrown, 0.054, 'gothic');
          archGeo.translate(comp.midX, sy - 0.044, D * 0.5 - 0.008);
          buckets.trim.push(archGeo);
          // 拱顶中央鎏金垂尖饰（pendant boss）
          addBox('accent', 0.042, 0.065, 0.048, comp.midX, sy - 0.044 - dropCrown - 0.01, D * 0.5 + 0.012, 0, 0, Math.PI * 0.25);
        } else if (effectiveStyle === 'baroque_arch') {
          if (isTopRowCeiling || i === shelfYs.length - 2) {
            const dropCorner = isTopRowCeiling ? 0.24 : 0.16;
            const dropCrown = isTopRowCeiling ? 0.05 : 0.028;
            const archGeo = createBayArchValance(comp.width + 0.02, dropCorner, dropCrown, 0.056, 'baroque');
            archGeo.translate(comp.midX, sy - 0.044, D * 0.5 - 0.006);
            buckets.trim.push(archGeo);
            // 古典鎏金拱心石（keystone）
            addBox('accent', 0.11, 0.115, 0.068, comp.midX, sy - 0.046 - dropCrown * 0.55, D * 0.5 + 0.024);
          } else {
            for (const side of [-1, 1]) {
              const cx = side < 0 ? comp.xMin + 0.065 : comp.xMax - 0.065;
              addBox('brass', 0.13, 0.032, 0.14, cx, sy - 0.052, D * 0.5 - 0.04);
              addBox('brass', 0.032, 0.14, 0.14, side < 0 ? comp.xMin + 0.016 : comp.xMax - 0.016, sy - 0.105, D * 0.5 - 0.04);
            }
          }
        } else if (effectiveStyle === 'conservatory_low') {
          const dropCorner = isTopRowCeiling ? 0.19 : 0.13;
          const dropCrown = 0.03;
          const archGeo = createBayArchValance(comp.width + 0.02, dropCorner, dropCrown, 0.034, 'conservatory');
          archGeo.translate(comp.midX, sy - 0.044, D * 0.5 - 0.004);
          buckets.bronze.push(archGeo);
          // 两侧锻铜小花环托
          for (const side of [-1, 1]) {
            addSphere('accent', 0.026, side < 0 ? comp.xMin + 0.06 : comp.xMax - 0.06, sy - 0.12, D * 0.5 + 0.016);
          }
        } else {
          // 经典铸铜雀替角撑
          for (const side of [-1, 1]) {
            const cx = side < 0 ? comp.xMin + 0.065 : comp.xMax - 0.065;
            addBox('bronze', 0.13, 0.032, 0.14, cx, sy - 0.052, D * 0.5 - 0.04);
            addBox('bronze', 0.032, 0.15, 0.14, side < 0 ? comp.xMin + 0.016 : comp.xMax - 0.016, sy - 0.11, D * 0.5 - 0.04);
          }
        }
      }
    }
  }

  // ==================== 6. 第 2 层前缘横贯式黄铜滑梯导轨（≥ 3 层且开启时渲染；单独分桶避免细杆阻挡底层藏书拾取） ====================
  if (hasRail && dims.tiers >= 3 && shelfYs.length > 1) {
    const railY = shelfYs[1] + 0.012;
    const railZ = D * 0.5 + 0.11;
    const railLen = W - 0.18;
    addCyl('railBrass', 0.024, 0.024, railLen, 14, 0, railY, railZ, 0, Math.PI * 0.5);

    const bracketCount = Math.max(3, dims.bays * 2 + 1);
    for (let k = 0; k < bracketCount; k++) {
      const t = bracketCount === 1 ? 0 : k / (bracketCount - 1) - 0.5;
      const bx = t * (W - 0.36);
      addBox('railBronze', 0.048, 0.056, 0.1, bx, railY, D * 0.5 + 0.062);
      addCyl('railBrass', 0.034, 0.034, 0.044, 10, bx, railY, railZ, 0, Math.PI * 0.5);
    }
    for (const endSgn of [-1, 1]) {
      addSphere('railBrass', 0.038, endSgn * (railLen * 0.5 + 0.02), railY, railZ);
    }
  }

  // ==================== 7. 顶部古典皇冠檐口 & 风格化建筑山花/尖塔/花栏杆 ====================
  // 公共基础叠级冠檐
  addBox('wood', W + 0.08, 0.12, D + 0.08, 0, H - 0.24, 0.015);
  for (let dx = -W * 0.48; dx <= W * 0.48; dx += 0.22) {
    addBox('trim', 0.095, 0.068, 0.06, dx, H - 0.18, D * 0.5 + 0.048);
  }
  addBox('trim', W + 0.18, 0.09, D + 0.14, 0, H - 0.12, 0.025);
  addBox('wood', W + 0.3, 0.11, D + 0.22, 0, H - 0.045, 0.038);

  const roofTopY = H + 0.01;

  if (effectiveStyle === 'gothic_spire') {
    // GOSICK 圣玛格丽特学园哥特顶冠：
    // 1) 每根壁柱上方耸立八角哥特尖塔尖顶（Pinnacles / Spires）
    for (let i = 0; i < pilasterXs.length; i++) {
      const px = pilasterXs[i];
      const isOuter = i === 0 || i === pilasterXs.length - 1;
      const spireH = isOuter ? 0.84 : 0.72;
      const baseW = isOuter ? 0.22 : 0.19;
      addBox('wood', baseW, 0.22, 0.22, px, roofTopY + 0.11, D * 0.5 + 0.01);
      addBox('accent', baseW + 0.03, 0.042, 0.25, px, roofTopY + 0.22, D * 0.5 + 0.01);
      addCyl('trim', 0.016, baseW * 0.42, spireH - 0.24, 6, px, roofTopY + 0.22 + (spireH - 0.24) * 0.5, D * 0.5 + 0.01);
      // 鎏金尖塔饰球与细针尖顶
      addSphere('accent', 0.042, px, roofTopY + spireH - 0.03, D * 0.5 + 0.01);
      addCyl('accent', 0.004, 0.016, 0.14, 6, px, roofTopY + spireH + 0.05, D * 0.5 + 0.01);
      // 后角呼应小尖顶（俯视立体感极强！）
      if (isOuter) {
        addBox('wood', 0.18, 0.18, 0.18, px, roofTopY + 0.09, -D * 0.5 + 0.08);
        addCyl('trim', 0.014, 0.072, 0.48, 6, px, roofTopY + 0.18 + 0.24, -D * 0.5 + 0.08);
        addSphere('accent', 0.032, px, roofTopY + 0.66, -D * 0.5 + 0.08);
      }
    }

    // 2) 中央宏伟哥特尖顶山花 + 镂空四叶玫瑰窗纹
    const gableW = Math.min(W * 0.62, 3.35);
    const gableH = 0.84;
    const gableGeo = createGothicGablePediment(gableW, gableH, 0.14);
    gableGeo.translate(0, roofTopY - 0.01, D * 0.5 - 0.04);
    buckets.trim.push(gableGeo);
    // 山花顶部鎏金十字花蕾尖顶
    addCyl('accent', 0.01, 0.028, 0.22, 8, 0, roofTopY + gableH + 0.08, D * 0.5 - 0.04);
    addSphere('accent', 0.044, 0, roofTopY + gableH + 0.02, D * 0.5 - 0.04);
    // 玫瑰窗内鎏金十字细棂
    const roseY = roofTopY + gableH * 0.36;
    const roseR = Math.min(gableH * 0.24, gableW * 0.08);
    if (roseR >= 0.08) {
      addBox('accent', roseR * 1.9, 0.022, 0.04, 0, roseY, D * 0.5 - 0.02);
      addBox('accent', 0.022, roseR * 1.9, 0.04, 0, roseY, D * 0.5 - 0.02);
      addBox('accent', roseR * 1.4, 0.018, 0.04, 0, roseY, D * 0.5 - 0.02, 0, 0, Math.PI * 0.25);
      addBox('accent', roseR * 1.4, 0.018, 0.04, 0, roseY, D * 0.5 - 0.02, 0, 0, -Math.PI * 0.25);
    }

    // 3) 顶面四周低矮哥特齿墙边栏（从俯视视角清晰可见精致层次）
    addBox('darkInlay', W - 0.18, 0.11, 0.07, 0, roofTopY + 0.055, -D * 0.5 + 0.08);
    for (const side of [-1, 1]) {
      addBox('darkInlay', 0.07, 0.11, D - 0.12, side * (W * 0.5 - 0.06), roofTopY + 0.055, 0.02);
    }
  } else if (effectiveStyle === 'baroque_arch') {
    // 凡尔赛巴洛克断山花涡卷山墙 + 中央鎏金纹章饰瓶 + 四角火焰饰瓶
    const outerX = Math.min(W * 0.45, 2.38);
    const innerX = Math.min(0.42, outerX * 0.26);
    for (const sgn of [-1, 1]) {
      const wing = createBaroqueSwanWing(sgn, innerX, outerX, 0.16, 0.58, 0.15);
      wing.translate(0, roofTopY - 0.01, D * 0.5 - 0.03);
      buckets.trim.push(wing);
      // 断山花内端鎏金涡卷圆饰
      addCyl('accent', 0.062, 0.062, 0.17, 12, sgn * innerX, roofTopY + 0.48, D * 0.5 - 0.03, Math.PI * 0.5, 0);
      // 檐口左右角巴洛克饰瓶（Urn Finials）
      const ux = sgn * (W * 0.5 - 0.08);
      addBox('wood', 0.2, 0.11, 0.2, ux, roofTopY + 0.055, D * 0.5 + 0.02);
      addCyl('accent', 0.082, 0.055, 0.16, 12, ux, roofTopY + 0.19, D * 0.5 + 0.02);
      addCyl('accent', 0.042, 0.082, 0.11, 12, ux, roofTopY + 0.32, D * 0.5 + 0.02);
      addSphere('brass', 0.046, ux, roofTopY + 0.4, D * 0.5 + 0.02);
    }
    // 中央鎏金盾徽底座 + 古典饰瓶（Cartouche Crest）
    addBox('wood', 0.52, 0.26, 0.19, 0, roofTopY + 0.13, D * 0.5 - 0.02);
    addBox('accent', 0.44, 0.04, 0.22, 0, roofTopY + 0.27, D * 0.5 - 0.02);
    addCyl('brass', 0.11, 0.072, 0.22, 14, 0, roofTopY + 0.39, D * 0.5 - 0.02);
    addCyl('accent', 0.048, 0.11, 0.14, 14, 0, roofTopY + 0.56, D * 0.5 - 0.02);
    addSphere('accent', 0.056, 0, roofTopY + 0.66, D * 0.5 - 0.02);
    // 顶板描金内嵌线条框（俯视质感高级）
    addBox('accent', W - 0.32, 0.024, 0.045, 0, roofTopY + 0.012, -D * 0.38);
    addBox('accent', W - 0.32, 0.024, 0.045, 0, roofTopY + 0.012, D * 0.22);
  } else if (effectiveStyle === 'conservatory_low') {
    // 空中植物园镂空花栏杆顶廊（三面围合护栏 + 菱格花窗栏柱 + 四角花蕾铜顶饰）
    const railH = 0.36;
    const postZFront = D * 0.5 + 0.02;
    const postZBack = -D * 0.5 + 0.04;
    const railTopY = roofTopY + railH;

    // 顶栏横扶手（前、左、右、后四边围成陈列顶台）
    addBox('bronze', W + 0.08, 0.042, 0.056, 0, railTopY, postZFront);
    addBox('bronze', W + 0.08, 0.042, 0.056, 0, railTopY, postZBack);
    addBox('accent', W + 0.04, 0.022, 0.036, 0, roofTopY + railH * 0.52, postZFront);
    for (const side of [-1, 1]) {
      const sx = side * (W * 0.5 + 0.02);
      addBox('bronze', 0.056, 0.042, D + 0.02, sx, railTopY, 0.02);
      addBox('accent', 0.036, 0.022, D - 0.04, sx, roofTopY + railH * 0.52, 0.02);
      // 四角立柱与植物花蕾黄铜顶饰
      for (const pz of [postZFront, postZBack]) {
        addBox('trim', 0.11, railH + 0.04, 0.11, sx, roofTopY + (railH + 0.04) * 0.5, pz);
        addSphere('accent', 0.048, sx, railTopY + 0.068, pz);
        addCyl('accent', 0.006, 0.026, 0.07, 8, sx, railTopY + 0.13, pz);
      }
      // 侧栏垂直小栏杆
      for (let z = -D * 0.32; z <= D * 0.34; z += 0.22) {
        addCyl('bronze', 0.015, 0.015, railH, 8, sx, roofTopY + railH * 0.5, z);
      }
    }
    // 前后花栏垂直细柱与菱形花饰
    const stepX = 0.28;
    for (let x = -W * 0.44; x <= W * 0.44 + 0.01; x += stepX) {
      addCyl('bronze', 0.016, 0.016, railH, 8, x, roofTopY + railH * 0.5, postZFront);
      addCyl('bronze', 0.014, 0.014, railH, 8, x, roofTopY + railH * 0.5, postZBack);
      if (Math.abs(x) < W * 0.4) {
        addBox('accent', 0.068, 0.068, 0.024, x + stepX * 0.5, roofTopY + railH * 0.52, postZFront, 0, 0, Math.PI * 0.25);
      }
    }
  }

  // 将所有非空材质桶合并为独立 Mesh 挂入 targetGroup
  const bucketOrder = [
    ['wood', mats.wood, true, true],
    ['trim', mats.trim, true, true],
    ['darkInlay', mats.darkInlay, true, true],
    ['backPanel', mats.backPanel, true, true],
    ['brass', mats.brass, true, true],
    ['bronze', mats.bronze, true, true],
    ['accent', mats.accent, true, true],
    ['plaque', mats.plaque, false, true],
    ['railBrass', mats.brass, true, false],
    ['railBronze', mats.bronze, true, false],
  ];

  for (let i = 0; i < bucketOrder.length; i++) {
    const [key, mat, castShadow, isSolid] = bucketOrder[i];
    const mergedGeo = mergeBucketGeometries(buckets[key]);
    if (!mergedGeo) continue;
    const mesh = new THREE.Mesh(mergedGeo, mat);
    mesh.name = `bookshelf-arch-${key}`;
    mesh.castShadow = castShadow;
    mesh.receiveShadow = true;
    if (isSolid) {
      mesh.userData.isBookshelfSolid = true;
    } else {
      mesh.userData.isBookshelfRail = true;
    }
    targetGroup.add(mesh);
  }

  return { plaqueTex, mats };
}

/**
 * 创建单座书架的 Layer 4 实景布置选框、正面朝向箭头、旋转手柄球与点击拾取代理盒
 */
export function createBookshelfStudioGizmo({ shelfId, dims }) {
  const { width: W, depth: D, totalHeight } = dims;
  const hx = W * 0.5 + BOOKSHELF_LIMITS.footprintPad;
  const hz = D * 0.5 + BOOKSHELF_LIMITS.footprintPad;

  const root = new THREE.Group();
  root.name = `bookshelf-studio-gizmo-${shelfId}`;
  root.visible = false;

  const GOLD_COLOR = new THREE.Color('#f0ca7d');
  const GOLD_SOFT = new THREE.Color('#d5b47a');
  const CRIMSON_COLOR = new THREE.Color('#eb5b5b');

  const frameMat = new THREE.MeshBasicMaterial({
    color: GOLD_COLOR.clone(),
    transparent: true,
    opacity: 0.88,
    depthWrite: false,
    depthTest: false,
  });

  const fillMat = new THREE.MeshBasicMaterial({
    color: GOLD_SOFT.clone(),
    transparent: true,
    opacity: 0.12,
    side: THREE.DoubleSide,
    depthWrite: false,
    depthTest: false,
  });

  const handleMat = new THREE.MeshBasicMaterial({
    color: new THREE.Color('#fff0c4'),
    transparent: true,
    opacity: 0.96,
    depthWrite: false,
    depthTest: false,
  });

  const ringMat = new THREE.MeshBasicMaterial({
    color: GOLD_COLOR.clone(),
    transparent: true,
    opacity: 0.9,
    side: THREE.DoubleSide,
    depthWrite: false,
    depthTest: false,
  });

  // 1. 地板半透明投影填充面
  const fillMesh = new THREE.Mesh(new THREE.PlaneGeometry(hx * 2, hz * 2), fillMat);
  fillMesh.rotation.x = -Math.PI / 2;
  fillMesh.position.y = 0.036;
  fillMesh.renderOrder = 40;
  fillMesh.raycast = () => {};
  root.add(fillMesh);

  // 2. 四周鎏金描边底框 + 四角装饰菱钻
  const borderT = 0.075;
  const borderY = 0.046;
  const borderGroup = new THREE.Group();
  const frontBar = new THREE.Mesh(new THREE.BoxGeometry(hx * 2 + borderT, 0.018, borderT), frameMat);
  frontBar.position.set(0, borderY, hz);
  const backBar = new THREE.Mesh(new THREE.BoxGeometry(hx * 2 + borderT, 0.018, borderT), frameMat);
  backBar.position.set(0, borderY, -hz);
  const leftBar = new THREE.Mesh(new THREE.BoxGeometry(borderT, 0.018, hz * 2 - borderT), frameMat);
  leftBar.position.set(-hx, borderY, 0);
  const rightBar = new THREE.Mesh(new THREE.BoxGeometry(borderT, 0.018, hz * 2 - borderT), frameMat);
  rightBar.position.set(hx, borderY, 0);
  borderGroup.add(frontBar, backBar, leftBar, rightBar);

  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      const tick = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.024, 0.16), frameMat);
      tick.position.set(sx * hx, borderY + 0.004, sz * hz);
      tick.rotation.y = Math.PI * 0.25;
      borderGroup.add(tick);
    }
  }
  borderGroup.traverse((o) => {
    o.renderOrder = 42;
    o.raycast = () => {};
  });
  root.add(borderGroup);

  // 3. 正面抽书开口方向指示箭头（指向 local +Z，rotateX(-PI/2) 令法线朝上 +Y、尖端指向 +Z）
  const chevronShape = new THREE.Shape();
  chevronShape.moveTo(0, -0.34);
  chevronShape.lineTo(0.28, 0.04);
  chevronShape.lineTo(0.14, 0.04);
  chevronShape.lineTo(0, -0.15);
  chevronShape.lineTo(-0.14, 0.04);
  chevronShape.lineTo(-0.28, 0.04);
  chevronShape.closePath();
  const chevronGeo = new THREE.ShapeGeometry(chevronShape);
  chevronGeo.rotateX(-Math.PI / 2);
  const chevronMesh = new THREE.Mesh(chevronGeo, frameMat);
  chevronMesh.position.set(0, 0.052, hz + 0.22);
  chevronMesh.renderOrder = 43;
  chevronMesh.raycast = () => {};
  root.add(chevronMesh);

  // 4. 正前方 360° 旋转手柄球（拖拽手柄可令书架正面直观朝向鼠标）
  const rotateHandleGroup = new THREE.Group();
  const handleZ = hz + 0.86;
  const stem = new THREE.Mesh(new THREE.BoxGeometry(0.052, 0.018, 0.62), frameMat);
  stem.position.set(0, 0.05, hz + 0.54);
  stem.renderOrder = 42;
  stem.raycast = () => {};
  rotateHandleGroup.add(stem);

  const ringMesh = new THREE.Mesh(new THREE.RingGeometry(0.17, 0.25, 28), ringMat);
  ringMesh.rotation.x = -Math.PI / 2;
  ringMesh.position.set(0, 0.06, handleZ);
  ringMesh.renderOrder = 44;
  ringMesh.raycast = () => {};
  rotateHandleGroup.add(ringMesh);

  const orbMesh = new THREE.Mesh(new THREE.OctahedronGeometry(0.16, 1), handleMat);
  orbMesh.position.set(0, 0.24, handleZ);
  orbMesh.renderOrder = 45;
  orbMesh.raycast = () => {};
  rotateHandleGroup.add(orbMesh);

  // 旋转手柄宽松点击代理球
  const rotateHitMat = new THREE.MeshBasicMaterial({ visible: false });
  const rotateHitMesh = new THREE.Mesh(new THREE.SphereGeometry(0.46, 10, 8), rotateHitMat);
  rotateHitMesh.position.set(0, 0.2, handleZ);
  rotateHitMesh.userData.studioShelfHit = {
    type: 'handle',
    handle: 'rotate',
    shelfId,
  };
  rotateHandleGroup.add(rotateHitMesh);
  root.add(rotateHandleGroup);

  // 5. 书架本体宽松点击拾取代理盒（便于在俯视视角直接点击任意书架）
  const bodyHitMat = new THREE.MeshBasicMaterial({ visible: false });
  const bodyHitMesh = new THREE.Mesh(new THREE.BoxGeometry(hx * 2, Math.max(2.6, totalHeight), hz * 2), bodyHitMat);
  bodyHitMesh.position.set(0, Math.max(2.6, totalHeight) * 0.5, 0);
  bodyHitMesh.userData.studioShelfHit = {
    type: 'body',
    shelfId,
  };
  root.add(bodyHitMesh);

  setObjectLayerPass(root, 4);

  const setState = ({ active = false, selected = false, invalid = false } = {}) => {
    root.visible = Boolean(active);
    if (!active) return;

    if (invalid) {
      frameMat.color.copy(CRIMSON_COLOR);
      frameMat.opacity = 0.95;
      fillMat.color.copy(CRIMSON_COLOR);
      fillMat.opacity = 0.24;
      ringMat.color.copy(CRIMSON_COLOR);
      handleMat.color.set('#ffd0d0');
    } else if (selected) {
      frameMat.color.copy(GOLD_COLOR);
      frameMat.opacity = 0.92;
      fillMat.color.copy(GOLD_SOFT);
      fillMat.opacity = 0.14;
      ringMat.color.copy(GOLD_COLOR);
      handleMat.color.set('#fff3d1');
    } else {
      frameMat.color.copy(GOLD_SOFT);
      frameMat.opacity = 0.3;
      fillMat.color.copy(GOLD_SOFT);
      fillMat.opacity = 0.04;
      ringMat.color.copy(GOLD_SOFT);
      handleMat.color.set('#e8cfa0');
    }

    rotateHandleGroup.visible = Boolean(selected);
    chevronMesh.visible = true;
  };

  return {
    root,
    rotateHitMesh,
    bodyHitMesh,
    orbMesh,
    setState,
  };
}
