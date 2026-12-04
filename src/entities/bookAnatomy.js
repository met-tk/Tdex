import * as THREE from 'three';

export const BOOK_VARIANT_IDS = [
  'classic_ribbed',
  'grimoire_medallion',
  'archival_label',
  'quarter_bound',
  'slim_chapbook',
];

const BOOK_VARIANT_PROFILES = {
  classic_ribbed: {
    id: 'classic_ribbed',
    cornerRadiusFrac: 0.06,
    cornerMaxRadius: 0.055,
    boardThickScale: 1.0,
    spineArchScale: 1.0,
    ribFracs: [-0.32, -0.11, 0.11, 0.32],
    ribRadiusScale: 1.0,
    hasCornerGuards: false,
    hasSpineLabels: false,
    hasQuarterStep: false,
    hasMedallionRelief: false,
    pageInsetRatio: 0.955,
    pageHeightRatio: 0.94,
    scaleW: 1.0,
    scaleH: 1.0,
    scaleT: 1.0,
  },
  grimoire_medallion: {
    id: 'grimoire_medallion',
    cornerRadiusFrac: 0.02,
    cornerMaxRadius: 0.018,
    boardThickScale: 1.16,
    spineArchScale: 1.12,
    ribFracs: [-0.35, -0.175, 0, 0.175, 0.35],
    ribRadiusScale: 1.24,
    hasCornerGuards: true,
    hasSpineLabels: false,
    hasQuarterStep: false,
    hasMedallionRelief: true,
    pageInsetRatio: 0.946,
    pageHeightRatio: 0.932,
    scaleW: 1.07,
    scaleH: 1.08,
    scaleT: 1.2,
  },
  archival_label: {
    id: 'archival_label',
    cornerRadiusFrac: 0.036,
    cornerMaxRadius: 0.032,
    boardThickScale: 1.04,
    spineArchScale: 0.72,
    ribFracs: [-0.39, 0.39],
    ribRadiusScale: 0.88,
    hasCornerGuards: false,
    hasSpineLabels: true,
    hasQuarterStep: false,
    hasMedallionRelief: false,
    pageInsetRatio: 0.955,
    pageHeightRatio: 0.94,
    scaleW: 0.98,
    scaleH: 1.03,
    scaleT: 1.04,
  },
  quarter_bound: {
    id: 'quarter_bound',
    cornerRadiusFrac: 0.05,
    cornerMaxRadius: 0.044,
    boardThickScale: 0.96,
    spineArchScale: 0.86,
    ribFracs: [],
    ribRadiusScale: 0.8,
    hasCornerGuards: false,
    hasSpineLabels: false,
    hasQuarterStep: true,
    hasMedallionRelief: false,
    pageInsetRatio: 0.958,
    pageHeightRatio: 0.942,
    scaleW: 1.02,
    scaleH: 0.99,
    scaleT: 0.95,
  },
  slim_chapbook: {
    id: 'slim_chapbook',
    cornerRadiusFrac: 0.018,
    cornerMaxRadius: 0.015,
    boardThickScale: 0.74,
    spineArchScale: 0.62,
    ribFracs: [],
    ribRadiusScale: 0.7,
    hasCornerGuards: false,
    hasSpineLabels: false,
    hasQuarterStep: false,
    hasMedallionRelief: false,
    pageInsetRatio: 0.972,
    pageHeightRatio: 0.958,
    scaleW: 0.88,
    scaleH: 0.9,
    scaleT: 0.66,
  },
};

export function getBookVariantProfile(variantId) {
  return BOOK_VARIANT_PROFILES[variantId] || BOOK_VARIANT_PROFILES.classic_ribbed;
}

/**
 * 将闭合地面精装书局部坐标系映射为书架立放局部坐标系的正交基 (det = +1)：
 * Book +X (前口) -> Shelf -Z (书脊 -X 朝向 +Z 书架外侧)
 * Book +Y (封皮厚度轴) -> Shelf +X
 * Book +Z (地脚) -> Shelf -Y (天头 -Z 朝向 +Y 上方)
 */
export const UPRIGHT_BASIS_QUAT = new THREE.Quaternion().setFromRotationMatrix(
  new THREE.Matrix4().makeBasis(
    new THREE.Vector3(0, 0, -1),
    new THREE.Vector3(1, 0, 0),
    new THREE.Vector3(0, -1, 0),
  ),
);

/**
 * 轻量合并多个 BufferGeometry（统一提取非索引 position / normal / uv 三通道）
 */
function mergeBufferGeometriesSimple(geos) {
  const cleanGeos = [];
  let totalVerts = 0;

  for (let i = 0; i < geos.length; i++) {
    const src = geos[i];
    if (!src) continue;
    const g = src.index ? src.toNonIndexed() : src.clone();
    if (!g.attributes.normal) g.computeVertexNormals();
    const pos = g.attributes.position;
    if (!pos || pos.count === 0) {
      g.dispose();
      continue;
    }
    totalVerts += pos.count;
    cleanGeos.push(g);
  }

  const out = new THREE.BufferGeometry();
  if (totalVerts === 0) return out;

  const positions = new Float32Array(totalVerts * 3);
  const normals = new Float32Array(totalVerts * 3);
  const uvs = new Float32Array(totalVerts * 2);

  let vOffset = 0;
  for (let i = 0; i < cleanGeos.length; i++) {
    const g = cleanGeos[i];
    const pos = g.attributes.position;
    const norm = g.attributes.normal;
    const uv = g.attributes.uv;
    const count = pos.count;

    positions.set(pos.array.subarray(0, count * 3), vOffset * 3);
    if (norm) {
      normals.set(norm.array.subarray(0, count * 3), vOffset * 3);
    }
    if (uv) {
      uvs.set(uv.array.subarray(0, count * 2), vOffset * 2);
    }
    vOffset += count;
    g.dispose();
  }

  out.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  out.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
  out.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  out.computeBoundingBox();
  out.computeBoundingSphere();
  return out;
}

function remapUvToBox(geo, uMin, uMax, vMin, vMax, axisSource = 'xy') {
  const pos = geo.attributes.position;
  const uv = geo.attributes.uv;
  if (!pos || !uv) return geo;
  geo.computeBoundingBox();
  const bb = geo.boundingBox;
  const spanX = Math.max(0.0001, bb.max.x - bb.min.x);
  const spanY = Math.max(0.0001, bb.max.y - bb.min.y);
  const spanZ = Math.max(0.0001, bb.max.z - bb.min.z);

  for (let i = 0; i < pos.count; i++) {
    let tx = 0.5;
    let ty = 0.5;
    if (axisSource === 'spineZ') {
      tx = THREE.MathUtils.clamp((pos.getY(i) - bb.min.y) / spanY, 0, 1);
      ty = THREE.MathUtils.clamp(1 - (pos.getZ(i) - bb.min.z) / spanZ, 0, 1);
    } else {
      tx = THREE.MathUtils.clamp((pos.getX(i) - bb.min.x) / spanX, 0, 1);
      ty = THREE.MathUtils.clamp((pos.getZ(i) - bb.min.z) / spanZ, 0, 1);
    }
    uv.setXY(i, THREE.MathUtils.lerp(uMin, uMax, tx), THREE.MathUtils.lerp(vMin, vMax, ty));
  }
  uv.needsUpdate = true;
  return geo;
}

/**
 * 圆角/方角手绘质感硬壳书板（左缘钉在 x = 0，底面落在 y = 0）
 */
function createBeveledBookBoardGeometry(width, height, boardThick, options = {}) {
  const cornerRadiusFrac = options.cornerRadiusFrac ?? 0.06;
  const cornerMaxRadius = options.cornerMaxRadius ?? 0.055;
  const r = Math.min(cornerMaxRadius, width * cornerRadiusFrac);
  const rSpine = 0.012;
  const hh = height * 0.5;
  const shape = new THREE.Shape();

  shape.moveTo(rSpine, -hh);
  shape.lineTo(width - r, -hh);
  shape.quadraticCurveTo(width, -hh, width, -hh + r);
  shape.lineTo(width, hh - r);
  shape.quadraticCurveTo(width, hh, width - r, hh);
  shape.lineTo(rSpine, hh);
  shape.quadraticCurveTo(0, hh, 0, hh - rSpine);
  shape.lineTo(0, -hh + rSpine);
  shape.quadraticCurveTo(0, -hh, rSpine, -hh);

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: boardThick * 0.78,
    bevelEnabled: true,
    bevelThickness: boardThick * 0.11,
    bevelSize: 0.008,
    bevelSegments: 2,
    curveSegments: 5,
  });
  geo.rotateX(Math.PI / 2);
  geo.computeBoundingBox();
  if (geo.boundingBox) {
    geo.translate(0, -geo.boundingBox.min.y, 0);
  }
  geo.computeVertexNormals();

  const pos = geo.attributes.position;
  const norm = geo.attributes.normal;
  const uv = geo.attributes.uv;
  for (let i = 0; i < pos.count; i++) {
    const px = pos.getX(i);
    const py = pos.getY(i);
    const pz = pos.getZ(i);
    if (Math.abs(norm.getY(i)) > 0.45) {
      uv.setXY(i, THREE.MathUtils.clamp(px / width, 0.048, 1), THREE.MathUtils.clamp(1 - (pz / height + 0.5), 0, 1));
    } else {
      uv.setXY(i, 0.05, THREE.MathUtils.clamp(py / Math.max(0.001, boardThick), 0, 1));
    }
  }
  uv.needsUpdate = true;
  return geo;
}

/**
 * 具真实皮壳厚度的 C 形弧脊壳（位于 spinePivot 局部坐标系，严格向 -X 外凸包裹书背）
 */
function createCurvedSpineShellGeometry(thickness, height, boardThick, options = {}) {
  const spineArchScale = options.spineArchScale ?? 1.0;
  const rOut = thickness * 0.5 + 0.002;
  const wallT = Math.max(0.014, boardThick * 0.92);
  const rIn = Math.max(rOut * 0.36, rOut - wallT);
  const xLip = 0.014;

  const shape = new THREE.Shape();
  shape.moveTo(xLip, rOut);
  shape.lineTo(0, rOut);
  shape.absarc(0, 0, rOut, Math.PI * 0.5, Math.PI * 1.5, false);
  shape.lineTo(xLip, -rOut);
  shape.lineTo(xLip, -rIn);
  shape.lineTo(0, -rIn);
  shape.absarc(0, 0, rIn, Math.PI * 1.5, Math.PI * 0.5, true);
  shape.lineTo(xLip, rIn);
  shape.closePath();

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: Math.max(0.1, height),
    bevelEnabled: true,
    bevelThickness: 0.0035,
    bevelSize: 0.002,
    bevelSegments: 2,
    curveSegments: 18,
  });
  geo.computeBoundingBox();
  if (geo.boundingBox) {
    const midZ = (geo.boundingBox.min.z + geo.boundingBox.max.z) * 0.5;
    geo.translate(0, 0, -midZ);
  }

  const pos = geo.attributes.position;
  const uv = geo.attributes.uv;
  for (let i = 0; i < pos.count; i++) {
    let px = pos.getX(i);
    if (px < 0 && spineArchScale !== 1) {
      px *= spineArchScale;
      pos.setX(i, px);
    }
    const py = pos.getY(i);
    const pz = pos.getZ(i);
    // -X 为书脊正中心 (ang = 0)，上下边缘过渡到法国压槽暗带 (u ≈ 0.05)
    const ang = Math.atan2(py, Math.max(0.0001, -px / Math.max(0.25, spineArchScale)));
    const arcT = THREE.MathUtils.clamp(Math.abs(ang) / (Math.PI * 0.5), 0, 1);
    const u = THREE.MathUtils.lerp(0.24, 0.05, arcT);
    const v = THREE.MathUtils.clamp(1 - (pz / height + 0.5), 0, 1);
    uv.setXY(i, u, v);
  }
  uv.needsUpdate = true;
  geo.computeVertexNormals();
  return geo;
}

/**
 * 环抱 -X 弧形书脊的皮质脊楞（支持按装帧变体定制条数或隐藏）
 */
function createSpineRibsGeometry(thickness, height, options = {}) {
  const ribFracs = options.ribFracs ?? [-0.32, -0.11, 0.11, 0.32];
  if (!ribFracs || ribFracs.length === 0) return null;

  const spineArchScale = options.spineArchScale ?? 1.0;
  const ribRadiusScale = options.ribRadiusScale ?? 1.0;
  const rRib = thickness * 0.5 + 0.0025;
  const tubeR = Math.max(0.0068, thickness * 0.036 * ribRadiusScale);
  const arc = Math.PI * 0.86;
  const parts = [];

  for (let i = 0; i < ribFracs.length; i++) {
    const rib = new THREE.TorusGeometry(rRib, tubeR, 8, 18, arc);
    rib.rotateZ(Math.PI - arc * 0.5);
    rib.translate(0, 0, height * ribFracs[i]);
    const pos = rib.attributes.position;
    const uv = rib.attributes.uv;
    for (let vIdx = 0; vIdx < pos.count; vIdx++) {
      const px = pos.getX(vIdx);
      if (px < 0 && spineArchScale !== 1) {
        pos.setX(vIdx, px * spineArchScale);
      }
      const pz = pos.getZ(vIdx);
      uv.setXY(vIdx, 0.16, THREE.MathUtils.clamp(1 - (pz / height + 0.5), 0, 1));
    }
    uv.needsUpdate = true;
    rib.computeVertexNormals();
    parts.push(rib);
  }

  return mergeBufferGeometriesSimple(parts);
}

/**
 * 档案馆藏书变体：包裹在书脊外侧的浮雕羊皮藏书签牌（采样 Patch 1 UV 区域）
 */
function createArchivalSpineLabelsGeometry(thickness, height, spineArchScale) {
  const rOut = thickness * 0.5 + 0.0062;
  const rIn = thickness * 0.5 + 0.0005;
  const angHalf = Math.PI * 0.35;
  const plaques = [
    { zCenter: -height * 0.215, depth: height * 0.175 },
    { zCenter: height * 0.235, depth: height * 0.095 },
  ];
  const parts = [];

  for (let i = 0; i < plaques.length; i++) {
    const { zCenter, depth } = plaques[i];
    const shape = new THREE.Shape();
    shape.absarc(0, 0, rOut, Math.PI - angHalf, Math.PI + angHalf, false);
    shape.absarc(0, 0, rIn, Math.PI + angHalf, Math.PI - angHalf, true);
    shape.closePath();

    const geo = new THREE.ExtrudeGeometry(shape, {
      depth,
      bevelEnabled: false,
      curveSegments: 12,
    });
    geo.translate(0, 0, zCenter - depth * 0.5);

    const pos = geo.attributes.position;
    for (let vIdx = 0; vIdx < pos.count; vIdx++) {
      const px = pos.getX(vIdx);
      if (px < 0) {
        pos.setX(vIdx, px * spineArchScale);
      }
    }
    geo.computeVertexNormals();
    remapUvToBox(geo, 0.007, 0.032, 0.62, 0.92, 'spineZ');
    parts.push(geo);
  }

  return mergeBufferGeometriesSimple(parts);
}

/**
 * 法阵重装典籍变体：前口青铜包角与封面浮雕星环（采样 Patch 2 金属 UV 区域）
 */
function createGrimoireBoardAccentsGeometry(width, height, boardThick, side) {
  const parts = [];
  const hh = height * 0.5;
  const cornerLen = Math.min(width, height) * 0.145;
  const plateT = Math.max(0.0038, boardThick * 0.18);
  const yBase = side === 'front' ? boardThick - plateT * 0.15 : -plateT * 0.85;

  for (const sgnZ of [-1, 1]) {
    const cornerShape = new THREE.Shape();
    cornerShape.moveTo(width - cornerLen, sgnZ * hh);
    cornerShape.lineTo(width, sgnZ * hh);
    cornerShape.lineTo(width, sgnZ * (hh - cornerLen));
    cornerShape.closePath();

    const cornerGeo = new THREE.ExtrudeGeometry(cornerShape, {
      depth: plateT,
      bevelEnabled: false,
      curveSegments: 1,
    });
    cornerGeo.rotateX(Math.PI / 2);
    cornerGeo.translate(0, yBase + plateT, 0);
    remapUvToBox(cornerGeo, 0.007, 0.032, 0.08, 0.38);
    parts.push(cornerGeo);
  }

  if (side === 'front') {
    const ringOuterR = Math.min(width, height) * 0.175;
    const ringGeo = new THREE.TorusGeometry(ringOuterR, Math.max(0.0042, plateT * 0.9), 6, 28);
    ringGeo.rotateX(Math.PI / 2);
    ringGeo.translate(width * 0.56, boardThick + 0.001, 0);
    remapUvToBox(ringGeo, 0.007, 0.032, 0.08, 0.38);
    parts.push(ringGeo);

    const bossGeo = new THREE.CylinderGeometry(ringOuterR * 0.28, ringOuterR * 0.34, plateT * 1.1, 14);
    bossGeo.translate(width * 0.56, boardThick + plateT * 0.4, 0);
    remapUvToBox(bossGeo, 0.007, 0.032, 0.08, 0.38);
    parts.push(bossGeo);
  }

  return mergeBufferGeometriesSimple(parts);
}

/**
 * 四分之三布面羊皮变体：皮质与亚麻接缝处凸起压线带
 */
function createQuarterBoundShoulderGeometry(width, height, boardThick, side) {
  const stripT = Math.max(0.0032, boardThick * 0.15);
  const strip = new THREE.BoxGeometry(0.012, stripT, height * 0.99);
  const yCenter = side === 'front' ? boardThick + stripT * 0.35 : -stripT * 0.35;
  strip.translate(width * 0.3125, yCenter, 0);
  remapUvToBox(strip, 0.14, 0.2, 0.3, 0.7);
  return strip;
}

/**
 * 延伸至弧形书脊内侧的半圆实心纸页芯（消除侧面看书脊内侧时的中空穿帮）
 */
function createSpinePageCoreGeometry(thickness, height, boardThick, options = {}) {
  const spineArchScale = options.spineArchScale ?? 1.0;
  const pageHeightRatio = options.pageHeightRatio ?? 0.94;
  const rCore = Math.max(0.014, thickness * 0.5 - boardThick * 1.04);
  const coreShape = new THREE.Shape();
  coreShape.moveTo(0.016, rCore);
  coreShape.lineTo(0, rCore);
  coreShape.absarc(0, 0, rCore, Math.PI * 0.5, Math.PI * 1.5, false);
  coreShape.lineTo(0.016, -rCore);
  coreShape.closePath();

  const geo = new THREE.ExtrudeGeometry(coreShape, {
    depth: Math.max(0.08, height * pageHeightRatio),
    bevelEnabled: false,
    curveSegments: 14,
  });
  geo.computeBoundingBox();
  if (geo.boundingBox) {
    const midZ = (geo.boundingBox.min.z + geo.boundingBox.max.z) * 0.5;
    geo.translate(0, 0, -midZ);
  }

  const pos = geo.attributes.position;
  const uv = geo.attributes.uv;
  for (let i = 0; i < pos.count; i++) {
    let px = pos.getX(i);
    if (px < 0 && spineArchScale !== 1) {
      px *= spineArchScale;
      pos.setX(i, px);
    }
    const py = pos.getY(i);
    uv.setXY(
      i,
      THREE.MathUtils.clamp((px + rCore) / (rCore + 0.02), 0, 1),
      THREE.MathUtils.clamp(py / (rCore * 2) + 0.5, 0, 1),
    );
  }
  uv.needsUpdate = true;
  geo.computeVertexNormals();
  return geo;
}

/**
 * 天头与地脚古典精装织物堵头布（Headband）
 */
function createHeadbandsGeometry(thickness, height, boardThick, options = {}) {
  const spineArchScale = options.spineArchScale ?? 1.0;
  const pageHeightRatio = options.pageHeightRatio ?? 0.94;
  const rHb = Math.max(0.014, thickness * 0.5 - boardThick * 0.96);
  const arc = Math.PI * 0.82;
  const zOffset = height * (pageHeightRatio * 0.498);
  const parts = [];

  for (const sgn of [-1, 1]) {
    const hb = new THREE.TorusGeometry(rHb, 0.0064, 6, 14, arc);
    hb.rotateZ(Math.PI - arc * 0.5);
    hb.translate(0, 0, sgn * zOffset);
    const pos = hb.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const px = pos.getX(i);
      if (px < 0 && spineArchScale !== 1) {
        pos.setX(i, px * spineArchScale);
      }
    }
    hb.computeVertexNormals();
    parts.push(hb);
  }

  return mergeBufferGeometriesSimple(parts);
}

/**
 * 构建单个装帧变体的完整可拆分解剖部件（用于 InteractiveBook 与 书架馆藏书共享同构骨架）
 */
export function createBookVariantParts({
  width,
  height,
  thickness,
  boardThick,
  variantId = 'classic_ribbed',
}) {
  const profile = getBookVariantProfile(variantId);

  const backParts = [createBeveledBookBoardGeometry(width, height, boardThick, profile)];
  const frontParts = [createBeveledBookBoardGeometry(width, height, boardThick, profile)];

  if (profile.hasCornerGuards) {
    backParts.push(createGrimoireBoardAccentsGeometry(width, height, boardThick, 'back'));
    frontParts.push(createGrimoireBoardAccentsGeometry(width, height, boardThick, 'front'));
  }
  if (profile.hasQuarterStep) {
    backParts.push(createQuarterBoundShoulderGeometry(width, height, boardThick, 'back'));
    frontParts.push(createQuarterBoundShoulderGeometry(width, height, boardThick, 'front'));
  }

  const backBoardGeo = backParts.length > 1 ? mergeBufferGeometriesSimple(backParts) : backParts[0];
  const frontBoardGeo = frontParts.length > 1 ? mergeBufferGeometriesSimple(frontParts) : frontParts[0];

  const spineParts = [createCurvedSpineShellGeometry(thickness, height, boardThick, profile)];
  const spineRibsGeo = createSpineRibsGeometry(thickness, height, profile);
  if (spineRibsGeo) spineParts.push(spineRibsGeo);
  if (profile.hasSpineLabels) {
    spineParts.push(createArchivalSpineLabelsGeometry(thickness, height, profile.spineArchScale));
  }
  const spineShellGeo = spineParts.length > 1 ? mergeBufferGeometriesSimple(spineParts) : spineParts[0];

  const mainPageWidth = width * profile.pageInsetRatio;
  const spinePageCoreGeo = createSpinePageCoreGeometry(thickness, height, boardThick, profile);
  const headbandGeo = createHeadbandsGeometry(thickness, height, boardThick, profile);

  return {
    profile,
    backBoardGeo,
    frontBoardGeo,
    spineShellGeo,
    spinePageCoreGeo,
    headbandGeo,
    mainPageWidth,
    pageHeight: height * profile.pageHeightRatio,
  };
}

/**
 * 为书架馆藏书构建与闭合态 InteractiveBook 顶点级同构的共享几何体组（直接预旋转至书架立放空间）
 */
function buildCanonicalShelfBookGeometries(
  baseW = 0.92,
  baseH = 1.18,
  baseT = 0.24,
  variantId = 'classic_ribbed',
) {
  const profile = getBookVariantProfile(variantId);
  const boardThick = baseT * 0.13 * profile.boardThickScale;
  const pageThick = Math.max(0.036, baseT - boardThick * 2);
  const halfW = baseW * 0.5;
  const halfT = baseT * 0.5;

  const parts = createBookVariantParts({
    width: baseW,
    height: baseH,
    thickness: baseT,
    boardThick,
    variantId,
  });

  parts.backBoardGeo.translate(-halfW, -halfT, 0);
  parts.frontBoardGeo.translate(-halfW, halfT - boardThick, 0);
  parts.spineShellGeo.translate(-halfW, 0, 0);

  const coverShellGeo = mergeBufferGeometriesSimple([
    parts.backBoardGeo,
    parts.frontBoardGeo,
    parts.spineShellGeo,
  ]);
  coverShellGeo.applyQuaternion(UPRIGHT_BASIS_QUAT);
  coverShellGeo.computeBoundingBox();
  coverShellGeo.computeBoundingSphere();

  const mainPages = new THREE.BoxGeometry(parts.mainPageWidth, pageThick, parts.pageHeight);
  mainPages.translate(-halfW + parts.mainPageWidth * 0.5, 0, 0);

  parts.spinePageCoreGeo.translate(-halfW, 0, 0);

  const pageBlockGeo = mergeBufferGeometriesSimple([mainPages, parts.spinePageCoreGeo]);
  pageBlockGeo.applyQuaternion(UPRIGHT_BASIS_QUAT);
  pageBlockGeo.computeBoundingBox();
  pageBlockGeo.computeBoundingSphere();

  parts.headbandGeo.translate(-halfW, 0, 0);
  parts.headbandGeo.applyQuaternion(UPRIGHT_BASIS_QUAT);
  parts.headbandGeo.computeBoundingBox();
  parts.headbandGeo.computeBoundingSphere();

  return {
    coverShellGeo,
    pageBlockGeo,
    headbandGeo: parts.headbandGeo,
    baseW,
    baseH,
    baseT,
    variantId: profile.id,
  };
}

/**
 * 批量预生成 5 种书架精装变体几何体映射表
 */
export function buildShelfBookVariantGeometriesMap(baseW = 0.92, baseH = 1.18, baseT = 0.24) {
  const out = {};
  for (let i = 0; i < BOOK_VARIANT_IDS.length; i++) {
    const id = BOOK_VARIANT_IDS[i];
    out[id] = buildCanonicalShelfBookGeometries(baseW, baseH, baseT, id);
  }
  return out;
}
