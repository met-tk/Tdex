/**
 * 动物装饰层与深海水波焦散的独立显隐与精细调节参数契约
 */

export const DEFAULT_FAUNA_PREFS = Object.freeze({
  showFish: true,
  showButterflies: true,
  showFeathers: true,
  showCaustics: true,
  fishCount: 4,
  fishSpread: 1.5,
  fishSpeed: 1.0,
  butterflyCount: 7,
  butterflyScale: 0.72,
  fishGlow: 1.15,
  butterflyGlow: 1.15,
  featherGlow: 1.15,
  causticsIntensity: 0.55,
  featherAirflow: 1.0,
});

export const FAUNA_PREF_LIMITS = Object.freeze({
  fishCount: { min: 2, max: 10, step: 1, defaultValue: 4 },
  fishSpread: { min: 0.35, max: 3.0, step: 0.05, defaultValue: 1.5 },
  fishSpeed: { min: 0.3, max: 2.0, step: 0.05, defaultValue: 1.0 },
  butterflyCount: { min: 1, max: 14, step: 1, defaultValue: 7 },
  butterflyScale: { min: 0.4, max: 1.4, step: 0.04, defaultValue: 0.72 },
  fishGlow: { min: 0.0, max: 2.2, step: 0.05, defaultValue: 1.15 },
  butterflyGlow: { min: 0.0, max: 2.2, step: 0.05, defaultValue: 1.15 },
  featherGlow: { min: 0.0, max: 2.2, step: 0.05, defaultValue: 1.15 },
  causticsIntensity: { min: 0.0, max: 2.0, step: 0.05, defaultValue: 0.55 },
  featherAirflow: { min: 0.2, max: 2.2, step: 0.05, defaultValue: 1.0 },
});

function clampSpecNum(val, spec) {
  if (!spec) return 1.0;
  if (
    val === null ||
    val === undefined ||
    typeof val === 'boolean' ||
    (typeof val !== 'number' && typeof val !== 'string') ||
    (typeof val === 'string' && val.trim() === '')
  ) {
    return spec.defaultValue;
  }
  const num = Number(val);
  if (!Number.isFinite(num)) return spec.defaultValue;
  return Math.min(spec.max, Math.max(spec.min, num));
}

export function sanitizeFaunaPrefs(raw = {}) {
  const src = raw && typeof raw === 'object' ? raw : {};
  const hasLegacyGlow =
    src.faunaGlow !== undefined &&
    src.faunaGlow !== null &&
    typeof src.faunaGlow !== 'boolean' &&
    String(src.faunaGlow).trim() !== '' &&
    Number.isFinite(Number(src.faunaGlow));
  const legacyGlow = hasLegacyGlow ? Number(src.faunaGlow) : undefined;

  return {
    showFish: typeof src.showFish === 'boolean' ? src.showFish : DEFAULT_FAUNA_PREFS.showFish,
    showButterflies:
      typeof src.showButterflies === 'boolean' ? src.showButterflies : DEFAULT_FAUNA_PREFS.showButterflies,
    showFeathers: typeof src.showFeathers === 'boolean' ? src.showFeathers : DEFAULT_FAUNA_PREFS.showFeathers,
    showCaustics: typeof src.showCaustics === 'boolean' ? src.showCaustics : DEFAULT_FAUNA_PREFS.showCaustics,
    fishCount: Math.round(clampSpecNum(src.fishCount, FAUNA_PREF_LIMITS.fishCount)),
    fishSpread: Number(clampSpecNum(src.fishSpread, FAUNA_PREF_LIMITS.fishSpread).toFixed(2)),
    fishSpeed: Number(clampSpecNum(src.fishSpeed, FAUNA_PREF_LIMITS.fishSpeed).toFixed(2)),
    butterflyCount: Math.round(clampSpecNum(src.butterflyCount, FAUNA_PREF_LIMITS.butterflyCount)),
    butterflyScale: Number(clampSpecNum(src.butterflyScale, FAUNA_PREF_LIMITS.butterflyScale).toFixed(2)),
    fishGlow: Number(
      clampSpecNum(src.fishGlow !== undefined ? src.fishGlow : legacyGlow, FAUNA_PREF_LIMITS.fishGlow).toFixed(2),
    ),
    butterflyGlow: Number(
      clampSpecNum(
        src.butterflyGlow !== undefined ? src.butterflyGlow : legacyGlow,
        FAUNA_PREF_LIMITS.butterflyGlow,
      ).toFixed(2),
    ),
    featherGlow: Number(
      clampSpecNum(
        src.featherGlow !== undefined ? src.featherGlow : legacyGlow,
        FAUNA_PREF_LIMITS.featherGlow,
      ).toFixed(2),
    ),
    causticsIntensity: Number(clampSpecNum(src.causticsIntensity, FAUNA_PREF_LIMITS.causticsIntensity).toFixed(2)),
    featherAirflow: Number(clampSpecNum(src.featherAirflow, FAUNA_PREF_LIMITS.featherAirflow).toFixed(2)),
  };
}
