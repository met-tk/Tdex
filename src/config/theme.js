/**
 * 全局舞台空间参数、四张页角信物入口书页与中央人物保护区契约
 */

export const MAX_BOOK_STACK_COUNT = 32;

export const OC_SANCTUARY = {
  x: 0.0,
  z: 0.08,
  rotationY: -0.04,
  breathingAmplitude: 0.015,
  // 椭圆形保护碰撞区：防止散页与古籍松手后盖住沉睡少女面部与躯干
  collisionRadiusX: 1.78,
  collisionRadiusZ: 2.5,
};

export const PORTAL_ENTRIES = [
  {
    id: 'about',
    romanIndex: 'I',
    title: '关于与人物志',
    tokenHint: '灰玫瑰丝带书签',
    textureUrl: '/assets/stage1/entry-about.png',
    position: { x: -2.86, z: -1.18 },
    rotationY: -0.22,
    width: 0.72,
    height: 0.96,
  },
  {
    id: 'gallery',
    romanIndex: 'II',
    title: '画作与作品集',
    tokenHint: '水彩试色与干叶',
    textureUrl: '/assets/stage1/entry-gallery.png',
    position: { x: 2.88, z: -1.14 },
    rotationY: 0.22,
    width: 0.72,
    height: 0.96,
  },
  {
    id: 'notes',
    romanIndex: 'III',
    title: '手札与随笔',
    tokenHint: '黄铜回形针便签',
    textureUrl: '/assets/stage1/entry-notes.png',
    position: { x: -2.84, z: 1.72 },
    rotationY: 0.2,
    width: 0.72,
    height: 0.96,
  },
  {
    id: 'contact',
    romanIndex: 'IV',
    title: '联络与信笺',
    tokenHint: '蜂蜡火漆与信封',
    textureUrl: '/assets/stage1/entry-contact.png',
    position: { x: 2.9, z: 1.68 },
    rotationY: -0.2,
    width: 0.72,
    height: 0.96,
  },
];

export const STAGE_ASSET_URLS = {
  ocOriginal: '/assets/stage1/oc-placeholder.png',
  cushionOriginal: '/assets/stage1/prop-cushion-soft.png',
  floorCheckerboard: '/assets/stage1/desk-backdrop-checkerboard.png',
  plainPages: [
    '/assets/stage1/page-plain-1.png',
    '/assets/stage1/page-plain-2.png',
    '/assets/stage1/page-plain-3.png',
    '/assets/stage1/page-plain-4.png',
    '/assets/stage1/page-var-5.png',
    '/assets/stage1/page-var-6.png',
    '/assets/stage1/page-var-7.png',
    '/assets/stage1/page-var-8.png',
    '/assets/stage1/page-var-9.png',
    '/assets/stage1/page-var-10.png',
  ],
  props: {
    teacup: '/assets/stage1/prop-teacup-saucer.png',
    inkQuill: '/assets/stage1/prop-ink-quill.png',
    watercolorKit: '/assets/stage1/prop-watercolor-kit.png',
    pocketWatch: '/assets/stage1/prop-pocket-watch.png',
    spectacles: '/assets/stage1/prop-vintage-spectacles.png',
    botanicals: '/assets/stage1/prop-pressed-botanicals.png',
    waxLetter: '/assets/stage1/prop-wax-seal-letter.png',
    ginkgoKey: '/assets/stage1/prop-ginkgo-key.png',
  },
  vfx: {
    rippleGlow: '/assets/vfx/vfx-amber-ripple-glow.png',
    starlightMotes: '/assets/vfx/vfx-starlight-motes.png',
  },
};

export const SCENE_CONFIG = {
  camera: {
    fov: 46,
    near: 0.6,
    far: 86.0,
    focalLength: {
      defaultMm: 50,
      minMm: 24,
      maxMm: 135,
      wheelStepMm: 4,
    },
    basePosition: { x: 0, y: 11.46, z: 0.56 },
    lookAt: { x: 0, y: 0.08, z: -0.04 },
    orbit: {
      defaultRadius: 11.4,
      minRadius: 6.65,
      maxRadius: 19.5,
      defaultPitchDeg: 86.91,
      minPitchDeg: 72.0,
      closeZoomMinPitchDeg: 76.0,
      maxPitchDeg: 88.5,
      maxYawDeg: 36.0,
      zoomStep: 0.56,
      rotateSpeedYaw: 0.0042,
      rotateSpeedPitch: 0.0034,
      maxPanX: 12.0,
      maxPanZ: 9.5,
      panSpeedMultiplier: 1.0,
    },
  },

  deskBounds: {
    width: 84,
    depth: 68,
  },

  sheets: {
    totalCount: 640,
    baseY: 0.01,
    overlapStepY: 0.0018,
    tieBreakStepY: 0.00002,
    layerStepY: 0.0018,
    shadowOffsetY: -0.0012,
    hoverLiftY: 0.014,
    dragLiftY: 0.62,
  },
};
