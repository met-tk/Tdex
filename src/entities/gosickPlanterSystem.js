import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { getOBBOverlapSAT } from '../interaction/paperPhysics.js';
import { floraRng } from '../textures/floraGouacheTextures.js';
import { CUSTOM_PLANTER_LIMITS, PLANTER_KINDS, BRUSH_STYLES, sanitizeCustomPlanter, customPlanterToFootprint } from './floraCustomContract.js';

export const PLANTER = Object.freeze({ outerHalfW: 0.4, wallHalfW: 0.362, innerHalfW: 0.252, rimTopY: 0.54, soilY: 0.47, clearance: 0.075, maxSway: 0.085 });
const TAU = Math.PI * 2;
const GOLDEN_ANGLE = Math.PI * (3 - Math.sqrt(5));
const clamp = THREE.MathUtils.clamp;

function localXZ(fp, x, z) {
  const c = Math.cos(fp.rotY || 0), s = Math.sin(fp.rotY || 0), dx = x - fp.x, dz = z - fp.z;
  return { x: dx * c - dz * s, z: dx * s + dz * c };
}

export function worldXZ(fp, x, z) {
  const c = Math.cos(fp.rotY || 0), s = Math.sin(fp.rotY || 0);
  return { x: fp.x + x * c + z * s, z: fp.z - x * s + z * c };
}

export function containsFootprint(fp, x, z, pad = 0) {
  const p = localXZ(fp, x, z);
  return Math.abs(p.x) <= fp.hx + pad && Math.abs(p.z) <= fp.hz + pad;
}

export function footprintsOverlap(a, b, pad = 0) {
  return Boolean(getOBBOverlapSAT(a.x, a.z, a.rotY || 0, a.hx + pad, a.hz + pad, b.x, b.z, b.rotY || 0, b.hx, b.hz, 1e-8));
}

function isPlanterPoseValid(fp, shelves = [], otherPlanters = [], keepOutZones = []) {
  if (!fp || ![fp.x, fp.z, fp.rotY, fp.hx, fp.hz].every(Number.isFinite) || fp.hx <= 0 || fp.hz <= 0) return false;
  const limits = CUSTOM_PLANTER_LIMITS;
  return Math.abs(fp.x) <= limits.maxAbsX && Math.abs(fp.z) <= limits.maxAbsZ
    && !shelves.some(s => footprintsOverlap(fp, s, limits.shelfClearance))
    && !otherPlanters.some(p => (!fp.id || p.id !== fp.id) && (footprintsOverlap(fp, p, limits.siblingClearance) || footprintsOverlap(p, fp, limits.siblingClearance)))
    && !keepOutZones.some(p => footprintsOverlap(fp, p, 0.08));
}

function simplifyBrushPath(points, epsilon) {
  if (points.length < 3) return points;
  const keep = new Set([0, points.length - 1]), stack = [[0, points.length - 1]];
  while (stack.length) {
    const [start, end] = stack.pop(), a = points[start], b = points[end];
    const dx = b.x - a.x, dz = b.z - a.z, lengthSq = dx * dx + dz * dz;
    let farthest = -1, maxDistance = epsilon * epsilon;
    for (let i = start + 1; i < end; i++) {
      const p = points[i], t = lengthSq ? clamp(((p.x - a.x) * dx + (p.z - a.z) * dz) / lengthSq, 0, 1) : 0;
      const distance = (p.x - a.x - t * dx) ** 2 + (p.z - a.z - t * dz) ** 2;
      if (distance > maxDistance) { farthest = i; maxDistance = distance; }
    }
    if (farthest !== -1) { keep.add(farthest); stack.push([start, farthest], [farthest, end]); }
  }
  return [...keep].sort((a, b) => a - b).map(i => points[i]);
}

export function plantersFromBrushPath(worldPoints, { brushStyle = BRUSH_STYLES.MIXED, shelves = [], existingPlanters = [], keepOutZones = [], baseSeed = 400, maxAdd = 16 } = {}) {
  const points = [];
  for (const p of Array.isArray(worldPoints) ? worldPoints : []) {
    if (!p || !Number.isFinite(p.x) || !Number.isFinite(p.z)) continue;
    const last = points[points.length - 1];
    if (!last || Math.hypot(p.x - last.x, p.z - last.z) > 0.015) points.push({ x: p.x, z: p.z });
  }
  const specs = [], previewItems = [], occupied = existingPlanters.map(p => Number.isFinite(p.hx) ? p : customPlanterToFootprint(p));
  if (!points.length) return { specs, previewItems };
  const limit = Math.max(0, Math.min(Number.isFinite(maxAdd) ? Math.floor(maxAdd) : 16, CUSTOM_PLANTER_LIMITS.maxCount - occupied.length));
  const seed = Number.isFinite(baseSeed) ? Math.floor(baseSeed) : 400;
  const usedIds = new Set(occupied.map(p => p.id));
  const emit = (kind, x, z, rotY, length) => {
    let id = `brush-${seed}-${previewItems.length}`;
    while (usedIds.has(id)) id += '-b';
    usedIds.add(id);
    const spec = sanitizeCustomPlanter({ id, kind, x, z, rotY, length, seed: seed + previewItems.length * 37 });
    const fp = customPlanterToFootprint(spec);
    const valid = Math.abs(x) <= CUSTOM_PLANTER_LIMITS.maxAbsX && Math.abs(z) <= CUSTOM_PLANTER_LIMITS.maxAbsZ
      && specs.length < limit && isPlanterPoseValid(fp, shelves, occupied, keepOutZones);
    previewItems.push({ spec, valid });
    if (valid) { specs.push(spec); occupied.push(fp); }
  };
  const cumulative = [0];
  for (let i = 1; i < points.length; i++) cumulative.push(cumulative[i - 1] + Math.hypot(points[i].x - points[i - 1].x, points[i].z - points[i - 1].z));
  const total = cumulative[cumulative.length - 1];
  const sample = distance => {
    let i = 1;
    while (i < points.length - 1 && cumulative[i] < distance) i++;
    const a = points[i - 1] || points[0], b = points[i] || a;
    const t = cumulative[i] > cumulative[i - 1] ? (distance - cumulative[i - 1]) / (cumulative[i] - cumulative[i - 1]) : 0;
    return { x: a.x + (b.x - a.x) * t, z: a.z + (b.z - a.z) * t, rotY: Math.atan2(b.x - a.x, b.z - a.z) };
  };
  if (total < 0.75) {
    const p = sample(total * 0.5);
    emit(brushStyle === BRUSH_STYLES.TROUGH ? PLANTER_KINDS.TROUGH : PLANTER_KINDS.POT, p.x, p.z, p.rotY, 1.6);
  } else if (brushStyle === BRUSH_STYLES.POT) {
    for (let d = 0; d <= total; d += 1.18) {
      const p = sample(d), jitter = Math.sin(seed + previewItems.length * 2.399) * 0.12;
      emit(PLANTER_KINDS.POT, p.x, p.z, p.rotY + jitter);
    }
  } else {
    const mixed = brushStyle !== BRUSH_STYLES.TROUGH;
    const simplified = simplifyBrushPath(points, mixed ? 0.42 : 0.38);
    const pots = [];
    for (let i = 1; i < simplified.length; i++) {
      const a = simplified[i - 1], b = simplified[i], dx = b.x - a.x, dz = b.z - a.z;
      const distance = Math.hypot(dx, dz), rotY = Math.atan2(dx, dz);
      if (mixed && distance < 1.85) { pots.push({ x: (a.x + b.x) / 2, z: (a.z + b.z) / 2, rotY }); continue; }
      const inset = mixed ? 0.48 : 0, usable = distance - inset * 2;
      const count = Math.max(1, Math.ceil(usable / 4.2)), step = usable / count;
      for (let j = 0; j < count; j++) {
        const t = (inset + (j + 0.5) * step) / distance;
        emit(PLANTER_KINDS.TROUGH, a.x + dx * t, a.z + dz * t, rotY, clamp(step - 0.14, 1.2, 4.4));
      }
    }
    if (mixed) {
      for (let i = 0; i < simplified.length; i++) {
        const p = simplified[i], a = simplified[i - 1], b = simplified[i + 1];
        const turn = a && b ? Math.acos(clamp(((p.x - a.x) * (b.x - p.x) + (p.z - a.z) * (b.z - p.z)) / (Math.hypot(p.x - a.x, p.z - a.z) * Math.hypot(b.x - p.x, b.z - p.z)), -1, 1)) : Math.PI;
        if (turn > Math.PI / 5) pots.push({ ...p, rotY: b ? Math.atan2(b.x - p.x, b.z - p.z) : 0 });
      }
      for (const p of pots) emit(PLANTER_KINDS.POT, p.x, p.z, p.rotY);
    }
  }
  return { specs, previewItems };
}

export function solvePlanterLayout(clusters, spread, shelves) {
  const result = [];
  for (const sideTag of ['right', 'left', 'bottom', 'top']) {
    const members = clusters.filter(c => c.sideTag === sideTag);
    if (!members.length) continue;
    const vertical = sideTag === 'right' || sideTag === 'left';
    const maxLength = vertical ? 6.15 : 11.55;
    const length = Math.min(maxLength, 1.48 + members.length * (vertical ? 0.92 : 1.68) * (0.79 + spread * 0.18));
    const fp = {
      id: `gosick-${sideTag}`, sideTag, x: vertical ? (sideTag === 'right' ? 6.67 : -6.67) : 0,
      z: vertical ? 0.38 : sideTag === 'bottom' ? 4.32 : -5.4,
      rotY: vertical ? 0 : Math.PI / 2, hx: PLANTER.outerHalfW, hz: length * 0.5,
      topY: PLANTER.rimTopY, members,
    };
    // Restrict the long-axis interval before moving the narrow section outwards.
    if (vertical) fp.z = Math.min(fp.z, 3.48 - fp.hz);
    for (let iter = 0; iter < 1200; iter++) {
      if (!shelves.some(s => footprintsOverlap(fp, s, 0.205)) && !result.some(p => footprintsOverlap(fp, p, 0.06))) break;
      if (sideTag === 'top') fp.z -= 0.045;
      else if (vertical) {
        if (fp.hz > 1.3) { fp.hz -= 0.035; fp.z += 0.035; }
        else fp.x += sideTag === 'right' ? 0.045 : -0.045;
      } else fp.z += 0.045;
    }
    if (shelves.some(s => footprintsOverlap(fp, s, 0.2)) || result.some(p => footprintsOverlap(fp, p))) {
      members.forEach((cluster) => {
        cluster.planter = null;
      });
      continue;
    }
    members.sort((a, b) => (vertical ? a.baseZ - b.baseZ : a.baseX - b.baseX));
    const usableHalfL = fp.hz - 0.27;
    members.forEach((cluster, i) => {
      cluster.planter = fp;
      cluster.localZ = members.length === 1 ? 0 : -usableHalfL + (i + 0.5) * usableHalfL * 2 / members.length;
      cluster.rootHalfL = Math.min(0.48, usableHalfL / members.length - 0.025);
    });
    result.push(fp);
  }
  return result;
}

function addBox(parts, x, y, z, sx, sy, sz) {
  parts.push(new THREE.BoxGeometry(sx, sy, sz).translate(x, y, z));
}

function addTube(parts, points, radius = 0.008) {
  const curve = new THREE.CatmullRomCurve3(points);
  parts.push(new THREE.TubeGeometry(curve, Math.max(8, points.length * 3), radius, 5, false));
}

function mergeParts(parts) {
  if (!parts.length) return null;
  const merged = mergeGeometries(parts, false);
  parts.forEach(g => g.dispose());
  return merged;
}

function hashIdSeed(str) {
  let h = 2166136261 >>> 0;
  const s = String(str || 'planter');
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  return h || 1337;
}

function buildPlanterGrassGeometry(fp, isPot, innerL) {
  const rng = floraRng(hashIdSeed(fp.id) ^ (isPot ? 0x51a7 : 0x2c93));
  const innerLimX = PLANTER.innerHalfW - 0.008;
  const innerLimZ = (isPot ? 0.26 : innerL) - 0.008;

  const soilHeightAt = (x, z) => {
    if (isPot) {
      return PLANTER.soilY + 0.04
        * Math.cos(clamp(x / 0.26, -1, 1) * Math.PI * 0.5)
        * Math.cos(clamp(z / 0.26, -1, 1) * Math.PI * 0.5);
    }
    return PLANTER.soilY + 0.04 * Math.cos(clamp(x / PLANTER.innerHalfW, -1, 1) * Math.PI * 0.5);
  };

  const safeHalfX = Math.max(0.05, innerLimX - 0.042);
  const safeHalfZ = Math.max(0.05, innerLimZ - 0.045);
  const colsX = 3;
  const rowsZ = isPot ? 3 : Math.max(4, Math.round((safeHalfZ * 2) / 0.165));
  const tufts = [];

  for (let iz = 0; iz < rowsZ; iz++) {
    const tz = rowsZ === 1 ? 0 : -1 + ((iz + 0.5) / rowsZ) * 2;
    for (let ix = 0; ix < colsX; ix++) {
      const tx = colsX === 1 ? 0 : -1 + ((ix + 0.5) / colsX) * 2;
      const jitterX = (rng() - 0.5) * (safeHalfX * 0.42);
      const jitterZ = (rng() - 0.5) * (isPot ? safeHalfZ * 0.42 : Math.min(0.07, (safeHalfZ * 2) / rowsZ * 0.48));
      const x = clamp(tx * safeHalfX * 0.86 + jitterX, -safeHalfX, safeHalfX);
      const z = clamp(tz * safeHalfZ * 0.90 + jitterZ, -safeHalfZ, safeHalfZ);
      const edgeNorm = Math.max(Math.abs(x) / Math.max(0.05, safeHalfX), Math.abs(z) / Math.max(0.05, safeHalfZ));
      tufts.push({
        x,
        z,
        height: (0.12 + rng() * 0.075) * (1 - edgeNorm * 0.18),
        width: (0.14 + rng() * 0.068) * (1 - edgeNorm * 0.22),
        yaw: rng() * TAU,
        cards: isPot || (iz + ix) % 2 === 0 ? 3 : 2,
      });
    }
  }

  // Extra staggered infill tufts along the soil centerline for lush coverage from top-down view
  const centerCount = isPot ? 4 : Math.max(3, Math.round((safeHalfZ * 2) / 0.24));
  for (let i = 0; i < centerCount; i++) {
    const a = i * GOLDEN_ANGLE + rng() * 0.35;
    const x = clamp((isPot ? Math.cos(a) * safeHalfX * 0.52 : (rng() - 0.5) * safeHalfX * 0.84), -safeHalfX, safeHalfX);
    const z = clamp(
      isPot ? Math.sin(a) * safeHalfZ * 0.52 : -safeHalfZ * 0.86 + ((i + 0.5) / centerCount) * (safeHalfZ * 1.72) + (rng() - 0.5) * 0.06,
      -safeHalfZ,
      safeHalfZ,
    );
    tufts.push({
      x,
      z,
      height: 0.135 + rng() * 0.075,
      width: 0.155 + rng() * 0.062,
      yaw: rng() * TAU,
      cards: 3,
    });
  }

  const parts = [];
  for (const tuft of tufts) {
    const baseY = soilHeightAt(tuft.x, tuft.z) - 0.012;
    const edgePullX = -tuft.x / Math.max(0.06, innerLimX) * 0.022;
    const edgePullZ = isPot ? (-tuft.z / Math.max(0.06, innerLimZ) * 0.022) : 0;
    for (let c = 0; c < tuft.cards; c++) {
      const cardYaw = tuft.yaw + (c * Math.PI) / tuft.cards + (rng() - 0.5) * 0.24;
      const cosY = Math.cos(cardYaw);
      const sinY = Math.sin(cardYaw);
      const leanSign = c % 2 === 0 ? 1 : -1;
      // Splay blades gently outward so top-down (86.9 deg) and oblique (72 deg) views both see rich blades
      const splayOut = (0.038 + rng() * 0.032) * leanSign;
      const cupCurve = 0.016 + rng() * 0.013;
      const g = new THREE.PlaneGeometry(1, 1, 2, 3);
      const pos = g.attributes.position;
      const uv = g.attributes.uv;

      for (let k = 0; k < pos.count; k++) {
        const u = uv.getX(k);
        const v = uv.getY(k);
        const lateral = (u - 0.5) * tuft.width * (0.76 + v * 0.38);
        const out = splayOut * Math.pow(v, 1.32) + Math.abs(u - 0.5) * 2 * cupCurve * v * leanSign;
        let vx = tuft.x + cosY * lateral + sinY * out + edgePullX * v;
        let vz = tuft.z - sinY * lateral + cosY * out + edgePullZ * v;
        const archDrop = Math.pow(v, 2.2) * 0.02 + Math.abs(u - 0.5) * 0.012 * v;
        const vy = Math.max(PLANTER.soilY - 0.015, baseY + v * tuft.height - archDrop);

        // Convex inner-basin clamp guarantees zero vertex AND zero triangle-edge penetration into stone walls
        vx = clamp(vx, -innerLimX, innerLimX);
        vz = clamp(vz, -innerLimZ, innerLimZ);
        pos.setXYZ(k, vx, vy, vz);
      }
      g.computeVertexNormals();
      const nonIdx = g.index ? g.toNonIndexed() : g;
      if (nonIdx !== g) g.dispose();
      parts.push(nonIdx);
    }
  }
  return mergeParts(parts);
}

export function createPlanterMesh(fp, mats) {
  if (fp.kind === PLANTER_KINDS.POT) return createPotMesh(fp, mats);
  const root = new THREE.Group();
  root.name = fp.id;
  root.position.set(fp.x, 0, fp.z); root.rotation.y = fp.rotY;
  const stone = [], gold = [], recess = [];
  const L = fp.hz, W = PLANTER.wallHalfW;
  addBox(stone, 0, 0.027, 0, 0.8, 0.054, L * 2);
  addBox(stone, 0, 0.073, 0, 0.764, 0.038, L * 2 - 0.028);
  const innerL = L - 0.13;
  for (const side of [-1, 1]) {
    // The backing is set behind the pilasters; no solid box fills the niches.
    addBox(recess, side * 0.287, 0.282, 0, 0.07, 0.38, innerL * 2);
    addBox(stone, side * 0.321, 0.107, 0, 0.082, 0.035, innerL * 2);
    addBox(stone, side * 0.322, 0.444, 0, 0.08, 0.038, innerL * 2);
    addBox(stone, side * 0.321, 0.475, 0, 0.113, 0.036, innerL * 2);
    addBox(stone, side * 0.323, 0.516, 0, 0.142, 0.048, L * 2);
    const count = Math.max(3, Math.ceil((innerL * 2) / 0.36));
    const step = innerL * 2 / count, r = (step - 0.075) / 2;
    for (let i = 0; i < count; i++) {
      const z = -innerL + (i + 0.5) * step;
      addBox(stone, side * 0.331, 0.233, z - step * 0.5 + 0.025, 0.062, 0.248, 0.05);
      addBox(stone, side * 0.335, 0.127, z - step * 0.5 + 0.025, 0.073, 0.026, 0.075);
      addBox(stone, side * 0.335, 0.323, z - step * 0.5 + 0.025, 0.073, 0.022, 0.072);
      const arch = new THREE.Shape();
      arch.absarc(0, 0.265, r + 0.029, 0, Math.PI, false);
      arch.lineTo(-r, 0.265);
      arch.absarc(0, 0.265, r, Math.PI, 0, true);
      arch.closePath();
      const archGeo = new THREE.ExtrudeGeometry(arch, { depth: 0.044, bevelEnabled: false, curveSegments: 10 });
      archGeo.rotateY(Math.PI / 2);
      archGeo.translate(side > 0 ? 0.319 : -0.363, 0, z);
      // ExtrudeGeometry is non-indexed; make all parts consistent for merging.
      stone.push(archGeo);
      const shoulder = new THREE.Shape();
      shoulder.moveTo(-step / 2, 0.442); shoulder.lineTo(step / 2, 0.442);
      shoulder.lineTo(step / 2, 0.265); shoulder.lineTo(r + 0.029, 0.265);
      shoulder.absarc(0, 0.265, r + 0.029, 0, Math.PI, false);
      shoulder.lineTo(-step / 2, 0.265); shoulder.closePath();
      const sg = new THREE.ExtrudeGeometry(shoulder, { depth: 0.032, bevelEnabled: false, curveSegments: 10 });
      sg.rotateY(Math.PI / 2); sg.translate(side > 0 ? 0.31 : -0.342, 0, z); stone.push(sg);
    }
  }
  for (const s of [-1, 1]) {
    addBox(stone, 0, 0.294, s * (L - 0.072), W * 2, 0.4, 0.108);
    addBox(stone, 0, 0.516, s * (L - 0.058), 0.788, 0.048, 0.116);
    for (const side of [-1, 1]) {
      for (let j = -3; j <= 3; j++) {
        const points = [];
        for (let k = 0; k <= 7; k++) {
          const t = k / 7;
          points.push(new THREE.Vector3(side * (0.363 + Math.sin(t * Math.PI) * 0.01), 0.24 + t * 0.135, s * (L - 0.065) + j * 0.013 * t));
        }
        addTube(gold, points, 0.006);
      }
      for (const curl of [-1, 1]) {
        const points = [];
        for (let k = 0; k < 23; k++) {
          const a = k / 22 * Math.PI * 2.2, r = 0.035 * (1 - k / 28);
          points.push(new THREE.Vector3(side * 0.367, 0.19 + Math.sin(a) * r, s * (L - 0.08) + curl * (0.028 + Math.cos(a) * r)));
        }
        addTube(gold, points, 0.005);
      }
    }
  }
  for (const [parts, material] of [[stone, mats.stone], [recess, mats.recess], [gold, mats.gold]]) {
    const plain = parts.map(g => {
      if (!g.index) return g;
      const p = g.toNonIndexed(); g.dispose(); return p;
    });
    const mesh = new THREE.Mesh(mergeParts(plain), material);
    mesh.castShadow = true; mesh.receiveShadow = true; root.add(mesh);
  }
  const soilGeo = new THREE.PlaneGeometry(PLANTER.innerHalfW * 2, innerL * 2, 6, 16);
  soilGeo.rotateX(-Math.PI / 2);
  const soilPos = soilGeo.attributes.position;
  for (let i = 0; i < soilPos.count; i++) soilPos.setY(i, PLANTER.soilY + 0.04 * Math.cos(soilPos.getX(i) / PLANTER.innerHalfW * Math.PI / 2));
  soilGeo.computeVertexNormals();
  const soil = new THREE.Mesh(soilGeo, mats.soil); soil.receiveShadow = true; root.add(soil);
  if (mats.groundGrass) {
    const grassGeo = buildPlanterGrassGeometry(fp, false, innerL);
    if (grassGeo) {
      const grassMesh = new THREE.Mesh(grassGeo, mats.groundGrass);
      grassMesh.name = 'planter-ground-grass';
      grassMesh.castShadow = false;
      grassMesh.receiveShadow = true;
      root.add(grassMesh);
    }
  }
  for (let i = 0; i < 2; i++) {
    const g = new THREE.PlaneGeometry(0.8 + (i ? 0.24 : 0.08), L * 2 + (i ? 0.25 : 0.08));
    g.rotateX(-Math.PI / 2);
    const shadow = new THREE.Mesh(g, i ? mats.shadowSoft : mats.shadow);
    shadow.position.y = 0.002 + i * 0.001; root.add(shadow);
  }
  return root;
}

function createPotMesh(fp, mats) {
  const root = new THREE.Group();
  root.name = fp.id;
  root.position.set(fp.x, 0, fp.z); root.rotation.y = fp.rotY;
  const stone = [], recess = [], gold = [];
  addBox(stone, 0, 0.027, 0, 0.86, 0.054, 0.86);
  addBox(stone, 0, 0.073, 0, 0.814, 0.038, 0.814);
  for (let face = 0; face < 4; face++) {
    const angle = face * Math.PI / 2;
    const faceStone = [], faceRecess = [], faceGold = [];
    addBox(faceRecess, 0, 0.282, 0.302, 0.65, 0.38, 0.084);
    addBox(faceStone, 0, 0.112, 0.359, 0.72, 0.038, 0.075);
    for (const [y, width, height, depth] of [[0.447, 0.78, 0.035, 0.10], [0.478, 0.82, 0.026, 0.12], [0.516, 0.86, 0.048, 0.17]]) {
      const spanW = face % 2 === 0 ? width : Math.max(0.1, width - 2 * depth);
      addBox(faceStone, 0, y, 0.43 - depth / 2, spanW, height, depth);
    }
    const arch = new THREE.Shape();
    arch.absarc(0, 0.229, 0.211, 0, Math.PI, false);
    arch.lineTo(-0.178, 0.229); arch.absarc(0, 0.229, 0.178, Math.PI, 0, true); arch.closePath();
    faceStone.push(new THREE.ExtrudeGeometry(arch, { depth: 0.04, bevelEnabled: false, curveSegments: 16 }).translate(0, 0, 0.355));
    for (const side of [-1, 1]) {
      addBox(faceStone, side * 0.205, 0.177, 0.375, 0.045, 0.12, 0.04);
      addBox(faceStone, side * 0.348, 0.275, 0.371, 0.075, 0.32, 0.075);
      addBox(faceStone, side * 0.348, 0.126, 0.377, 0.10, 0.035, 0.088);
      addBox(faceStone, side * 0.348, 0.421, 0.377, 0.11, 0.036, 0.088);
      for (const curl of [-1, 1]) {
        const points = [];
        for (let k = 0; k <= 24; k++) {
          const t = k / 24, a = t * TAU * 1.2, r = 0.035 * (1 - t * 0.75);
          points.push(new THREE.Vector3(side * 0.348 + curl * (0.018 + Math.cos(a) * r), 0.285 + Math.sin(a) * r, 0.416));
        }
        addTube(faceGold, points, 0.005);
      }
      addTube(faceGold, [new THREE.Vector3(side * 0.348, 0.20, 0.413), new THREE.Vector3(side * 0.328, 0.31, 0.416), new THREE.Vector3(side * 0.348, 0.37, 0.413)], 0.006);
    }
    for (const [source, target] of [[faceStone, stone], [faceRecess, recess], [faceGold, gold]]) {
      for (const g of source) target.push(g.rotateY(angle));
    }
  }
  const soil = new THREE.PlaneGeometry(0.52, 0.52, 8, 8).rotateX(-Math.PI / 2);
  const pos = soil.attributes.position;
  for (let i = 0; i < pos.count; i++) pos.setY(i, PLANTER.soilY + 0.04 * Math.cos(pos.getX(i) / 0.26 * Math.PI / 2) * Math.cos(pos.getZ(i) / 0.26 * Math.PI / 2));
  soil.computeVertexNormals();
  const batches = [[stone, mats.stone], [recess, mats.recess], [gold, mats.gold], [[soil], mats.soil]];
  for (let i = 0; i < 2; i++) {
    const size = 0.86 + (i ? 0.25 : 0.08);
    batches.push([[new THREE.PlaneGeometry(size, size).rotateX(-Math.PI / 2).translate(0, 0.002 + i * 0.001, 0)], i ? mats.shadowSoft : mats.shadow]);
  }
  for (const [parts, material] of batches) {
    const plain = parts.map(g => { if (!g.index) return g; const p = g.toNonIndexed(); g.dispose(); return p; });
    const mesh = new THREE.Mesh(mergeParts(plain), material);
    mesh.castShadow = material !== mats.shadow && material !== mats.shadowSoft;
    mesh.receiveShadow = true; root.add(mesh);
  }
  if (mats.groundGrass) {
    const grassGeo = buildPlanterGrassGeometry(fp, true, 0.26);
    if (grassGeo) {
      const grassMesh = new THREE.Mesh(grassGeo, mats.groundGrass);
      grassMesh.name = 'planter-ground-grass';
      grassMesh.castShadow = false;
      grassMesh.receiveShadow = true;
      root.add(grassMesh);
    }
  }
  return root;
}

function rayExit(rx, rz, dx, dz, hx, hz) {
  const tx = Math.abs(dx) < 1e-9 ? Infinity : ((dx > 0 ? hx : -hx) - rx) / dx;
  const tz = Math.abs(dz) < 1e-9 ? Infinity : ((dz > 0 ? hz : -hz) - rz) / dz;
  return Math.max(0.001, Math.min(tx, tz));
}

function rimEnvelope(root, point, fp, radius = 0.018, maxSway = PLANTER.maxSway) {
  const dx = point.x - root.x, dz = point.z - root.z, r = Math.hypot(dx, dz);
  if (r < 1e-8) return PLANTER.soilY;
  const ux = dx / r, uz = dz / r;
  const dInner = rayExit(root.x, root.z, ux, uz, PLANTER.innerHalfW - radius - 0.025, fp.hz - 0.17 - radius);
  const dOuter = rayExit(root.x, root.z, ux, uz, fp.hx + radius + maxSway, fp.hz + radius + maxSway);
  if (r <= dInner) {
    const t = clamp(r / dInner, 0, 1);
    return PLANTER.soilY + (PLANTER.rimTopY + PLANTER.clearance + radius - PLANTER.soilY) * t * t * (3 - 2 * t);
  }
  if (r <= dOuter + 0.12) return PLANTER.rimTopY + PLANTER.clearance + radius;
  const t = clamp((r - dOuter - 0.12) / 0.25, 0, 1);
  return THREE.MathUtils.lerp(PLANTER.rimTopY + PLANTER.clearance + radius, 0.035 + radius, t * t * (3 - 2 * t));
}

export function pointInPlanterWall(fp, wx, y, wz, pad = 0) {
  if (y >= fp.topY + pad || y < 0) return false;
  const p = localXZ(fp, wx, wz);
  if (Math.abs(p.x) > fp.hx + pad || Math.abs(p.z) > fp.hz + pad) return false;
  return y < 0.092 + pad || Math.abs(p.x) > PLANTER.innerHalfW - pad || Math.abs(p.z) > (fp.kind === PLANTER_KINDS.POT ? 0.26 : fp.hz - 0.13) - pad;
}

function packRoots(count, halfL, seed) {
  const rng = floraRng(seed), roots = [];
  const halfW = PLANTER.innerHalfW - 0.045;
  for (let i = 0; i < count; i++) {
    const r = Math.sqrt((i + 0.5) / count), a = i * GOLDEN_ANGLE + rng() * 0.1;
    roots.push({ x: Math.cos(a) * r * halfW, z: Math.sin(a) * r * halfL, radius: i === 0 ? 0.047 : i % 4 === 0 ? 0.026 : 0.013 });
  }
  for (let iteration = 0; iteration < 12; iteration++) {
    for (let i = 0; i < roots.length; i++) for (let j = i + 1; j < roots.length; j++) {
      const a = roots[i], b = roots[j], dx = a.x - b.x, dz = a.z - b.z;
      const d = Math.hypot(dx, dz), min = a.radius + b.radius + 0.008;
      if (d < min) {
        const shift = (min - d) * 0.51 / Math.max(1e-6, d);
        a.x += dx * shift; a.z += dz * shift; b.x -= dx * shift; b.z -= dz * shift;
      }
    }
    roots.forEach(r => {
      r.x = clamp(r.x, -PLANTER.innerHalfW + r.radius + 0.025, PLANTER.innerHalfW - r.radius - 0.025);
      r.z = clamp(r.z, -halfL + r.radius + 0.04, halfL - r.radius - 0.04);
    });
  }
  return roots;
}

function relaxOrgans(organs, fp) {
  let adjustments = 0;
  const pt = { x: 0, z: 0 };
  for (let iteration = 0; iteration < 10; iteration++) {
    for (let i = 0; i < organs.length; i++) for (let j = i + 1; j < organs.length; j++) {
      const a = organs[i], b = organs[j];
      const ax = a.root.x + Math.sin(a.yaw) * a.reach;
      const az = a.root.z + Math.cos(a.yaw) * a.reach;
      const bx = b.root.x + Math.sin(b.yaw) * b.reach;
      const bz = b.root.z + Math.cos(b.yaw) * b.reach;
      const d = Math.hypot(ax - bx, a.height - b.height, az - bz);
      const min = (a.radius + b.radius) * 0.82;
      const sectorConflict = a.layer === b.layer && a.layer < 2 && Math.cos(a.yaw - b.yaw) > 0.93 && Math.abs(a.height - b.height) < 0.24;
      if (d >= min && !sectorConflict) continue;
      const step = clamp((min - d) * 0.13, 0.022, 0.12);
      const sign = Math.sin(a.yaw - b.yaw) >= 0 ? 1 : -1;
      a.yaw += sign * step; b.yaw -= sign * step;
      a.height = clamp(a.height + step * 0.35, a.minH, a.maxH);
      b.height = clamp(b.height - step * 0.3, b.minH, b.maxH);
      a.pitch = clamp(a.pitch + 0.012, -0.15, 0.3);
      b.pitch = clamp(b.pitch - 0.009, -0.15, 0.3);
      adjustments++;
    }
    for (const o of organs) {
      o.root.x = clamp(o.root.x, -PLANTER.innerHalfW + o.root.radius + 0.025, PLANTER.innerHalfW - o.root.radius - 0.025);
      o.root.z = clamp(o.root.z, -fp.hz + o.root.radius + 0.17, fp.hz - o.root.radius - 0.17);
      pt.x = o.root.x + Math.sin(o.yaw) * o.reach;
      pt.z = o.root.z + Math.cos(o.yaw) * o.reach;
      o.height = Math.max(o.height, rimEnvelope(o.root, pt, fp));
    }
  }
  return adjustments;
}

function shelfPlanes(fp, root, shelves) {
  const wr = worldXZ(fp, root.x, root.z), planes = [];
  const fc = Math.cos(fp.rotY || 0), fs = Math.sin(fp.rotY || 0);
  for (const shelf of shelves) {
    const p = localXZ(shelf, wr.x, wr.z);
    if (Math.hypot(wr.x - shelf.x, wr.z - shelf.z) > Math.hypot(shelf.hx, shelf.hz) + 4.7) continue;
    const dx = Math.abs(p.x) - shelf.hx, dz = Math.abs(p.z) - shelf.hz;
    const axis = dx > dz ? 'x' : 'z';
    const sign = Math.sign(p[axis]) || 1;
    const sc = Math.cos(shelf.rotY || 0), ss = Math.sin(shelf.rotY || 0);
    const wnx = axis === 'x' ? sign * sc : sign * ss;
    const wnz = axis === 'x' ? -sign * ss : sign * sc;
    const lnx = wnx * fc - wnz * fs;
    const lnz = wnx * fs + wnz * fc;
    const distToFace = sign * p[axis] - (axis === 'x' ? shelf.hx : shelf.hz);
    planes.push({ shelf, axis, sign, sc, ss, lnx, lnz, distToFace });
  }
  return planes;
}

function constrainYawContinuous(yaw, planes) {
  if (!planes.length) return yaw;
  let dx = Math.sin(yaw);
  let dz = Math.cos(yaw);
  let changed = false;
  for (let i = 0; i < planes.length; i++) {
    const pl = planes[i];
    if (pl.distToFace >= 2.25) continue;
    const dot = dx * pl.lnx + dz * pl.lnz;
    if (dot < 0) {
      dx -= 2 * dot * pl.lnx;
      dz -= 2 * dot * pl.lnz;
      changed = true;
    }
  }
  return changed ? Math.atan2(dx, dz) : yaw;
}

function constrainVertex(p, root, fp, planes, allPlanters) {
  const rimMaxY = PLANTER.rimTopY + PLANTER.clearance + 0.018;
  const checkOtherY = PLANTER.rimTopY + 0.14;
  const needPlanes = planes.length > 0 && p.y <= 7.65;
  const needOther = p.y < checkOtherY;
  if (p.y < rimMaxY) {
    p.y = Math.max(p.y, rimEnvelope(root, p, fp), 0.035);
  }
  if (!needPlanes && !needOther) return p;

  const fc = fp._cosY ?? (fp._cosY = Math.cos(fp.rotY || 0));
  const fs = fp._sinY ?? (fp._sinY = Math.sin(fp.rotY || 0));
  let wx = fp.x + p.x * fc + p.z * fs;
  let wz = fp.z - p.x * fs + p.z * fc;
  let movedXZ = false;

  if (needPlanes) {
    for (let i = 0; i < planes.length; i++) {
      const { shelf, axis, sign, sc, ss } = planes[i];
      const sdx = wx - shelf.x, sdz = wz - shelf.z;
      let qx = sdx * sc - sdz * ss;
      let qz = sdx * ss + sdz * sc;
      if (axis === 'x') {
        const bound = shelf.hx + 0.21 + PLANTER.maxSway;
        if (sign * qx < bound) {
          qx = sign * bound;
          wx = shelf.x + qx * sc + qz * ss;
          wz = shelf.z - qx * ss + qz * sc;
          movedXZ = true;
        }
      } else {
        const bound = shelf.hz + 0.21 + PLANTER.maxSway;
        if (sign * qz < bound) {
          qz = sign * bound;
          wx = shelf.x + qx * sc + qz * ss;
          wz = shelf.z - qx * ss + qz * sc;
          movedXZ = true;
        }
      }
    }
    if (movedXZ) {
      const ldx = wx - fp.x, ldz = wz - fp.z;
      p.x = ldx * fc - ldz * fs;
      p.z = ldx * fs + ldz * fc;
      if (p.y < rimMaxY) {
        p.y = Math.max(p.y, rimEnvelope(root, p, fp));
      }
    }
  }

  if (p.y < checkOtherY) {
    const pad = PLANTER.maxSway + 0.09;
    for (let i = 0; i < allPlanters.length; i++) {
      const other = allPlanters[i];
      if (other === fp) continue;
      const oc = other._cosY ?? (other._cosY = Math.cos(other.rotY || 0));
      const os = other._sinY ?? (other._sinY = Math.sin(other.rotY || 0));
      const odx = wx - other.x, odz = wz - other.z;
      const ox = odx * oc - odz * os;
      const oz = odx * os + odz * oc;
      if (Math.abs(ox) <= other.hx + pad && Math.abs(oz) <= other.hz + pad) {
        p.y = Math.max(p.y, other.topY + 0.14);
      }
    }
  }
  return p;
}

const STEM_TUBULAR_SEGS = 16;
const STEM_RADIAL_SEGS = 6;
const STEM_COS = new Float32Array(STEM_RADIAL_SEGS + 1);
const STEM_SIN = new Float32Array(STEM_RADIAL_SEGS + 1);
for (let j = 0; j <= STEM_RADIAL_SEGS; j++) {
  const a = (j / STEM_RADIAL_SEGS) * TAU;
  STEM_COS[j] = -Math.cos(a);
  STEM_SIN[j] = Math.sin(a);
}

let cachedTemplates = null;
function getOrganTemplates() {
  if (cachedTemplates) return cachedTemplates;
  const dummyCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 0, 0),
    new THREE.Vector3(0, 0.3, 0),
    new THREE.Vector3(0, 0.7, 0),
    new THREE.Vector3(0, 1, 0),
  ]);
  const stemGeo = new THREE.TubeGeometry(dummyCurve, STEM_TUBULAR_SEGS, 0.02, STEM_RADIAL_SEGS, false);
  const stemUV = stemGeo.attributes.uv;
  for (let i = 0; i < stemUV.count; i++) stemUV.setXY(i, stemUV.getY(i), stemUV.getX(i));

  const bloomGeo = new THREE.PlaneGeometry(1, 1, 8, 8);
  bloomGeo.rotateX(-Math.PI / 2);
  const bPos = bloomGeo.attributes.position;
  const bCount = bPos.count;
  const bloomGx = new Float32Array(bCount);
  const bloomGz = new Float32Array(bCount);
  const bloomWave = new Float32Array(bCount);
  for (let k = 0; k < bCount; k++) {
    const gx = bPos.getX(k), gz = bPos.getZ(k);
    bloomGx[k] = gx;
    bloomGz[k] = gz;
    bloomWave[k] = 0.15 * Math.sin(Math.min(1.3, Math.hypot(gx, gz) * 2) * Math.PI * 1.3);
  }

  const leafGeo = new THREE.PlaneGeometry(1, 1, 6, 24);
  const lUv = leafGeo.attributes.uv;
  const lCount = lUv.count;
  const leafU = new Float32Array(lCount);
  const leafT = new Float32Array(lCount);
  const leafSinPiT = new Float32Array(lCount);
  const leafTSq = new Float32Array(lCount);
  const leafTaper = new Float32Array(lCount);
  for (let k = 0; k < lCount; k++) {
    const t = lUv.getY(k);
    leafU[k] = lUv.getX(k) - 0.5;
    leafT[k] = t;
    leafSinPiT[k] = Math.sin(t * Math.PI);
    leafTSq[k] = t * t;
    leafTaper[k] = Math.min(1, t * 7 + 0.015);
  }

  cachedTemplates = {
    stemGeo,
    bloomGeo,
    bloomGx,
    bloomGz,
    bloomWave,
    leafGeo,
    leafU,
    leafT,
    leafSinPiT,
    leafTSq,
    leafTaper,
  };
  return cachedTemplates;
}

const _cPts = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
const _sPts = Array.from({ length: STEM_TUBULAR_SEGS + 1 }, () => new THREE.Vector3());
const _tVec = new THREE.Vector3();
const _nVec = new THREE.Vector3();
const _bVec = new THREE.Vector3();
const _pScratch = new THREE.Vector3();
const _qHeadTilt = new THREE.Quaternion();
const _eHeadTilt = new THREE.Euler();
const _mHeadTilt = new THREE.Matrix4();
const FAST_SAFE_Y = PLANTER.rimTopY + 0.141;

function computeNormalsFast(geo) {
  const pos = geo.attributes.position.array;
  const norm = geo.attributes.normal.array;
  const idx = geo.index.array;
  norm.fill(0);
  for (let i = 0, len = idx.length; i < len; i += 3) {
    const a = idx[i] * 3, b = idx[i + 1] * 3, c = idx[i + 2] * 3;
    const ax = pos[a], ay = pos[a + 1], az = pos[a + 2];
    const abx = pos[b] - ax, aby = pos[b + 1] - ay, abz = pos[b + 2] - az;
    const acx = pos[c] - ax, acy = pos[c + 1] - ay, acz = pos[c + 2] - az;
    const nx = aby * acz - abz * acy;
    const ny = abz * acx - abx * acz;
    const nz = abx * acy - aby * acx;
    norm[a] += nx; norm[a + 1] += ny; norm[a + 2] += nz;
    norm[b] += nx; norm[b + 1] += ny; norm[b + 2] += nz;
    norm[c] += nx; norm[c + 1] += ny; norm[c + 2] += nz;
  }
  for (let i = 0, len = norm.length; i < len; i += 3) {
    const nx = norm[i], ny = norm[i + 1], nz = norm[i + 2];
    const l2 = nx * nx + ny * ny + nz * nz;
    if (l2 > 1e-24) {
      const inv = 1 / Math.sqrt(l2);
      norm[i] = nx * inv; norm[i + 1] = ny * inv; norm[i + 2] = nz * inv;
    } else {
      norm[i] = 0; norm[i + 1] = 1; norm[i + 2] = 0;
    }
  }
  geo.attributes.normal.needsUpdate = true;
}

function writeStemVertices(outArr, vertexOffset, organ, headX, headY, headZ, fp, planes, allPlanters, localZ) {
  const noPlanes = planes.length === 0;
  _cPts[0].set(organ.root.x, PLANTER.soilY + 0.025, organ.root.z);
  _cPts[1].set(organ.root.x, 0.71, organ.root.z);
  _cPts[2].set((organ.root.x + headX) * 0.5, Math.max(0.77, organ.height * 0.7), (organ.root.z + headZ) * 0.5);
  _cPts[3].set(headX, headY, headZ);
  for (let i = 0; i < 4; i++) constrainVertex(_cPts[i], organ.root, fp, planes, allPlanters);

  for (let i = 0; i <= STEM_TUBULAR_SEGS; i++) {
    const u = (i / STEM_TUBULAR_SEGS) * 3;
    const seg = Math.min(2, Math.floor(u));
    const s = u - seg;
    const s2 = s * s, s3 = s2 * s;
    const p0 = _cPts[seg > 0 ? seg - 1 : 0];
    const p1 = _cPts[seg];
    const p2 = _cPts[seg + 1];
    const p3 = _cPts[seg < 2 ? seg + 2 : 3];
    _sPts[i].set(
      0.5 * (2 * p1.x + (-p0.x + p2.x) * s + (2 * p0.x - 5 * p1.x + 4 * p2.x - p3.x) * s2 + (-p0.x + 3 * p1.x - 3 * p2.x + p3.x) * s3),
      0.5 * (2 * p1.y + (-p0.y + p2.y) * s + (2 * p0.y - 5 * p1.y + 4 * p2.y - p3.y) * s2 + (-p0.y + 3 * p1.y - 3 * p2.y + p3.y) * s3),
      0.5 * (2 * p1.z + (-p0.z + p2.z) * s + (2 * p0.z - 5 * p1.z + 4 * p2.z - p3.z) * s2 + (-p0.z + 3 * p1.z - 3 * p2.z + p3.z) * s3),
    );
  }

  const radius = organ.root.radius;
  for (let i = 0; i <= STEM_TUBULAR_SEGS; i++) {
    const prev = _sPts[i > 0 ? i - 1 : 0];
    const next = _sPts[i < STEM_TUBULAR_SEGS ? i + 1 : STEM_TUBULAR_SEGS];
    _tVec.subVectors(next, prev);
    if (_tVec.lengthSq() < 1e-10) _tVec.set(0, 1, 0);
    else _tVec.normalize();

    if (i === 0) {
      if (Math.abs(_tVec.x) < 0.8) _nVec.set(1, 0, 0);
      else _nVec.set(0, 0, 1);
      _nVec.addScaledVector(_tVec, -_nVec.dot(_tVec)).normalize();
    } else {
      _nVec.addScaledVector(_tVec, -_nVec.dot(_tVec));
      if (_nVec.lengthSq() < 1e-10) {
        if (Math.abs(_tVec.x) < 0.8) _nVec.set(1, 0, 0);
        else _nVec.set(0, 0, 1);
        _nVec.addScaledVector(_tVec, -_nVec.dot(_tVec));
      }
      _nVec.normalize();
    }
    _bVec.crossVectors(_tVec, _nVec).normalize();

    const center = _sPts[i];
    const cx = center.x, cy = center.y, cz = center.z;
    const nx = _nVec.x, ny = _nVec.y, nz = _nVec.z;
    const bx = _bVec.x, by = _bVec.y, bz = _bVec.z;
    const rowBase = vertexOffset + i * (STEM_RADIAL_SEGS + 1);
    for (let j = 0; j <= STEM_RADIAL_SEGS; j++) {
      const c = STEM_COS[j], s = STEM_SIN[j];
      const vx = cx + radius * (c * nx + s * bx);
      const vy = cy + radius * (c * ny + s * by);
      const vz = cz + radius * (c * nz + s * bz);
      const idx = (rowBase + j) * 3;
      if (noPlanes && vy >= FAST_SAFE_Y) {
        outArr[idx] = vx;
        outArr[idx + 1] = vy;
        outArr[idx + 2] = vz - localZ;
      } else {
        _pScratch.set(vx, vy, vz);
        constrainVertex(_pScratch, organ.root, fp, planes, allPlanters);
        outArr[idx] = _pScratch.x;
        outArr[idx + 1] = _pScratch.y;
        outArr[idx + 2] = _pScratch.z - localZ;
      }
    }
  }
}

function buildHydrangeaUnitHead(phase, clusterSeed) {
  const hRng = floraRng(((clusterSeed * 73856093) ^ (Math.round(phase * 10000) * 19349663)) >>> 0);
  const parts = [];
  const up = new THREE.Vector3(0, 1, 0);
  const tangent = new THREE.Vector3();
  const qSpin = new THREE.Quaternion();
  const qTilt = new THREE.Quaternion();
  const v = new THREE.Vector3();
  const col = new THREE.Color();

  const makeTuft = ({ width, segs, domeH, ruffle, ox, oy, oz, azim, tilt, spin, tintHex }) => {
    const g = new THREE.PlaneGeometry(width, width, segs, segs);
    g.rotateX(-Math.PI / 2);
    const p = g.attributes.position;
    const colors = new Float32Array(p.count * 3);
    col.set(tintHex);
    qSpin.setFromAxisAngle(up, spin);
    tangent.set(Math.cos(azim), 0, -Math.sin(azim));
    qTilt.setFromAxisAngle(tangent, tilt);

    for (let k = 0; k < p.count; k++) {
      const lx = p.getX(k);
      const lz = p.getZ(k);
      const rn = Math.min(1.25, Math.hypot(lx, lz) / (width * 0.5));
      const ly =
        domeH * Math.max(0, 1 - rn * rn * 0.82) +
        ruffle * Math.sin(Math.atan2(lz, lx) * 5 + spin) * rn * rn;
      v.set(lx, ly, lz).applyQuaternion(qSpin).applyQuaternion(qTilt);
      p.setXYZ(k, ox + v.x, oy + v.y, oz + v.z);

      const shade = clamp(0.92 + 0.12 * (1 - rn * 0.65), 0.88, 1.0);
      colors[k * 3] = col.r * shade;
      colors[k * 3 + 1] = col.g * shade;
      colors[k * 3 + 2] = col.b * shade;
    }
    g.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    return g;
  };

  for (let i = 0; i < 5; i++) {
    const azim = (i * TAU) / 5 + hRng() * 0.25;
    const dist = 0.23;
    parts.push(makeTuft({
      width: 0.48 + hRng() * 0.06,
      segs: 3,
      domeH: 0.095,
      ruffle: 0.014,
      ox: Math.sin(azim) * dist,
      oy: 0.04,
      oz: Math.cos(azim) * dist,
      azim,
      tilt: 0.42 + hRng() * 0.12,
      spin: hRng() * TAU,
      tintHex: i % 2 === 0 ? '#8ca3dd' : '#999ee0',
    }));
  }

  const midTints = ['#c5d6fa', '#d4cdf7', '#bcd3fc'];
  for (let i = 0; i < 5; i++) {
    const azim = ((i + 0.5) * TAU) / 5 + hRng() * 0.22;
    const dist = 0.165;
    parts.push(makeTuft({
      width: 0.46 + hRng() * 0.06,
      segs: 3,
      domeH: 0.105,
      ruffle: 0.015,
      ox: Math.sin(azim) * dist,
      oy: 0.13,
      oz: Math.cos(azim) * dist,
      azim,
      tilt: 0.26 + hRng() * 0.10,
      spin: hRng() * TAU,
      tintHex: midTints[i % midTints.length],
    }));
  }

  const capAzimA = hRng() * TAU;
  parts.push(makeTuft({
    width: 0.52,
    segs: 4,
    domeH: 0.115,
    ruffle: 0.016,
    ox: Math.sin(capAzimA) * 0.035,
    oy: 0.19,
    oz: Math.cos(capAzimA) * 0.035,
    azim: capAzimA,
    tilt: 0.08,
    spin: hRng() * TAU,
    tintHex: '#e2ecff',
  }));
  const capAzimB = capAzimA + 0.9;
  parts.push(makeTuft({
    width: 0.36,
    segs: 3,
    domeH: 0.095,
    ruffle: 0.014,
    ox: Math.sin(capAzimB) * 0.02,
    oy: 0.24,
    oz: Math.cos(capAzimB) * 0.02,
    azim: capAzimB,
    tilt: 0.12,
    spin: hRng() * TAU + 0.9,
    tintHex: '#f5f9ff',
  }));

  const accentTints = ['#ebf3ff', '#e6e2ff', '#d9e9ff'];
  for (let i = 0; i < 6; i++) {
    const azim = (i * TAU) / 6 + hRng() * 0.36;
    const dist = 0.14 + hRng() * 0.17;
    parts.push(makeTuft({
      width: 0.24 + hRng() * 0.06,
      segs: 2,
      domeH: 0.065,
      ruffle: 0.012,
      ox: Math.sin(azim) * dist,
      oy: 0.17 + hRng() * 0.11,
      oz: Math.cos(azim) * dist,
      azim,
      tilt: 0.30 + hRng() * 0.32,
      spin: hRng() * TAU,
      tintHex: accentTints[i % accentTints.length],
    }));
  }

  const merged = mergeParts(parts);
  const unitPositions = merged.attributes.position.array.slice();
  return { geometry: merged, unitPositions };
}

function writeHydrangeaVertices(outArr, vertexOffset, unitPos, organ, headX, headY, headZ, organScale, fp, planes, allPlanters, localZ) {
  const noPlanes = planes.length === 0;
  const cosY = Math.cos(organ.yaw), sinY = Math.sin(organ.yaw);
  const hasHeadTilt = Boolean(organ.bloomTiltX || organ.bloomTiltZ);
  let m00 = 1, m01 = 0, m02 = 0, m10 = 0, m11 = 1, m12 = 0, m20 = 0, m21 = 0, m22 = 1;
  if (hasHeadTilt) {
    _eHeadTilt.set(organ.bloomTiltX || 0, 0, organ.bloomTiltZ || 0, 'XYZ');
    _qHeadTilt.setFromEuler(_eHeadTilt);
    const e = _mHeadTilt.makeRotationFromQuaternion(_qHeadTilt).elements;
    m00 = e[0]; m10 = e[1]; m20 = e[2];
    m01 = e[4]; m11 = e[5]; m21 = e[6];
    m02 = e[8]; m12 = e[9]; m22 = e[10];
  }
  const vCount = unitPos.length / 3;
  for (let k = 0; k < vCount; k++) {
    const ux = unitPos[k * 3] * organScale;
    const uy = unitPos[k * 3 + 1] * organScale;
    const uz = unitPos[k * 3 + 2] * organScale;
    const rx = ux * cosY + uz * sinY;
    const rz = -ux * sinY + uz * cosY;
    const vx = headX + (hasHeadTilt ? m00 * rx + m01 * uy + m02 * rz : rx);
    const vy = headY + (hasHeadTilt ? m10 * rx + m11 * uy + m12 * rz : uy);
    const vz = headZ + (hasHeadTilt ? m20 * rx + m21 * uy + m22 * rz : rz);
    const idx = (vertexOffset + k) * 3;
    if (noPlanes && vy >= FAST_SAFE_Y) {
      outArr[idx] = vx;
      outArr[idx + 1] = vy;
      outArr[idx + 2] = vz - localZ;
    } else {
      _pScratch.set(vx, vy, vz);
      constrainVertex(_pScratch, organ.root, fp, planes, allPlanters);
      outArr[idx] = _pScratch.x;
      outArr[idx + 1] = _pScratch.y;
      outArr[idx + 2] = _pScratch.z - localZ;
    }
  }
}

function writeBloomVertices(outArr, vertexOffset, tpl, organ, headX, headY, headZ, organScale, fp, planes, allPlanters, localZ) {
  const noPlanes = planes.length === 0;
  const size = (organ.kind === 'lily' ? 0.83 : 0.7) * organScale;
  const cosY = Math.cos(organ.yaw), sinY = Math.sin(organ.yaw);
  const slopeX = 0.16 + organ.bloomTiltX;
  const slopeZ = organ.bloomTiltZ;
  const gx = tpl.bloomGx, gz = tpl.bloomGz, wave = tpl.bloomWave;
  const count = gx.length;
  const sm = organ.scaleMult;
  for (let k = 0; k < count; k++) {
    const x = gx[k] * size;
    const z = gz[k] * size;
    const vx = headX + x * cosY + z * sinY;
    const vy = headY + wave[k] * sm + x * slopeX + z * slopeZ;
    const vz = headZ - x * sinY + z * cosY;
    const idx = (vertexOffset + k) * 3;
    if (noPlanes && vy >= FAST_SAFE_Y) {
      outArr[idx] = vx;
      outArr[idx + 1] = vy;
      outArr[idx + 2] = vz - localZ;
    } else {
      _pScratch.set(vx, vy, vz);
      constrainVertex(_pScratch, organ.root, fp, planes, allPlanters);
      outArr[idx] = _pScratch.x;
      outArr[idx + 1] = _pScratch.y;
      outArr[idx + 2] = _pScratch.z - localZ;
    }
  }
}

function writeLeafVertices(outArr, vertexOffset, tpl, organ, headX, headY, headZ, organScale, fp, planes, allPlanters, localZ) {
  const noPlanes = planes.length === 0;
  const length = (organ.layer === 0 ? 2.15 : organ.layer === 1 ? 1.55 : 1.15) * organScale * organ.lengthRatio;
  const width = (organ.kind === 'palm' ? 0.94 : organ.layer === 3 ? 0.46 : 1.18) * organScale / Math.sqrt(organ.lengthRatio);
  const cosY = Math.cos(organ.yaw), sinY = Math.sin(organ.yaw);
  const cosR = Math.cos(organ.roll), sinR = Math.sin(organ.roll);
  const archScale = clamp(0.75 + 0.25 * organ.scaleMult, 0.6, 1.12);
  const isLayer3 = organ.layer === 3;
  const archBase = organ.layer === 0 ? 0.63 : 0.46;
  const slopeTerm = organ.kind === 'coral' ? 0.9 * archScale : organ.pitch;
  const lU = tpl.leafU, lT = tpl.leafT, lSin = tpl.leafSinPiT, lTSq = tpl.leafTSq, lTaper = tpl.leafTaper;
  const count = lU.length;
  for (let k = 0; k < count; k++) {
    const rawCross = lU[k] * width * lTaper[k];
    const cross = rawCross * cosR;
    const rollY = rawCross * sinR;
    const along = length * lT[k];
    const vy = isLayer3
      ? headY + lSin[k] * 0.22 * archScale - lTSq[k] * 0.59 * archScale + rollY
      : headY + lSin[k] * archBase * archScale + lT[k] * slopeTerm + Math.abs(cross) * 0.08 + rollY;
    const vx = headX + sinY * along + cosY * cross;
    const vz = headZ + cosY * along - sinY * cross;
    const idx = (vertexOffset + k) * 3;
    if (noPlanes && vy >= FAST_SAFE_Y) {
      outArr[idx] = vx;
      outArr[idx + 1] = vy;
      outArr[idx + 2] = vz - localZ;
    } else {
      _pScratch.set(vx, vy, vz);
      constrainVertex(_pScratch, organ.root, fp, planes, allPlanters);
      outArr[idx] = _pScratch.x;
      outArr[idx + 1] = _pScratch.y;
      outArr[idx + 2] = _pScratch.z - localZ;
    }
  }
}

function parseFiniteClamp(val, fallback, min, max) {
  if (val === null || val === undefined || val === '') return clamp(fallback, min, max);
  const num = Number(val);
  return clamp(Number.isFinite(num) ? num : fallback, min, max);
}

export function buildClusterGeometry(cluster, spread, density, shelves, allPlanters, variation = {}) {
  const rng = floraRng(cluster.seed), fp = cluster.planter;
  const organCount = fp.kind === PLANTER_KINDS.POT ? Math.max(8, Math.min(16, 8 + Math.round(density * 5))) : 12 + Math.round(density * 11);
  const roots = packRoots(organCount, fp.kind === PLANTER_KINDS.POT ? Math.min(cluster.rootHalfL, 0.22) : cluster.rootHalfL, cluster.seed);
  const organs = [], baseOrgans = [], scale = 0.72 + spread * 0.24;
  const clusterVarRng = floraRng(((cluster.seed * 1597334677) ^ 0x9e3779b9) >>> 0);
  const clusterRotBias = (clusterVarRng() * 2 - 1) * 0.35;
  const clusterScaleBias = (clusterVarRng() * 2 - 1) * 0.22;

  const kinds = [['palm', 'palm', 'monstera', 'crimson'], ['monstera', 'crimson', 'coral'], ['hydrangea', 'lily', 'lotus'], ['garland', 'bellLantern', 'garland']];
  for (let i = 0; i < organCount; i++) {
    const layer = i % 4, kind = kinds[layer][Math.floor(i / 4) % kinds[layer].length];
    roots[i].z += cluster.localZ;
    const varRng = floraRng(((cluster.seed * 2654435761) ^ ((i + 1) * 2246822519)) >>> 0);
    const uRot = clamp((varRng() * 2 - 1) * 0.65 + clusterRotBias, -1, 1);
    const uScale = clamp((varRng() * 2 - 1) * 0.78 + clusterScaleBias, -1, 1);
    const uRoll = varRng() * 2 - 1;
    const uTilt = varRng() * 2 - 1;
    const uAspect = varRng() * 2 - 1;

    const baseHeight = layer === 0 ? 3.05 + rng() * 0.65 + spread * 0.28 : layer === 1 ? 1.5 + rng() * 0.8 : layer === 2 ? 0.84 + rng() * 0.7 : 0.72 + rng() * 0.12;
    const baseYaw = i * GOLDEN_ANGLE + rng() * 0.22;
    const basePitch = rng() * 0.12;
    const baseReach = layer === 3 ? 0.13 : layer === 2 ? 0.42 + rng() * 0.5 : 0.22 + rng() * 0.25;
    const phase = rng() * TAU;

    baseOrgans.push({
      rootX: roots[i].x,
      rootZ: roots[i].z,
      baseHeight,
      baseYaw,
      basePitch,
      baseReach,
      uRot,
      uScale,
      uRoll,
      uTilt,
      uAspect,
    });
    organs.push({
      kind, layer, root: roots[i], yaw: baseYaw, height: baseHeight,
      minH: layer === 0 ? 2.9 : layer === 1 ? 1.4 : 0.73,
      maxH: layer === 0 ? 4.3 : layer === 1 ? 2.8 : layer === 2 ? 1.9 : 0.9,
      pitch: basePitch,
      reach: baseReach,
      radius: (layer === 2 ? 0.37 : 0.48) * scale,
      phase,
      scaleMult: 1,
      lengthRatio: 1,
      roll: 0,
      bloomTiltX: 0,
      bloomTiltZ: 0,
    });
  }

  const adjustments = relaxOrgans(organs, fp);
  for (let i = 0; i < organs.length; i++) {
    const o = organs[i];
    const b = baseOrgans[i];
    b.rootX = o.root.x;
    b.rootZ = o.root.z;
    b.relaxedHeight = o.height;
    b.relaxedYaw = o.yaw;
    b.relaxedPitch = o.pitch;
  }

  const tpl = getOrganTemplates();
  const buckets = new Map();
  const offsets = new Map();
  const pushGeo = (kind, geo) => {
    if (!buckets.has(kind)) { buckets.set(kind, []); offsets.set(kind, 0); }
    const offset = offsets.get(kind);
    buckets.get(kind).push(geo);
    offsets.set(kind, offset + geo.attributes.position.count);
    return offset;
  };

  const organRecords = [];
  for (let i = 0; i < organs.length; i++) {
    const o = organs[i];
    const stemOffset = pushGeo('bark', tpl.stemGeo.clone());
    let organOffset = 0;
    let unitHydrangeaPos = null;
    if (o.layer === 2 && o.kind === 'hydrangea') {
      const hUnit = buildHydrangeaUnitHead(o.phase, cluster.seed);
      organOffset = pushGeo('hydrangea', hUnit.geometry);
      unitHydrangeaPos = hUnit.unitPositions;
    } else if (o.layer === 2) {
      organOffset = pushGeo(o.kind, tpl.bloomGeo.clone());
    } else {
      organOffset = pushGeo(o.kind, tpl.leafGeo.clone());
    }
    organRecords.push({
      organ: o,
      base: baseOrgans[i],
      stemOffset,
      organOffset,
      unitHydrangeaPos,
      planes: shelfPlanes(fp, o.root, shelves),
    });
  }

  const geometries = new Map();
  for (const [kind, parts] of buckets) {
    const g = mergeParts(parts);
    g.userData.restPositions = new Float32Array(g.attributes.position.array.length);
    geometries.set(kind, g);
  }

  const headPt = { x: 0, z: 0 };
  const updateVariation = (nextVariation = {}) => {
    const rotAngleRad = THREE.MathUtils.degToRad(parseFiniteClamp(nextVariation?.rotAngle, 0, -180, 180));
    const rotVarRad = THREE.MathUtils.degToRad(parseFiniteClamp(nextVariation?.rotVariance, 0, 0, 180));
    const scaleBase = parseFiniteClamp(nextVariation?.scaleBase, 1, 0.55, 1.45);
    const scaleVariance = parseFiniteClamp(nextVariation?.scaleVariance, 0, 0, 0.6);
    const rotVarNorm = rotVarRad / Math.PI;
    const barkRest = geometries.get('bark')?.userData.restPositions;

    for (let i = 0; i < organRecords.length; i++) {
      const rec = organRecords[i];
      const o = rec.organ;
      const b = rec.base;
      const scaleMult = clamp(scaleBase * (1 + b.uScale * scaleVariance), 0.32, 1.85);
      const lengthRatio = clamp(1 + b.uAspect * scaleVariance * 0.26, 0.82, 1.2);

      o.root.x = b.rootX;
      o.root.z = b.rootZ;
      o.yaw = constrainYawContinuous(b.relaxedYaw + rotAngleRad + b.uRot * rotVarRad, rec.planes);
      o.pitch = clamp(b.relaxedPitch + b.uTilt * rotVarNorm * 0.16, -0.15, 0.3);
      o.reach = b.baseReach * clamp(0.78 + 0.22 * scaleMult, 0.72, 1.24);
      o.radius = (o.layer === 2 ? 0.37 : 0.48) * scale * clamp(0.75 + 0.25 * scaleMult, 0.7, 1.25);
      o.scaleMult = scaleMult;
      o.lengthRatio = lengthRatio;
      o.roll = b.uRoll * rotVarNorm * 0.24;
      o.bloomTiltX = b.uTilt * rotVarNorm * 0.22;
      o.bloomTiltZ = b.uRoll * rotVarNorm * 0.22;

      const headX = o.root.x + Math.sin(o.yaw) * o.reach;
      const headZ = o.root.z + Math.cos(o.yaw) * o.reach;
      headPt.x = headX;
      headPt.z = headZ;
      o.height = Math.max(b.relaxedHeight, rimEnvelope(o.root, headPt, fp));
      const headY = o.height;

      if (barkRest) {
        writeStemVertices(barkRest, rec.stemOffset, o, headX, headY, headZ, fp, rec.planes, allPlanters, cluster.localZ);
      }
      const organRest = geometries.get(o.kind)?.userData.restPositions;
      if (!organRest) continue;
      const organScale = scale * o.scaleMult;
      if (o.layer === 2 && o.kind === 'hydrangea') {
        writeHydrangeaVertices(organRest, rec.organOffset, rec.unitHydrangeaPos, o, headX, headY, headZ, organScale, fp, rec.planes, allPlanters, cluster.localZ);
      } else if (o.layer === 2) {
        writeBloomVertices(organRest, rec.organOffset, tpl, o, headX, headY, headZ, organScale, fp, rec.planes, allPlanters, cluster.localZ);
      } else {
        writeLeafVertices(organRest, rec.organOffset, tpl, o, headX, headY, headZ, organScale, fp, rec.planes, allPlanters, cluster.localZ);
      }
    }

    for (const g of geometries.values()) {
      const rest = g.userData.restPositions;
      const posAttr = g.attributes.position;
      posAttr.array.set(rest);
      posAttr.needsUpdate = true;
      computeNormalsFast(g);
      g.computeBoundingSphere();
      g.boundingSphere.radius += PLANTER.maxSway * 2;
      g.boundingBox = null;
    }
    return adjustments;
  };

  updateVariation(variation);
  return { geometries, organs, adjustments, updateVariation };
}
