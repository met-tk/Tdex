import * as THREE from 'three';

export const TAU = Math.PI * 2;
export const CRUISE_SECONDS = 58;

export const ALTITUDE_CONFIG = Object.freeze({
  leftX: -1.65,
  rightX: 5.25,
  // 左侧平滑攀升至镜头近景（y ≈ 8.25，距主相机 11.46 约 3.2 单位，安全不裁剪）；右侧舒缓下潜至 y ≈ 1.28 钻入叶冠下方
  leftHighY: 7.95,
  rightLowY: 1.28,
  minSafeY: 1.05,
  maxSafeY: 8.85,
  maxWorldX: 5.55,
});

/**
 * C∞ 无穷可微平滑软限幅：彻底避免硬 clamp/Math.min 在导数处产生的折角与转向瞬跳。
 */
function softUpperBound(value, limit, softness = 0.35) {
  const k = Math.max(0.05, softness);
  const diff = (limit - value) / k;
  if (diff > 24) return value;
  if (diff < -24) return limit;
  return limit - k * Math.log(1 + Math.exp(diff));
}

function softLowerBound(value, limit, softness = 0.28) {
  const k = Math.max(0.05, softness);
  const diff = (value - limit) / k;
  if (diff > 24) return value;
  if (diff < -24) return limit;
  return limit + k * Math.log(1 + Math.exp(diff));
}

/**
 * 游鱼躯干正弦摆动：头部锚定（x >= 1.08 处归零），向尾鳍渐强。
 */
export function fishSpine(x, time) {
  const t = Math.max(0, Math.min(1.7, (1.08 - x) / 2.18));
  return Math.sin(t * 3.7 - time * 2.3) * 0.13 * t * t;
}

/**
 * 连续单调且二阶平滑的“左高右低”高度场：
 * 采用五次 S 曲线（quintic smootherstep），在左右极值处一阶/二阶导数平滑归零，
 * 避免进入右侧树叶区时出现生硬折平或骤升。
 */
export function altitudeForX(x) {
  const span = ALTITUDE_CONFIG.rightX - ALTITUDE_CONFIG.leftX;
  const u = THREE.MathUtils.clamp((x - ALTITUDE_CONFIG.leftX) / span, 0, 1);
  // 平滑五次 S 曲线 + 适度前倾，使鱼群在进入 x >= 3.2 树叶边缘时已自然平缓潜至 y <= 2.15 之下，无需任何硬折平限位
  const shaped = Math.pow(u, 0.72);
  const quintic = shaped * shaped * shaped * (shaped * (shaped * 6 - 15) + 10);
  const blend = 0.2 * shaped + 0.8 * quintic;
  return THREE.MathUtils.lerp(ALTITUDE_CONFIG.leftHighY, ALTITUDE_CONFIG.rightLowY, blend);
}

// 光滑均匀采样的非对称八字形（∞）闭合巡游主路径：
// - 全部相邻控制点间距均衡、无急折尖角，左侧大环贴近镜头掠过，右侧小环舒展圆润地穿行于悬垂叶冠之下
const RAW_FIGURE8_POINTS = [
  // 交叉点 -> 向左上平缓攀升入左侧大环（上支）
  [1.45, altitudeForX(1.45) + 0.22, -0.18],
  [0.32, altitudeForX(0.32) + 0.12, -0.88],
  [-0.78, altitudeForX(-0.78), -1.04],
  [-1.44, altitudeForX(-1.44), -0.48],
  [-1.62, altitudeForX(-1.62), 0.34],
  [-1.44, altitudeForX(-1.44), 1.18],
  [-0.84, altitudeForX(-0.84), 1.72],
  [0.08, altitudeForX(0.08) - 0.06, 1.52],
  [0.86, altitudeForX(0.86) - 0.14, 0.78],
  // 交叉点 -> 向右上舒缓俯冲入右侧树叶下方小环（下支）
  [1.72, altitudeForX(1.72) - 0.22, -0.18],
  [3.05, altitudeForX(3.05) - 0.08, -0.88],
  [4.32, altitudeForX(4.32), -0.62],
  [5.08, altitudeForX(5.08), 0.32],
  [4.92, altitudeForX(4.92), 1.38],
  [3.92, altitudeForX(3.92), 1.84],
  [2.68, altitudeForX(2.68) + 0.08, 1.14],
];

export const cruiseCurve = new THREE.CatmullRomCurve3(
  RAW_FIGURE8_POINTS.map(([x, y, z]) => new THREE.Vector3(x, y, z)),
  true,
  'centripetal',
);
cruiseCurve.arcLengthDivisions = 2048;

const wrap01 = (value) => ((value % 1) + 1) % 1;

/**
 * 大鱼领游 + 小鱼错落舒展尾随编队（共 10 席形态/配色各异的锦鲤变体，默认启用前 4 条）
 */
export const SCHOOL = Object.freeze([
  {
    id: 'sakura-alpha',
    role: 'leader',
    scale: 0.76,
    detail: 1.0,
    phase: 0.0,
    speed: 0.96,
    lag: 0.0,
    lateralOffset: 0.0,
    lateralDrift: 0.08,
    lateralCycles: 2,
    lateralPhase: 0.3,
    verticalOffset: 0.1,
    verticalDrift: 0.06,
    verticalCycles: 2,
    verticalPhase: 0.7,
    morph: { tailLengthScale: 1.28, finSpreadScale: 1.14, bodyWidthScale: 1.06, bodyLengthScale: 1.04 },
    palette: {
      bodyTint: '#fff0fa',
      finTint: '#f8c8ea',
      emissive: '#f2a8d2',
      finEmissive: '#ffd2ee',
      rimColor: '#ff8cc8',
      patternType: 1,
      patternColor: '#ff709e',
      patternStrength: 0.32,
    },
  },
  {
    id: 'gilded-escort',
    role: 'escort',
    scale: 0.48,
    detail: 0.72,
    phase: 1.4,
    speed: 1.08,
    lag: 0.056,
    lateralOffset: -0.34,
    lateralDrift: 0.1,
    lateralCycles: 2,
    lateralPhase: 1.9,
    verticalOffset: -0.18,
    verticalDrift: 0.08,
    verticalCycles: 2,
    verticalPhase: 2.6,
    morph: { tailLengthScale: 1.12, finSpreadScale: 1.06, bodyWidthScale: 0.98, bodyLengthScale: 1.0 },
    palette: {
      bodyTint: '#ffe3ad',
      finTint: '#ffecc2',
      emissive: '#f2b866',
      finEmissive: '#ffe09c',
      rimColor: '#ffbf64',
      patternType: 2,
      patternColor: '#e8682c',
      patternStrength: 0.42,
    },
  },
  {
    id: 'celadon-porcelain',
    role: 'follower',
    scale: 0.36,
    detail: 0.64,
    phase: 2.9,
    speed: 1.16,
    lag: 0.088,
    lateralOffset: 0.34,
    lateralDrift: 0.11,
    lateralCycles: 2,
    lateralPhase: 4.1,
    verticalOffset: 0.2,
    verticalDrift: 0.08,
    verticalCycles: 2,
    verticalPhase: 1.2,
    morph: { tailLengthScale: 1.04, finSpreadScale: 1.0, bodyWidthScale: 0.88, bodyLengthScale: 1.02 },
    palette: {
      bodyTint: '#dcf7f6',
      finTint: '#c8f1fa',
      emissive: '#82d8e8',
      finEmissive: '#b6f2ff',
      rimColor: '#76e4ff',
      patternType: 3,
      patternColor: '#3a9db8',
      patternStrength: 0.36,
    },
  },
  {
    id: 'twilight-fantail',
    role: 'follower',
    scale: 0.31,
    detail: 0.6,
    phase: 4.3,
    speed: 1.22,
    lag: 0.124,
    lateralOffset: -0.16,
    lateralDrift: 0.11,
    lateralCycles: 2,
    lateralPhase: 0.8,
    verticalOffset: 0.22,
    verticalDrift: 0.08,
    verticalCycles: 2,
    verticalPhase: 4.5,
    morph: { tailLengthScale: 1.2, finSpreadScale: 1.24, bodyWidthScale: 1.08, bodyLengthScale: 0.9 },
    palette: {
      bodyTint: '#e8d8ff',
      finTint: '#dbc6ff',
      emissive: '#b68ef2',
      finEmissive: '#dec4ff',
      rimColor: '#c290ff',
      patternType: 1,
      patternColor: '#7e56c2',
      patternStrength: 0.34,
    },
  },
  {
    id: 'vermilion-calico',
    role: 'follower',
    scale: 0.26,
    detail: 0.56,
    phase: 5.5,
    speed: 1.28,
    lag: 0.158,
    lateralOffset: 0.4,
    lateralDrift: 0.1,
    lateralCycles: 3,
    lateralPhase: 3.0,
    verticalOffset: -0.2,
    verticalDrift: 0.08,
    verticalCycles: 2,
    verticalPhase: 2.1,
    morph: { tailLengthScale: 0.94, finSpreadScale: 0.95, bodyWidthScale: 0.92, bodyLengthScale: 0.96 },
    palette: {
      bodyTint: '#fff5e4',
      finTint: '#ffd8be',
      emissive: '#e69878',
      finEmissive: '#ffd2b4',
      rimColor: '#ff8a68',
      patternType: 4,
      patternColor: '#d93d28',
      patternStrength: 0.52,
    },
  },
  {
    id: 'azure-fry',
    role: 'fry',
    scale: 0.22,
    detail: 0.52,
    phase: 0.9,
    speed: 1.36,
    lag: 0.194,
    lateralOffset: -0.36,
    lateralDrift: 0.1,
    lateralCycles: 3,
    lateralPhase: 5.2,
    verticalOffset: -0.05,
    verticalDrift: 0.07,
    verticalCycles: 2,
    verticalPhase: 3.7,
    morph: { tailLengthScale: 0.92, finSpreadScale: 0.94, bodyWidthScale: 0.84, bodyLengthScale: 0.95 },
    palette: {
      bodyTint: '#cce8ff',
      finTint: '#c2e4ff',
      emissive: '#78b8f0',
      finEmissive: '#b8e2ff',
      rimColor: '#72c8ff',
      patternType: 3,
      patternColor: '#3b7ad9',
      patternStrength: 0.34,
    },
  },
  {
    id: 'peach-fry',
    role: 'fry',
    scale: 0.19,
    detail: 0.5,
    phase: 3.6,
    speed: 1.44,
    lag: 0.23,
    lateralOffset: 0.16,
    lateralDrift: 0.1,
    lateralCycles: 3,
    lateralPhase: 2.4,
    verticalOffset: 0.08,
    verticalDrift: 0.07,
    verticalCycles: 2,
    verticalPhase: 5.4,
    morph: { tailLengthScale: 0.9, finSpreadScale: 0.92, bodyWidthScale: 0.86, bodyLengthScale: 0.94 },
    palette: {
      bodyTint: '#ffe2d4',
      finTint: '#ffeadc',
      emissive: '#f2a486',
      finEmissive: '#ffd8c4',
      rimColor: '#ffaa88',
      patternType: 2,
      patternColor: '#f06e62',
      patternStrength: 0.36,
    },
  },
  {
    id: 'tancho-pearl',
    role: 'follower',
    scale: 0.28,
    detail: 0.56,
    phase: 2.1,
    speed: 1.24,
    lag: 0.106,
    lateralOffset: 0.12,
    lateralDrift: 0.09,
    lateralCycles: 2,
    lateralPhase: 1.1,
    verticalOffset: -0.22,
    verticalDrift: 0.07,
    verticalCycles: 2,
    verticalPhase: 0.4,
    morph: { tailLengthScale: 1.08, finSpreadScale: 1.04, bodyWidthScale: 0.95, bodyLengthScale: 0.98 },
    palette: {
      bodyTint: '#fffcf7',
      finTint: '#fff0ea',
      emissive: '#e6cad2',
      finEmissive: '#ffe6e0',
      rimColor: '#ffadc4',
      patternType: 5,
      patternColor: '#df2f38',
      patternStrength: 0.65,
    },
  },
  {
    id: 'jade-minnow',
    role: 'fry',
    scale: 0.23,
    detail: 0.52,
    phase: 4.8,
    speed: 1.34,
    lag: 0.264,
    lateralOffset: -0.26,
    lateralDrift: 0.1,
    lateralCycles: 2,
    lateralPhase: 4.8,
    verticalOffset: 0.15,
    verticalDrift: 0.07,
    verticalCycles: 2,
    verticalPhase: 1.6,
    morph: { tailLengthScale: 0.98, finSpreadScale: 0.98, bodyWidthScale: 0.85, bodyLengthScale: 0.98 },
    palette: {
      bodyTint: '#cef6e4',
      finTint: '#c8f8eb',
      emissive: '#6ed4b4',
      finEmissive: '#aef5df',
      rimColor: '#66f0c8',
      patternType: 3,
      patternColor: '#2c9b82',
      patternStrength: 0.32,
    },
  },
  {
    id: 'indigo-fry',
    role: 'fry',
    scale: 0.2,
    detail: 0.5,
    phase: 1.2,
    speed: 1.4,
    lag: 0.298,
    lateralOffset: 0.3,
    lateralDrift: 0.1,
    lateralCycles: 3,
    lateralPhase: 3.5,
    verticalOffset: -0.1,
    verticalDrift: 0.07,
    verticalCycles: 2,
    verticalPhase: 2.9,
    morph: { tailLengthScale: 0.95, finSpreadScale: 1.05, bodyWidthScale: 0.88, bodyLengthScale: 0.93 },
    palette: {
      bodyTint: '#dad6ff',
      finTint: '#d6d4ff',
      emissive: '#948cf2',
      finEmissive: '#c8c4ff',
      rimColor: '#9c94ff',
      patternType: 1,
      patternColor: '#564ec2',
      patternStrength: 0.38,
    },
  },
]);

/**
 * 14 席多品种精致小蝴蝶编队配置（约 80% 围绕边缘植物花叶，约 20% 小概率漫游他处）
 */
export const BUTTERFLY_SPECS = Object.freeze([
  {
    id: 'bf-morpho-flora-1',
    species: 'morpho',
    nearFlora: true,
    floraAnchor: { edgeInset: 1.85, along: -1.85, y: 2.75 },
    wingTint: '#bce8ff',
    accentTint: '#4888e8',
    emissive: '#76d4ff',
    scale: 0.3,
    anchor: [4.82, 2.75, -1.85],
    amp: [0.46, 0.26, 0.44],
    speed: 0.42,
    flapSpeed: 9.2,
    phase: 0.2,
  },
  {
    id: 'bf-swallowtail-flora-2',
    species: 'swallowtail',
    nearFlora: true,
    floraAnchor: { edgeInset: 2.15, along: 0.15, y: 3.55 },
    wingTint: '#ffe2a6',
    accentTint: '#e68438',
    emissive: '#ffc46e',
    scale: 0.33,
    anchor: [4.52, 3.55, 0.15],
    amp: [0.44, 0.28, 0.48],
    speed: 0.36,
    flapSpeed: 8.1,
    phase: 1.6,
  },
  {
    id: 'bf-violet-flora-3',
    species: 'violet',
    nearFlora: true,
    floraAnchor: { edgeInset: 2.65, along: 1.48, y: 2.15 },
    wingTint: '#e6d8ff',
    accentTint: '#8e64d6',
    emissive: '#c49cff',
    scale: 0.27,
    anchor: [4.02, 2.15, 1.48],
    amp: [0.42, 0.22, 0.4],
    speed: 0.48,
    flapSpeed: 10.0,
    phase: 2.9,
  },
  {
    id: 'bf-jade-flora-4',
    species: 'glasswing',
    nearFlora: true,
    floraAnchor: { edgeInset: 1.45, along: -0.78, y: 2.35 },
    wingTint: '#d0faec',
    accentTint: '#48b89c',
    emissive: '#7cf2d2',
    scale: 0.25,
    anchor: [5.22, 2.35, -0.78],
    amp: [0.4, 0.24, 0.42],
    speed: 0.46,
    flapSpeed: 9.8,
    phase: 4.1,
  },
  {
    id: 'bf-sakura-flora-5',
    species: 'silkMoth',
    nearFlora: true,
    floraAnchor: { edgeInset: 2.95, along: -1.12, y: 3.18 },
    wingTint: '#ffdce8',
    accentTint: '#e26a98',
    emissive: '#ff9ec8',
    scale: 0.28,
    anchor: [3.72, 3.18, -1.12],
    amp: [0.48, 0.24, 0.42],
    speed: 0.39,
    flapSpeed: 8.8,
    phase: 5.2,
  },
  {
    id: 'bf-indigo-flora-6',
    species: 'morpho',
    nearFlora: true,
    floraAnchor: { edgeInset: 1.95, along: 2.45, y: 2.05 },
    wingTint: '#cfd6ff',
    accentTint: '#5058c4',
    emissive: '#8fa0ff',
    scale: 0.24,
    anchor: [4.72, 2.05, 2.45],
    amp: [0.38, 0.22, 0.42],
    speed: 0.5,
    flapSpeed: 10.6,
    phase: 0.9,
  },
  {
    id: 'bf-amber-roamer-1',
    species: 'swallowtail',
    nearFlora: false,
    wingTint: '#ffebc2',
    accentTint: '#d47c44',
    emissive: '#ffd288',
    scale: 0.26,
    anchor: [-2.45, 2.28, 0.65],
    amp: [0.54, 0.22, 0.46],
    speed: 0.44,
    flapSpeed: 9.4,
    phase: 3.4,
  },
  {
    id: 'bf-coral-flora-7',
    species: 'silkMoth',
    nearFlora: true,
    floraAnchor: { edgeInset: 1.55, along: -2.65, y: 2.92 },
    wingTint: '#ffe0d0',
    accentTint: '#e06c58',
    emissive: '#ffaa8c',
    scale: 0.26,
    anchor: [5.12, 2.92, -2.65],
    amp: [0.38, 0.25, 0.42],
    speed: 0.41,
    flapSpeed: 9.0,
    phase: 4.7,
  },
  {
    id: 'bf-glass-flora-8',
    species: 'glasswing',
    nearFlora: true,
    floraAnchor: { edgeInset: 2.35, along: 0.78, y: 1.88 },
    wingTint: '#dff8ff',
    accentTint: '#62a8d8',
    emissive: '#94e0ff',
    scale: 0.24,
    anchor: [4.32, 1.88, 0.78],
    amp: [0.42, 0.2, 0.38],
    speed: 0.47,
    flapSpeed: 10.4,
    phase: 2.2,
  },
  {
    id: 'bf-violet-flora-9',
    species: 'violet',
    nearFlora: true,
    floraAnchor: { edgeInset: 1.65, along: 1.82, y: 3.35 },
    wingTint: '#e4d4ff',
    accentTint: '#9a6ad8',
    emissive: '#c89eff',
    scale: 0.25,
    anchor: [5.02, 3.35, 1.82],
    amp: [0.4, 0.24, 0.44],
    speed: 0.43,
    flapSpeed: 9.6,
    phase: 1.1,
  },
  {
    id: 'bf-sakura-roamer-2',
    species: 'silkMoth',
    nearFlora: false,
    wingTint: '#ffdcf0',
    accentTint: '#d866a0',
    emissive: '#ffa6d4',
    scale: 0.24,
    anchor: [-1.85, 3.05, -2.05],
    amp: [0.5, 0.22, 0.36],
    speed: 0.4,
    flapSpeed: 9.1,
    phase: 0.6,
  },
  {
    id: 'bf-gold-flora-10',
    species: 'swallowtail',
    nearFlora: true,
    floraAnchor: { edgeInset: 2.55, along: -2.2, y: 2.25 },
    wingTint: '#fff0be',
    accentTint: '#d69838',
    emissive: '#ffda78',
    scale: 0.27,
    anchor: [4.12, 2.25, -2.2],
    amp: [0.44, 0.22, 0.38],
    speed: 0.38,
    flapSpeed: 8.6,
    phase: 5.8,
  },
  {
    id: 'bf-morpho-flora-11',
    species: 'morpho',
    nearFlora: true,
    floraAnchor: { edgeInset: 1.35, along: 0.92, y: 4.05 },
    wingTint: '#c2eaff',
    accentTint: '#3e84dc',
    emissive: '#7cd8ff',
    scale: 0.24,
    anchor: [5.32, 4.05, 0.92],
    amp: [0.38, 0.24, 0.44],
    speed: 0.42,
    flapSpeed: 9.5,
    phase: 3.1,
  },
  {
    id: 'bf-jade-roamer-3',
    species: 'glasswing',
    nearFlora: false,
    wingTint: '#d6fce8',
    accentTint: '#4ab68a',
    emissive: '#88f4c8',
    scale: 0.22,
    anchor: [0.95, 2.1, 2.45],
    amp: [0.46, 0.2, 0.38],
    speed: 0.5,
    flapSpeed: 10.6,
    phase: 2.5,
  },
]);

const FLORA_LAYOUT_SIDES = Object.freeze({
  right: ['right'],
  left: ['left'],
  top: ['top'],
  bottom: ['bottom'],
  sides: ['right', 'left'],
  topBottom: ['top', 'bottom'],
  bottomRight: ['right', 'bottom'],
  all: ['right', 'left', 'top', 'bottom'],
});

function resolveFloraAnchor(spec, index, floraLayout = 'right') {
  if (!spec.nearFlora || !spec.floraAnchor) {
    return spec.anchor;
  }
  const sides = FLORA_LAYOUT_SIDES[floraLayout] || FLORA_LAYOUT_SIDES.right;
  const side = sides[index % sides.length];
  const { edgeInset, along, y } = spec.floraAnchor;
  if (side === 'left') {
    return [-(6.67 - edgeInset), y, along];
  }
  if (side === 'top') {
    return [along * 1.15, y, -(4.65 - edgeInset * 0.62)];
  }
  if (side === 'bottom') {
    return [along * 1.15, y, 4.45 - edgeInset * 0.62];
  }
  return [6.67 - edgeInset, y, along];
}

export function cruisePoint(progress, out = new THREE.Vector3()) {
  const p = cruiseCurve.getPointAt(wrap01(progress));
  return out.copy(p);
}

const _pBase = new THREE.Vector3();
const _pPrev = new THREE.Vector3();
const _pNext = new THREE.Vector3();
const _posA = new THREE.Vector3();
const _posB = new THREE.Vector3();
const _posC = new THREE.Vector3();
const _posD = new THREE.Vector3();
const _dirA = new THREE.Vector3();
const _dirPrev = new THREE.Vector3();
const _dirNext = new THREE.Vector3();

/**
 * 计算第 index 条鱼在给定相位时间 swimTime 下的 C∞ 丝滑世界坐标：
 * - 全部边界与高度约束均采用无穷可微软约束，零硬折角、零内弯尖点（swallowtail cusp）、零速度突变。
 */
export function schoolPosition(swimTime, index, out = new THREE.Vector3(), spreadScale = 1.5) {
  const fish = SCHOOL[index];
  const spread = THREE.MathUtils.clamp(Number.isFinite(spreadScale) ? spreadScale : 1.5, 0.3, 3.0);
  // 前后间距随 spread 完整伸展至 3.0；横向与垂直错层采用 C∞ 柔和饱和限幅，保证高间距下仍丝滑无内弯折返
  const transverseSpread = softUpperBound(spread, 1.62, 0.42);
  const u = wrap01(swimTime / CRUISE_SECONDS - fish.lag * spread);
  const theta = u * TAU;

  cruisePoint(u, _pBase);
  // 使用适度宽窗差分获取平滑无抖动的水平法向量，彻底避免弯曲处法线突变导致的内弯折返
  cruisePoint(u - 0.006, _pPrev);
  cruisePoint(u + 0.006, _pNext);

  let tx = _pNext.x - _pPrev.x;
  let tz = _pNext.z - _pPrev.z;
  const tLen = Math.hypot(tx, tz) || 1;
  tx /= tLen;
  tz /= tLen;
  const nx = -tz;
  const nz = tx;

  // 在右侧小环与左侧高空近景平滑收窄横向展宽，保证平行轨道绝不发生内弯自交尖点且稳落视锥内
  const rightCanopyFactor = THREE.MathUtils.smoothstep(_pBase.x, 1.4, 4.5);
  const highLensFactor = THREE.MathUtils.smoothstep(_pBase.y, 4.8, 8.1);
  const lateralCap =
    THREE.MathUtils.lerp(1.0, 0.48, rightCanopyFactor) *
    THREE.MathUtils.lerp(1.0, 0.54, highLensFactor) *
    (0.55 + 0.45 * transverseSpread);
  const lateral =
    (fish.lateralOffset + Math.sin(theta * fish.lateralCycles + fish.lateralPhase) * fish.lateralDrift) * lateralCap;

  const rawX = _pBase.x + nx * lateral;
  const x = softUpperBound(rawX, ALTITUDE_CONFIG.maxWorldX, 0.42);
  const z = _pBase.z + nz * lateral;

  // 直接沿主曲线平滑高度叠加温和垂直错层（全部 C∞ 光滑，不使用硬性 Math.min 天花板）
  const verticalCap = THREE.MathUtils.lerp(1.0, 0.32, rightCanopyFactor) * (0.58 + 0.42 * transverseSpread);
  const vOff =
    (fish.verticalOffset + Math.sin(theta * fish.verticalCycles + fish.verticalPhase) * fish.verticalDrift) *
    verticalCap;

  const rawY = _pBase.y + vOff;
  const y = softUpperBound(
    softLowerBound(rawY, ALTITUDE_CONFIG.minSafeY, 0.25),
    ALTITUDE_CONFIG.maxSafeY,
    0.35,
  );

  return out.set(x, y, z);
}

/**
 * 求解第 index 条鱼的平滑 3D 位姿与弯身转向曲率（turnBend / pitchBend）：
 * - 通过对称平滑差分窗求切线与前后曲率，使偏航、俯仰、压身侧倾与鱼身弯曲自然浑然一体。
 */
export function schoolPose(swimTime, index, spreadScale = 1.5) {
  const dtVel = 0.08;
  const dtTurn = 0.42;

  schoolPosition(swimTime, index, _posA, spreadScale);
  schoolPosition(swimTime - dtVel, index, _posB, spreadScale);
  schoolPosition(swimTime + dtVel, index, _posC, spreadScale);
  _dirA.subVectors(_posC, _posB);
  if (_dirA.lengthSq() > 1e-10) {
    _dirA.normalize();
  } else {
    _dirA.set(1, 0, 0);
  }

  // 对称前后方向矢量估算平滑转向角曲率，驱动侧倾 roll 与鱼身弯曲 turnBend
  schoolPosition(swimTime - dtTurn, index, _posB, spreadScale);
  schoolPosition(swimTime + dtTurn, index, _posD, spreadScale);
  _dirPrev.subVectors(_posA, _posB);
  _dirNext.subVectors(_posD, _posA);
  if (_dirPrev.lengthSq() > 1e-10) _dirPrev.normalize();
  else _dirPrev.copy(_dirA);
  if (_dirNext.lengthSq() > 1e-10) _dirNext.normalize();
  else _dirNext.copy(_dirA);

  // 水平面有符号转弯角（左转为正，右转为负）
  const turnYaw = Math.atan2(
    _dirPrev.x * _dirNext.z - _dirPrev.z * _dirNext.x,
    _dirPrev.x * _dirNext.x + _dirPrev.z * _dirNext.z,
  );
  const turnPitch = THREE.MathUtils.clamp(_dirNext.y - _dirPrev.y, -0.5, 0.5);

  return {
    x: _posA.x,
    y: _posA.y,
    z: _posA.z,
    yaw: Math.atan2(-_dirA.z, _dirA.x),
    pitch: Math.asin(THREE.MathUtils.clamp(_dirA.y, -0.92, 0.92)),
    roll: THREE.MathUtils.clamp(turnYaw * 0.72, -0.22, 0.22),
    // 同号弯曲：左转（turnYaw<0）尾向 -Z 内弯、右转（turnYaw>0）尾向 +Z 内弯，贴合真实圆弧轨迹
    turnBend: THREE.MathUtils.clamp(turnYaw * 0.85, -0.38, 0.38),
    pitchBend: THREE.MathUtils.clamp(turnPitch * 0.48, -0.2, 0.2),
  };
}

/**
 * 计算第 index 只蝴蝶在给定时刻与植物布局下的轻盈漫游位姿。
 */
export function butterflyPoseAt(time, index, floraLayout = 'right') {
  const sp = BUTTERFLY_SPECS[index] || BUTTERFLY_SPECS[0];
  const anchor = resolveFloraAnchor(sp, index, floraLayout);
  const t = time * sp.speed + sp.phase;
  const x = anchor[0] + Math.sin(t) * sp.amp[0] + Math.cos(t * 0.57 + sp.phase) * sp.amp[0] * 0.32;
  const y = anchor[1] + Math.sin(t * 1.68 + sp.phase * 0.7) * sp.amp[1];
  const z = anchor[2] + Math.cos(t * 0.84) * sp.amp[2] + Math.sin(t * 0.49) * sp.amp[2] * 0.25;

  const dx = Math.cos(t) * sp.amp[0] - Math.sin(t * 0.57 + sp.phase) * sp.amp[0] * 0.1824;
  const dz = -Math.sin(t * 0.84) * sp.amp[2] * 0.84 + Math.cos(t * 0.49) * sp.amp[2] * 0.1225;
  const heading = Math.atan2(-dx, -dz);

  return {
    x,
    y,
    z,
    pitch: 0.12 * Math.sin(t * 1.25),
    yaw: heading,
    roll: 0.16 * Math.cos(t * 0.95),
  };
}

export function butterflyPose(time, floraLayout = 'right') {
  return butterflyPoseAt(time, 0, floraLayout);
}
