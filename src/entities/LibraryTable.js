import * as THREE from 'three';
import gsap from 'gsap';
import { setObjectLayerPass } from '../scene/SceneManager.js';
import {
  BOOKSHELF_FINISH_IDS,
  DEFAULT_LIBRARY_TABLES,
  LIBRARY_TABLE_LIMITS,
  LIBRARY_TABLE_STYLE_IDS,
  LIBRARY_TABLE_STYLE_META,
  normalizeBookshelfAngle,
} from './bookshelfCustomContract.js';
import { createBookshelfMaterials } from './gosickBookshelfStyles.js';

const BLOTTER_THEMES = Object.freeze({
  gosick_refectory: { base: '#213a2d', edge: '#15271e', gold: '#caa45e' },
  imperial_pedestal: { base: '#4a1d1f', edge: '#2f1113', gold: '#d3ad64' },
  baroque_bureau: { base: '#1e2c3b', edge: '#121b25', gold: '#d6b26a' },
  conservatory_octagon: { base: '#30453e', edge: '#1d2b26', gold: '#cfab65' },
});

const LAMP_TIME_PROFILES = Object.freeze({
  afternoon: {
    shadeColor: '#2d7a4f',
    shadeEmissive: '#35a463',
    shadeEmissiveIntensity: 0.42,
    bulbColor: '#fff2cc',
    bulbEmissiveIntensity: 1.15,
    poolColor: '#ffe3a3',
    poolOpacity: 0.24,
  },
  morning: {
    shadeColor: '#318257',
    shadeEmissive: '#3aad6c',
    shadeEmissiveIntensity: 0.36,
    bulbColor: '#fff6db',
    bulbEmissiveIntensity: 1.0,
    poolColor: '#ffe9b8',
    poolOpacity: 0.2,
  },
  dusk: {
    shadeColor: '#276c44',
    shadeEmissive: '#45be76',
    shadeEmissiveIntensity: 0.72,
    bulbColor: '#ffe4a8',
    bulbEmissiveIntensity: 1.65,
    poolColor: '#ffcb7a',
    poolOpacity: 0.38,
  },
  night: {
    shadeColor: '#20633d',
    shadeEmissive: '#4cd382',
    shadeEmissiveIntensity: 0.98,
    bulbColor: '#ffdf9a',
    bulbEmissiveIntensity: 2.05,
    poolColor: '#ffc266',
    poolOpacity: 0.48,
  },
});

function buildTooledBlotterTexture(styleId = 'gosick_refectory') {
  if (typeof document === 'undefined') return null;
  const S = 512;
  const canvas = document.createElement('canvas');
  canvas.width = S;
  canvas.height = S;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  const theme = BLOTTER_THEMES[styleId] || BLOTTER_THEMES.gosick_refectory;
  const grad = ctx.createRadialGradient(S * 0.5, S * 0.5, S * 0.08, S * 0.5, S * 0.5, S * 0.72);
  grad.addColorStop(0, theme.base);
  grad.addColorStop(1, theme.edge);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, S, S);

  // 细腻皮革肌理颗粒
  let seed = styleId === 'imperial_pedestal' ? 9137 : styleId === 'baroque_bureau' ? 4219 : 7351;
  const nextRand = () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  for (let i = 0; i < 2400; i++) {
    const x = nextRand() * S;
    const y = nextRand() * S;
    const a = nextRand() < 0.5 ? 0.035 : 0.025;
    ctx.fillStyle = nextRand() < 0.5 ? `rgba(255, 244, 214, ${a})` : `rgba(8, 6, 4, ${a + 0.02})`;
    ctx.fillRect(x, y, 2, 2);
  }

  ctx.strokeStyle = theme.gold;
  if (styleId === 'conservatory_octagon') {
    const drawOct = (r, lw, alpha) => {
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.lineWidth = lw;
      ctx.beginPath();
      for (let i = 0; i < 8; i++) {
        const ang = (i * Math.PI) / 4 + Math.PI / 8;
        const px = S * 0.5 + Math.cos(ang) * r;
        const py = S * 0.5 + Math.sin(ang) * r;
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.closePath();
      ctx.stroke();
      ctx.restore();
    };
    drawOct(S * 0.44, 3.2, 0.76);
    drawOct(S * 0.41, 1.4, 0.54);
    drawOct(S * 0.16, 1.5, 0.42);
    ctx.save();
    ctx.globalAlpha = 0.24;
    ctx.lineWidth = 1.2;
    for (let i = 0; i < 8; i++) {
      const ang = (i * Math.PI) / 4;
      ctx.beginPath();
      ctx.moveTo(S * 0.5 + Math.cos(ang) * S * 0.17, S * 0.5 + Math.sin(ang) * S * 0.17);
      ctx.lineTo(S * 0.5 + Math.cos(ang) * S * 0.39, S * 0.5 + Math.sin(ang) * S * 0.39);
      ctx.stroke();
    }
    ctx.restore();
  } else {
    ctx.save();
    ctx.globalAlpha = 0.78;
    ctx.lineWidth = 3;
    ctx.strokeRect(18, 18, S - 36, S - 36);
    ctx.globalAlpha = 0.5;
    ctx.lineWidth = 1.4;
    ctx.strokeRect(28, 28, S - 56, S - 56);
    ctx.restore();

    // 四角烫金角花
    const corners = [
      [34, 34, 1, 1],
      [S - 34, 34, -1, 1],
      [S - 34, S - 34, -1, -1],
      [34, S - 34, 1, -1],
    ];
    ctx.save();
    ctx.globalAlpha = 0.72;
    ctx.lineWidth = 2;
    for (const [cx, cy, sx, sy] of corners) {
      ctx.beginPath();
      ctx.moveTo(cx, cy + sy * 34);
      ctx.quadraticCurveTo(cx, cy, cx + sx * 34, cy);
      ctx.moveTo(cx + sx * 10, cy + sy * 24);
      ctx.arc(cx + sx * 16, cy + sy * 16, 6, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.restore();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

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
        uvs[k * 2] = pos.getX(k) * 0.4 + pos.getZ(k) * 0.4;
        uvs[k * 2 + 1] = pos.getY(k) * 0.4;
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

function makeBox(w, h, d, x, y, z, rx = 0, ry = 0, rz = 0) {
  const g = new THREE.BoxGeometry(w, h, d);
  if (rx) g.rotateX(rx);
  if (ry) g.rotateY(ry);
  if (rz) g.rotateZ(rz);
  g.translate(x, y, z);
  return g;
}

function makeCyl(rTop, rBot, h, segs, x, y, z, rx = 0, ry = 0, rz = 0) {
  const g = new THREE.CylinderGeometry(rTop, rBot, h, segs);
  if (rx) g.rotateX(rx);
  if (ry) g.rotateY(ry);
  if (rz) g.rotateZ(rz);
  g.translate(x, y, z);
  return g;
}

function makeSphere(r, x, y, z) {
  const g = new THREE.SphereGeometry(r, 12, 10);
  g.translate(x, y, z);
  return g;
}

function makeTube(points, radius, tubularSegs = 20, radialSegs = 10) {
  const curve = new THREE.CatmullRomCurve3(points);
  return new THREE.TubeGeometry(curve, tubularSegs, radius, radialSegs, false);
}

function makePlaneXZ(w, d, x, y, z) {
  const g = new THREE.PlaneGeometry(w, d);
  g.rotateX(-Math.PI / 2);
  g.translate(x, y, z);
  return g;
}

function makeOctagonPrism(radius, height, x, y, z, rotY = Math.PI / 8) {
  const g = new THREE.CylinderGeometry(radius, radius, height, 8);
  if (rotY) g.rotateY(rotY);
  g.translate(x, y, z);
  return g;
}

function makeOctagonBlotterPlane(radius, x, y, z) {
  const g = new THREE.CircleGeometry(radius, 8);
  g.rotateX(-Math.PI / 2);
  g.rotateY(Math.PI / 8);
  g.translate(x, y, z);
  return g;
}

function setSolidEdgeUV(geo, u = 0.01, v = 0.01) {
  const uv = geo?.getAttribute?.('uv');
  if (!uv) return geo;
  for (let i = 0; i < uv.count; i++) {
    uv.setXY(i, u, v);
  }
  uv.needsUpdate = true;
  return geo;
}

function makeBlotterPad(w, d, thickness, x, topY, z) {
  const top = makePlaneXZ(w, d, x, topY, z);
  const midY = topY - thickness * 0.5;

  const front = new THREE.PlaneGeometry(w, thickness);
  front.translate(x, midY, z + d * 0.5);
  setSolidEdgeUV(front);

  const back = new THREE.PlaneGeometry(w, thickness);
  back.rotateY(Math.PI);
  back.translate(x, midY, z - d * 0.5);
  setSolidEdgeUV(back);

  const right = new THREE.PlaneGeometry(d, thickness);
  right.rotateY(Math.PI * 0.5);
  right.translate(x + w * 0.5, midY, z);
  setSolidEdgeUV(right);

  const left = new THREE.PlaneGeometry(d, thickness);
  left.rotateY(-Math.PI * 0.5);
  left.translate(x - w * 0.5, midY, z);
  setSolidEdgeUV(left);

  return mergeBucketGeometries([top, front, back, right, left]);
}

function makeOctagonBlotterPad(radius, thickness, x, topY, z) {
  const top = makeOctagonBlotterPlane(radius, x, topY, z);
  const skirt = new THREE.CylinderGeometry(radius, radius, thickness, 8, 1, true);
  skirt.rotateY(Math.PI / 8);
  skirt.translate(x, topY - thickness * 0.5, z);
  setSolidEdgeUV(skirt);
  return mergeBucketGeometries([top, skirt]);
}

/**
 * 构建带哥特尖券镂空拱孔的端墩板（X-Z 平面沿 Y-Z 分布，用于长阅览桌左右双支架）
 */
function makeGothicTrestleArchPanel(spanZ, height, thickX, xPos, yBase) {
  const hw = spanZ * 0.5;
  const shape = new THREE.Shape();
  shape.moveTo(-hw, 0);
  shape.lineTo(hw, 0);
  shape.lineTo(hw, height);
  shape.lineTo(-hw, height);
  shape.closePath();

  const archW = spanZ * 0.56;
  const ahw = archW * 0.5;
  const springY = height * 0.56;
  const peakY = height * 0.86;
  const hole = new THREE.Path();
  hole.moveTo(-ahw, height * 0.14);
  hole.lineTo(ahw, height * 0.14);
  hole.lineTo(ahw, springY);
  hole.quadraticCurveTo(ahw * 0.55, peakY * 0.96, 0, peakY);
  hole.quadraticCurveTo(-ahw * 0.55, peakY * 0.96, -ahw, springY);
  hole.closePath();
  shape.holes.push(hole);

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: thickX,
    bevelEnabled: true,
    bevelThickness: 0.008,
    bevelSize: 0.006,
    bevelSegments: 2,
    curveSegments: 12,
  });
  geo.translate(0, 0, -thickX * 0.5);
  geo.rotateY(Math.PI * 0.5);
  geo.translate(xPos, yBase, 0);
  return geo;
}

/**
 * 构建弧腰法式古典桌面轮廓（用于 baroque_bureau 弯腿书桌）
 */
function makeSerpentineTopSlab(width, depth, height, inset = 0) {
  const hw = width * 0.5 - inset;
  const hd = depth * 0.5 - inset;
  const waist = Math.max(0.03, depth * 0.065);
  const flare = Math.max(0.02, width * 0.025);

  const shape = new THREE.Shape();
  shape.moveTo(-hw, -hd + flare);
  shape.bezierCurveTo(-hw * 0.45, -hd - waist * 0.45, hw * 0.45, -hd - waist * 0.45, hw, -hd + flare);
  shape.quadraticCurveTo(hw + flare * 0.65, 0, hw, hd - flare);
  shape.bezierCurveTo(hw * 0.45, hd + waist * 0.65, -hw * 0.45, hd + waist * 0.65, -hw, hd - flare);
  shape.quadraticCurveTo(-hw - flare * 0.65, 0, -hw, -hd + flare);
  shape.closePath();

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: height,
    bevelEnabled: true,
    bevelThickness: 0.01,
    bevelSize: 0.01,
    bevelSegments: 2,
    curveSegments: 14,
  });
  geo.rotateX(Math.PI * 0.5);
  return geo;
}

function makeArchApronPanel(spanW, dropH, thickZ, yTop, zPos) {
  const hw = spanW * 0.5;
  const shape = new THREE.Shape();
  shape.moveTo(-hw, 0);
  shape.lineTo(hw, 0);
  shape.lineTo(hw, -dropH);
  shape.quadraticCurveTo(hw * 0.48, -dropH * 0.34, 0, -dropH * 0.28);
  shape.quadraticCurveTo(-hw * 0.48, -dropH * 0.34, -hw, -dropH);
  shape.closePath();

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: thickZ,
    bevelEnabled: false,
    curveSegments: 12,
  });
  geo.translate(0, yTop, zPos - thickZ * 0.5);
  return geo;
}

function makeLampPoolTexture() {
  if (typeof document === 'undefined') return null;
  const S = 128;
  const canvas = document.createElement('canvas');
  canvas.width = S;
  canvas.height = S;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  const g = ctx.createRadialGradient(S * 0.5, S * 0.5, 4, S * 0.5, S * 0.5, S * 0.5);
  g.addColorStop(0, 'rgba(255, 246, 210, 0.95)');
  g.addColorStop(0.45, 'rgba(255, 218, 138, 0.52)');
  g.addColorStop(1, 'rgba(255, 195, 100, 0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, S, S);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/**
 * 欧式古典 / GOSICK 图书馆阅览桌 3D 实体：
 * - `gosick_refectory`: 尖拱长桌（哥特镂空拱墩、束柱立腿、连拱底枨与墨绿烫金桌垫）
 * - `imperial_pedestal`: 双墩书桌（双侧三层抽屉墩柜、凹槽壁柱与暗红烫金桌垫）
 * - `baroque_bureau`: 弯腿书桌（弧腰阶梯桌面、S 形弯腿、X 曲枨与藏青烫金桌垫）
 * - `conservatory_octagon`: 八角圆桌（八角拼花桌面、黄铜护栏、中心束柱与飞扶壁拱腿）
 */
export class LibraryTable {
  constructor(scene, textures, options = {}) {
    this.id = options.id || DEFAULT_LIBRARY_TABLES[0].id;
    this.seed = Number.isFinite(options.seed) ? options.seed : DEFAULT_LIBRARY_TABLES[0].seed;
    this._scene = scene;
    this._textures = textures;

    this.styleId = LIBRARY_TABLE_STYLE_IDS.includes(options.styleId)
      ? options.styleId
      : DEFAULT_LIBRARY_TABLES[0].styleId;
    this.finishId = BOOKSHELF_FINISH_IDS.includes(options.finishId)
      ? options.finishId
      : DEFAULT_LIBRARY_TABLES[0].finishId;
    this.hasLamp = typeof options.hasLamp === 'boolean' ? options.hasLamp : true;

    this.x = Number.isFinite(options.x) ? options.x : DEFAULT_LIBRARY_TABLES[0].x;
    this.z = Number.isFinite(options.z) ? options.z : DEFAULT_LIBRARY_TABLES[0].z;
    this.rotationY = normalizeBookshelfAngle(
      options.rotY ?? options.rotationY ?? DEFAULT_LIBRARY_TABLES[0].rotY,
    );
    this.userHidden = options.visible === false;

    const meta = LIBRARY_TABLE_STYLE_META[this.styleId] || LIBRARY_TABLE_STYLE_META.gosick_refectory;
    this.width = meta.width;
    this.depth = meta.depth;
    this.topY = meta.topY;

    this.group = new THREE.Group();
    this.group.name = `library-table-${this.id}`;
    this.group.position.set(this.x, 0, this.z);
    this.group.rotation.y = this.rotationY;
    this.group.visible = !this.userHidden;

    this._bodyGroup = new THREE.Group();
    this._bodyGroup.name = `library-table-body-${this.id}`;
    this.group.add(this._bodyGroup);

    this.studioGizmo = null;
    this._studioState = { active: false, selected: false, invalid: false };
    this._ownedTextures = [];
    this._lampShadeMat = null;
    this._lampBulbMat = null;
    this._lampPoolMat = null;
    this._lastTimeId = 'afternoon';

    this._rebuildMeshes();
    scene?.add?.(this.group);
  }

  _disposeOwnedTextures() {
    for (let i = 0; i < this._ownedTextures.length; i++) {
      this._ownedTextures[i]?.dispose?.();
    }
    this._ownedTextures.length = 0;
  }

  _disposeChildrenOf(container) {
    const disposedGeo = new Set();
    const disposedMat = new Set();
    container.traverse((obj) => {
      if (obj.isMesh) {
        if (obj.geometry && !disposedGeo.has(obj.geometry)) {
          disposedGeo.add(obj.geometry);
          obj.geometry.dispose();
        }
        const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
        for (const m of mats) {
          if (m && !disposedMat.has(m)) {
            disposedMat.add(m);
            m.dispose();
          }
        }
      }
    });
    container.clear();
  }

  _rebuildMeshes() {
    this._disposeChildrenOf(this._bodyGroup);
    this._disposeOwnedTextures();
    this._lampShadeMat = null;
    this._lampBulbMat = null;
    this._lampPoolMat = null;

    if (this.studioGizmo?.root) {
      this._disposeChildrenOf(this.studioGizmo.root);
      this.group.remove(this.studioGizmo.root);
      this.studioGizmo = null;
    }

    const meta = LIBRARY_TABLE_STYLE_META[this.styleId] || LIBRARY_TABLE_STYLE_META.gosick_refectory;
    this.width = meta.width;
    this.depth = meta.depth;
    this.topY = meta.topY;

    const mats = createBookshelfMaterials(this._textures, this.finishId, null);
    const blotterTex = buildTooledBlotterTexture(this.styleId);
    if (blotterTex) this._ownedTextures.push(blotterTex);

    const blotterMat = new THREE.MeshStandardMaterial({
      map: blotterTex,
      bumpMap: this._textures?.leatherBumpMap || null,
      bumpScale: 0.016,
      roughness: 0.78,
      metalness: 0.06,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    });

    // 地面接触投影
    const baseAo = new THREE.Mesh(
      new THREE.PlaneGeometry(meta.width * 1.24, meta.depth * 1.36),
      new THREE.MeshBasicMaterial({
        map: this._textures?.roundShadowMap || null,
        color: '#120a06',
        transparent: true,
        opacity: 0.68,
        depthWrite: false,
        depthTest: true,
      }),
    );
    baseAo.rotation.x = -Math.PI / 2;
    baseAo.position.set(0.04, 0.004, 0.05);
    baseAo.renderOrder = 8;
    this._bodyGroup.add(baseAo);

    const buckets = {
      wood: [],
      trim: [],
      darkInlay: [],
      brass: [],
      bronze: [],
      accent: [],
      blotter: [],
    };

    if (this.styleId === 'imperial_pedestal') {
      this._buildImperialPedestalBuckets(buckets, meta);
    } else if (this.styleId === 'baroque_bureau') {
      this._buildBaroqueBureauBuckets(buckets, meta);
    } else if (this.styleId === 'conservatory_octagon') {
      this._buildConservatoryOctagonBuckets(buckets, meta);
    } else {
      this._buildGosickRefectoryBuckets(buckets, meta);
    }

    if (this.hasLamp) {
      this._buildBankerLamp(buckets, meta);
    }

    const bucketOrder = [
      ['wood', mats.wood, true],
      ['trim', mats.trim, true],
      ['darkInlay', mats.darkInlay, true],
      ['brass', mats.brass, true],
      ['bronze', mats.bronze, true],
      ['accent', mats.accent, true],
      ['blotter', blotterMat, false],
    ];

    const usedMats = new Set();
    for (let i = 0; i < bucketOrder.length; i++) {
      const [key, mat, castShadow] = bucketOrder[i];
      const mergedGeo = mergeBucketGeometries(buckets[key]);
      if (!mergedGeo) continue;
      usedMats.add(mat);
      const mesh = new THREE.Mesh(mergedGeo, mat);
      mesh.name = `library-table-${key}`;
      mesh.castShadow = castShadow;
      mesh.receiveShadow = true;
      mesh.userData.isTableSolid = true;
      mesh.userData.libraryTable = this;
      this._bodyGroup.add(mesh);
    }

    for (const m of Object.values(mats)) {
      if (m && !usedMats.has(m)) m.dispose();
    }
    if (!usedMats.has(blotterMat)) blotterMat.dispose();

    setObjectLayerPass(this._bodyGroup, 2);

    this.studioGizmo = this._createStudioGizmo(meta);
    this.group.add(this.studioGizmo.root);
    this.setStudioGizmoState(this._studioState);
    this.applyTimePreset(this._lastTimeId, true);
  }

  /**
   * 款式 1：GOSICK 尖拱长桌（哥特尖券镂空墩支架 + 束柱立腿 + 连拱底枨 + 墨绿烫金桌垫）
   */
  _buildGosickRefectoryBuckets(buckets, meta) {
    const W = meta.width;
    const D = meta.depth;
    const topY = meta.topY;

    // 1. 多层斜切桌面与暗木嵌边 + 四角铜护角 + 烫金皮垫
    buckets.wood.push(makeBox(W, 0.068, D, 0, topY - 0.046, 0));
    buckets.trim.push(makeBox(W + 0.06, 0.028, D + 0.06, 0, topY - 0.036, 0));
    buckets.darkInlay.push(makeBox(W - 0.12, 0.012, D - 0.12, 0, topY - 0.012, 0));
    buckets.trim.push(makeBox(W - 0.06, 0.036, D - 0.06, 0, topY - 0.092, 0));
    buckets.blotter.push(makeBlotterPad(W * 0.66, D * 0.72, 0.008, 0.14, topY, 0.02));

    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        const cx = sx * (W * 0.5 + 0.012);
        const cz = sz * (D * 0.5 + 0.012);
        buckets.brass.push(makeBox(0.11, 0.044, 0.036, cx - sx * 0.04, topY - 0.031, cz));
        buckets.brass.push(makeBox(0.036, 0.044, 0.11, cx, topY - 0.031, cz - sz * 0.04));
        buckets.accent.push(makeSphere(0.014, cx - sx * 0.02, topY - 0.009, cz - sz * 0.02));
      }
    }

    // 2. 前后雕花抽屉围板（各 3 格抽屉 + 垂环铜拉手 + 暗木框线）
    const apronH = 0.15;
    const apronY = topY - 0.1 - apronH * 0.5;
    const apronW = W - 0.18;
    const apronD = D - 0.16;
    buckets.wood.push(makeBox(apronW, apronH, apronD, 0, apronY, 0));

    const drawerSpan = apronW / 3;
    for (const sz of [-1, 1]) {
      const fz = sz * (apronD * 0.5 + 0.008);
      for (let i = -1; i <= 1; i++) {
        const dx = i * drawerSpan;
        buckets.trim.push(makeBox(drawerSpan - 0.08, apronH - 0.038, 0.016, dx, apronY, fz));
        buckets.darkInlay.push(makeBox(drawerSpan - 0.14, apronH - 0.072, 0.01, dx, apronY, fz + sz * 0.006));
        buckets.brass.push(makeBox(0.056, 0.032, 0.016, dx, apronY + 0.004, fz + sz * 0.014));
        buckets.accent.push(makeCyl(0.016, 0.016, 0.01, 10, dx, apronY - 0.014, fz + sz * 0.02, Math.PI * 0.5));
      }
    }

    // 3. 左右双端哥特尖券镂空墩板 + 四束柱立腿 + 雪橇铜靴底脚
    const legX = W * 0.5 - 0.34;
    const legH = apronY - apronH * 0.5 - 0.08;
    const footZ = D * 0.5 - 0.14;

    for (const sx of [-1, 1]) {
      const px = sx * legX;
      // 雪橇底座与底靴铜件
      buckets.wood.push(makeBox(0.16, 0.084, D - 0.14, px, 0.042, 0));
      buckets.trim.push(makeBox(0.19, 0.032, D - 0.1, px, 0.074, 0));
      for (const sz of [-1, 1]) {
        buckets.brass.push(makeBox(0.175, 0.048, 0.12, px, 0.024, sz * (D * 0.5 - 0.12)));
        // 哥特束柱立腿
        buckets.wood.push(makeCyl(0.042, 0.048, legH, 10, px, 0.08 + legH * 0.5, sz * footZ));
        buckets.brass.push(makeCyl(0.052, 0.052, 0.032, 10, px, 0.11, sz * footZ));
        buckets.brass.push(makeCyl(0.052, 0.052, 0.032, 10, px, 0.08 + legH - 0.04, sz * footZ));
      }
      // 尖券镂空支撑拱板
      buckets.wood.push(makeGothicTrestleArchPanel(D - 0.32, legH, 0.076, px, 0.08));
      buckets.accent.push(makeBox(0.095, 0.058, 0.058, px, 0.08 + legH * 0.88, 0, Math.PI * 0.25));
    }

    // 4. 下部纵向连拱横枨（5 根哥特微缩立柱 + 上下横梁 + 中央菱形铜徽）
    const stretcherW = legX * 2 - 0.08;
    buckets.wood.push(makeBox(stretcherW, 0.064, 0.11, 0, 0.21, 0));
    buckets.wood.push(makeBox(stretcherW, 0.046, 0.086, 0, 0.48, 0));
    buckets.trim.push(makeBox(stretcherW - 0.04, 0.02, 0.125, 0, 0.242, 0));
    for (let i = -2; i <= 2; i++) {
      const rx = i * (stretcherW * 0.19);
      buckets.bronze.push(makeCyl(0.018, 0.022, 0.24, 8, rx, 0.345, 0));
      if (i < 2) {
        const mid = rx + stretcherW * 0.095;
        buckets.accent.push(makeBox(0.046, 0.046, 0.024, mid, 0.43, 0, 0, 0, Math.PI * 0.25));
      }
    }
  }

  /**
   * 款式 2：古典双座墩柱书桌（双侧三层抽屉柜 + 凹槽壁柱 + 中央拱形护膝板 + 暗红皮垫）
   */
  _buildImperialPedestalBuckets(buckets, meta) {
    const W = meta.width;
    const D = meta.depth;
    const topY = meta.topY;

    // 1. 齿饰古典厚檐桌面 + 三分区暗红烫金皮垫
    buckets.wood.push(makeBox(W, 0.062, D, 0, topY - 0.043, 0));
    buckets.trim.push(makeBox(W + 0.07, 0.026, D + 0.07, 0, topY - 0.035, 0));
    buckets.darkInlay.push(makeBox(W - 0.1, 0.012, D - 0.1, 0, topY - 0.012, 0));
    buckets.blotter.push(makeBlotterPad(W * 0.46, D * 0.72, 0.008, 0, topY, 0.02));
    buckets.blotter.push(makeBlotterPad(W * 0.18, D * 0.72, 0.008, -W * 0.35, topY, 0.02));
    buckets.blotter.push(makeBlotterPad(W * 0.18, D * 0.72, 0.008, W * 0.35, topY, 0.02));

    // 2. 中部宽抽屉与弧形拱膝饰板
    const waistH = 0.145;
    const waistY = topY - 0.062 - waistH * 0.5;
    const pedW = 0.66;
    const pedD = D - 0.14;
    const pedX = W * 0.5 - pedW * 0.5 - 0.08;
    const kneeSpan = pedX * 2 - pedW;

    buckets.wood.push(makeBox(kneeSpan, waistH, pedD - 0.06, 0, waistY, 0));
    for (const sz of [-1, 1]) {
      const fz = sz * ((pedD - 0.06) * 0.5 + 0.008);
      buckets.trim.push(makeBox(kneeSpan - 0.08, waistH - 0.036, 0.016, 0, waistY, fz));
      buckets.brass.push(makeBox(0.088, 0.024, 0.018, 0, waistY, fz + sz * 0.014));
      buckets.accent.push(makeBox(0.042, 0.042, 0.018, 0, waistY, fz + sz * 0.012, 0, 0, Math.PI * 0.25));
    }
    buckets.trim.push(makeArchApronPanel(kneeSpan, 0.11, 0.034, waistY - waistH * 0.5, 0));

    // 3. 左右双墩柱柜体（底座踢脚线 + 3 层抽屉 + 四角壁柱 + 铜拉手）
    const pedH = topY - 0.062 - 0.095;
    const pedCenterY = 0.095 + pedH * 0.5;

    for (const sx of [-1, 1]) {
      const cx = sx * pedX;
      // 墩柜主体与底座踢脚
      buckets.wood.push(makeBox(pedW, pedH, pedD, cx, pedCenterY, 0));
      buckets.trim.push(makeBox(pedW + 0.05, 0.068, pedD + 0.05, cx, 0.062, 0));
      buckets.darkInlay.push(makeBox(pedW + 0.02, 0.03, pedD + 0.02, cx, 0.015, 0));

      // 四角古典壁柱柱头柱础
      for (const lx of [-1, 1]) {
        for (const lz of [-1, 1]) {
          const px = cx + lx * (pedW * 0.5 - 0.036);
          const pz = lz * (pedD * 0.5 - 0.036);
          buckets.trim.push(makeBox(0.064, pedH, 0.064, px, pedCenterY, pz));
          buckets.brass.push(makeBox(0.078, 0.034, 0.078, px, 0.018, pz));
          buckets.brass.push(makeBox(0.074, 0.026, 0.074, px, topY - 0.08, pz));
        }
      }

      // 3 层前后抽屉与侧嵌板
      const drawerAreaH = pedH - 0.18;
      const tierH = drawerAreaH / 3;
      for (let t = 0; t < 3; t++) {
        const ty = 0.115 + (t + 0.5) * tierH;
        for (const sz of [-1, 1]) {
          const fz = sz * (pedD * 0.5 + 0.008);
          buckets.trim.push(makeBox(pedW - 0.14, tierH - 0.032, 0.016, cx, ty, fz));
          buckets.darkInlay.push(makeBox(pedW - 0.2, tierH - 0.068, 0.01, cx, ty, fz + sz * 0.006));
          buckets.brass.push(makeBox(0.074, 0.02, 0.018, cx, ty + 0.004, fz + sz * 0.014));
          buckets.accent.push(makeSphere(0.013, cx - 0.032, ty + 0.004, fz + sz * 0.018));
          buckets.accent.push(makeSphere(0.013, cx + 0.032, ty + 0.004, fz + sz * 0.018));
        }
      }
      // 外侧面古典凹嵌饰板
      const ox = cx + sx * (pedW * 0.5 + 0.006);
      buckets.darkInlay.push(makeBox(0.014, pedH - 0.16, pedD - 0.22, ox, pedCenterY, 0));
      buckets.brass.push(makeBox(0.022, 0.068, 0.068, ox + sx * 0.004, pedCenterY, 0, Math.PI * 0.25));
    }
  }

  /**
   * 款式 3：凡尔赛弧腰弯腿书桌（Serpentine 阶梯桌面 + S 形立体弯腿 + X 交叉曲枨 + 藏青皮垫）
   */
  _buildBaroqueBureauBuckets(buckets, meta) {
    const W = meta.width;
    const D = meta.depth;
    const topY = meta.topY;

    // 1. 弧腰阶梯桌面 + 鎏金包边 + 同弧度皮革桌垫
    const slab = makeSerpentineTopSlab(W, D, 0.056, 0);
    slab.translate(0, topY - 0.022, 0);
    buckets.wood.push(slab);

    const rim = makeSerpentineTopSlab(W + 0.05, D + 0.05, 0.022, 0);
    rim.translate(0, topY - 0.032, 0);
    buckets.trim.push(rim);

    const inlaySlab = makeSerpentineTopSlab(W - 0.14, D - 0.14, 0.012, 0);
    inlaySlab.translate(0, topY - 0.016, 0);
    buckets.darkInlay.push(inlaySlab);

    buckets.blotter.push(makeBlotterPad(W * 0.64, D * 0.72, 0.008, 0.1, topY, 0));

    // 2. 弧形三抽屉围裙与中央盾徽铜饰
    const apronH = 0.155;
    const apronY = topY - 0.072 - apronH * 0.5;
    const apronW = W - 0.26;
    const apronD = D - 0.22;
    buckets.wood.push(makeBox(apronW, apronH, apronD, 0, apronY, 0));
    for (const sz of [-1, 1]) {
      const fz = sz * (apronD * 0.5 + 0.008);
      for (let i = -1; i <= 1; i++) {
        const dx = i * (apronW / 3);
        buckets.trim.push(makeBox(apronW / 3 - 0.07, apronH - 0.04, 0.016, dx, apronY, fz));
        buckets.brass.push(makeBox(0.08, 0.024, 0.018, dx, apronY, fz + sz * 0.014));
      }
      buckets.accent.push(makeBox(0.068, 0.068, 0.022, 0, apronY - 0.045, fz + sz * 0.014, 0, 0, Math.PI * 0.25));
    }

    // 3. 四条 S 形立体弯腿（Cabriole Legs）+ 鎏金铜靴脚套
    const legTopY = apronY + 0.02;
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        const ax = sx * (W * 0.5 - 0.19);
        const az = sz * (D * 0.5 - 0.17);
        const pts = [
          new THREE.Vector3(ax, legTopY, az),
          new THREE.Vector3(ax + sx * 0.048, legTopY * 0.74, az + sz * 0.042),
          new THREE.Vector3(ax - sx * 0.012, legTopY * 0.36, az - sz * 0.008),
          new THREE.Vector3(ax + sx * 0.032, 0.09, az + sz * 0.028),
          new THREE.Vector3(ax + sx * 0.042, 0.022, az + sz * 0.036),
        ];
        buckets.wood.push(makeTube(pts, 0.046, 20, 10));
        // 上部涡卷膝饰与铜靴脚套
        buckets.trim.push(makeSphere(0.062, ax + sx * 0.036, legTopY * 0.82, az + sz * 0.03));
        buckets.brass.push(makeSphere(0.042, ax + sx * 0.05, legTopY * 0.84, az + sz * 0.044));
        buckets.brass.push(makeCyl(0.036, 0.048, 0.085, 10, ax + sx * 0.04, 0.044, az + sz * 0.034));
      }
    }

    // 4. 交叉曲线 X 形底枨与中心饰瓶
    const strY = 0.24;
    const xOut = W * 0.5 - 0.2;
    const zOut = D * 0.5 - 0.18;
    for (const [sx, sz] of [
      [-1, -1],
      [1, -1],
      [-1, 1],
      [1, 1],
    ]) {
      const arm = [
        new THREE.Vector3(0, strY + 0.035, 0),
        new THREE.Vector3(sx * xOut * 0.48, strY - 0.02, sz * zOut * 0.48),
        new THREE.Vector3(sx * xOut, strY + 0.02, sz * zOut),
      ];
      buckets.wood.push(makeTube(arm, 0.026, 14, 8));
    }
    buckets.brass.push(makeCyl(0.072, 0.086, 0.046, 14, 0, strY + 0.035, 0));
    buckets.accent.push(makeSphere(0.056, 0, strY + 0.095, 0));
    buckets.brass.push(makeCyl(0.016, 0.032, 0.06, 10, 0, strY + 0.155, 0));
  }

  /**
   * 款式 4：空中植物园八角中心柱阅览桌（正八角桌面 + 后半圈铜护栏 + 中央束柱 + 飞扶壁拱腿）
   */
  _buildConservatoryOctagonBuckets(buckets, meta) {
    const topY = meta.topY;
    const outerR = 1.02;

    // 1. 正八角桌面、阶梯檐口、八向放射嵌线与烫金八角皮垫
    buckets.wood.push(makeOctagonPrism(outerR, 0.06, 0, topY - 0.042, 0));
    buckets.trim.push(makeOctagonPrism(outerR + 0.04, 0.026, 0, topY - 0.035, 0));
    buckets.darkInlay.push(makeOctagonPrism(outerR - 0.08, 0.012, 0, topY - 0.012, 0));
    buckets.blotter.push(makeOctagonBlotterPad(outerR * 0.72, 0.008, 0, topY, 0));

    // 八角围板与角落小铜钉
    buckets.wood.push(makeOctagonPrism(outerR - 0.11, 0.125, 0, topY - 0.12, 0));
    for (let i = 0; i < 8; i++) {
      const ang = (i * Math.PI) / 4 + Math.PI / 8;
      const vx = Math.cos(ang) * (outerR - 0.02);
      const vz = Math.sin(ang) * (outerR - 0.02);
      buckets.brass.push(makeSphere(0.022, vx, topY - 0.02, vz));
    }

    // 2. 后半圈纤细黄铜护栏（营造植物园阅览桌辨识度）
    const railR = outerR - 0.055;
    const railH = 0.095;
    const railBaseY = topY - 0.012;
    const railPostAngles = [-Math.PI * 0.85, -Math.PI * 0.65, -Math.PI * 0.45, -Math.PI * 0.25, -Math.PI * 0.08];
    const railPts = [];
    for (const ang of railPostAngles) {
      const rx = Math.cos(ang) * railR;
      const rz = Math.sin(ang) * railR;
      buckets.brass.push(makeCyl(0.012, 0.014, railH + 0.004, 8, rx, railBaseY + railH * 0.5 - 0.002, rz));
      buckets.accent.push(makeSphere(0.02, rx, railBaseY + railH + 0.012, rz));
      railPts.push(new THREE.Vector3(rx, railBaseY + railH * 0.82, rz));
    }
    buckets.brass.push(makeTube(railPts, 0.011, 20, 8));

    // 3. 中央凹槽束柱立柱 + 上下铜箍
    const colH = topY - 0.22;
    buckets.wood.push(makeCyl(0.14, 0.18, colH, 12, 0, 0.12 + colH * 0.5, 0));
    buckets.brass.push(makeCyl(0.185, 0.205, 0.045, 12, 0, 0.16, 0));
    buckets.brass.push(makeCyl(0.195, 0.165, 0.045, 12, 0, topY - 0.21, 0));
    for (let i = 0; i < 8; i++) {
      const ang = (i * Math.PI) / 4;
      buckets.bronze.push(
        makeCyl(0.02, 0.024, colH * 0.88, 8, Math.cos(ang) * 0.165, 0.14 + colH * 0.48, Math.sin(ang) * 0.165),
      );
    }

    // 4. 底层八角陈列隔板 + 四向飞扶壁 S 弧拱支腿
    buckets.wood.push(makeOctagonPrism(0.46, 0.036, 0, 0.28, 0));
    buckets.trim.push(makeOctagonPrism(0.48, 0.016, 0, 0.278, 0));

    for (let i = 0; i < 4; i++) {
      const ang = (i * Math.PI) / 2 + Math.PI / 4;
      const ux = Math.cos(ang);
      const uz = Math.sin(ang);
      const legPts = [
        new THREE.Vector3(ux * 0.14, 0.34, uz * 0.14),
        new THREE.Vector3(ux * 0.44, 0.24, uz * 0.44),
        new THREE.Vector3(ux * 0.72, 0.09, uz * 0.72),
        new THREE.Vector3(ux * 0.84, 0.025, uz * 0.84),
      ];
      buckets.wood.push(makeTube(legPts, 0.042, 18, 8));
      buckets.brass.push(makeCyl(0.04, 0.054, 0.06, 10, ux * 0.84, 0.03, uz * 0.84));
      // 上部斜向飞扶壁支撑杆
      const strutPts = [
        new THREE.Vector3(ux * 0.16, 0.62, uz * 0.16),
        new THREE.Vector3(ux * 0.46, 0.74, uz * 0.46),
        new THREE.Vector3(ux * 0.74, topY - 0.12, uz * 0.74),
      ];
      buckets.bronze.push(makeTube(strutPts, 0.018, 12, 8));
      buckets.accent.push(makeSphere(0.028, ux * 0.46, 0.74, uz * 0.46));
    }
  }

  /**
   * 3D 复古黄铜绿罩银行家阅读台灯（铸铜底座 + 弧臂灯杆 + 翠绿半圆柱灯罩 + 暖光灯芯与桌面光斑）
   */
  _buildBankerLamp(buckets, meta) {
    const [lx, lz] = meta.lampLocalPos || [-0.84, -0.34];
    const lampOnBlotter = this.styleId === 'imperial_pedestal' || this.styleId === 'conservatory_octagon';
    const baseY = lampOnBlotter ? meta.topY - 0.001 : meta.topY - 0.007;
    const lampRot = 0.24;
    const cos = Math.cos(lampRot);
    const sin = Math.sin(lampRot);
    const toLamp = (dx, dy, dz) => ({
      x: lx + dx * cos + dz * sin,
      y: baseY + dy,
      z: lz - dx * sin + dz * cos,
    });

    // 1. 铸铜阶梯底座与凹槽立杆（并入金属桶）
    const pBase = toLamp(0, 0.014, 0);
    buckets.bronze.push(makeCyl(0.11, 0.125, 0.028, 16, pBase.x, pBase.y, pBase.z));
    const pRing = toLamp(0, 0.034, 0);
    buckets.brass.push(makeCyl(0.085, 0.098, 0.018, 16, pRing.x, pRing.y, pRing.z));
    const pStem = toLamp(0, 0.16, 0);
    buckets.brass.push(makeCyl(0.016, 0.022, 0.24, 12, pStem.x, pStem.y, pStem.z));

    const neckPts = [
      new THREE.Vector3(pBase.x, baseY + 0.26, pBase.z),
      new THREE.Vector3(toLamp(0.02, 0.35, -0.02).x, baseY + 0.35, toLamp(0.02, 0.35, -0.02).z),
      new THREE.Vector3(toLamp(0.055, 0.37, 0.02).x, baseY + 0.37, toLamp(0.055, 0.37, 0.02).z),
    ];
    buckets.accent.push(makeTube(neckPts, 0.012, 12, 8));

    // 拉线开关铜坠
    const pPull = toLamp(0.015, 0.23, 0.025);
    buckets.accent.push(makeCyl(0.004, 0.004, 0.09, 6, pPull.x, pPull.y, pPull.z));
    buckets.brass.push(makeSphere(0.012, pPull.x, pPull.y - 0.048, pPull.z));

    // 2. 翠绿琉璃灯罩、暖光灯芯与桌面柔和光晕圆盘（独立动态材质以便随昼夜切换亮度）
    const lampGroup = new THREE.Group();
    lampGroup.position.set(lx, baseY, lz);
    lampGroup.rotation.y = lampRot;

    this._lampShadeMat = new THREE.MeshStandardMaterial({
      color: '#2d7a4f',
      emissive: '#35a463',
      emissiveIntensity: 0.42,
      roughness: 0.24,
      metalness: 0.12,
      side: THREE.DoubleSide,
    });
    const shadeGeo = new THREE.CylinderGeometry(0.072, 0.072, 0.22, 16, 1, false, -Math.PI * 0.12, Math.PI * 1.15);
    shadeGeo.rotateZ(Math.PI * 0.5);
    shadeGeo.rotateX(0.18);
    const shadeMesh = new THREE.Mesh(shadeGeo, this._lampShadeMat);
    shadeMesh.position.set(0.06, 0.365, 0.025);
    shadeMesh.castShadow = true;
    shadeMesh.userData.isTableSolid = true;
    shadeMesh.userData.libraryTable = this;
    lampGroup.add(shadeMesh);

    const capMat = new THREE.MeshStandardMaterial({ color: '#c49d5a', roughness: 0.42, metalness: 0.65 });
    for (const sx of [-1, 1]) {
      const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.073, 0.073, 0.01, 12), capMat);
      cap.rotation.z = Math.PI * 0.5;
      cap.position.set(0.06 + sx * 0.112, 0.365, 0.025);
      cap.userData.isTableSolid = true;
      cap.userData.libraryTable = this;
      lampGroup.add(cap);
    }

    this._lampBulbMat = new THREE.MeshStandardMaterial({
      color: '#fff2cc',
      emissive: '#ffe099',
      emissiveIntensity: 1.15,
      roughness: 0.2,
    });
    const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.032, 12, 10), this._lampBulbMat);
    bulb.position.set(0.06, 0.335, 0.035);
    lampGroup.add(bulb);

    const poolTex = makeLampPoolTexture();
    if (poolTex) this._ownedTextures.push(poolTex);
    this._lampPoolMat = new THREE.MeshBasicMaterial({
      map: poolTex,
      color: '#ffe3a3',
      transparent: true,
      opacity: 0.24,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      depthTest: true,
      polygonOffset: true,
      polygonOffsetFactor: -3,
      polygonOffsetUnits: -3,
    });
    const pool = new THREE.Mesh(new THREE.PlaneGeometry(0.86, 0.78), this._lampPoolMat);
    pool.rotation.x = -Math.PI / 2;
    pool.position.set(0.12, meta.topY + 0.005 - baseY, 0.08);
    pool.renderOrder = 16;
    pool.raycast = () => {};
    lampGroup.add(pool);

    this._bodyGroup.add(lampGroup);
  }

  _createStudioGizmo(meta) {
    const pad = LIBRARY_TABLE_LIMITS.footprintPad;
    const hx = meta.shape === 'octagon' ? (meta.octInradius || 0.94) + pad : meta.width * 0.5 + pad;
    const hz = meta.shape === 'octagon' ? (meta.octInradius || 0.94) + pad : meta.depth * 0.5 + pad;

    const root = new THREE.Group();
    root.name = `library-table-gizmo-${this.id}`;
    root.visible = false;

    const GOLD_COLOR = new THREE.Color('#f0ca7d');
    const GOLD_SOFT = new THREE.Color('#d5b47a');
    const CRIMSON_COLOR = new THREE.Color('#eb5b5b');

    const frameMat = new THREE.MeshBasicMaterial({
      color: GOLD_COLOR.clone(),
      transparent: true,
      opacity: 0.9,
      depthWrite: false,
      depthTest: false,
    });

    const fillMat = new THREE.MeshBasicMaterial({
      color: GOLD_SOFT.clone(),
      transparent: true,
      opacity: 0.14,
      side: THREE.DoubleSide,
      depthWrite: false,
      depthTest: false,
    });

    const handleMat = new THREE.MeshBasicMaterial({
      color: new THREE.Color('#fff2cc'),
      transparent: true,
      opacity: 0.96,
      depthWrite: false,
      depthTest: false,
    });

    const ringMat = new THREE.MeshBasicMaterial({
      color: GOLD_COLOR.clone(),
      transparent: true,
      opacity: 0.92,
      side: THREE.DoubleSide,
      depthWrite: false,
      depthTest: false,
    });

    const fillMesh = new THREE.Mesh(new THREE.PlaneGeometry(hx * 2, hz * 2), fillMat);
    fillMesh.rotation.x = -Math.PI / 2;
    fillMesh.position.y = 0.036;
    fillMesh.renderOrder = 40;
    fillMesh.raycast = () => {};
    root.add(fillMesh);

    const borderT = 0.064;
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
        const tick = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.022, 0.14), frameMat);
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

    // 正面朝向箭头
    const chev = new THREE.Shape();
    chev.moveTo(0, -0.26);
    chev.lineTo(0.22, 0.03);
    chev.lineTo(0.11, 0.03);
    chev.lineTo(0, -0.11);
    chev.lineTo(-0.11, 0.03);
    chev.lineTo(-0.22, 0.03);
    chev.closePath();
    const chevGeo = new THREE.ShapeGeometry(chev);
    chevGeo.rotateX(-Math.PI / 2);
    const chevMesh = new THREE.Mesh(chevGeo, frameMat);
    chevMesh.position.set(0, 0.052, hz + 0.18);
    chevMesh.renderOrder = 43;
    chevMesh.raycast = () => {};
    root.add(chevMesh);

    // 旋转手柄
    const rotateHandleGroup = new THREE.Group();
    const handleZ = hz + 0.72;
    const stem = new THREE.Mesh(new THREE.BoxGeometry(0.048, 0.016, 0.52), frameMat);
    stem.position.set(0, 0.05, hz + 0.44);
    stem.renderOrder = 42;
    stem.raycast = () => {};
    rotateHandleGroup.add(stem);

    const ringMesh = new THREE.Mesh(new THREE.RingGeometry(0.15, 0.22, 26), ringMat);
    ringMesh.rotation.x = -Math.PI / 2;
    ringMesh.position.set(0, 0.06, handleZ);
    ringMesh.renderOrder = 44;
    ringMesh.raycast = () => {};
    rotateHandleGroup.add(ringMesh);

    const orbMesh = new THREE.Mesh(new THREE.OctahedronGeometry(0.145, 1), handleMat);
    orbMesh.position.set(0, 0.22, handleZ);
    orbMesh.renderOrder = 45;
    orbMesh.raycast = () => {};
    rotateHandleGroup.add(orbMesh);

    const rotateHitMesh = new THREE.Mesh(
      new THREE.SphereGeometry(0.42, 10, 8),
      new THREE.MeshBasicMaterial({ visible: false }),
    );
    rotateHitMesh.position.set(0, 0.2, handleZ);
    rotateHitMesh.userData.studioTableHit = {
      type: 'handle',
      handle: 'rotate',
      tableId: this.id,
    };
    rotateHandleGroup.add(rotateHitMesh);
    root.add(rotateHandleGroup);

    const bodyHitMesh = new THREE.Mesh(
      new THREE.BoxGeometry(hx * 2, this.topY + 0.4, hz * 2),
      new THREE.MeshBasicMaterial({ visible: false }),
    );
    bodyHitMesh.position.set(0, (this.topY + 0.4) * 0.5, 0);
    bodyHitMesh.userData.studioTableHit = {
      type: 'body',
      tableId: this.id,
    };
    root.add(bodyHitMesh);

    setObjectLayerPass(root, 4);

    const setState = ({ active = false, selected = false, invalid = false } = {}) => {
      root.visible = Boolean(active);
      if (!active) return;

      if (invalid) {
        frameMat.color.copy(CRIMSON_COLOR);
        frameMat.opacity = 0.96;
        fillMat.color.copy(CRIMSON_COLOR);
        fillMat.opacity = 0.26;
        ringMat.color.copy(CRIMSON_COLOR);
        handleMat.color.set('#ffd0d0');
      } else if (selected) {
        frameMat.color.copy(GOLD_COLOR);
        frameMat.opacity = 0.94;
        fillMat.color.copy(GOLD_SOFT);
        fillMat.opacity = 0.16;
        ringMat.color.copy(GOLD_COLOR);
        handleMat.color.set('#fff5d6');
      } else {
        frameMat.color.copy(GOLD_SOFT);
        frameMat.opacity = 0.34;
        fillMat.color.copy(GOLD_SOFT);
        fillMat.opacity = 0.05;
        ringMat.color.copy(GOLD_SOFT);
        handleMat.color.set('#e8cfa0');
      }
      rotateHandleGroup.visible = Boolean(selected);
    };

    return { root, rotateHitMesh, bodyHitMesh, orbMesh, setState };
  }

  applyTimePreset(timePreset, immediate = false) {
    const id = (typeof timePreset === 'string' ? timePreset : timePreset?.id) || 'afternoon';
    this._lastTimeId = id;
    const prof = LAMP_TIME_PROFILES[id] || LAMP_TIME_PROFILES.afternoon;

    if (this._lampShadeMat) {
      const targetCol = new THREE.Color(prof.shadeColor);
      const targetEmi = new THREE.Color(prof.shadeEmissive);
      gsap.killTweensOf([this._lampShadeMat, this._lampShadeMat.color, this._lampShadeMat.emissive]);
      if (immediate) {
        this._lampShadeMat.color.copy(targetCol);
        this._lampShadeMat.emissive.copy(targetEmi);
        this._lampShadeMat.emissiveIntensity = prof.shadeEmissiveIntensity;
      } else {
        gsap.to(this._lampShadeMat.color, { r: targetCol.r, g: targetCol.g, b: targetCol.b, duration: 0.65 });
        gsap.to(this._lampShadeMat.emissive, { r: targetEmi.r, g: targetEmi.g, b: targetEmi.b, duration: 0.65 });
        gsap.to(this._lampShadeMat, { emissiveIntensity: prof.shadeEmissiveIntensity, duration: 0.65 });
      }
    }
    if (this._lampBulbMat) {
      const targetBulb = new THREE.Color(prof.bulbColor);
      gsap.killTweensOf([this._lampBulbMat, this._lampBulbMat.color]);
      if (immediate) {
        this._lampBulbMat.color.copy(targetBulb);
        this._lampBulbMat.emissiveIntensity = prof.bulbEmissiveIntensity;
      } else {
        gsap.to(this._lampBulbMat.color, { r: targetBulb.r, g: targetBulb.g, b: targetBulb.b, duration: 0.65 });
        gsap.to(this._lampBulbMat, { emissiveIntensity: prof.bulbEmissiveIntensity, duration: 0.65 });
      }
    }
    if (this._lampPoolMat) {
      const targetPool = new THREE.Color(prof.poolColor);
      gsap.killTweensOf([this._lampPoolMat, this._lampPoolMat.color]);
      if (immediate) {
        this._lampPoolMat.color.copy(targetPool);
        this._lampPoolMat.opacity = prof.poolOpacity;
      } else {
        gsap.to(this._lampPoolMat.color, { r: targetPool.r, g: targetPool.g, b: targetPool.b, duration: 0.65 });
        gsap.to(this._lampPoolMat, { opacity: prof.poolOpacity, duration: 0.65 });
      }
    }
  }

  setPose(x, z, rotY = this.rotationY) {
    if (Number.isFinite(x)) this.x = Number(x.toFixed(4));
    if (Number.isFinite(z)) this.z = Number(z.toFixed(4));
    if (Number.isFinite(rotY)) this.rotationY = Number(normalizeBookshelfAngle(rotY).toFixed(5));
    this.group.position.set(this.x, 0, this.z);
    this.group.rotation.y = this.rotationY;
  }

  applyAppearance({ styleId = this.styleId, finishId = this.finishId, hasLamp = this.hasLamp } = {}) {
    const nextStyle = LIBRARY_TABLE_STYLE_IDS.includes(styleId) ? styleId : this.styleId;
    const nextFinish = BOOKSHELF_FINISH_IDS.includes(finishId) ? finishId : this.finishId;
    const nextLamp = typeof hasLamp === 'boolean' ? hasLamp : this.hasLamp;
    if (nextStyle === this.styleId && nextFinish === this.finishId && nextLamp === this.hasLamp) {
      return false;
    }
    this.styleId = nextStyle;
    this.finishId = nextFinish;
    this.hasLamp = nextLamp;
    this._rebuildMeshes();
    return true;
  }

  toSpec() {
    return {
      id: this.id,
      seed: this.seed,
      x: Number(this.x.toFixed(4)),
      z: Number(this.z.toFixed(4)),
      rotY: Number(normalizeBookshelfAngle(this.rotationY).toFixed(5)),
      styleId: this.styleId,
      finishId: this.finishId,
      hasLamp: Boolean(this.hasLamp),
    };
  }

  isEffectivelyVisible() {
    return !this.userHidden;
  }

  setUserVisible(visible) {
    this.userHidden = !visible;
    this.group.visible = Boolean(visible);
    if (this.userHidden) {
      this.studioGizmo?.setState?.({ active: false, selected: false, invalid: false });
    } else if (this._studioState?.active) {
      this.studioGizmo?.setState?.(this._studioState);
    }
  }

  setStudioGizmoState({ active = false, selected = false, invalid = false } = {}) {
    const shown = this.isEffectivelyVisible();
    this._studioState = {
      active: Boolean(active) && shown,
      selected: Boolean(selected) && shown,
      invalid: Boolean(invalid),
    };
    this.studioGizmo?.setState?.(this._studioState);
  }

  getStudioHitMeshes() {
    if (!this.isEffectivelyVisible() || !this.studioGizmo?.root?.visible) return [];
    const list = [];
    if (this._studioState.selected && this.studioGizmo.rotateHitMesh) {
      list.push(this.studioGizmo.rotateHitMesh);
    }
    if (this.studioGizmo.bodyHitMesh) {
      list.push(this.studioGizmo.bodyHitMesh);
    }
    return list;
  }

  getCollisionFootprint() {
    if (!this.isEffectivelyVisible()) return null;
    const meta = LIBRARY_TABLE_STYLE_META[this.styleId] || LIBRARY_TABLE_STYLE_META.gosick_refectory;
    const pad = LIBRARY_TABLE_LIMITS.footprintPad;
    const hx = meta.shape === 'octagon' ? (meta.octInradius || 0.94) + pad : meta.width * 0.5 + pad;
    const hz = meta.shape === 'octagon' ? (meta.octInradius || 0.94) + pad : meta.depth * 0.5 + pad;
    return {
      id: this.id,
      x: this.x,
      z: this.z,
      rotY: this.rotationY,
      hx,
      hz,
      width: meta.width,
      depth: meta.depth,
      height: meta.topY,
    };
  }

  _worldToLocal(wx, wz) {
    const dx = wx - this.x;
    const dz = wz - this.z;
    const cos = Math.cos(this.rotationY);
    const sin = Math.sin(this.rotationY);
    return {
      lx: dx * cos - dz * sin,
      lz: dx * sin + dz * cos,
    };
  }

  _localToWorld(lx, lz) {
    const cos = Math.cos(this.rotationY);
    const sin = Math.sin(this.rotationY);
    return {
      x: this.x + lx * cos + lz * sin,
      z: this.z - lx * sin + lz * cos,
    };
  }

  containsWorldPoint(wx, wz, pad = 0.08) {
    if (!this.isEffectivelyVisible()) return false;
    const meta = LIBRARY_TABLE_STYLE_META[this.styleId] || LIBRARY_TABLE_STYLE_META.gosick_refectory;
    const { lx, lz } = this._worldToLocal(wx, wz);
    if (meta.shape === 'octagon') {
      const r = (meta.octInradius || 0.94) + pad;
      return (
        Math.abs(lx) <= r &&
        Math.abs(lz) <= r &&
        (Math.abs(lx) + Math.abs(lz)) * Math.SQRT1_2 <= r
      );
    }
    return Math.abs(lx) <= meta.width * 0.5 + pad && Math.abs(lz) <= meta.depth * 0.5 + pad;
  }

  getDragClearanceHeightAt(wx, wz) {
    if (!this.containsWorldPoint(wx, wz, 0.24)) return 0;
    const meta = LIBRARY_TABLE_STYLE_META[this.styleId] || LIBRARY_TABLE_STYLE_META.gosick_refectory;
    if (this.hasLamp && meta.lampLocalPos) {
      const { lx, lz } = this._worldToLocal(wx, wz);
      const dLamp = Math.hypot(lx - meta.lampLocalPos[0], lz - meta.lampLocalPos[1]);
      if (dLamp <= (meta.lampClearRadius || 0.28) + 0.35) {
        return this.topY + 0.48;
      }
    }
    return this.topY + 0.04;
  }

  evaluateTabletopSupport(wx, wz, halfExtents = { hx: 0.3, hz: 0.3 }, itemRotY = 0) {
    if (!this.isEffectivelyVisible()) return { onTable: false };
    const meta = LIBRARY_TABLE_STYLE_META[this.styleId] || LIBRARY_TABLE_STYLE_META.gosick_refectory;
    let { lx, lz } = this._worldToLocal(wx, wz);

    // 中心点需落入桌面主平面内（含 0.04m 边缘容差，防止地面边缘拖拽误吸上桌）
    if (meta.shape === 'octagon') {
      const r = (meta.octInradius || 0.94) - 0.04;
      if (
        Math.abs(lx) > r ||
        Math.abs(lz) > r ||
        (Math.abs(lx) + Math.abs(lz)) * Math.SQRT1_2 > r
      ) {
        return { onTable: false };
      }
    } else {
      if (Math.abs(lx) > meta.width * 0.5 - 0.04 || Math.abs(lz) > meta.depth * 0.5 - 0.04) {
        return { onTable: false };
      }
    }

    const relAngle = itemRotY - this.rotationY;
    const absC = Math.abs(Math.cos(relAngle));
    const absS = Math.abs(Math.sin(relAngle));
    const itemHx = halfExtents?.hx ?? 0.3;
    const itemHz = halfExtents?.hz ?? 0.3;
    const localSpanX = itemHx * absC + itemHz * absS;
    const localSpanZ = itemHx * absS + itemHz * absC;
    const edgeMargin = 0.05;

    const clampInsideTop = (xVal, zVal) => {
      let cx = xVal;
      let cz = zVal;
      if (meta.shape === 'octagon') {
        const baseR = (meta.octInradius || 0.94) - edgeMargin;
        const limX = Math.max(0.08, baseR - localSpanX);
        const limZ = Math.max(0.08, baseR - localSpanZ);
        cx = Math.max(-limX, Math.min(limX, cx));
        cz = Math.max(-limZ, Math.min(limZ, cz));
        const diagSpan = (localSpanX + localSpanZ) * Math.SQRT1_2;
        const diagLim = Math.max(0.1, baseR - diagSpan);
        const diagVal = (Math.abs(cx) + Math.abs(cz)) * Math.SQRT1_2;
        if (diagVal > diagLim && diagVal > 1e-5) {
          const scale = diagLim / diagVal;
          cx *= scale;
          cz *= scale;
        }
      } else {
        const limX = Math.max(0.1, meta.width * 0.5 - localSpanX - edgeMargin);
        const limZ = Math.max(0.1, meta.depth * 0.5 - localSpanZ - edgeMargin);
        cx = Math.max(-limX, Math.min(limX, cx));
        cz = Math.max(-limZ, Math.min(limZ, cz));
      }
      return { cx, cz };
    };

    let clamped = clampInsideTop(lx, lz);
    lx = clamped.cx;
    lz = clamped.cz;

    // 避让台灯底座区域
    if (this.hasLamp && meta.lampLocalPos) {
      const lampX = meta.lampLocalPos[0];
      const lampZ = meta.lampLocalPos[1];
      const minDist = (meta.lampClearRadius || 0.28) + Math.hypot(localSpanX, localSpanZ) * 0.62;
      const dx = lx - lampX;
      const dz = lz - lampZ;
      const d = Math.hypot(dx, dz);
      if (d < minDist) {
        const nx = d > 1e-4 ? dx / d : 1;
        const nz = d > 1e-4 ? dz / d : 0.4;
        clamped = clampInsideTop(lampX + nx * minDist, lampZ + nz * minDist);
        lx = clamped.cx;
        lz = clamped.cz;
      }
    }

    const worldPos = this._localToWorld(lx, lz);
    return {
      onTable: true,
      table: this,
      tableId: this.id,
      x: worldPos.x,
      z: worldPos.z,
      supportY: this.topY + 0.005,
    };
  }

  update(dt = 0.016) {
    if (!this.isEffectivelyVisible()) return;
    if (this.studioGizmo?.root?.visible && this._studioState.selected && this.studioGizmo.orbMesh) {
      this.studioGizmo.orbMesh.rotation.y += Math.min(dt, 0.05) * 1.4;
    }
  }

  dispose() {
    if (this.group.parent) {
      this.group.parent.remove(this.group);
    }
    this._disposeChildrenOf(this._bodyGroup);
    this._disposeOwnedTextures();
    if (this.studioGizmo?.root) {
      this._disposeChildrenOf(this.studioGizmo.root);
      this.studioGizmo = null;
    }
  }
}
