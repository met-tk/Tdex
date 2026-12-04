/**
 * Shared contract for Custom Bookshelf Studio:
 * - 4 European Classical / GOSICK Saint Marguerite Gothic-Renaissance architectural models
 * - 5 classical wood & gilded hardware finishes
 * - Modular bays (1/2/3), tiers (2/3/4), brass ladder rail toggle, book density & arrangement
 * - 4 curated spatial layout presets (including exact default twin-wings compatibility)
 * - Exact 2D OBB SAT collision solver (shelf-shelf, shelf-OC/cushion, shelf-custom-planters)
 */

export const BOOKSHELF_STYLE_IDS = Object.freeze([
  'imperial',
  'gothic_spire',
  'baroque_arch',
  'conservatory_low',
]);

export const BOOKSHELF_STYLE_META = Object.freeze({
  imperial: {
    id: 'imperial',
    label: '圣殿平顶',
    description: '凹槽壁柱、皇冠檐口与铜铭牌',
    defaultFinish: 'walnut',
    defaultHasRail: true,
    crownExtraHeight: 0.33,
  },
  gothic_spire: {
    id: 'gothic_spire',
    label: '尖拱塔架',
    description: '尖券花格窗棂、束柱与尖塔顶',
    defaultFinish: 'ebony',
    defaultHasRail: true,
    crownExtraHeight: 0.96,
  },
  baroque_arch: {
    id: 'baroque_arch',
    label: '圆拱书架',
    description: '半圆拱券、断山花穹顶与盾徽',
    defaultFinish: 'rosewood',
    defaultHasRail: true,
    crownExtraHeight: 0.72,
  },
  conservatory_low: {
    id: 'conservatory_low',
    label: '花窗矮柜',
    description: '花窗侧格、镂空顶栏与铜拱托',
    defaultFinish: 'oak',
    defaultHasRail: false,
    crownExtraHeight: 0.44,
  },
});

export const BOOKSHELF_FINISH_IDS = Object.freeze([
  'walnut',
  'oak',
  'ebony',
  'ivory',
  'rosewood',
]);

export const BOOKSHELF_FINISH_PALETTES = Object.freeze({
  walnut: {
    id: 'walnut',
    label: '胡桃木',
    swatch: '#6b4a33',
    swatchRing: '#c49d5a',
    wood: '#eadac6',
    trim: '#f7e9d7',
    darkInlay: '#2c1e16',
    backPanel: '#463327',
    brass: '#b48d4e',
    bronze: '#795f3a',
    accent: '#cca25e',
    woodRoughness: 0.7,
    trimRoughness: 0.62,
  },
  oak: {
    id: 'oak',
    label: '橡木',
    swatch: '#a57c4f',
    swatchRing: '#e2bf79',
    wood: '#f4e0be',
    trim: '#fff0d6',
    darkInlay: '#523822',
    backPanel: '#6f5135',
    brass: '#c9a059',
    bronze: '#8f6f3e',
    accent: '#dfb86e',
    woodRoughness: 0.66,
    trimRoughness: 0.58,
  },
  ebony: {
    id: 'ebony',
    label: '黑檀木',
    swatch: '#2d2524',
    swatchRing: '#d5ae63',
    wood: '#5c504b',
    trim: '#73655e',
    darkInlay: '#171212',
    backPanel: '#241d1c',
    brass: '#cba258',
    bronze: '#8c6d3c',
    accent: '#e2bd70',
    woodRoughness: 0.62,
    trimRoughness: 0.52,
  },
  ivory: {
    id: 'ivory',
    label: '象牙白',
    swatch: '#dfd5c3',
    swatchRing: '#d7b26b',
    wood: '#f3ece0',
    trim: '#fffaf0',
    darkInlay: '#7a6955',
    backPanel: '#8f7d68',
    brass: '#d4b068',
    bronze: '#a6874c',
    accent: '#e8c780',
    woodRoughness: 0.54,
    trimRoughness: 0.46,
  },
  rosewood: {
    id: 'rosewood',
    label: '玫瑰木',
    swatch: '#6b322f',
    swatchRing: '#cfa663',
    wood: '#d9a89d',
    trim: '#ecc2b6',
    darkInlay: '#2c1312',
    backPanel: '#42201e',
    brass: '#c29955',
    bronze: '#84623a',
    accent: '#dbb36d',
    woodRoughness: 0.64,
    trimRoughness: 0.55,
  },
});

export const BOOKSHELF_BOOK_DENSITIES = Object.freeze(['empty', 'sparse', 'classic', 'full']);
export const BOOKSHELF_BOOK_ARRANGEMENTS = Object.freeze(['mixed', 'neat']);

export const BOOKSHELF_LIMITS = Object.freeze({
  minCount: 0,
  maxCount: 64,
  minBays: 1,
  maxBays: 3,
  minTiers: 2,
  maxTiers: 4,
  defaultDepth: 1.32,
  maxAbsX: 10000,
  maxAbsZ: 10000,
  footprintPad: 0.16,
  siblingClearance: 0.24,
  customPlanterClearance: 0.205,
  ocClearance: 0.1,
});

const TIER_Y_PRESETS = Object.freeze({
  2: [0.48, 2.16, 3.84],
  3: [0.48, 2.16, 3.84, 5.52],
  4: [0.48, 2.16, 3.84, 5.52, 7.12],
});

const BAY_WIDTH_MAP = Object.freeze({
  1: 2.82,
  2: 5.36,
  3: 7.84,
});

function clampNum(val, fallback, min, max) {
  if (val === null || val === undefined || val === '') return Math.min(max, Math.max(min, fallback));
  const n = Number(val);
  if (!Number.isFinite(n)) return Math.min(max, Math.max(min, fallback));
  return Math.min(max, Math.max(min, n));
}

function clampInt(val, fallback, min, max) {
  return Math.round(clampNum(val, fallback, min, max));
}

export function normalizeBookshelfAngle(rad) {
  let a = Number.isFinite(Number(rad)) ? Number(rad) : 0;
  const twoPi = Math.PI * 2;
  a = ((a + Math.PI) % twoPi + twoPi) % twoPi - Math.PI;
  return a;
}

/**
 * 根据开间数、层数与款式计算精确的 3D 尺寸、搁板 Y 坐标与各开间净宽区间。
 * bays=2, tiers=4, styleId='imperial' 与历史 ClassicalBookshelf 默认几何完全 1:1 恒等。
 */
export function computeBookshelfDimensions({
  bays = 2,
  tiers = 4,
  styleId = 'imperial',
  depth = BOOKSHELF_LIMITS.defaultDepth,
} = {}) {
  const safeBays = clampInt(bays, 2, BOOKSHELF_LIMITS.minBays, BOOKSHELF_LIMITS.maxBays);
  const safeTiers = clampInt(tiers, 4, BOOKSHELF_LIMITS.minTiers, BOOKSHELF_LIMITS.maxTiers);
  const meta = BOOKSHELF_STYLE_META[styleId] || BOOKSHELF_STYLE_META.imperial;
  const width = BAY_WIDTH_MAP[safeBays] || 5.36;
  const shelfYs = [...(TIER_Y_PRESETS[safeTiers] || TIER_Y_PRESETS[4])];
  const bodyTop = shelfYs[shelfYs.length - 1];
  const corniceHeight = bodyTop + 0.33;
  const totalHeight = Number((bodyTop + meta.crownExtraHeight).toFixed(3));

  const sideThick = 0.17;
  const dividerThick = 0.15;
  const innerMinX = -width * 0.5 + sideThick;
  const innerMaxX = width * 0.5 - sideThick;
  const totalInnerW = innerMaxX - innerMinX;
  const dividerCount = Math.max(0, safeBays - 1);
  const baySpanW = (totalInnerW - dividerCount * dividerThick) / safeBays;

  const compartmentSpans = [];
  const dividerXs = [];
  let cursor = innerMinX;
  for (let b = 0; b < safeBays; b++) {
    const xMin = cursor + 0.02;
    const xMax = cursor + baySpanW - 0.02;
    compartmentSpans.push({ xMin, xMax, midX: (xMin + xMax) * 0.5, width: xMax - xMin });
    cursor += baySpanW;
    if (b < safeBays - 1) {
      dividerXs.push(cursor + dividerThick * 0.5);
      cursor += dividerThick;
    }
  }

  return {
    bays: safeBays,
    tiers: safeTiers,
    width,
    depth,
    height: corniceHeight,
    totalHeight,
    sideThick,
    dividerThick,
    shelfYs,
    compartmentSpans,
    dividerXs,
  };
}

const DEFAULT_BOOKSHELVES = Object.freeze([
  Object.freeze({
    id: 'shelf-nw',
    titlePrefix: '西翼书架',
    seed: 1908,
    x: -3.35,
    z: -3.84,
    rotY: 0.14,
    styleId: 'imperial',
    finishId: 'walnut',
    bays: 2,
    tiers: 4,
    hasRail: true,
    bookDensity: 'classic',
    bookArrangement: 'mixed',
  }),
  Object.freeze({
    id: 'shelf-ne',
    titlePrefix: '东翼书架',
    seed: 2029,
    x: 3.35,
    z: -3.84,
    rotY: -0.14,
    styleId: 'imperial',
    finishId: 'walnut',
    bays: 2,
    tiers: 4,
    hasRail: true,
    bookDensity: 'classic',
    bookArrangement: 'mixed',
  }),
]);

export const BOOKSHELF_LAYOUT_PRESET_IDS = Object.freeze([
  'twin_wings',
  'gothic_sanctuary',
  'baroque_salon',
  'conservatory_atelier',
]);

export const BOOKSHELF_LAYOUT_PRESETS = Object.freeze({
  twin_wings: {
    id: 'twin_wings',
    label: '双翼对称',
    shelves: DEFAULT_BOOKSHELVES.map((s) => ({ ...s })),
  },
  gothic_sanctuary: {
    id: 'gothic_sanctuary',
    label: '半环三架',
    shelves: [
      {
        id: 'shelf-nw',
        titlePrefix: '圣殿中轴塔架',
        seed: 1908,
        x: 0.0,
        z: -4.92,
        rotY: 0.0,
        styleId: 'gothic_spire',
        finishId: 'ebony',
        bays: 2,
        tiers: 4,
        hasRail: true,
        bookDensity: 'full',
        bookArrangement: 'mixed',
      },
      {
        id: 'shelf-ne',
        titlePrefix: '东翼尖拱塔架',
        seed: 2029,
        x: 6.08,
        z: -2.28,
        rotY: -0.74,
        styleId: 'gothic_spire',
        finishId: 'ebony',
        bays: 2,
        tiers: 4,
        hasRail: true,
        bookDensity: 'classic',
        bookArrangement: 'mixed',
      },
      {
        id: 'shelf-sw',
        titlePrefix: '西翼尖拱塔架',
        seed: 2147,
        x: -6.08,
        z: -2.28,
        rotY: 0.74,
        styleId: 'gothic_spire',
        finishId: 'ebony',
        bays: 2,
        tiers: 4,
        hasRail: true,
        bookDensity: 'classic',
        bookArrangement: 'mixed',
      },
    ],
  },
  baroque_salon: {
    id: 'baroque_salon',
    label: '四架围合',
    shelves: [
      {
        id: 'shelf-nw',
        titlePrefix: '北西拱券阁',
        seed: 1908,
        x: -3.38,
        z: -4.18,
        rotY: 0.08,
        styleId: 'baroque_arch',
        finishId: 'rosewood',
        bays: 2,
        tiers: 4,
        hasRail: true,
        bookDensity: 'classic',
        bookArrangement: 'mixed',
      },
      {
        id: 'shelf-ne',
        titlePrefix: '北东拱券阁',
        seed: 2029,
        x: 3.38,
        z: -4.18,
        rotY: -0.08,
        styleId: 'baroque_arch',
        finishId: 'rosewood',
        bays: 2,
        tiers: 4,
        hasRail: true,
        bookDensity: 'classic',
        bookArrangement: 'mixed',
      },
      {
        id: 'shelf-w',
        titlePrefix: '西廊象牙书阁',
        seed: 3107,
        x: -6.92,
        z: 0.42,
        rotY: Math.PI * 0.5 - 0.06,
        styleId: 'baroque_arch',
        finishId: 'ivory',
        bays: 2,
        tiers: 3,
        hasRail: true,
        bookDensity: 'classic',
        bookArrangement: 'neat',
      },
      {
        id: 'shelf-e',
        titlePrefix: '东廊象牙书阁',
        seed: 3251,
        x: 6.92,
        z: 0.42,
        rotY: -Math.PI * 0.5 + 0.06,
        styleId: 'baroque_arch',
        finishId: 'ivory',
        bays: 2,
        tiers: 3,
        hasRail: true,
        bookDensity: 'classic',
        bookArrangement: 'neat',
      },
    ],
  },
  conservatory_atelier: {
    id: 'conservatory_atelier',
    label: '矮柜组合',
    shelves: [
      {
        id: 'shelf-nw',
        titlePrefix: '西窗花格矮柜',
        seed: 1908,
        x: -3.45,
        z: -3.96,
        rotY: 0.16,
        styleId: 'conservatory_low',
        finishId: 'oak',
        bays: 2,
        tiers: 2,
        hasRail: false,
        bookDensity: 'classic',
        bookArrangement: 'mixed',
      },
      {
        id: 'shelf-ne',
        titlePrefix: '东窗花格矮柜',
        seed: 2029,
        x: 3.45,
        z: -3.96,
        rotY: -0.16,
        styleId: 'conservatory_low',
        finishId: 'oak',
        bays: 2,
        tiers: 2,
        hasRail: false,
        bookDensity: 'classic',
        bookArrangement: 'mixed',
      },
      {
        id: 'shelf-w',
        titlePrefix: '西侧花窗立柜',
        seed: 4111,
        x: -6.55,
        z: 0.55,
        rotY: Math.PI * 0.5 - 0.12,
        styleId: 'conservatory_low',
        finishId: 'ivory',
        bays: 1,
        tiers: 3,
        hasRail: false,
        bookDensity: 'sparse',
        bookArrangement: 'mixed',
      },
    ],
  },
});

export function sanitizeShelfBookManifest(list) {
  if (!Array.isArray(list)) return null;
  const out = [];
  const seen = new Set();
  const validPostures = new Set(['upright', 'leanLeft', 'leanRight', 'flat']);
  for (let i = 0; i < list.length && out.length < 512; i++) {
    const raw = list[i];
    if (!raw || typeof raw !== 'object') continue;
    const id = typeof raw.id === 'string' && raw.id.trim() ? raw.id.trim().slice(0, 96) : '';
    if (!id || seen.has(id)) continue;
    seen.add(id);
    const width = Number(clampNum(raw.width ?? raw.dimD, 0.88, 0.52, 1.35).toFixed(4));
    const height = Number(clampNum(raw.height ?? raw.dimH, 1.06, 0.68, 1.55).toFixed(4));
    const thickness = Number(clampNum(raw.thickness ?? raw.dimW, 0.22, 0.11, 0.42).toFixed(4));
    const posture = validPostures.has(raw.posture) ? raw.posture : 'upright';
    const flatMode = raw.flatMode === 'topRow' ? 'topRow' : 'plank';
    const originFloorSpec =
      raw.originFloorSpec && typeof raw.originFloorSpec === 'object'
        ? {
            id: typeof raw.originFloorSpec.id === 'string' ? raw.originFloorSpec.id.slice(0, 96) : id,
            paletteKey: typeof raw.originFloorSpec.paletteKey === 'string' ? raw.originFloorSpec.paletteKey.slice(0, 32) : 'emerald',
            variantId: typeof raw.originFloorSpec.variantId === 'string' ? raw.originFloorSpec.variantId.slice(0, 32) : 'classic_ribbed',
            coverTint: typeof raw.originFloorSpec.coverTint === 'string' ? raw.originFloorSpec.coverTint.slice(0, 24) : '#ffffff',
            width: Number(clampNum(raw.originFloorSpec.width, width, 0.52, 1.35).toFixed(4)),
            height: Number(clampNum(raw.originFloorSpec.height, height, 0.68, 1.55).toFixed(4)),
            thickness: Number(clampNum(raw.originFloorSpec.thickness, thickness, 0.11, 0.42).toFixed(4)),
            spreadSeed: Math.abs(Math.floor(Number(raw.originFloorSpec.spreadSeed) || 0)) % 12,
            ribbonColor: typeof raw.originFloorSpec.ribbonColor === 'string' ? raw.originFloorSpec.ribbonColor.slice(0, 24) : '#7d282b',
            initiallyOpen: Boolean(raw.originFloorSpec.initiallyOpen),
            initialX: Number(clampNum(raw.originFloorSpec.initialX, 0, -10000, 10000).toFixed(4)),
            initialZ: Number(clampNum(raw.originFloorSpec.initialZ, 2.2, -10000, 10000).toFixed(4)),
            initialRotationY: Number(normalizeBookshelfAngle(raw.originFloorSpec.initialRotationY ?? 0).toFixed(5)),
            initialOffsetY: Number(clampNum(raw.originFloorSpec.initialOffsetY, 0, -5, 10).toFixed(4)),
            homeStackedOnId: typeof raw.originFloorSpec.homeStackedOnId === 'string' ? raw.originFloorSpec.homeStackedOnId.slice(0, 96) : null,
          }
        : null;

    out.push({
      id,
      title: typeof raw.title === 'string' ? raw.title.slice(0, 64) : '',
      paletteKey: typeof raw.paletteKey === 'string' ? raw.paletteKey.slice(0, 32) : 'emerald',
      variantId: typeof raw.variantId === 'string' ? raw.variantId.slice(0, 32) : 'classic_ribbed',
      coverTint: typeof raw.coverTint === 'string' ? raw.coverTint.slice(0, 24) : '#ffffff',
      ribbonColor: typeof raw.ribbonColor === 'string' ? raw.ribbonColor.slice(0, 24) : '#7d282b',
      width,
      height,
      thickness,
      spreadSeed: Math.abs(Math.floor(Number(raw.spreadSeed) || 0)) % 12,
      tier: clampInt(raw.tier, 0, 0, BOOKSHELF_LIMITS.maxTiers - 1),
      compartment: clampInt(raw.compartment, 0, 0, BOOKSHELF_LIMITS.maxBays - 1),
      posture,
      flatMode,
      naturalTiltZ: Number(clampNum(raw.naturalTiltZ, 0, -0.35, 0.35).toFixed(5)),
      orderIndex: clampInt(raw.orderIndex, i, 0, 512),
      preferredX: Number(clampNum(raw.preferredX, 0, -20, 20).toFixed(4)),
      zJitter: Number(clampNum(raw.zJitter, 0, -0.25, 0.25).toFixed(4)),
      originFloorSpec,
    });
  }
  return out;
}

export function sanitizeCustomBookshelf(raw, fallbackIdx = 0) {
  if (!raw || typeof raw !== 'object') return null;
  const id =
    typeof raw.id === 'string' && raw.id.trim()
      ? raw.id.trim().slice(0, 64)
      : `shelf-custom-${fallbackIdx + 1}`;
  const titlePrefix =
    typeof raw.titlePrefix === 'string' && raw.titlePrefix.trim()
      ? raw.titlePrefix.trim().slice(0, 32)
      : `典藏书架 ${fallbackIdx + 1}`;
  const styleId = BOOKSHELF_STYLE_IDS.includes(raw.styleId) ? raw.styleId : 'imperial';
  const styleMeta = BOOKSHELF_STYLE_META[styleId];
  const finishId = BOOKSHELF_FINISH_IDS.includes(raw.finishId)
    ? raw.finishId
    : styleMeta.defaultFinish || 'walnut';
  const bays = clampInt(raw.bays, 2, BOOKSHELF_LIMITS.minBays, BOOKSHELF_LIMITS.maxBays);
  const tiers = clampInt(raw.tiers, 4, BOOKSHELF_LIMITS.minTiers, BOOKSHELF_LIMITS.maxTiers);
  const hasRail =
    typeof raw.hasRail === 'boolean' ? raw.hasRail : Boolean(styleMeta.defaultHasRail);
  const bookDensity = BOOKSHELF_BOOK_DENSITIES.includes(raw.bookDensity) ? raw.bookDensity : 'classic';
  const bookArrangement = BOOKSHELF_BOOK_ARRANGEMENTS.includes(raw.bookArrangement)
    ? raw.bookArrangement
    : 'mixed';

  const x = clampNum(raw.x, 0, -BOOKSHELF_LIMITS.maxAbsX, BOOKSHELF_LIMITS.maxAbsX);
  const z = clampNum(raw.z, -4.1, -BOOKSHELF_LIMITS.maxAbsZ, BOOKSHELF_LIMITS.maxAbsZ);
  const rotY = normalizeBookshelfAngle(raw.rotY ?? raw.rotationY ?? 0);
  const seedRaw = Number(raw.seed);
  const seed = Number.isFinite(seedRaw) ? Math.abs(Math.floor(seedRaw)) % 1000000 : 1908 + fallbackIdx * 137;
  const shelfBookManifest = Array.isArray(raw.shelfBookManifest)
    ? sanitizeShelfBookManifest(raw.shelfBookManifest)
    : null;

  return {
    id,
    titlePrefix,
    seed,
    x: Number(x.toFixed(4)),
    z: Number(z.toFixed(4)),
    rotY: Number(rotY.toFixed(5)),
    styleId,
    finishId,
    bays,
    tiers,
    hasRail,
    bookDensity,
    bookArrangement,
    shelfBookManifest,
  };
}

export function sanitizeCustomBookshelves(list) {
  if (!Array.isArray(list)) return [];
  const out = [];
  const seen = new Set();
  for (let i = 0; i < list.length && out.length < BOOKSHELF_LIMITS.maxCount; i++) {
    const item = sanitizeCustomBookshelf(list[i], i);
    if (!item) continue;
    let uniqueId = item.id;
    let suffix = 1;
    while (seen.has(uniqueId)) {
      uniqueId = `${item.id}-${suffix++}`;
    }
    item.id = uniqueId;
    seen.add(uniqueId);
    out.push(item);
  }
  return out;
}

export function cloneDefaultBookshelves() {
  return DEFAULT_BOOKSHELVES.map((s) => ({ ...s }));
}

export function getBookshelfLayoutPreset(presetId) {
  const preset = BOOKSHELF_LAYOUT_PRESETS[presetId] || BOOKSHELF_LAYOUT_PRESETS.twin_wings;
  return {
    ...preset,
    shelves: preset.shelves.map((s) => ({ ...s })),
  };
}

export function nextCustomBookshelfId(prefix = 'shelf-c') {
  return `${prefix}-${Date.now().toString(36)}-${Math.floor(Math.random() * 1e6).toString(36)}`;
}

function bookshelfSpecToFootprint(spec) {
  const dims = computeBookshelfDimensions(spec);
  return {
    id: spec.id,
    x: spec.x,
    z: spec.z,
    rotY: spec.rotY ?? spec.rotationY ?? 0,
    hx: dims.width * 0.5 + BOOKSHELF_LIMITS.footprintPad,
    hz: dims.depth * 0.5 + BOOKSHELF_LIMITS.footprintPad,
    width: dims.width,
    depth: dims.depth,
    height: dims.height,
  };
}

/**
 * 2D OBB 分离轴（SAT）重叠判定（遵循 Three.js Y 轴右手旋转：
 * local +X -> (cos, -sin), local +Z -> (sin, cos)）
 */
function obbFootprintsOverlap(a, b, pad = 0) {
  if (!a || !b) return false;
  const ahx = a.hx + pad * 0.5;
  const ahz = a.hz + pad * 0.5;
  const bhx = b.hx + pad * 0.5;
  const bhz = b.hz + pad * 0.5;

  const rA = a.rotY || 0;
  const rB = b.rotY || 0;
  const cA = Math.cos(rA);
  const sA = Math.sin(rA);
  const cB = Math.cos(rB);
  const sB = Math.sin(rB);

  // local +X & +Z world unit axes
  const uAx = cA;
  const uAz = -sA;
  const vAx = sA;
  const vAz = cA;

  const uBx = cB;
  const uBz = -sB;
  const vBx = sB;
  const vBz = cB;

  const dx = b.x - a.x;
  const dz = b.z - a.z;

  const axes = [
    [uAx, uAz],
    [vAx, vAz],
    [uBx, uBz],
    [vBx, vBz],
  ];

  for (let k = 0; k < 4; k++) {
    const lx = axes[k][0];
    const lz = axes[k][1];
    const dist = Math.abs(dx * lx + dz * lz);
    const rProjA = Math.abs(uAx * lx + uAz * lz) * ahx + Math.abs(vAx * lx + vAz * lz) * ahz;
    const rProjB = Math.abs(uBx * lx + uBz * lz) * bhx + Math.abs(vBx * lx + vBz * lz) * bhz;
    if (dist >= rProjA + rProjB) return false;
  }
  return true;
}

function pointToSegmentDistSq2D(px, pz, ax, az, bx, bz) {
  const abx = bx - ax;
  const abz = bz - az;
  const abLenSq = abx * abx + abz * abz;
  if (abLenSq <= 1e-12) {
    const dx = px - ax;
    const dz = pz - az;
    return dx * dx + dz * dz;
  }
  const t = Math.max(0, Math.min(1, ((px - ax) * abx + (pz - az) * abz) / abLenSq));
  const cx = ax + abx * t;
  const cz = az + abz * t;
  const dx = px - cx;
  const dz = pz - cz;
  return dx * dx + dz * dz;
}

/**
 * 书架矩形 OBB 与中央角色椭圆保护区精确解析相交判定（零采样漏判）：
 * 将 OBB 四角变换至椭圆归一化单位圆空间，判定单位圆圆心 (0,0) 是否落入凸四边形内部
 * 或到四条边线段的最短距离平方 < 1。
 */
function obbOverlapsOcEllipse(fp, ocBounds, pad = BOOKSHELF_LIMITS.ocClearance) {
  if (!ocBounds) return false;
  const baseRx = Number.isFinite(ocBounds.rx)
    ? ocBounds.rx
    : Number.isFinite(ocBounds.radiusX)
      ? ocBounds.radiusX
      : 1.78;
  const baseRz = Number.isFinite(ocBounds.rz)
    ? ocBounds.rz
    : Number.isFinite(ocBounds.radiusZ)
      ? ocBounds.radiusZ
      : 2.5;
  const rx = Math.max(0.05, baseRx + pad);
  const rz = Math.max(0.05, baseRz + pad);
  const ox = ocBounds.x || 0;
  const oz = ocBounds.z ?? 0.08;

  const c = Math.cos(fp.rotY || 0);
  const s = Math.sin(fp.rotY || 0);

  // 逆时针顺序构造 OBB 四角在单位椭圆空间的坐标
  const localCorners = [
    [-fp.hx, -fp.hz],
    [fp.hx, -fp.hz],
    [fp.hx, fp.hz],
    [-fp.hx, fp.hz],
  ];
  const poly = new Array(4);
  for (let i = 0; i < 4; i++) {
    const lx = localCorners[i][0];
    const lz = localCorners[i][1];
    const wx = fp.x + lx * c + lz * s;
    const wz = fp.z - lx * s + lz * c;
    poly[i] = [(wx - ox) / rx, (wz - oz) / rz];
  }

  // 1) 判定圆心 (0,0) 是否在凸四边形内部（同号叉积检验）
  let hasPos = false;
  let hasNeg = false;
  for (let i = 0; i < 4; i++) {
    const a = poly[i];
    const b = poly[(i + 1) % 4];
    const cross = (b[0] - a[0]) * (0 - a[1]) - (b[1] - a[1]) * (0 - a[0]);
    if (cross > 1e-10) hasPos = true;
    else if (cross < -1e-10) hasNeg = true;
  }
  if (!hasPos || !hasNeg) return true;

  // 2) 判定圆心 (0,0) 到四条边线段的最短距离平方是否 < 1
  for (let i = 0; i < 4; i++) {
    const a = poly[i];
    const b = poly[(i + 1) % 4];
    if (pointToSegmentDistSq2D(0, 0, a[0], a[1], b[0], b[1]) < 1 - 1e-9) {
      return true;
    }
  }

  return false;
}

export function sanitizeEvacuatedShelfBooks(list) {
  if (!Array.isArray(list)) return [];
  const out = [];
  const seen = new Set();
  for (let i = 0; i < list.length && out.length < 512; i++) {
    const raw = list[i];
    if (!raw || typeof raw !== 'object') continue;
    const id = typeof raw.id === 'string' ? raw.id.trim().slice(0, 96) : '';
    if (!id || seen.has(id)) continue;
    seen.add(id);
    out.push({
      id,
      title: typeof raw.title === 'string' ? raw.title.slice(0, 64) : '',
      paletteKey: typeof raw.paletteKey === 'string' ? raw.paletteKey.slice(0, 32) : 'emerald',
      variantId: typeof raw.variantId === 'string' ? raw.variantId.slice(0, 32) : 'classic_ribbed',
      coverTint: typeof raw.coverTint === 'string' ? raw.coverTint.slice(0, 24) : '#ffffff',
      ribbonColor: typeof raw.ribbonColor === 'string' ? raw.ribbonColor.slice(0, 24) : '#7d282b',
      width: Number(clampNum(raw.width, 0.86, 0.55, 1.35).toFixed(4)),
      height: Number(clampNum(raw.height, 1.1, 0.72, 1.55).toFixed(4)),
      thickness: Number(clampNum(raw.thickness, 0.22, 0.12, 0.42).toFixed(4)),
      spreadSeed: Math.abs(Math.floor(Number(raw.spreadSeed) || 0)) % 12,
      x: Number(clampNum(raw.x, 0, -BOOKSHELF_LIMITS.maxAbsX, BOOKSHELF_LIMITS.maxAbsX).toFixed(4)),
      z: Number(clampNum(raw.z, 2.2, -BOOKSHELF_LIMITS.maxAbsZ, BOOKSHELF_LIMITS.maxAbsZ).toFixed(4)),
      rotY: Number(normalizeBookshelfAngle(raw.rotY ?? 0).toFixed(5)),
    });
  }
  return out;
}

/**
 * 校验书架候选位姿是否合法，返回 `{ valid, reason, footprint }`
 * - reason: 'ok' | 'bounds' | 'oc' | 'shelf' | 'customPlanter'
 * - 策略：仅当传入 customPlanters（即用户开启自定义植物画笔布局）时才检测与花槽碰撞；
 *   预设植物模式下 customPlanters 传空数组，由书架优先落位后预设植物自动重算避让。
 */
export function validateBookshelfPose(
  spec,
  {
    siblings = [],
    libraryTables = [],
    ocBounds = null,
    ocCushionFootprint = null,
    customPlanters = [],
    ignoreId = null,
  } = {},
) {
  const fp = bookshelfSpecToFootprint(spec);
  // 四角不越出安全活动地板边界
  const c = Math.cos(fp.rotY || 0);
  const s = Math.sin(fp.rotY || 0);
  const extentX = Math.abs(c) * fp.hx + Math.abs(s) * fp.hz;
  const extentZ = Math.abs(s) * fp.hx + Math.abs(c) * fp.hz;
  if (
    Math.abs(fp.x) + extentX > BOOKSHELF_LIMITS.maxAbsX + 0.65 ||
    Math.abs(fp.z) + extentZ > BOOKSHELF_LIMITS.maxAbsZ + 0.65
  ) {
    return { valid: false, reason: 'bounds', footprint: fp };
  }

  if (obbOverlapsOcEllipse(fp, ocBounds, BOOKSHELF_LIMITS.ocClearance)) {
    return { valid: false, reason: 'oc', footprint: fp };
  }
  if (ocCushionFootprint && obbFootprintsOverlap(fp, ocCushionFootprint, BOOKSHELF_LIMITS.ocClearance)) {
    return { valid: false, reason: 'oc', footprint: fp };
  }

  for (let i = 0; i < siblings.length; i++) {
    const sib = siblings[i];
    if (!sib || (ignoreId && sib.id === ignoreId)) continue;
    const sibFp = typeof sib.hx === 'number' ? sib : bookshelfSpecToFootprint(sib);
    if (obbFootprintsOverlap(fp, sibFp, BOOKSHELF_LIMITS.siblingClearance)) {
      return { valid: false, reason: 'shelf', footprint: fp, collidedId: sibFp.id || sib.id };
    }
  }

  for (let i = 0; i < libraryTables.length; i++) {
    const tbl = libraryTables[i];
    if (!tbl || tbl.userHidden) continue;
    const tblFp = typeof tbl.hx === 'number' ? tbl : tbl.getCollisionFootprint?.() || libraryTableSpecToFootprint(tbl);
    if (tblFp && obbFootprintsOverlap(fp, tblFp, LIBRARY_TABLE_LIMITS.shelfClearance)) {
      return { valid: false, reason: 'table', footprint: fp, collidedId: tblFp.id || tbl.id };
    }
  }

  for (let i = 0; i < customPlanters.length; i++) {
    const cp = customPlanters[i];
    if (!cp) continue;
    if (obbFootprintsOverlap(fp, cp, BOOKSHELF_LIMITS.customPlanterClearance)) {
      return { valid: false, reason: 'customPlanter', footprint: fp, collidedId: cp.id };
    }
  }

  return { valid: true, reason: 'ok', footprint: fp };
}

/**
 * 为新增/复制/变宽书架围绕首选落点螺旋搜索最近合法位置
 */
export function findValidBookshelfPlacement(templateSpec, context = {}) {
  const base = sanitizeCustomBookshelf(templateSpec) || { ...DEFAULT_BOOKSHELVES[0] };
  const directCheck = validateBookshelfPose(base, context);
  if (directCheck.valid) return base;

  const candidateRots = [
    base.rotY,
    0,
    Math.PI * 0.5,
    -Math.PI * 0.5,
    Math.PI,
    0.22,
    -0.22,
  ];
  const radii = [0.65, 1.35, 2.1, 2.9, 3.8, 4.8, 5.8, 7.2, 9.0, 11.5, 14.5, 18.0];

  for (let rIdx = 0; rIdx < radii.length; rIdx++) {
    const rad = radii[rIdx];
    const steps = 16;
    for (let sIdx = 0; sIdx < steps; sIdx++) {
      const ang = (sIdx / steps) * Math.PI * 2;
      const cx = clampNum(base.x + Math.cos(ang) * rad, 0, -BOOKSHELF_LIMITS.maxAbsX, BOOKSHELF_LIMITS.maxAbsX);
      const cz = clampNum(base.z + Math.sin(ang) * rad, -4.1, -BOOKSHELF_LIMITS.maxAbsZ, BOOKSHELF_LIMITS.maxAbsZ);
      const cand = { ...base, x: Number(cx.toFixed(4)), z: Number(cz.toFixed(4)) };
      if (validateBookshelfPose(cand, context).valid) {
        return cand;
      }
    }
  }

  // 再尝试预设经典环围锚点，确保尽量找到体面的位置
  const fallbackAnchors = [
    { x: 0, z: -4.65, rotY: 0 },
    { x: -5.8, z: -3.2, rotY: 0.45 },
    { x: 5.8, z: -3.2, rotY: -0.45 },
    { x: -6.9, z: 0.4, rotY: Math.PI * 0.5 },
    { x: 6.9, z: 0.4, rotY: -Math.PI * 0.5 },
    { x: -4.2, z: 4.5, rotY: Math.PI - 0.18 },
    { x: 4.2, z: 4.5, rotY: Math.PI + 0.18 },
    { x: 0, z: 4.9, rotY: Math.PI },
  ];
  for (const anchor of fallbackAnchors) {
    for (const rotY of [anchor.rotY, ...candidateRots]) {
      const cand = { ...base, x: anchor.x, z: anchor.z, rotY: Number(normalizeBookshelfAngle(rotY).toFixed(5)) };
      if (validateBookshelfPose(cand, context).valid) {
        return cand;
      }
    }
  }

  return null;
}

// ==================== 欧式古典 / GOSICK 图书馆阅览桌共享契约 ====================

export const LIBRARY_TABLE_STYLE_IDS = Object.freeze([
  'gosick_refectory',
  'imperial_pedestal',
  'baroque_bureau',
  'conservatory_octagon',
]);

export const LIBRARY_TABLE_STYLE_META = Object.freeze({
  gosick_refectory: {
    id: 'gosick_refectory',
    label: '尖拱长桌',
    width: 2.56,
    depth: 1.28,
    topY: 1.08,
    shape: 'rect',
    defaultFinish: 'walnut',
    defaultHasLamp: true,
    lampLocalPos: [-0.88, -0.34],
    lampClearRadius: 0.28,
  },
  imperial_pedestal: {
    id: 'imperial_pedestal',
    label: '双墩书桌',
    width: 2.52,
    depth: 1.32,
    topY: 1.08,
    shape: 'rect',
    defaultFinish: 'walnut',
    defaultHasLamp: true,
    lampLocalPos: [-0.86, -0.36],
    lampClearRadius: 0.28,
  },
  baroque_bureau: {
    id: 'baroque_bureau',
    label: '弯腿书桌',
    width: 2.46,
    depth: 1.26,
    topY: 1.06,
    shape: 'rect',
    defaultFinish: 'rosewood',
    defaultHasLamp: true,
    lampLocalPos: [-0.82, -0.33],
    lampClearRadius: 0.28,
  },
  conservatory_octagon: {
    id: 'conservatory_octagon',
    label: '八角圆桌',
    width: 2.08,
    depth: 2.08,
    topY: 1.06,
    shape: 'octagon',
    octInradius: 0.94,
    defaultFinish: 'oak',
    defaultHasLamp: true,
    lampLocalPos: [-0.46, -0.46],
    lampClearRadius: 0.27,
  },
});

export const LIBRARY_TABLE_LIMITS = Object.freeze({
  minCount: 0,
  maxCount: 16,
  maxAbsX: 10000,
  maxAbsZ: 10000,
  footprintPad: 0.12,
  siblingClearance: 0.22,
  shelfClearance: 0.22,
  ladderClearance: 0.16,
  customPlanterClearance: 0.2,
  ocClearance: 0.12,
});

export const DEFAULT_LIBRARY_TABLES = Object.freeze([
  Object.freeze({
    id: 'table-west',
    seed: 1894,
    x: -5.18,
    z: 0.48,
    rotY: 1.46,
    styleId: 'gosick_refectory',
    finishId: 'walnut',
    hasLamp: true,
  }),
]);

export function cloneDefaultLibraryTables() {
  return DEFAULT_LIBRARY_TABLES.map((t) => ({ ...t }));
}

export function nextCustomLibraryTableId(prefix = 'table-c') {
  return `${prefix}-${Date.now().toString(36)}-${Math.floor(Math.random() * 1e6).toString(36)}`;
}

export function sanitizeCustomLibraryTable(raw, fallbackIdx = 0) {
  if (!raw || typeof raw !== 'object') return null;
  const id =
    typeof raw.id === 'string' && raw.id.trim()
      ? raw.id.trim().slice(0, 64)
      : `table-custom-${fallbackIdx + 1}`;
  const styleId = LIBRARY_TABLE_STYLE_IDS.includes(raw.styleId) ? raw.styleId : 'gosick_refectory';
  const styleMeta = LIBRARY_TABLE_STYLE_META[styleId];
  const finishId = BOOKSHELF_FINISH_IDS.includes(raw.finishId)
    ? raw.finishId
    : styleMeta.defaultFinish || 'walnut';
  const hasLamp = typeof raw.hasLamp === 'boolean' ? raw.hasLamp : Boolean(styleMeta.defaultHasLamp);
  const x = clampNum(raw.x, -5.18, -LIBRARY_TABLE_LIMITS.maxAbsX, LIBRARY_TABLE_LIMITS.maxAbsX);
  const z = clampNum(raw.z, 0.48, -LIBRARY_TABLE_LIMITS.maxAbsZ, LIBRARY_TABLE_LIMITS.maxAbsZ);
  const rotY = normalizeBookshelfAngle(raw.rotY ?? raw.rotationY ?? 1.46);
  const seedRaw = Number(raw.seed);
  const seed = Number.isFinite(seedRaw) ? Math.abs(Math.floor(seedRaw)) % 1000000 : 1894 + fallbackIdx * 97;

  return {
    id,
    seed,
    x: Number(x.toFixed(4)),
    z: Number(z.toFixed(4)),
    rotY: Number(rotY.toFixed(5)),
    styleId,
    finishId,
    hasLamp,
  };
}

export function sanitizeCustomLibraryTables(list) {
  if (!Array.isArray(list)) return [];
  const out = [];
  const seen = new Set();
  for (let i = 0; i < list.length && out.length < LIBRARY_TABLE_LIMITS.maxCount; i++) {
    const item = sanitizeCustomLibraryTable(list[i], i);
    if (!item) continue;
    let uniqueId = item.id;
    let suffix = 1;
    while (seen.has(uniqueId)) {
      uniqueId = `${item.id}-${suffix++}`;
    }
    item.id = uniqueId;
    seen.add(uniqueId);
    out.push(item);
  }
  return out;
}

export function libraryTableSpecToFootprint(spec) {
  const meta = LIBRARY_TABLE_STYLE_META[spec?.styleId] || LIBRARY_TABLE_STYLE_META.gosick_refectory;
  const pad = LIBRARY_TABLE_LIMITS.footprintPad;
  const hx = meta.shape === 'octagon' ? (meta.octInradius || 0.94) + pad : meta.width * 0.5 + pad;
  const hz = meta.shape === 'octagon' ? (meta.octInradius || 0.94) + pad : meta.depth * 0.5 + pad;
  return {
    id: spec?.id || 'library-table',
    x: spec?.x ?? 0,
    z: spec?.z ?? 0,
    rotY: spec?.rotY ?? spec?.rotationY ?? 0,
    hx,
    hz,
    width: meta.width,
    depth: meta.depth,
    height: meta.topY,
  };
}

export function validateLibraryTablePose(
  spec,
  {
    siblings = [],
    bookshelves = [],
    ladderFootprint = null,
    ocBounds = null,
    ocCushionFootprint = null,
    customPlanters = [],
    ignoreId = null,
  } = {},
) {
  const fp = libraryTableSpecToFootprint(spec);
  const c = Math.cos(fp.rotY || 0);
  const s = Math.sin(fp.rotY || 0);
  const extentX = Math.abs(c) * fp.hx + Math.abs(s) * fp.hz;
  const extentZ = Math.abs(s) * fp.hx + Math.abs(c) * fp.hz;
  if (
    Math.abs(fp.x) + extentX > LIBRARY_TABLE_LIMITS.maxAbsX + 0.65 ||
    Math.abs(fp.z) + extentZ > LIBRARY_TABLE_LIMITS.maxAbsZ + 0.65
  ) {
    return { valid: false, reason: 'bounds', footprint: fp };
  }

  if (obbOverlapsOcEllipse(fp, ocBounds, LIBRARY_TABLE_LIMITS.ocClearance)) {
    return { valid: false, reason: 'oc', footprint: fp };
  }
  if (ocCushionFootprint && obbFootprintsOverlap(fp, ocCushionFootprint, LIBRARY_TABLE_LIMITS.ocClearance)) {
    return { valid: false, reason: 'oc', footprint: fp };
  }

  for (let i = 0; i < siblings.length; i++) {
    const sib = siblings[i];
    if (!sib || (ignoreId && sib.id === ignoreId)) continue;
    const sibFp = typeof sib.hx === 'number' ? sib : libraryTableSpecToFootprint(sib);
    if (obbFootprintsOverlap(fp, sibFp, LIBRARY_TABLE_LIMITS.siblingClearance)) {
      return { valid: false, reason: 'table', footprint: fp, collidedId: sibFp.id || sib.id };
    }
  }

  for (let i = 0; i < bookshelves.length; i++) {
    const shelf = bookshelves[i];
    if (!shelf || shelf.userHidden) continue;
    const shelfFp = typeof shelf.hx === 'number' ? shelf : shelf.getCollisionFootprint?.() || bookshelfSpecToFootprint(shelf);
    if (shelfFp && obbFootprintsOverlap(fp, shelfFp, LIBRARY_TABLE_LIMITS.shelfClearance)) {
      return { valid: false, reason: 'shelf', footprint: fp, collidedId: shelfFp.id || shelf.id };
    }
  }

  if (ladderFootprint && obbFootprintsOverlap(fp, ladderFootprint, LIBRARY_TABLE_LIMITS.ladderClearance)) {
    return { valid: false, reason: 'ladder', footprint: fp };
  }

  for (let i = 0; i < customPlanters.length; i++) {
    const cp = customPlanters[i];
    if (!cp) continue;
    if (obbFootprintsOverlap(fp, cp, LIBRARY_TABLE_LIMITS.customPlanterClearance)) {
      return { valid: false, reason: 'customPlanter', footprint: fp, collidedId: cp.id };
    }
  }

  return { valid: true, reason: 'ok', footprint: fp };
}

export function findValidLibraryTablePlacement(templateSpec, context = {}) {
  const base = sanitizeCustomLibraryTable(templateSpec) || { ...DEFAULT_LIBRARY_TABLES[0] };
  if (validateLibraryTablePose(base, context).valid) return base;

  const candidateRots = [
    base.rotY,
    Math.PI * 0.5,
    -Math.PI * 0.5,
    0,
    Math.PI,
    0.35,
    -0.35,
  ];
  const radii = [0.65, 1.35, 2.1, 2.9, 3.8, 4.8, 5.9, 7.2, 8.8, 10.6];
  for (let rIdx = 0; rIdx < radii.length; rIdx++) {
    const rad = radii[rIdx];
    const steps = 16;
    for (let sIdx = 0; sIdx < steps; sIdx++) {
      const ang = (sIdx / steps) * Math.PI * 2;
      const cx = clampNum(base.x + Math.cos(ang) * rad, -5.18, -LIBRARY_TABLE_LIMITS.maxAbsX, LIBRARY_TABLE_LIMITS.maxAbsX);
      const cz = clampNum(base.z + Math.sin(ang) * rad, 0.48, -LIBRARY_TABLE_LIMITS.maxAbsZ, LIBRARY_TABLE_LIMITS.maxAbsZ);
      const cand = { ...base, x: Number(cx.toFixed(4)), z: Number(cz.toFixed(4)) };
      if (validateLibraryTablePose(cand, context).valid) {
        return cand;
      }
    }
  }

  const fallbackAnchors = [
    { x: -5.18, z: 0.48, rotY: 1.46 },
    { x: 4.85, z: 0.85, rotY: -1.42 },
    { x: -4.4, z: 3.1, rotY: 0.28 },
    { x: 4.2, z: 3.2, rotY: -0.28 },
    { x: 0, z: 4.4, rotY: 0 },
    { x: -7.1, z: -1.4, rotY: 1.57 },
    { x: 7.1, z: -1.4, rotY: -1.57 },
    { x: 0, z: -3.2, rotY: 0 },
  ];
  for (const anchor of fallbackAnchors) {
    for (const rotY of [anchor.rotY, ...candidateRots]) {
      const cand = { ...base, x: anchor.x, z: anchor.z, rotY: Number(normalizeBookshelfAngle(rotY).toFixed(5)) };
      if (validateLibraryTablePose(cand, context).valid) {
        return cand;
      }
    }
  }

  return null;
}

// ==================== 书架梯（古典黄铜挂轨滚轮梯 / GOSICK 哥特折梯）共享契约 ====================

export const LADDER_FORM_IDS = Object.freeze(['rolling_rail', 'gothic_stepladder']);

export const LADDER_FORM_META = Object.freeze({
  rolling_rail: {
    id: 'rolling_rail',
    label: '挂轨滚轮梯',
    description: '挂轨滑轮扶梯',
    width: 0.64,
    depth: 0.96,
    height: 3.62,
    railSnapOffsetZ: 0.56,
  },
  gothic_stepladder: {
    id: 'gothic_stepladder',
    label: '双面折梯',
    description: '自支撑折梯',
    width: 0.68,
    depth: 1.06,
    height: 2.38,
    railSnapOffsetZ: 0.64,
  },
});

export const LADDER_LIMITS = Object.freeze({
  maxAbsX: 10000,
  maxAbsZ: 10000,
  footprintPad: 0.08,
  shelfClearance: 0.08,
  customPlanterClearance: 0.16,
  ocClearance: 0.1,
  railSnapDistZ: 0.72,
  railEndMargin: 0.52,
});

export const DEFAULT_LIBRARY_LADDER = Object.freeze({
  visible: true,
  formId: 'rolling_rail',
  finishId: 'walnut',
  attachedShelfId: 'shelf-nw',
  railOffset: -0.82,
  x: -3.99,
  z: -2.52,
  rotY: 0.14,
});

export function cloneDefaultLibraryLadder() {
  return { ...DEFAULT_LIBRARY_LADDER };
}

export function sanitizeLibraryLadder(raw) {
  const src = raw && typeof raw === 'object' ? raw : DEFAULT_LIBRARY_LADDER;
  const formId = LADDER_FORM_IDS.includes(src.formId) ? src.formId : DEFAULT_LIBRARY_LADDER.formId;
  const finishId = BOOKSHELF_FINISH_IDS.includes(src.finishId) ? src.finishId : DEFAULT_LIBRARY_LADDER.finishId;
  const visible = typeof src.visible === 'boolean' ? src.visible : true;
  const attachedShelfId =
    typeof src.attachedShelfId === 'string' && src.attachedShelfId.trim()
      ? src.attachedShelfId.trim().slice(0, 64)
      : null;
  const railOffset = Number(clampNum(src.railOffset, DEFAULT_LIBRARY_LADDER.railOffset, -4.0, 4.0).toFixed(4));
  const x = Number(clampNum(src.x, DEFAULT_LIBRARY_LADDER.x, -LADDER_LIMITS.maxAbsX, LADDER_LIMITS.maxAbsX).toFixed(4));
  const z = Number(clampNum(src.z, DEFAULT_LIBRARY_LADDER.z, -LADDER_LIMITS.maxAbsZ, LADDER_LIMITS.maxAbsZ).toFixed(4));
  const rotY = Number(normalizeBookshelfAngle(src.rotY ?? src.rotationY ?? DEFAULT_LIBRARY_LADDER.rotY).toFixed(5));
  return {
    visible,
    formId,
    finishId,
    attachedShelfId,
    railOffset,
    x,
    z,
    rotY,
  };
}

function ladderSpecToFootprint(spec) {
  const meta = LADDER_FORM_META[spec?.formId] || LADDER_FORM_META.rolling_rail;
  return {
    id: 'library-ladder',
    x: spec.x,
    z: spec.z,
    rotY: spec.rotY ?? spec.rotationY ?? 0,
    hx: meta.width * 0.5 + LADDER_LIMITS.footprintPad,
    hz: meta.depth * 0.5 + LADDER_LIMITS.footprintPad,
    width: meta.width,
    depth: meta.depth,
    height: meta.height,
  };
}

/**
 * 计算书架梯磁吸挂靠到指定书架正前方的精确世界坐标与朝向
 */
export function computeLadderPoseOnShelf(shelf, railOffset = 0, formId = 'rolling_rail') {
  if (!shelf) return null;
  const meta = LADDER_FORM_META[formId] || LADDER_FORM_META.rolling_rail;
  const w = shelf.width ?? computeBookshelfDimensions(shelf).width;
  const d = shelf.depth ?? BOOKSHELF_LIMITS.defaultDepth;
  const rotY = normalizeBookshelfAngle(shelf.rotationY ?? shelf.rotY ?? 0);
  const maxOffset = Math.max(0, w * 0.5 - LADDER_LIMITS.railEndMargin);
  const clampedOffset = Math.max(-maxOffset, Math.min(maxOffset, Number.isFinite(railOffset) ? railOffset : 0));
  const frontZ = d * 0.5 + meta.railSnapOffsetZ;
  const cos = Math.cos(rotY);
  const sin = Math.sin(rotY);
  const x = shelf.x + clampedOffset * cos + frontZ * sin;
  const z = shelf.z - clampedOffset * sin + frontZ * cos;
  return {
    x: Number(x.toFixed(4)),
    z: Number(z.toFixed(4)),
    rotY: Number(rotY.toFixed(5)),
    attachedShelfId: shelf.id,
    railOffset: Number(clampedOffset.toFixed(4)),
  };
}

/**
 * 拖拽书架梯时实时检测是否进入任意可见书架正前方的黄铜导轨磁吸带；
 * 若在磁吸带内则返回对齐贴轨位姿，拉出磁吸带后立即切换为自由摆放位姿。
 */
export function resolveLadderDragPose(
  rawX,
  rawZ,
  fallbackRotY,
  formId = 'rolling_rail',
  bookshelves = [],
  { allowSnap = true } = {},
) {
  const clampedX = clampNum(rawX, 0, -LADDER_LIMITS.maxAbsX, LADDER_LIMITS.maxAbsX);
  const clampedZ = clampNum(rawZ, 0, -LADDER_LIMITS.maxAbsZ, LADDER_LIMITS.maxAbsZ);
  const meta = LADDER_FORM_META[formId] || LADDER_FORM_META.rolling_rail;

  if (allowSnap && Array.isArray(bookshelves) && bookshelves.length > 0) {
    let bestSnap = null;
    let bestDist = Infinity;
    for (let i = 0; i < bookshelves.length; i++) {
      const shelf = bookshelves[i];
      if (!shelf || shelf.userHidden) continue;
      const w = shelf.width ?? computeBookshelfDimensions(shelf).width;
      const d = shelf.depth ?? BOOKSHELF_LIMITS.defaultDepth;
      const rotY = normalizeBookshelfAngle(shelf.rotationY ?? shelf.rotY ?? 0);
      const cos = Math.cos(rotY);
      const sin = Math.sin(rotY);
      const dx = clampedX - shelf.x;
      const dz = clampedZ - shelf.z;
      const lx = dx * cos - dz * sin;
      const lz = dx * sin + dz * cos;
      const idealZ = d * 0.5 + meta.railSnapOffsetZ;
      const lateralLim = w * 0.5 - 0.14;
      if (Math.abs(lx) <= lateralLim && lz >= d * 0.5 - 0.18 && lz <= idealZ + LADDER_LIMITS.railSnapDistZ) {
        const dist = Math.abs(lz - idealZ);
        if (dist < bestDist) {
          bestDist = dist;
          bestSnap = computeLadderPoseOnShelf(shelf, lx, formId);
        }
      }
    }
    if (bestSnap) {
      return { ...bestSnap, snapped: true };
    }
  }

  return {
    x: Number(clampedX.toFixed(4)),
    z: Number(clampedZ.toFixed(4)),
    rotY: Number(normalizeBookshelfAngle(fallbackRotY).toFixed(5)),
    attachedShelfId: null,
    railOffset: 0,
    snapped: false,
  };
}

/**
 * 校验书架梯候选位姿是否合法（检测地板边界、中央角色椭圆+软枕、非挂靠书架本体、以及自定义手绘植物花槽）
 */
export function validateLadderPose(
  spec,
  {
    bookshelves = [],
    libraryTables = [],
    ocBounds = null,
    ocCushionFootprint = null,
    customPlanters = [],
  } = {},
) {
  const fp = ladderSpecToFootprint(spec);
  const c = Math.cos(fp.rotY || 0);
  const s = Math.sin(fp.rotY || 0);
  const extentX = Math.abs(c) * fp.hx + Math.abs(s) * fp.hz;
  const extentZ = Math.abs(s) * fp.hx + Math.abs(c) * fp.hz;
  if (
    Math.abs(fp.x) + extentX > LADDER_LIMITS.maxAbsX + 0.5 ||
    Math.abs(fp.z) + extentZ > LADDER_LIMITS.maxAbsZ + 0.5
  ) {
    return { valid: false, reason: 'bounds', footprint: fp };
  }

  if (obbOverlapsOcEllipse(fp, ocBounds, LADDER_LIMITS.ocClearance)) {
    return { valid: false, reason: 'oc', footprint: fp };
  }
  if (ocCushionFootprint && obbFootprintsOverlap(fp, ocCushionFootprint, LADDER_LIMITS.ocClearance)) {
    return { valid: false, reason: 'oc', footprint: fp };
  }

  for (let i = 0; i < bookshelves.length; i++) {
    const shelf = bookshelves[i];
    if (!shelf || shelf.userHidden) continue;
    if (spec.attachedShelfId && shelf.id === spec.attachedShelfId) continue;
    const w = shelf.width ?? computeBookshelfDimensions(shelf).width;
    const d = shelf.depth ?? BOOKSHELF_LIMITS.defaultDepth;
    const rawShelfFp = {
      id: shelf.id,
      x: shelf.x,
      z: shelf.z,
      rotY: shelf.rotationY ?? shelf.rotY ?? 0,
      hx: w * 0.5 + 0.06,
      hz: d * 0.5 + 0.06,
    };
    if (obbFootprintsOverlap(fp, rawShelfFp, LADDER_LIMITS.shelfClearance)) {
      return { valid: false, reason: 'shelf', footprint: fp, collidedId: shelf.id };
    }
  }

  for (let i = 0; i < libraryTables.length; i++) {
    const tbl = libraryTables[i];
    if (!tbl || tbl.userHidden) continue;
    const tblFp = typeof tbl.hx === 'number' ? tbl : tbl.getCollisionFootprint?.() || libraryTableSpecToFootprint(tbl);
    if (tblFp && obbFootprintsOverlap(fp, tblFp, LIBRARY_TABLE_LIMITS.ladderClearance)) {
      return { valid: false, reason: 'table', footprint: fp, collidedId: tblFp.id || tbl.id };
    }
  }

  for (let i = 0; i < customPlanters.length; i++) {
    const cp = customPlanters[i];
    if (!cp) continue;
    if (obbFootprintsOverlap(fp, cp, LADDER_LIMITS.customPlanterClearance)) {
      return { valid: false, reason: 'customPlanter', footprint: fp, collidedId: cp.id };
    }
  }

  return { valid: true, reason: 'ok', footprint: fp };
}

/**
 * 为书架梯搜索最近合法落位：
 * - `context.allowSnap !== false` 且原为挂靠态时：优先沿同书架导轨滑移，其次其他书架导轨，最后地面螺旋搜索；
 * - `context.allowSnap === false`（显式脱轨/自由旋转）时：严格只返回 `attachedShelfId: null` 的合法自由地面位姿。
 */
export function findValidLadderPlacement(templateSpec, context = {}) {
  const base = sanitizeLibraryLadder(templateSpec);
  const bookshelves = Array.isArray(context.bookshelves) ? context.bookshelves : [];
  const allowSnap = context.allowSnap !== false;

  if (allowSnap && base.attachedShelfId) {
    const host = bookshelves.find((s) => s && !s.userHidden && s.id === base.attachedShelfId);
    if (host) {
      const snappedBase = { ...base, ...computeLadderPoseOnShelf(host, base.railOffset, base.formId) };
      if (validateLadderPose(snappedBase, context).valid) return snappedBase;
      // 沿同一书架导轨左右试探合法滑移位
      const deltas = [-0.6, 0.6, -1.2, 1.2, -1.8, 1.8, 0];
      for (const delta of deltas) {
        const cand = { ...base, ...computeLadderPoseOnShelf(host, base.railOffset + delta, base.formId) };
        if (validateLadderPose(cand, context).valid) return cand;
      }
    }
  }

  // 测试当前自由坐标
  const freeBase = { ...base, attachedShelfId: null, railOffset: 0 };
  if (validateLadderPose(freeBase, context).valid) return freeBase;

  // 若允许磁吸且原状态为挂靠态，优先尝试挂靠至任意其他可用书架
  if (allowSnap && base.attachedShelfId) {
    for (let i = 0; i < bookshelves.length; i++) {
      const shelf = bookshelves[i];
      if (!shelf || shelf.userHidden) continue;
      for (const off of [0, -0.8, 0.8, -1.5, 1.5]) {
        const cand = { ...base, ...computeLadderPoseOnShelf(shelf, off, base.formId) };
        if (validateLadderPose(cand, context).valid) return cand;
      }
    }
  }

  // 螺旋搜索地面合法自由空位
  const radii = [0.36, 0.68, 1.1, 1.65, 2.3, 3.1, 4.1, 5.4, 7.0, 8.6, 11.0, 14.0];
  for (const rad of radii) {
    for (let k = 0; k < 24; k++) {
      const ang = (k / 24) * Math.PI * 2;
      const cand = {
        ...freeBase,
        x: Number(clampNum(freeBase.x + Math.cos(ang) * rad, 0, -LADDER_LIMITS.maxAbsX, LADDER_LIMITS.maxAbsX).toFixed(4)),
        z: Number(clampNum(freeBase.z + Math.sin(ang) * rad, 0, -LADDER_LIMITS.maxAbsZ, LADDER_LIMITS.maxAbsZ).toFixed(4)),
      };
      if (validateLadderPose(cand, context).valid) return cand;
    }
  }

  // 若允许磁吸且自由地面全满，兜底尝试挂靠可用书架
  if (allowSnap && !base.attachedShelfId) {
    for (let i = 0; i < bookshelves.length; i++) {
      const shelf = bookshelves[i];
      if (!shelf || shelf.userHidden) continue;
      for (const off of [0, -0.8, 0.8, -1.5, 1.5]) {
        const cand = { ...base, ...computeLadderPoseOnShelf(shelf, off, base.formId) };
        if (validateLadderPose(cand, context).valid) return cand;
      }
    }
  }

  return null;
}

