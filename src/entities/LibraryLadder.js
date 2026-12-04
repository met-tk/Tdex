import * as THREE from 'three';
import { setObjectLayerPass } from '../scene/SceneManager.js';
import {
  BOOKSHELF_FINISH_IDS,
  DEFAULT_LIBRARY_LADDER,
  LADDER_FORM_IDS,
  LADDER_FORM_META,
  LADDER_LIMITS,
  normalizeBookshelfAngle,
} from './bookshelfCustomContract.js';
import { createBookshelfMaterials } from './gosickBookshelfStyles.js';

/**
 * 合并同一材质桶的静态几何（非索引化 + position/normal/uv 补齐 + 释放源几何）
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
        uvs[k * 2] = pos.getX(k) * 0.45 + pos.getZ(k) * 0.45;
        uvs[k * 2 + 1] = pos.getY(k) * 0.45;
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

function makeCyl(rTop, rBot, h, segs, x, y, z, rx = 0, rz = 0) {
  const g = new THREE.CylinderGeometry(rTop, rBot, h, segs);
  if (rx) g.rotateX(rx);
  if (rz) g.rotateZ(rz);
  g.translate(x, y, z);
  return g;
}

function makeSphere(r, x, y, z) {
  const g = new THREE.SphereGeometry(r, 10, 8);
  g.translate(x, y, z);
  return g;
}

function makeTube(points, radius, tubularSegs = 16, radialSegs = 8) {
  const curve = new THREE.CatmullRomCurve3(points);
  return new THREE.TubeGeometry(curve, tubularSegs, radius, radialSegs, false);
}

/**
 * 构建从点 A 到点 B 的矩形梁柱（沿 XZ 平面内任意俯仰斜率精确定位）
 */
function makeSlopedBeam(w, d, p0, p1) {
  const dx = p1.x - p0.x;
  const dy = p1.y - p0.y;
  const dz = p1.z - p0.z;
  const len = Math.hypot(dx, dy, dz);
  const g = new THREE.BoxGeometry(w, len, d);
  const dir = new THREE.Vector3(dx, dy, dz).normalize();
  const quat = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir);
  g.applyQuaternion(quat);
  g.translate((p0.x + p1.x) * 0.5, (p0.y + p1.y) * 0.5, (p0.z + p1.z) * 0.5);
  return g;
}

function makeSlopedRod(radius, p0, p1, segs = 8) {
  const dx = p1.x - p0.x;
  const dy = p1.y - p0.y;
  const dz = p1.z - p0.z;
  const len = Math.hypot(dx, dy, dz);
  const g = new THREE.CylinderGeometry(radius, radius, len, segs);
  const dir = new THREE.Vector3(dx, dy, dz).normalize();
  const quat = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir);
  g.applyQuaternion(quat);
  g.translate((p0.x + p1.x) * 0.5, (p0.y + p1.y) * 0.5, (p0.z + p1.z) * 0.5);
  return g;
}

/**
 * 欧式古典 / GOSICK 大图书馆 3D 书架梯实体：
 * - `rolling_rail`: 古典黄铜滚轮挂轨梯（7 级铜边防滑踏板、弯钩滑轮挂轨、弧形扶手与万向铜脚轮）
 * - `gothic_stepladder`: GOSICK 哥特雕花自支撑折梯（5 级宽踏板、顶层读本小台、哥特交叉铜撑与尖拱顶扶手）
 */
export class LibraryLadder {
  constructor(scene, textures, options = {}) {
    this.id = 'library-ladder';
    this._scene = scene;
    this._textures = textures;

    this.formId = LADDER_FORM_IDS.includes(options.formId) ? options.formId : DEFAULT_LIBRARY_LADDER.formId;
    this.finishId = BOOKSHELF_FINISH_IDS.includes(options.finishId)
      ? options.finishId
      : DEFAULT_LIBRARY_LADDER.finishId;
    this.x = Number.isFinite(options.x) ? options.x : DEFAULT_LIBRARY_LADDER.x;
    this.z = Number.isFinite(options.z) ? options.z : DEFAULT_LIBRARY_LADDER.z;
    this.rotationY = normalizeBookshelfAngle(options.rotY ?? options.rotationY ?? DEFAULT_LIBRARY_LADDER.rotY);
    this.attachedShelfId =
      typeof options.attachedShelfId === 'string' && options.attachedShelfId.trim()
        ? options.attachedShelfId.trim()
        : null;
    this.railOffset = Number.isFinite(options.railOffset) ? options.railOffset : DEFAULT_LIBRARY_LADDER.railOffset;
    this.userHidden = options.visible === false;
    this._suppressedByShelves = false;

    this.group = new THREE.Group();
    this.group.name = 'classical-library-ladder';
    this.group.position.set(this.x, 0, this.z);
    this.group.rotation.y = this.rotationY;
    this.group.visible = !this.userHidden && !this._suppressedByShelves;

    this._bodyGroup = new THREE.Group();
    this._bodyGroup.name = 'library-ladder-body';
    this.group.add(this._bodyGroup);

    this.studioGizmo = null;
    this._studioState = { active: false, selected: false, invalid: false, snapped: false };

    this._rebuildMeshes();
    scene?.add?.(this.group);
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
    if (this.studioGizmo?.root) {
      this._disposeChildrenOf(this.studioGizmo.root);
      this.group.remove(this.studioGizmo.root);
      this.studioGizmo = null;
    }

    const meta = LADDER_FORM_META[this.formId] || LADDER_FORM_META.rolling_rail;
    const mats = createBookshelfMaterials(this._textures, this.finishId, null);

    // 地面柔焦接触投影
    const baseAo = new THREE.Mesh(
      new THREE.PlaneGeometry(meta.width * 1.48, meta.depth * 1.42),
      new THREE.MeshBasicMaterial({
        map: this._textures?.roundShadowMap || null,
        color: '#120a06',
        transparent: true,
        opacity: 0.64,
        depthWrite: false,
        depthTest: true,
      }),
    );
    baseAo.rotation.x = -Math.PI / 2;
    baseAo.position.set(0.03, 0.004, 0.04);
    baseAo.renderOrder = 8;
    this._bodyGroup.add(baseAo);

    const buckets = {
      wood: [],
      trim: [],
      darkInlay: [],
      brass: [],
      bronze: [],
      accent: [],
    };

    if (this.formId === 'gothic_stepladder') {
      this._buildGothicStepLadderBuckets(buckets);
    } else {
      this._buildRollingRailLadderBuckets(buckets);
    }

    const bucketOrder = [
      ['wood', mats.wood, true],
      ['trim', mats.trim, true],
      ['darkInlay', mats.darkInlay, true],
      ['brass', mats.brass, true],
      ['bronze', mats.bronze, true],
      ['accent', mats.accent, true],
    ];

    const usedMats = new Set();
    for (let i = 0; i < bucketOrder.length; i++) {
      const [key, mat, castShadow] = bucketOrder[i];
      const mergedGeo = mergeBucketGeometries(buckets[key]);
      if (!mergedGeo) continue;
      usedMats.add(mat);
      const mesh = new THREE.Mesh(mergedGeo, mat);
      mesh.name = `library-ladder-${key}`;
      mesh.castShadow = castShadow;
      mesh.receiveShadow = true;
      mesh.userData.isLadderSolid = true;
      this._bodyGroup.add(mesh);
    }

    // 释放未挂载的材质（如 backPanel / plaque）
    for (const m of Object.values(mats)) {
      if (m && !usedMats.has(m)) m.dispose();
    }

    setObjectLayerPass(this._bodyGroup, 2);

    this.studioGizmo = this._createStudioGizmo(meta);
    this.group.add(this.studioGizmo.root);
    this.setStudioGizmoState(this._studioState);
  }

  /**
   * 形态 1：古典黄铜滚轮挂轨梯（贴合书架第 2 层黄铜滑轨 y = 2.172, z_local = -0.45）
   */
  _buildRollingRailLadderBuckets(buckets) {
    const halfW = 0.27;
    const yBot = 0.09;
    const zBot = 0.4;
    const yTop = 2.34;
    const zTop = -0.36;

    const lerpRail = (t) => ({
      y: yBot + (yTop - yBot) * t,
      z: zBot + (zTop - zBot) * t,
    });

    // 1. 双侧古典斜立木主梁 + 镶边暗线
    for (const side of [-1, 1]) {
      const sx = side * halfW;
      const p0 = new THREE.Vector3(sx, yBot, zBot);
      const p1 = new THREE.Vector3(sx, yTop, zTop);
      buckets.wood.push(makeSlopedBeam(0.056, 0.112, p0, p1));
      buckets.trim.push(makeSlopedBeam(0.066, 0.024, new THREE.Vector3(sx, yBot, zBot + 0.048), new THREE.Vector3(sx, yTop, zTop + 0.048)));
      buckets.darkInlay.push(makeSlopedBeam(0.062, 0.018, new THREE.Vector3(sx, yBot + 0.06, zBot), new THREE.Vector3(sx, yTop - 0.06, zTop)));

      // 2. 底座黄铜万向脚轮 + 铸铜轮叉（脚轮触地 y = 0）
      buckets.bronze.push(makeBox(0.072, 0.052, 0.12, sx, 0.088, zBot));
      buckets.brass.push(makeBox(0.018, 0.064, 0.046, sx - 0.026, 0.052, zBot));
      buckets.brass.push(makeBox(0.018, 0.064, 0.046, sx + 0.026, 0.052, zBot));
      buckets.darkInlay.push(makeCyl(0.038, 0.038, 0.034, 14, sx, 0.038, zBot, 0, Math.PI * 0.5));
      buckets.accent.push(makeCyl(0.018, 0.018, 0.058, 10, sx, 0.038, zBot, 0, Math.PI * 0.5));

      // 3. 弯钩式古铜挂轨滑轮（精确环扣书架黄铜滑轨 y = 2.172, z_local = -0.45）
      const hookPt = lerpRail((2.172 - yBot) / (yTop - yBot));
      const hookCurve = [
        new THREE.Vector3(sx, hookPt.y - 0.16, hookPt.z + 0.02),
        new THREE.Vector3(sx, hookPt.y + 0.06, hookPt.z - 0.02),
        new THREE.Vector3(sx, 2.245, -0.39),
        new THREE.Vector3(sx, 2.255, -0.46),
        new THREE.Vector3(sx, 2.18, -0.5),
        new THREE.Vector3(sx, 2.11, -0.465),
      ];
      buckets.brass.push(makeTube(hookCurve, 0.018, 18, 8));
      // 滑轨顶滚轮与金色轮毂
      buckets.bronze.push(makeCyl(0.042, 0.042, 0.03, 14, sx, 2.212, -0.45, 0, Math.PI * 0.5));
      buckets.accent.push(makeCyl(0.018, 0.018, 0.048, 10, sx, 2.212, -0.45, 0, Math.PI * 0.5));

      // 4. 上部弧形维多利亚/GOSICK 古铜扶手环与尖顶饰球（从梯身中段弧拱延伸至顶部）
      const railMid = lerpRail(0.56);
      const railHigh = lerpRail(0.95);
      const handLoop = [
        new THREE.Vector3(sx + side * 0.03, railMid.y, railMid.z + 0.03),
        new THREE.Vector3(sx + side * 0.055, railMid.y + 0.44, railMid.z - 0.08),
        new THREE.Vector3(sx + side * 0.045, yTop + 0.28, zTop - 0.02),
        new THREE.Vector3(sx, yTop + 0.44, zTop - 0.04),
        new THREE.Vector3(sx, railHigh.y, railHigh.z - 0.01),
      ];
      buckets.accent.push(makeTube(handLoop, 0.015, 20, 8));
      buckets.brass.push(makeSphere(0.032, sx, yTop + 0.46, zTop - 0.04));
      buckets.bronze.push(makeBox(0.068, 0.044, 0.125, sx, yTop, zTop));
    }

    // 5. 7 级古典防滑宽踏板（水平摆放，前缘镶鎏金防滑铜压条，下配加固拉杆与铸铜角撑）
    const stepCount = 7;
    for (let i = 0; i < stepCount; i++) {
      const t = 0.1 + (i / (stepCount - 1)) * 0.78;
      const { y, z } = lerpRail(t);
      const treadW = halfW * 2 - 0.036;
      buckets.wood.push(makeBox(treadW, 0.036, 0.165, 0, y, z));
      buckets.trim.push(makeBox(treadW - 0.02, 0.012, 0.135, 0, y + 0.018, z - 0.006));
      buckets.darkInlay.push(makeBox(treadW - 0.06, 0.008, 0.024, 0, y + 0.022, z + 0.018));
      // 踏板前缘黄铜防滑压条
      buckets.accent.push(makeBox(treadW, 0.018, 0.022, 0, y + 0.014, z + 0.078));
      // 踏板下方水平防松铜拉杆
      buckets.bronze.push(makeCyl(0.009, 0.009, halfW * 2 + 0.04, 8, 0, y - 0.03, z - 0.02, 0, Math.PI * 0.5));
      for (const side of [-1, 1]) {
        buckets.brass.push(makeBox(0.028, 0.056, 0.092, side * (halfW - 0.042), y - 0.032, z + 0.01));
      }
    }

    // 6. 顶部横向装饰拱撑横梁 + 中央哥特菱形铜徽
    buckets.wood.push(makeBox(halfW * 2 - 0.02, 0.072, 0.062, 0, yTop - 0.04, zTop));
    buckets.accent.push(makeBox(0.088, 0.088, 0.074, 0, yTop - 0.04, zTop + 0.01, 0, 0, Math.PI * 0.25));
    // 顶部扶手间弧形连拱铜杆
    const topArch = [
      new THREE.Vector3(-halfW, yTop + 0.44, zTop - 0.04),
      new THREE.Vector3(-halfW * 0.42, yTop + 0.56, zTop - 0.05),
      new THREE.Vector3(0, yTop + 0.64, zTop - 0.05),
      new THREE.Vector3(halfW * 0.42, yTop + 0.56, zTop - 0.05),
      new THREE.Vector3(halfW, yTop + 0.44, zTop - 0.04),
    ];
    buckets.brass.push(makeTube(topArch, 0.014, 18, 8));
    buckets.accent.push(makeSphere(0.036, 0, yTop + 0.66, zTop - 0.05));
  }

  /**
   * 形态 2：GOSICK 哥特雕花自支撑折梯（5 级宽踏板 + 顶层读本小台 + 哥特交叉支撑 + 尖拱扶手）
   */
  _buildGothicStepLadderBuckets(buckets) {
    const halfW = 0.285;
    const platY = 1.68;

    // 1. 前侧倾斜双主梁（z: +0.48 -> -0.02）
    const fBotZ = 0.48;
    const fTopZ = -0.02;
    // 2. 后侧支撑双立腿（z: -0.48 -> -0.22）
    const rBotZ = -0.48;
    const rTopZ = -0.22;

    for (const side of [-1, 1]) {
      const sx = side * halfW;
      buckets.wood.push(makeSlopedBeam(0.054, 0.106, new THREE.Vector3(sx, 0.05, fBotZ), new THREE.Vector3(sx, platY, fTopZ)));
      buckets.trim.push(makeSlopedBeam(0.062, 0.022, new THREE.Vector3(sx, 0.05, fBotZ + 0.046), new THREE.Vector3(sx, platY, fTopZ + 0.046)));

      buckets.wood.push(makeSlopedBeam(0.048, 0.072, new THREE.Vector3(sx, 0.05, rBotZ), new THREE.Vector3(sx, platY, rTopZ)));
      // 前后支撑铰链与侧面黄铜折撑拉杆
      buckets.brass.push(makeBox(0.066, 0.088, 0.24, sx, platY - 0.04, -0.12));
      buckets.bronze.push(
        makeSlopedRod(0.011, new THREE.Vector3(sx, 0.72, 0.26), new THREE.Vector3(sx, 0.72, -0.37)),
      );
      buckets.bronze.push(
        makeSlopedRod(0.011, new THREE.Vector3(sx, 1.24, 0.1), new THREE.Vector3(sx, 1.24, -0.29)),
      );

      // 四足黄铜包脚垫（稳立于地板 y = 0）
      buckets.brass.push(makeBox(0.07, 0.052, 0.118, sx, 0.026, fBotZ));
      buckets.brass.push(makeBox(0.066, 0.052, 0.092, sx, 0.026, rBotZ));
    }

    // 3. 5 级宽厚防滑阶梯踏板
    const stepCount = 5;
    for (let i = 0; i < stepCount; i++) {
      const t = 0.13 + (i / (stepCount - 1)) * 0.74;
      const y = 0.05 + (platY - 0.05) * t;
      const z = fBotZ + (fTopZ - fBotZ) * t;
      const treadW = halfW * 2 - 0.036;
      buckets.wood.push(makeBox(treadW, 0.038, 0.175, 0, y, z));
      buckets.trim.push(makeBox(treadW - 0.02, 0.012, 0.145, 0, y + 0.019, z - 0.006));
      buckets.accent.push(makeBox(treadW, 0.018, 0.024, 0, y + 0.015, z + 0.082));
      buckets.bronze.push(makeCyl(0.008, 0.008, halfW * 2 + 0.03, 8, 0, y - 0.03, z - 0.02, 0, Math.PI * 0.5));
    }

    // 4. 顶层古典读本平台（可视觉放书/落脚，俯视极具图书馆家具识别度）
    buckets.wood.push(makeBox(halfW * 2 + 0.08, 0.054, 0.38, 0, platY + 0.025, -0.14));
    buckets.trim.push(makeBox(halfW * 2 + 0.11, 0.028, 0.41, 0, platY + 0.048, -0.14));
    buckets.darkInlay.push(makeBox(halfW * 2 - 0.04, 0.012, 0.28, 0, platY + 0.062, -0.14));
    buckets.accent.push(makeBox(halfW * 2 + 0.06, 0.016, 0.022, 0, platY + 0.056, 0.056));

    // 5. 后腿哥特 X 形交叉铜撑杆 + 中心菱钻扣
    buckets.bronze.push(
      makeSlopedRod(0.011, new THREE.Vector3(-halfW, 0.28, -0.44), new THREE.Vector3(halfW, 1.38, -0.27)),
    );
    buckets.bronze.push(
      makeSlopedRod(0.011, new THREE.Vector3(halfW, 0.28, -0.44), new THREE.Vector3(-halfW, 1.38, -0.27)),
    );
    buckets.accent.push(makeBox(0.082, 0.082, 0.036, 0, 0.83, -0.355, 0, 0, Math.PI * 0.25));

    // 6. 顶层哥特尖拱黄铜护栏扶手 + 尖顶花蕾饰
    const archPts = [
      new THREE.Vector3(-halfW, platY + 0.04, -0.26),
      new THREE.Vector3(-halfW, platY + 0.44, -0.27),
      new THREE.Vector3(-halfW * 0.55, platY + 0.62, -0.27),
      new THREE.Vector3(0, platY + 0.72, -0.27),
      new THREE.Vector3(halfW * 0.55, platY + 0.62, -0.27),
      new THREE.Vector3(halfW, platY + 0.44, -0.27),
      new THREE.Vector3(halfW, platY + 0.04, -0.26),
    ];
    buckets.brass.push(makeTube(archPts, 0.016, 24, 8));
    // 尖拱内竖棂与顶饰
    buckets.bronze.push(makeCyl(0.009, 0.009, 0.62, 8, 0, platY + 0.36, -0.27));
    buckets.accent.push(makeBox(0.076, 0.076, 0.032, 0, platY + 0.44, -0.27, 0, 0, Math.PI * 0.25));
    buckets.accent.push(makeSphere(0.038, 0, platY + 0.74, -0.27));
  }

  _createStudioGizmo(meta) {
    const hx = meta.width * 0.5 + LADDER_LIMITS.footprintPad;
    const hz = meta.depth * 0.5 + LADDER_LIMITS.footprintPad;

    const root = new THREE.Group();
    root.name = 'library-ladder-studio-gizmo';
    root.visible = false;

    const GOLD_COLOR = new THREE.Color('#f0ca7d');
    const GOLD_SOFT = new THREE.Color('#d5b47a');
    const SNAP_COLOR = new THREE.Color('#7ee8c8');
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

    const snapBarMat = new THREE.MeshBasicMaterial({
      color: SNAP_COLOR.clone(),
      transparent: true,
      opacity: 0.92,
      depthWrite: false,
      depthTest: false,
    });

    // 1. 地板投影面
    const fillMesh = new THREE.Mesh(new THREE.PlaneGeometry(hx * 2, hz * 2), fillMat);
    fillMesh.rotation.x = -Math.PI / 2;
    fillMesh.position.y = 0.038;
    fillMesh.renderOrder = 41;
    fillMesh.raycast = () => {};
    root.add(fillMesh);

    // 2. 四周鎏金底框
    const t = 0.056;
    const y = 0.048;
    const borderGroup = new THREE.Group();
    const fBar = new THREE.Mesh(new THREE.BoxGeometry(hx * 2 + t, 0.016, t), frameMat);
    fBar.position.set(0, y, hz);
    const bBar = new THREE.Mesh(new THREE.BoxGeometry(hx * 2 + t, 0.016, t), frameMat);
    bBar.position.set(0, y, -hz);
    const lBar = new THREE.Mesh(new THREE.BoxGeometry(t, 0.016, hz * 2 - t), frameMat);
    lBar.position.set(-hx, y, 0);
    const rBar = new THREE.Mesh(new THREE.BoxGeometry(t, 0.016, hz * 2 - t), frameMat);
    rBar.position.set(hx, y, 0);
    borderGroup.add(fBar, bBar, lBar, rBar);
    borderGroup.traverse((o) => {
      o.renderOrder = 43;
      o.raycast = () => {};
    });
    root.add(borderGroup);

    // 3. 挂轨磁吸指示条（贴轨态时在后沿亮起柔和翡翠金线）
    const snapBar = new THREE.Mesh(new THREE.BoxGeometry(hx * 2.15, 0.024, 0.075), snapBarMat);
    snapBar.position.set(0, y + 0.008, -hz - 0.03);
    snapBar.renderOrder = 44;
    snapBar.raycast = () => {};
    snapBar.visible = false;
    root.add(snapBar);

    // 4. 正面登梯方向箭头（指向 local +Z，rotateX(-PI/2) 令法线朝上 +Y）
    const chev = new THREE.Shape();
    chev.moveTo(0, -0.24);
    chev.lineTo(0.2, 0.03);
    chev.lineTo(0.1, 0.03);
    chev.lineTo(0, -0.1);
    chev.lineTo(-0.1, 0.03);
    chev.lineTo(-0.2, 0.03);
    chev.closePath();
    const chevGeo = new THREE.ShapeGeometry(chev);
    chevGeo.rotateX(-Math.PI / 2);
    const chevMesh = new THREE.Mesh(chevGeo, frameMat);
    chevMesh.position.set(0, 0.054, hz + 0.18);
    chevMesh.renderOrder = 44;
    chevMesh.raycast = () => {};
    root.add(chevMesh);

    // 5. 正前方 360° 旋转手柄球（拖动即自动脱离挂轨并任意旋转）
    const rotateHandleGroup = new THREE.Group();
    const handleZ = hz + 0.68;
    const stem = new THREE.Mesh(new THREE.BoxGeometry(0.044, 0.016, 0.48), frameMat);
    stem.position.set(0, 0.052, hz + 0.42);
    stem.renderOrder = 43;
    stem.raycast = () => {};
    rotateHandleGroup.add(stem);

    const ringMesh = new THREE.Mesh(new THREE.RingGeometry(0.14, 0.21, 24), ringMat);
    ringMesh.rotation.x = -Math.PI / 2;
    ringMesh.position.set(0, 0.062, handleZ);
    ringMesh.renderOrder = 45;
    ringMesh.raycast = () => {};
    rotateHandleGroup.add(ringMesh);

    const orbMesh = new THREE.Mesh(new THREE.OctahedronGeometry(0.135, 1), handleMat);
    orbMesh.position.set(0, 0.22, handleZ);
    orbMesh.renderOrder = 46;
    orbMesh.raycast = () => {};
    rotateHandleGroup.add(orbMesh);

    const rotateHitMesh = new THREE.Mesh(
      new THREE.SphereGeometry(0.4, 10, 8),
      new THREE.MeshBasicMaterial({ visible: false }),
    );
    rotateHitMesh.position.set(0, 0.18, handleZ);
    rotateHitMesh.userData.studioLadderHit = {
      type: 'handle',
      handle: 'rotate',
      ladderId: this.id,
    };
    rotateHandleGroup.add(rotateHitMesh);
    root.add(rotateHandleGroup);

    // 6. 梯身宽松点击拾取盒
    const hitH = Math.max(2.4, meta.height);
    const bodyHitMesh = new THREE.Mesh(
      new THREE.BoxGeometry(hx * 2.1, hitH, hz * 2.1),
      new THREE.MeshBasicMaterial({ visible: false }),
    );
    bodyHitMesh.position.set(0, hitH * 0.5, 0);
    bodyHitMesh.userData.studioLadderHit = {
      type: 'body',
      ladderId: this.id,
    };
    root.add(bodyHitMesh);

    setObjectLayerPass(root, 4);

    const setState = ({ active = false, selected = false, invalid = false, snapped = false } = {}) => {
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
      snapBar.visible = Boolean(selected && snapped && !invalid);
    };

    return { root, rotateHitMesh, bodyHitMesh, orbMesh, setState };
  }

  setPose(x, z, rotY = this.rotationY, attachedShelfId = this.attachedShelfId, railOffset = this.railOffset) {
    if (Number.isFinite(x)) this.x = Number(x.toFixed(4));
    if (Number.isFinite(z)) this.z = Number(z.toFixed(4));
    if (Number.isFinite(rotY)) this.rotationY = Number(normalizeBookshelfAngle(rotY).toFixed(5));
    this.attachedShelfId = attachedShelfId || null;
    this.railOffset = Number.isFinite(railOffset) ? Number(railOffset.toFixed(4)) : 0;
    this.group.position.set(this.x, 0, this.z);
    this.group.rotation.y = this.rotationY;
  }

  applyAppearance({ formId = this.formId, finishId = this.finishId } = {}) {
    const nextForm = LADDER_FORM_IDS.includes(formId) ? formId : this.formId;
    const nextFinish = BOOKSHELF_FINISH_IDS.includes(finishId) ? finishId : this.finishId;
    if (nextForm === this.formId && nextFinish === this.finishId) return false;
    this.formId = nextForm;
    this.finishId = nextFinish;
    this._rebuildMeshes();
    return true;
  }

  toSpec() {
    return {
      visible: !this.userHidden,
      formId: this.formId,
      finishId: this.finishId,
      attachedShelfId: this.attachedShelfId,
      railOffset: Number((this.railOffset || 0).toFixed(4)),
      x: Number(this.x.toFixed(4)),
      z: Number(this.z.toFixed(4)),
      rotY: Number(normalizeBookshelfAngle(this.rotationY).toFixed(5)),
    };
  }

  isEffectivelyVisible() {
    return !this.userHidden && !this._suppressedByShelves;
  }

  _syncGroupVisibility() {
    const shown = this.isEffectivelyVisible();
    this.group.visible = shown;
    if (!shown) {
      this.studioGizmo?.setState?.({ active: false, selected: false, invalid: false, snapped: false });
    } else if (this._studioState?.active) {
      this.studioGizmo?.setState?.(this._studioState);
    }
  }

  setStudioGizmoState({ active = false, selected = false, invalid = false, snapped = Boolean(this.attachedShelfId) } = {}) {
    const shown = this.isEffectivelyVisible();
    this._studioState = {
      active: Boolean(active) && shown,
      selected: Boolean(selected) && shown,
      invalid: Boolean(invalid),
      snapped: Boolean(snapped),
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

  setUserVisible(visible) {
    this.userHidden = !visible;
    this._syncGroupVisibility();
  }

  setSuppressedByShelfToggle(suppressed) {
    this._suppressedByShelves = Boolean(suppressed);
    this._syncGroupVisibility();
  }

  getCollisionFootprint() {
    if (!this.isEffectivelyVisible()) return null;
    const meta = LADDER_FORM_META[this.formId] || LADDER_FORM_META.rolling_rail;
    return {
      id: this.id,
      x: this.x,
      z: this.z,
      rotY: this.rotationY,
      hx: meta.width * 0.5 + LADDER_LIMITS.footprintPad,
      hz: meta.depth * 0.5 + LADDER_LIMITS.footprintPad,
    };
  }

  containsWorldPoint(wx, wz, pad = 0.12) {
    if (!this.isEffectivelyVisible()) return false;
    const meta = LADDER_FORM_META[this.formId] || LADDER_FORM_META.rolling_rail;
    const dx = wx - this.x;
    const dz = wz - this.z;
    const cos = Math.cos(this.rotationY);
    const sin = Math.sin(this.rotationY);
    const lx = dx * cos - dz * sin;
    const lz = dx * sin + dz * cos;
    return Math.abs(lx) <= meta.width * 0.5 + pad && Math.abs(lz) <= meta.depth * 0.5 + pad;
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
    if (this.studioGizmo?.root) {
      this._disposeChildrenOf(this.studioGizmo.root);
      this.studioGizmo = null;
    }
  }
}
