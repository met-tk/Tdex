/**
 * Shared contract for Custom Flora Placement Studio (3D Freehand Path Brush Planting).
 */

export const STUDIO_MODES = Object.freeze({
  BRUSH: 'brush',
});

export const BRUSH_STYLES = Object.freeze({
  TROUGH: 'trough',
  POT: 'pot',
  MIXED: 'mixed',
});

export const PLANTER_KINDS = Object.freeze({
  TROUGH: 'trough',
  POT: 'pot',
});

export const CUSTOM_PLANTER_LIMITS = Object.freeze({
  maxCount: 96,
  minTroughLength: 1.2,
  maxTroughLength: 6.4,
  defaultTroughLength: 2.8,
  potSize: 0.86,
  troughWidth: 0.8,
  maxAbsX: 10000,
  maxAbsZ: 10000,
  shelfClearance: 0.205,
  siblingClearance: 0.06,
  ocHalfX: 2.02,
  ocHalfZ: 2.58,
});

function clampNum(val, fallback, min, max) {
  if (val === null || val === undefined || val === '') return Math.min(max, Math.max(min, fallback));
  const n = Number(val);
  if (!Number.isFinite(n)) return Math.min(max, Math.max(min, fallback));
  return Math.min(max, Math.max(min, n));
}

function normalizeAngleRad(rad) {
  let a = Number.isFinite(Number(rad)) ? Number(rad) : 0;
  const twoPi = Math.PI * 2;
  a = ((a + Math.PI) % twoPi + twoPi) % twoPi - Math.PI;
  return a;
}

export function sanitizeCustomPlanter(raw, fallbackIdx = 0) {
  if (!raw || typeof raw !== 'object') return null;
  const kind = raw.kind === PLANTER_KINDS.POT ? PLANTER_KINDS.POT : PLANTER_KINDS.TROUGH;
  const id =
    typeof raw.id === 'string' && raw.id.trim()
      ? raw.id.trim().slice(0, 64)
      : `cp-${fallbackIdx + 1}`;
  const x = clampNum(raw.x, 0, -CUSTOM_PLANTER_LIMITS.maxAbsX, CUSTOM_PLANTER_LIMITS.maxAbsX);
  const z = clampNum(raw.z, 0, -CUSTOM_PLANTER_LIMITS.maxAbsZ, CUSTOM_PLANTER_LIMITS.maxAbsZ);
  const rotY = normalizeAngleRad(raw.rotY ?? 0);
  const length =
    kind === PLANTER_KINDS.POT
      ? CUSTOM_PLANTER_LIMITS.potSize
      : clampNum(
          raw.length,
          CUSTOM_PLANTER_LIMITS.defaultTroughLength,
          CUSTOM_PLANTER_LIMITS.minTroughLength,
          CUSTOM_PLANTER_LIMITS.maxTroughLength,
        );
  const seedRaw = Number(raw.seed);
  const seed = Number.isFinite(seedRaw) ? Math.abs(Math.floor(seedRaw)) % 1000000 : 200 + fallbackIdx * 37;
  return {
    id,
    kind,
    x: Number(x.toFixed(4)),
    z: Number(z.toFixed(4)),
    rotY: Number(rotY.toFixed(5)),
    length: Number(length.toFixed(4)),
    seed,
  };
}

export function sanitizeCustomPlanters(list) {
  if (!Array.isArray(list)) return [];
  const out = [];
  const seen = new Set();
  for (let i = 0; i < list.length && out.length < CUSTOM_PLANTER_LIMITS.maxCount; i++) {
    const item = sanitizeCustomPlanter(list[i], i);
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

export function customPlanterToFootprint(spec) {
  const isPot = spec.kind === PLANTER_KINDS.POT;
  const hx = isPot ? CUSTOM_PLANTER_LIMITS.potSize * 0.5 : CUSTOM_PLANTER_LIMITS.troughWidth * 0.5;
  const hz = isPot ? CUSTOM_PLANTER_LIMITS.potSize * 0.5 : spec.length * 0.5;
  return {
    id: spec.id,
    kind: spec.kind,
    x: spec.x,
    z: spec.z,
    rotY: spec.rotY,
    hx,
    hz,
    topY: 0.54,
  };
}

export function nextCustomPlanterId(prefix = 'cp') {
  return `${prefix}-${Date.now().toString(36)}-${Math.floor(Math.random() * 1e6).toString(36)}`;
}
