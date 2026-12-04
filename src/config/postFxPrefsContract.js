/**
 * 随四时光照自适应的后期润色与三维空间氛围特效细分调节契约
 */

export const DEFAULT_POST_FX_TUNING = Object.freeze({
  postFxIntensity: 1.0,
  fxSaturation: 1.0,
  fxVibrance: 1.0,
  fxContrast: 1.0,
  fxSplitTone: 1.0,
  fxBloom: 1.0,
  fxSunbeam: 1.0,
  fxDust: 1.0,
});

export const POST_FX_TUNING_LIMITS = Object.freeze({
  postFxIntensity: { min: 0.0, max: 2.0, step: 0.05, defaultValue: 1.0 },
  fxSaturation: { min: 0.0, max: 2.0, step: 0.05, defaultValue: 1.0 },
  fxVibrance: { min: 0.0, max: 2.0, step: 0.05, defaultValue: 1.0 },
  fxContrast: { min: 0.75, max: 1.35, step: 0.01, defaultValue: 1.0 },
  fxSplitTone: { min: 0.0, max: 2.0, step: 0.05, defaultValue: 1.0 },
  fxBloom: { min: 0.0, max: 2.5, step: 0.05, defaultValue: 1.0 },
  fxSunbeam: { min: 0.0, max: 2.5, step: 0.05, defaultValue: 1.0 },
  fxDust: { min: 0.0, max: 2.5, step: 0.05, defaultValue: 1.0 },
});

export const SETTINGS_SLIDER_TABS = Object.freeze([
  'color',
  'atmosphere',
  'tyndall',
  'pixel',
  'flora',
  'fauna',
  'camera',
]);

export const PIXEL_FX_MODES = Object.freeze(['gaussian', 'bayer', 'stipple']);

export const DEFAULT_PIXEL_FX = Object.freeze({
  pixelEnabled: false,
  pixelMode: 'gaussian',
  pixelSize: 3.5,
  pixelScatter: 0.65,
  pixelGrain: 0.35,
  pixelColorDepth: 14,
  pixelGrid: 0.15,
});

export const PIXEL_FX_LIMITS = Object.freeze({
  pixelSize: { min: 1.0, max: 10.0, step: 0.5, defaultValue: 3.5 },
  pixelScatter: { min: 0.0, max: 1.5, step: 0.05, defaultValue: 0.65 },
  pixelGrain: { min: 0.0, max: 1.0, step: 0.05, defaultValue: 0.35 },
  pixelColorDepth: { min: 4, max: 32, step: 1, defaultValue: 14 },
  pixelGrid: { min: 0.0, max: 1.0, step: 0.05, defaultValue: 0.15 },
});

export const DEFAULT_TYNDALL_LIGHT = Object.freeze({
  tyndallEnabled: true,
  tyndallIntensity: 1.0,
  tyndallAzimuthDeg: -145,
  tyndallTiltDeg: 38,
  tyndallSpread: 1.0,
  tyndallScatter: 1.0,
});

export const TYNDALL_LIGHT_LIMITS = Object.freeze({
  tyndallIntensity: { min: 0.0, max: 2.5, step: 0.05, defaultValue: 1.0 },
  tyndallAzimuthDeg: { min: -180, max: 180, step: 1, defaultValue: -145 },
  tyndallTiltDeg: { min: 12, max: 68, step: 1, defaultValue: 38 },
  tyndallSpread: { min: 0.4, max: 2.0, step: 0.05, defaultValue: 1.0 },
  tyndallScatter: { min: 0.2, max: 2.2, step: 0.05, defaultValue: 1.0 },
});

export const TYNDALL_DIRECTION_PRESETS = Object.freeze([
  { id: 'nw', azimuthDeg: -145, tiltDeg: 38 },
  { id: 'ne', azimuthDeg: -35, tiltDeg: 38 },
  { id: 'sw', azimuthDeg: 145, tiltDeg: 38 },
  { id: 'se', azimuthDeg: 35, tiltDeg: 38 },
]);

function clampFieldFromSpec(val, spec) {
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

function clampTuningField(val, key) {
  return clampFieldFromSpec(val, POST_FX_TUNING_LIMITS[key]);
}

function clampTyndallField(val, key) {
  return clampFieldFromSpec(val, TYNDALL_LIGHT_LIMITS[key]);
}

function clampPixelField(val, key) {
  return clampFieldFromSpec(val, PIXEL_FX_LIMITS[key]);
}

function normalizeAzimuthDeg(deg) {
  const num = Number(deg);
  if (!Number.isFinite(num)) return DEFAULT_TYNDALL_LIGHT.tyndallAzimuthDeg;
  let a = ((num + 180) % 360 + 360) % 360 - 180;
  if (a === -180 && num > 0) a = 180;
  return Math.round(a);
}

export function computeTyndallAnglesFromSunPos(sunPos) {
  const sx = Number(sunPos?.[0]);
  const sy = Number(sunPos?.[1]);
  const sz = Number(sunPos?.[2]);
  if (!Number.isFinite(sx) || !Number.isFinite(sy) || !Number.isFinite(sz)) {
    return {
      tyndallAzimuthDeg: DEFAULT_TYNDALL_LIGHT.tyndallAzimuthDeg,
      tyndallTiltDeg: DEFAULT_TYNDALL_LIGHT.tyndallTiltDeg,
    };
  }
  const horiz = Math.hypot(sx, sz);
  const rawAzimuth = (Math.atan2(sz, sx) * 180) / Math.PI;
  const rawTilt = (Math.atan2(horiz, Math.max(1.0, sy)) * 180) / Math.PI;
  const tiltSpec = TYNDALL_LIGHT_LIMITS.tyndallTiltDeg;
  return {
    tyndallAzimuthDeg: normalizeAzimuthDeg(rawAzimuth),
    tyndallTiltDeg: Math.min(tiltSpec.max, Math.max(tiltSpec.min, Math.round(Math.max(24, rawTilt)))),
  };
}

export function sanitizeTyndallLight(raw = {}) {
  const src = raw && typeof raw === 'object' ? raw : {};
  return {
    tyndallEnabled:
      typeof src.tyndallEnabled === 'boolean' ? src.tyndallEnabled : DEFAULT_TYNDALL_LIGHT.tyndallEnabled,
    tyndallIntensity: clampTyndallField(src.tyndallIntensity, 'tyndallIntensity'),
    tyndallAzimuthDeg:
      src.tyndallAzimuthDeg === null ||
      src.tyndallAzimuthDeg === undefined ||
      typeof src.tyndallAzimuthDeg === 'boolean' ||
      (typeof src.tyndallAzimuthDeg === 'string' && src.tyndallAzimuthDeg.trim() === '') ||
      !Number.isFinite(Number(src.tyndallAzimuthDeg))
        ? DEFAULT_TYNDALL_LIGHT.tyndallAzimuthDeg
        : normalizeAzimuthDeg(src.tyndallAzimuthDeg),
    tyndallTiltDeg: clampTyndallField(src.tyndallTiltDeg, 'tyndallTiltDeg'),
    tyndallSpread: clampTyndallField(src.tyndallSpread, 'tyndallSpread'),
    tyndallScatter: clampTyndallField(src.tyndallScatter, 'tyndallScatter'),
  };
}

export function sanitizePostFxTuning(raw = {}) {
  const src = raw && typeof raw === 'object' ? raw : {};
  return {
    postFxIntensity: clampTuningField(src.postFxIntensity, 'postFxIntensity'),
    fxSaturation: clampTuningField(src.fxSaturation, 'fxSaturation'),
    fxVibrance: clampTuningField(src.fxVibrance, 'fxVibrance'),
    fxContrast: clampTuningField(src.fxContrast, 'fxContrast'),
    fxSplitTone: clampTuningField(src.fxSplitTone, 'fxSplitTone'),
    fxBloom: clampTuningField(src.fxBloom, 'fxBloom'),
    fxSunbeam: clampTuningField(src.fxSunbeam, 'fxSunbeam'),
    fxDust: clampTuningField(src.fxDust, 'fxDust'),
  };
}

export function sanitizePixelFx(raw = {}) {
  const src = raw && typeof raw === 'object' ? raw : {};
  return {
    pixelEnabled:
      typeof src.pixelEnabled === 'boolean' ? src.pixelEnabled : DEFAULT_PIXEL_FX.pixelEnabled,
    pixelMode: PIXEL_FX_MODES.includes(src.pixelMode) ? src.pixelMode : DEFAULT_PIXEL_FX.pixelMode,
    pixelSize: clampPixelField(src.pixelSize, 'pixelSize'),
    pixelScatter: clampPixelField(src.pixelScatter, 'pixelScatter'),
    pixelGrain: clampPixelField(src.pixelGrain, 'pixelGrain'),
    pixelColorDepth: Math.round(clampPixelField(src.pixelColorDepth, 'pixelColorDepth')),
    pixelGrid: clampPixelField(src.pixelGrid, 'pixelGrid'),
  };
}
