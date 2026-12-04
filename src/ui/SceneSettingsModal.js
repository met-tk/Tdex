import { CHARACTER_PRESETS, TIME_LIGHTING_PRESETS } from '../config/visualSchemes.js';
import { SCENE_CONFIG } from '../config/theme.js';
import {
  DEFAULT_PIXEL_FX,
  DEFAULT_POST_FX_TUNING,
  DEFAULT_TYNDALL_LIGHT,
  PIXEL_FX_LIMITS,
  POST_FX_TUNING_LIMITS,
  SETTINGS_SLIDER_TABS,
  TYNDALL_DIRECTION_PRESETS,
  TYNDALL_LIGHT_LIMITS,
} from '../config/postFxPrefsContract.js';
import { DEFAULT_FAUNA_PREFS, FAUNA_PREF_LIMITS } from '../config/faunaPrefsContract.js';
import { STUDIO_MODES } from '../entities/floraCustomContract.js';
import { createEmblemSvg } from './subpageIcons.js';

const TOGGLE_TILES = [
  { key: 'showFlora', icon: 'flora', title: '边缘植物' },
  { key: 'showFish', icon: 'faunaFish', title: '游鱼' },
  { key: 'showButterflies', icon: 'butterfly', title: '蝴蝶' },
  { key: 'showFeathers', icon: 'faunaFeather', title: '羽毛' },
  { key: 'showCaustics', icon: 'faunaCaustics', title: '深海水波' },
  { key: 'showBookshelves', icon: 'bookshelf', title: '书架' },
  { key: 'showLibraryTable', icon: 'libraryTable', title: '阅览书桌' },
  { key: 'showCharacter', icon: 'character', title: '中心角色' },
  { key: 'showFloorBooks', icon: 'bookVolume', title: '地面书籍' },
  { key: 'showDeskProps', icon: 'deskProps', title: '桌面物品' },
  { key: 'showAtmosphereVfx', icon: 'sunbeamVfx', title: '光束与粒子' },
  { key: 'showVignette', icon: 'vignette', title: '边缘暗角' },
];

const FLORA_SCOPES = [
  { mode: 'left', icon: 'floraScopeLeft', title: '左侧植物' },
  { mode: 'right', icon: 'floraScopeRight', title: '右侧植物' },
  { mode: 'top', icon: 'floraScopeTop', title: '上方植物' },
  { mode: 'bottom', icon: 'floraScopeBottom', title: '下方植物' },
  { mode: 'sides', icon: 'floraScopeSides', title: '左右两侧植物' },
  { mode: 'topBottom', icon: 'floraScopeTopBottom', title: '上下两侧植物' },
  { mode: 'bottomRight', icon: 'floraScopeBottomRight', title: '右下角植物' },
  { mode: 'all', icon: 'floraScopeAll', title: '四周植物' },
];

const TIME_ICON_MAP = {
  afternoon: 'timeAfternoon',
  dusk: 'timeDusk',
  night: 'timeNight',
  morning: 'timeMorning',
};

const CHAR_LABEL_MAP = {
  'char-1': '角色 1',
  'char-2': '角色 2',
  'char-3': '角色 3',
  'char-4': '角色 4',
};

const TIME_LABEL_MAP = {
  afternoon: '下午',
  dusk: '黄昏',
  night: '夜晚',
  morning: '清晨',
};

const SLIDER_TAB_SPECS = [
  { id: 'color', icon: 'fxTabColor', title: '色彩' },
  { id: 'atmosphere', icon: 'fxTabAtmosphere', title: '氛围' },
  { id: 'tyndall', icon: 'fxTabTyndall', title: '丁达尔光', hasPip: true },
  { id: 'pixel', icon: 'fxTabPixel', title: '像素颗粒', hasPip: true },
  { id: 'flora', icon: 'fxTabFlora', title: '植物' },
  { id: 'fauna', icon: 'fxTabFauna', title: '生灵与水波', hasPip: true },
  { id: 'camera', icon: 'fxTabCamera', title: '镜头' },
];

const FAUNA_QUICK_TOGGLES = [
  { key: 'showFish', icon: 'faunaFish', title: '开关游鱼' },
  { key: 'showButterflies', icon: 'butterfly', title: '开关蝴蝶' },
  { key: 'showFeathers', icon: 'faunaFeather', title: '开关羽毛' },
  { key: 'showCaustics', icon: 'faunaCaustics', title: '开关深海水波' },
];

const FAUNA_SLIDERS = [
  {
    key: 'fishCount',
    field: '_fishCountSlider',
    icon: 'faunaFishCount',
    title: '鱼群数量',
    resetTitle: '重置鱼群数量 (4)',
    autoEnableKey: 'showFish',
  },
  {
    key: 'fishSpread',
    field: '_fishSpreadSlider',
    icon: 'faunaFishSpread',
    title: '鱼群紧凑度',
    resetTitle: '重置鱼群紧凑度 (1.5)',
    autoEnableKey: 'showFish',
  },
  {
    key: 'fishSpeed',
    field: '_fishSpeedSlider',
    icon: 'faunaFishSpeed',
    title: '鱼群游速',
    resetTitle: '重置鱼群游速 (1.0)',
    autoEnableKey: 'showFish',
  },
  {
    key: 'fishGlow',
    field: '_fishGlowSlider',
    icon: 'faunaFishGlow',
    title: '鱼群泛光强度',
    resetTitle: '重置鱼群泛光 (1.15)',
    autoEnableKey: 'showFish',
    requirePositiveAutoEnable: true,
  },
  {
    key: 'butterflyCount',
    field: '_butterflyCountSlider',
    icon: 'faunaButterflyCount',
    title: '蝴蝶数量',
    resetTitle: '重置蝴蝶数量 (7)',
    autoEnableKey: 'showButterflies',
  },
  {
    key: 'butterflyScale',
    field: '_butterflyScaleSlider',
    icon: 'faunaButterflyScale',
    title: '蝴蝶大小',
    resetTitle: '重置蝴蝶大小 (0.72)',
    autoEnableKey: 'showButterflies',
  },
  {
    key: 'butterflyGlow',
    field: '_butterflyGlowSlider',
    icon: 'faunaButterflyGlow',
    title: '蝴蝶泛光强度',
    resetTitle: '重置蝴蝶泛光 (1.15)',
    autoEnableKey: 'showButterflies',
    requirePositiveAutoEnable: true,
  },
  {
    key: 'featherGlow',
    field: '_featherGlowSlider',
    icon: 'faunaFeatherGlow',
    title: '羽毛泛光强度',
    resetTitle: '重置羽毛泛光 (1.15)',
    autoEnableKey: 'showFeathers',
    requirePositiveAutoEnable: true,
  },
  {
    key: 'featherAirflow',
    field: '_featherAirflowSlider',
    icon: 'faunaAirflow',
    title: '羽毛气流灵敏度',
    resetTitle: '重置气流灵敏度 (1.0)',
    autoEnableKey: 'showFeathers',
  },
  {
    key: 'causticsIntensity',
    field: '_causticsIntensitySlider',
    icon: 'faunaCaustics',
    title: '水面波纹焦散',
    resetTitle: '重置水波焦散 (0.55)',
    autoEnableKey: 'showCaustics',
    requirePositiveAutoEnable: true,
  },
];

const COLOR_TUNING_SLIDERS = [
  {
    key: 'postFxIntensity',
    field: '_postFxSlider',
    icon: 'postFxPrism',
    title: '后期强度',
    resetTitle: '重置后期强度 (1.0)',
  },
  {
    key: 'fxSaturation',
    field: '_saturationSlider',
    icon: 'fxSaturation',
    title: '饱和度',
    resetTitle: '重置饱和度 (1.0)',
  },
  {
    key: 'fxVibrance',
    field: '_vibranceSlider',
    icon: 'fxVibrance',
    title: '鲜艳度',
    resetTitle: '重置鲜艳度 (1.0)',
  },
  {
    key: 'fxContrast',
    field: '_contrastSlider',
    icon: 'fxContrast',
    title: '对比度',
    resetTitle: '重置对比度 (1.0)',
  },
  {
    key: 'fxSplitTone',
    field: '_splitToneSlider',
    icon: 'fxSplitTone',
    title: '冷暖色调',
    resetTitle: '重置冷暖色调 (1.0)',
  },
];

const ATMOSPHERE_TUNING_SLIDERS = [
  {
    key: 'fxBloom',
    field: '_bloomSlider',
    icon: 'fxBloom',
    title: '泛光强度',
    resetTitle: '重置泛光强度 (1.0)',
  },
  {
    key: 'fxSunbeam',
    field: '_sunbeamSlider',
    icon: 'fxSunbeam',
    title: '光雾强度',
    resetTitle: '重置光雾强度 (1.0)',
  },
  {
    key: 'fxDust',
    field: '_dustSlider',
    icon: 'fxDust',
    title: '微尘密度',
    resetTitle: '重置微尘密度 (1.0)',
  },
];

const TYNDALL_DIRECTION_PRESET_BTNS = [
  { id: 'nw', icon: 'tyndallDirNW', title: '左上入射 (-145°)' },
  { id: 'ne', icon: 'tyndallDirNE', title: '右上入射 (-35°)' },
  { id: 'sw', icon: 'tyndallDirSW', title: '左下入射 (+145°)' },
  { id: 'se', icon: 'tyndallDirSE', title: '右下入射 (+35°)' },
];

const TYNDALL_SLIDERS = [
  {
    key: 'tyndallIntensity',
    field: '_tyndallIntensitySlider',
    icon: 'tyndallIntensity',
    title: '光束亮度',
    resetTitle: '重置光束亮度',
    autoEnableOnInput: (val) => val > 0.001,
  },
  {
    key: 'tyndallAzimuthDeg',
    field: '_tyndallAzimuthSlider',
    icon: 'tyndallAzimuth',
    title: '水平方位',
    resetTitle: '重置水平方位 (-145°)',
    autoEnableOnInput: () => true,
  },
  {
    key: 'tyndallTiltDeg',
    field: '_tyndallTiltSlider',
    icon: 'tyndallTilt',
    title: '俯仰倾角',
    resetTitle: '重置俯仰倾角 (38°)',
    autoEnableOnInput: () => true,
  },
  {
    key: 'tyndallSpread',
    field: '_tyndallSpreadSlider',
    icon: 'tyndallSpread',
    title: '光束宽度',
    resetTitle: '重置光束宽度',
    autoEnableOnInput: () => true,
  },
  {
    key: 'tyndallScatter',
    field: '_tyndallScatterSlider',
    icon: 'tyndallScatter',
    title: '散射强度',
    resetTitle: '重置散射强度',
    autoEnableOnInput: () => true,
  },
];

const ALL_POST_FX_SLIDERS = [...COLOR_TUNING_SLIDERS, ...ATMOSPHERE_TUNING_SLIDERS];

const PIXEL_MODE_PRESET_BTNS = [
  { id: 'gaussian', icon: 'pixelModeGaussian', title: '高斯颗粒散点' },
  { id: 'bayer', icon: 'pixelModeBayer', title: '有序网点像素' },
  { id: 'stipple', icon: 'pixelModeStipple', title: '精细点彩散点' },
];

const PIXEL_SLIDERS = [
  {
    key: 'pixelSize',
    field: '_pixelSizeSlider',
    icon: 'pixelSize',
    title: '像素颗粒尺寸',
    resetTitle: '重置像素尺寸 (3.5)',
  },
  {
    key: 'pixelScatter',
    field: '_pixelScatterSlider',
    icon: 'pixelScatter',
    title: '散点扩散强度',
    resetTitle: '重置散点扩散 (0.65)',
  },
  {
    key: 'pixelGrain',
    field: '_pixelGrainSlider',
    icon: 'pixelGrain',
    title: '高斯颗粒噪点',
    resetTitle: '重置颗粒噪点 (0.35)',
  },
  {
    key: 'pixelColorDepth',
    field: '_pixelColorDepthSlider',
    icon: 'pixelColorDepth',
    title: '色彩阶数',
    resetTitle: '重置色彩阶数 (14)',
  },
  {
    key: 'pixelGrid',
    field: '_pixelGridSlider',
    icon: 'pixelGrid',
    title: '点阵微格质感',
    resetTitle: '重置点阵微格 (0.15)',
  },
];

function makeIconBtn({ icon, className, title, active = false, onClick }) {
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = `${className}${active ? ' is-active' : ''}`;
  btn.setAttribute('aria-label', title);
  btn.setAttribute('aria-pressed', active ? 'true' : 'false');
  btn.title = title;
  btn.appendChild(createEmblemSvg(icon));
  if (onClick) {
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      onClick(e);
    });
  }
  return btn;
}

/**
 * 场景外观与显示杂项纯图形控制面板（全部按钮零文字节点，严格无 Emoji）
 */
export class SceneSettingsModal {
  constructor(
    mountRoot,
    {
      stage,
      sceneManager,
      onOpenAdmin,
      onEnterFloraStudio = null,
      onEnterBookshelfStudio = null,
      onEnterTableStudio = null,
      onStateSync,
      onModalOpenChange,
      onPassthroughChange = null,
    },
  ) {
    this.mountRoot = mountRoot;
    this.stage = stage;
    this.sceneManager = sceneManager;
    this.onOpenAdmin = onOpenAdmin;
    this.onEnterFloraStudio = onEnterFloraStudio;
    this.onEnterBookshelfStudio = onEnterBookshelfStudio;
    this.onEnterTableStudio = onEnterTableStudio;
    this.onStateSync = onStateSync;
    this.onModalOpenChange = onModalOpenChange;
    this.onPassthroughChange = onPassthroughChange;

    this.isOpen = false;
    this.isPassthrough = false;
    this._backdropEl = null;
    this._panelEl = null;
    this._headerEl = null;
    this._passthroughBtn = null;
    this._panelPos = null;
    this._dragState = null;
    this._activeSliderTab = 'color';
    this._charBtns = new Map();
    this._timeBtns = new Map();
    this._tileBtns = new Map();
    this._scopeBtns = new Map();
    this._studioBtns = new Map();
    this._sliderTabBtns = new Map();
    this._sliderGroups = new Map();
    this._tyndallPresetBtns = new Map();
    this._tyndallToggleBtn = null;
    this._tyndallTabBtn = null;
    this._pixelModeBtns = new Map();
    this._pixelToggleBtn = null;
    this._pixelTabBtn = null;
    this._faunaToggleBtns = new Map();
    this._faunaTabBtn = null;
    this._shelfStudioBtn = null;
    this._tableStudioBtn = null;
    this._densitySlider = null;
    this._spreadSlider = null;
    this._swaySlider = null;
    this._rotAngleSlider = null;
    this._rotVarianceSlider = null;
    this._scaleBaseSlider = null;
    this._scaleVarianceSlider = null;
    this._zoomSlider = null;
    this._focalSlider = null;
    this._postFxSlider = null;
    this._saturationSlider = null;
    this._vibranceSlider = null;
    this._contrastSlider = null;
    this._splitToneSlider = null;
    this._bloomSlider = null;
    this._sunbeamSlider = null;
    this._dustSlider = null;
    this._tyndallIntensitySlider = null;
    this._tyndallAzimuthSlider = null;
    this._tyndallTiltSlider = null;
    this._tyndallSpreadSlider = null;
    this._tyndallScatterSlider = null;
    this._pixelSizeSlider = null;
    this._pixelScatterSlider = null;
    this._pixelGrainSlider = null;
    this._pixelColorDepthSlider = null;
    this._pixelGridSlider = null;
    this._fishCountSlider = null;
    this._fishSpreadSlider = null;
    this._fishSpeedSlider = null;
    this._fishGlowSlider = null;
    this._butterflyCountSlider = null;
    this._butterflyScaleSlider = null;
    this._butterflyGlowSlider = null;
    this._featherGlowSlider = null;
    this._causticsIntensitySlider = null;
    this._featherAirflowSlider = null;
    this._variationRafId = null;
    this._pendingFloraVariation = null;
    this._camResetDefaultBtn = null;
    this._camSaveDefaultBtn = null;
    this._camFactoryResetBtn = null;

    this._onKeyDown = (e) => {
      if (!this.isOpen) return;
      if (e.key === 'Escape') {
        e.preventDefault();
        this.close();
      }
    };
    this._onWindowPointerMove = (e) => this._handleDragMove(e);
    this._onWindowPointerUp = (e) => this._handleDragEnd(e);
    this._onWindowResize = () => {
      if (this.isOpen && this.isPassthrough && this._panelPos) {
        this._panelPos = this._clampPanelPos(this._panelPos.left, this._panelPos.top);
        this._applyPanelPosition();
      }
    };
  }

  _resetDomRefs() {
    this._unbindWindowDrag();
    this._charBtns.clear();
    this._timeBtns.clear();
    this._tileBtns.clear();
    this._scopeBtns.clear();
    this._studioBtns.clear();
    this._sliderTabBtns.clear();
    this._sliderGroups.clear();
    this._tyndallPresetBtns.clear();
    this._tyndallToggleBtn = null;
    this._tyndallTabBtn = null;
    this._pixelModeBtns.clear();
    this._pixelToggleBtn = null;
    this._pixelTabBtn = null;
    this._faunaToggleBtns.clear();
    this._faunaTabBtn = null;
    this._shelfStudioBtn = null;
    this._densitySlider = null;
    this._spreadSlider = null;
    this._swaySlider = null;
    this._rotAngleSlider = null;
    this._rotVarianceSlider = null;
    this._scaleBaseSlider = null;
    this._scaleVarianceSlider = null;
    this._zoomSlider = null;
    this._focalSlider = null;
    this._postFxSlider = null;
    this._saturationSlider = null;
    this._vibranceSlider = null;
    this._contrastSlider = null;
    this._splitToneSlider = null;
    this._bloomSlider = null;
    this._sunbeamSlider = null;
    this._dustSlider = null;
    this._tyndallIntensitySlider = null;
    this._tyndallAzimuthSlider = null;
    this._tyndallTiltSlider = null;
    this._tyndallSpreadSlider = null;
    this._tyndallScatterSlider = null;
    this._pixelSizeSlider = null;
    this._pixelScatterSlider = null;
    this._pixelGrainSlider = null;
    this._pixelColorDepthSlider = null;
    this._pixelGridSlider = null;
    this._fishCountSlider = null;
    this._fishSpreadSlider = null;
    this._fishSpeedSlider = null;
    this._fishGlowSlider = null;
    this._butterflyCountSlider = null;
    this._butterflyScaleSlider = null;
    this._butterflyGlowSlider = null;
    this._featherGlowSlider = null;
    this._causticsIntensitySlider = null;
    this._featherAirflowSlider = null;
    this._backdropEl = null;
    this._panelEl = null;
    this._headerEl = null;
    this._passthroughBtn = null;
    this._camResetDefaultBtn = null;
    this._camSaveDefaultBtn = null;
    this._camFactoryResetBtn = null;
  }

  open() {
    this.isOpen = true;
    this.onModalOpenChange?.(true);
    window.addEventListener('keydown', this._onKeyDown);
    window.addEventListener('resize', this._onWindowResize);
    this._render();
    this.syncLiveStates();
  }

  close(silent = false) {
    if (!this.isOpen) return;
    this._flushFloraVariation(true);
    this.isOpen = false;
    window.removeEventListener('keydown', this._onKeyDown);
    window.removeEventListener('resize', this._onWindowResize);
    this._resetDomRefs();

    this.mountRoot.innerHTML = '';
    this.mountRoot.classList.add('hidden');
    this.mountRoot.classList.remove('is-passthrough-portal');
    this.mountRoot.setAttribute('aria-hidden', 'true');
    if (!silent) {
      this.onModalOpenChange?.(false);
    }
  }

  setPassthrough(enabled) {
    const next = Boolean(enabled);
    if (this.isPassthrough === next) return this.isPassthrough;
    this.isPassthrough = next;
    if (!next) {
      this._unbindWindowDrag();
    }
    this._syncPassthroughUi();
    this.onPassthroughChange?.(this.isPassthrough);
    this.onStateSync?.();
    return this.isPassthrough;
  }

  togglePassthrough() {
    return this.setPassthrough(!this.isPassthrough);
  }

  _syncPassthroughUi() {
    if (!this.isOpen) return;
    this.mountRoot.classList.toggle('is-passthrough-portal', this.isPassthrough);
    if (this._backdropEl) {
      this._backdropEl.classList.toggle('is-passthrough', this.isPassthrough);
    }
    if (this._panelEl) {
      this._panelEl.classList.toggle('is-passthrough', this.isPassthrough);
      this._panelEl.setAttribute('aria-modal', this.isPassthrough ? 'false' : 'true');
      this._applyPanelPosition();
    }
    if (this._passthroughBtn) {
      this._passthroughBtn.classList.toggle('is-active', this.isPassthrough);
      this._passthroughBtn.setAttribute('aria-pressed', this.isPassthrough ? 'true' : 'false');
      const title = this.isPassthrough ? '关闭透视预览' : '透视预览';
      this._passthroughBtn.title = title;
      this._passthroughBtn.setAttribute('aria-label', title);
    }
  }

  _clampPanelPos(left, top) {
    const vw = typeof window !== 'undefined' ? window.innerWidth : 1280;
    const vh = typeof window !== 'undefined' ? window.innerHeight : 720;
    const rect = this._panelEl?.getBoundingClientRect?.();
    const w = rect && rect.width > 0 ? rect.width : Math.min(520, vw * 0.94);
    const h = rect && rect.height > 0 ? rect.height : Math.min(760, vh * 0.9);
    const pad = 8;
    const maxLeft = Math.max(pad, vw - w - pad);
    const maxTop = Math.max(pad, vh - Math.min(h, Math.max(120, vh - pad * 2)) - pad);
    return {
      left: Math.round(Math.min(Math.max(pad, left), maxLeft)),
      top: Math.round(Math.min(Math.max(pad, top), maxTop)),
    };
  }

  _applyPanelPosition() {
    const panel = this._panelEl;
    if (!panel) return;
    if (!this.isPassthrough) {
      panel.style.left = '';
      panel.style.top = '';
      return;
    }
    if (!this._panelPos) {
      const vw = typeof window !== 'undefined' ? window.innerWidth : 1280;
      const rect = panel.getBoundingClientRect();
      const w = rect && rect.width > 0 ? rect.width : Math.min(520, vw * 0.94);
      this._panelPos = this._clampPanelPos(Math.max(18, vw - w - 86), 76);
    } else {
      this._panelPos = this._clampPanelPos(this._panelPos.left, this._panelPos.top);
    }
    panel.style.left = `${this._panelPos.left}px`;
    panel.style.top = `${this._panelPos.top}px`;
  }

  _bindHeaderDrag(header) {
    header.addEventListener('pointerdown', (e) => {
      if (!this.isPassthrough || !this._panelEl) return;
      if (e.button !== 0) return;
      if (e.target?.closest?.('button, input, a, select, textarea')) return;
      e.preventDefault();
      e.stopPropagation();
      const rect = this._panelEl.getBoundingClientRect();
      this._dragState = {
        pointerId: e.pointerId,
        startClientX: e.clientX,
        startClientY: e.clientY,
        originLeft: rect.left,
        originTop: rect.top,
      };
      this._panelEl.classList.add('is-dragging-panel');
      window.addEventListener('pointermove', this._onWindowPointerMove);
      window.addEventListener('pointerup', this._onWindowPointerUp);
      window.addEventListener('pointercancel', this._onWindowPointerUp);
    });
  }

  _handleDragMove(e) {
    if (!this._dragState || !this.isPassthrough || !this._panelEl) return;
    if (e.pointerId !== undefined && e.pointerId !== this._dragState.pointerId) return;
    const dx = e.clientX - this._dragState.startClientX;
    const dy = e.clientY - this._dragState.startClientY;
    this._panelPos = this._clampPanelPos(
      this._dragState.originLeft + dx,
      this._dragState.originTop + dy,
    );
    this._panelEl.style.left = `${this._panelPos.left}px`;
    this._panelEl.style.top = `${this._panelPos.top}px`;
  }

  _handleDragEnd(e) {
    if (!this._dragState) return;
    if (e && e.pointerId !== undefined && e.pointerId !== this._dragState.pointerId) return;
    this._unbindWindowDrag();
  }

  _unbindWindowDrag() {
    this._dragState = null;
    this._panelEl?.classList?.remove('is-dragging-panel');
    window.removeEventListener('pointermove', this._onWindowPointerMove);
    window.removeEventListener('pointerup', this._onWindowPointerUp);
    window.removeEventListener('pointercancel', this._onWindowPointerUp);
  }

  _setActiveSliderTab(tabId) {
    const nextTab = SETTINGS_SLIDER_TABS.includes(tabId) ? tabId : 'color';
    this._activeSliderTab = nextTab;
    for (const [id, btn] of this._sliderTabBtns.entries()) {
      const act = id === nextTab;
      btn.classList.toggle('is-active', act);
      btn.setAttribute('aria-pressed', act ? 'true' : 'false');
    }
    for (const [id, groupEl] of this._sliderGroups.entries()) {
      groupEl.classList.toggle('is-hidden', id !== nextTab);
    }
  }

  syncLiveStates() {
    if (!this.isOpen) return;
    const prefs = this.stage?.getScenePrefs?.() || {};
    const curChar = this.stage?.currentCharacter?.id;
    const curTime = this.stage?.currentTime?.id;
    const curScope = prefs.floraLayout || 'right';
    const floraOn = prefs.showFlora !== false;
    const customOn = floraOn && prefs.floraCustomEnabled === true;
    const shelfCustomOn = prefs.showBookshelves !== false && prefs.bookshelfCustomEnabled === true;
    const tableCustomOn = prefs.showLibraryTable !== false && prefs.tableCustomEnabled === true;

    for (const [id, btn] of this._charBtns.entries()) {
      const act = id === curChar;
      btn.classList.toggle('is-active', act);
      btn.setAttribute('aria-pressed', act ? 'true' : 'false');
    }
    for (const [id, btn] of this._timeBtns.entries()) {
      const act = id === curTime;
      btn.classList.toggle('is-active', act);
      btn.setAttribute('aria-pressed', act ? 'true' : 'false');
    }
    for (const [key, btn] of this._tileBtns.entries()) {
      const act = prefs[key] !== false;
      btn.classList.toggle('is-active', act);
      btn.setAttribute('aria-pressed', act ? 'true' : 'false');
    }
    for (const [mode, btn] of this._scopeBtns.entries()) {
      const act = floraOn && !customOn && mode === curScope;
      btn.classList.toggle('is-active', act);
      btn.setAttribute('aria-pressed', act ? 'true' : 'false');
    }
    for (const [, btn] of this._studioBtns.entries()) {
      btn.classList.toggle('is-active', customOn);
      btn.setAttribute('aria-pressed', customOn ? 'true' : 'false');
    }
    if (this._shelfStudioBtn) {
      this._shelfStudioBtn.classList.toggle('is-active', shelfCustomOn);
      this._shelfStudioBtn.setAttribute('aria-pressed', shelfCustomOn ? 'true' : 'false');
    }
    if (this._tableStudioBtn) {
      this._tableStudioBtn.classList.toggle('is-active', tableCustomOn);
      this._tableStudioBtn.setAttribute('aria-pressed', tableCustomOn ? 'true' : 'false');
    }
    if (this._densitySlider) {
      this._densitySlider.value = String(prefs.floraDensity ?? 1.05);
    }
    if (this._spreadSlider) {
      this._spreadSlider.value = String(prefs.floraSpread ?? 1.7);
    }
    if (this._swaySlider) {
      this._swaySlider.value = String(prefs.floraSwayScale ?? 1.0);
    }
    if (this._rotAngleSlider) {
      this._rotAngleSlider.value = String(prefs.floraRotAngle ?? 10);
    }
    if (this._rotVarianceSlider) {
      this._rotVarianceSlider.value = String(prefs.floraRotVariance ?? 145);
    }
    if (this._scaleBaseSlider) {
      this._scaleBaseSlider.value = String(prefs.floraScaleBase ?? 1.35);
    }
    if (this._scaleVarianceSlider) {
      this._scaleVarianceSlider.value = String(prefs.floraScaleVariance ?? 0.46);
    }
    if (this._zoomSlider && this.sceneManager) {
      const range = this.sceneManager.getZoomRadiusRange?.() || { minRadius: 4.8, maxRadius: 42.0 };
      this._zoomSlider.min = String(range.minRadius);
      this._zoomSlider.max = String(range.maxRadius);
      this._zoomSlider.value = String(Number(this.sceneManager.targetRadius.toFixed(2)));
    }
    if (this._focalSlider) {
      const defaultFocal = SCENE_CONFIG.camera.focalLength?.defaultMm ?? 50;
      const focalVal = prefs.cameraFocalMm ?? this.sceneManager?.getFocalLengthMm?.() ?? defaultFocal;
      this._focalSlider.value = String(focalVal);
    }
    for (const { field, key } of ALL_POST_FX_SLIDERS) {
      const slider = this[field];
      if (!slider) continue;
      const fallback =
        key === 'postFxIntensity'
          ? (this.sceneManager?.getPostFxIntensity?.() ?? DEFAULT_POST_FX_TUNING[key])
          : DEFAULT_POST_FX_TUNING[key];
      slider.value = String(prefs[key] ?? fallback);
    }
    const tyndallOn = prefs.tyndallEnabled !== false;
    if (this._tyndallToggleBtn) {
      this._tyndallToggleBtn.classList.toggle('is-active', tyndallOn);
      this._tyndallToggleBtn.setAttribute('aria-pressed', tyndallOn ? 'true' : 'false');
    }
    if (this._tyndallTabBtn) {
      this._tyndallTabBtn.classList.toggle('is-lit', tyndallOn);
    }
    const curAz = Number(prefs.tyndallAzimuthDeg ?? DEFAULT_TYNDALL_LIGHT.tyndallAzimuthDeg);
    const curTilt = Number(prefs.tyndallTiltDeg ?? DEFAULT_TYNDALL_LIGHT.tyndallTiltDeg);
    for (const preset of TYNDALL_DIRECTION_PRESETS) {
      const btn = this._tyndallPresetBtns.get(preset.id);
      if (!btn) continue;
      const isMatched =
        tyndallOn &&
        Math.abs(curAz - preset.azimuthDeg) <= 2 &&
        Math.abs(curTilt - preset.tiltDeg) <= 2;
      btn.classList.toggle('is-active', isMatched);
      btn.setAttribute('aria-pressed', isMatched ? 'true' : 'false');
    }
    for (const { field, key } of TYNDALL_SLIDERS) {
      const slider = this[field];
      if (!slider) continue;
      slider.value = String(prefs[key] ?? DEFAULT_TYNDALL_LIGHT[key]);
    }

    const pixelOn = Boolean(prefs.pixelEnabled);
    const curPixelMode = prefs.pixelMode || DEFAULT_PIXEL_FX.pixelMode;
    if (this._pixelToggleBtn) {
      this._pixelToggleBtn.classList.toggle('is-active', pixelOn);
      this._pixelToggleBtn.setAttribute('aria-pressed', pixelOn ? 'true' : 'false');
    }
    if (this._pixelTabBtn) {
      this._pixelTabBtn.classList.toggle('is-lit', pixelOn);
    }
    for (const [modeId, btn] of this._pixelModeBtns.entries()) {
      const isMatched = pixelOn && modeId === curPixelMode;
      btn.classList.toggle('is-active', isMatched);
      btn.setAttribute('aria-pressed', isMatched ? 'true' : 'false');
    }
    for (const { field, key } of PIXEL_SLIDERS) {
      const slider = this[field];
      if (!slider) continue;
      slider.value = String(prefs[key] ?? DEFAULT_PIXEL_FX[key]);
    }

    const faunaAnyOn =
      prefs.showFish !== false ||
      prefs.showButterflies !== false ||
      prefs.showFeathers !== false ||
      prefs.showCaustics !== false;
    if (this._faunaTabBtn) {
      this._faunaTabBtn.classList.toggle('is-lit', faunaAnyOn);
    }
    for (const [key, btn] of this._faunaToggleBtns.entries()) {
      const act = prefs[key] !== false;
      btn.classList.toggle('is-active', act);
      btn.setAttribute('aria-pressed', act ? 'true' : 'false');
    }
    for (const { field, key } of FAUNA_SLIDERS) {
      const slider = this[field];
      if (!slider) continue;
      slider.value = String(prefs[key] ?? DEFAULT_FAUNA_PREFS[key]);
    }

    const hasCustomView = Boolean(this.sceneManager?.hasCustomDefaultView?.());
    if (this._camSaveDefaultBtn) {
      this._camSaveDefaultBtn.classList.toggle('is-active', hasCustomView);
      this._camSaveDefaultBtn.setAttribute('aria-pressed', hasCustomView ? 'true' : 'false');
    }
    if (this._camFactoryResetBtn) {
      this._camFactoryResetBtn.disabled = !hasCustomView;
      const factoryTitle = hasCustomView ? '清除自定义默认视角' : '当前为初始视角';
      this._camFactoryResetBtn.title = factoryTitle;
      this._camFactoryResetBtn.setAttribute('aria-label', factoryTitle);
    }

    this._syncPassthroughUi();
    this._setActiveSliderTab(this._activeSliderTab);
  }

  _cancelPendingFloraVariation() {
    if (this._variationRafId !== null) {
      cancelAnimationFrame(this._variationRafId);
      this._variationRafId = null;
    }
    this._pendingFloraVariation = null;
  }

  _flushFloraVariation(persist = false, extraPartial = null) {
    if (this._variationRafId !== null) {
      cancelAnimationFrame(this._variationRafId);
      this._variationRafId = null;
    }
    const merged =
      this._pendingFloraVariation || extraPartial
        ? { ...(this._pendingFloraVariation || {}), ...(extraPartial || {}) }
        : null;
    this._pendingFloraVariation = null;
    if (!merged) return;
    const wasHidden = this.stage?.getScenePrefs?.()?.showFlora === false;
    this.stage?.applyScenePrefs?.(merged, { persist, reconcile: wasHidden });
  }

  _scheduleFloraVariation(partial) {
    this._pendingFloraVariation = { ...(this._pendingFloraVariation || {}), ...partial };
    if (this._variationRafId !== null) return;
    if (typeof requestAnimationFrame !== 'function') {
      this._flushFloraVariation(false);
      return;
    }
    this._variationRafId = requestAnimationFrame(() => {
      this._variationRafId = null;
      this._flushFloraVariation(false);
    });
  }

  _appendSliderRow({
    container,
    icon,
    title,
    min,
    max,
    step,
    value,
    resetIcon,
    resetTitle,
    prefKey = null,
    onInput,
    onChange = null,
    onReset,
  }) {
    const row = document.createElement('div');
    row.className = 'settings-slider-row';

    const glyphEl = document.createElement('div');
    glyphEl.className = 'settings-slider-glyph';
    glyphEl.title = title;
    glyphEl.appendChild(createEmblemSvg(icon));

    const input = document.createElement('input');
    input.type = 'range';
    input.className = 'settings-range';
    input.min = String(min);
    input.max = String(max);
    input.step = String(step);
    input.value = String(value);
    input.setAttribute('aria-label', title);
    input.title = title;
    if (prefKey) {
      input.dataset.prefKey = prefKey;
    }
    input.addEventListener('input', () => onInput(Number(input.value)));
    if (onChange) {
      input.addEventListener('change', () => onChange(Number(input.value)));
    }

    const resetBtn = makeIconBtn({
      icon: resetIcon,
      className: 'settings-round-btn',
      title: resetTitle,
      onClick: () => {
        onReset();
        this.syncLiveStates();
      },
    });

    row.append(glyphEl, input, resetBtn);
    container.appendChild(row);
    return input;
  }

  _mountPostFxSliderGroup(container, specs, curPrefs) {
    specs.forEach(({ key, field, icon, title, resetTitle }) => {
      const limits = POST_FX_TUNING_LIMITS[key];
      const fallbackVal =
        key === 'postFxIntensity'
          ? (this.sceneManager?.getPostFxIntensity?.() ?? limits.defaultValue)
          : limits.defaultValue;
      this[field] = this._appendSliderRow({
        container,
        icon,
        title,
        min: limits.min,
        max: limits.max,
        step: limits.step,
        value: curPrefs[key] ?? fallbackVal,
        resetIcon: 'resetRing',
        resetTitle,
        prefKey: key,
        onInput: (val) =>
          this.stage?.applyScenePrefs?.({ [key]: val }, { persist: true, reconcile: false }),
        onReset: () =>
          this.stage?.applyScenePrefs?.(
            { [key]: limits.defaultValue },
            { persist: true, reconcile: false },
          ),
      });
    });
  }

  _render() {
    this.mountRoot.innerHTML = '';
    this.mountRoot.classList.remove('hidden');
    this.mountRoot.setAttribute('aria-hidden', 'false');
    this._resetDomRefs();

    const backdrop = document.createElement('div');
    backdrop.className = 'settings-modal-backdrop';
    backdrop.addEventListener('click', (e) => {
      if (!this.isPassthrough && e.target === backdrop) this.close();
    });

    const panel = document.createElement('div');
    panel.className = 'settings-panel';
    panel.setAttribute('role', 'dialog');
    panel.setAttribute('aria-modal', this.isPassthrough ? 'false' : 'true');
    panel.setAttribute('aria-label', '场景设置');
    this._panelEl = panel;

    // Header（左上角含设置徽标与透视模式开关；透视模式下整条标题栏可拖拽窗口位置）
    const header = document.createElement('div');
    header.className = 'settings-header';
    const headerLeft = document.createElement('div');
    headerLeft.className = 'settings-header__left';
    const headerEmblem = document.createElement('div');
    headerEmblem.className = 'settings-header__emblem';
    headerEmblem.appendChild(createEmblemSvg('gear'));
    const passthroughBtn = makeIconBtn({
      icon: 'passthroughEye',
      className: 'settings-round-btn settings-passthrough-btn',
      title: '透视预览',
      active: this.isPassthrough,
      onClick: () => this.togglePassthrough(),
    });
    const passthroughPip = document.createElement('span');
    passthroughPip.className = 'settings-tile-pip';
    passthroughBtn.appendChild(passthroughPip);
    this._passthroughBtn = passthroughBtn;
    headerLeft.append(headerEmblem, passthroughBtn);

    const headerGrip = document.createElement('div');
    headerGrip.className = 'settings-header__grip';
    headerGrip.setAttribute('aria-hidden', 'true');
    headerGrip.title = '拖拽移动窗口';
    for (let i = 0; i < 6; i += 1) {
      headerGrip.appendChild(document.createElement('span'));
    }

    const closeBtn = makeIconBtn({
      icon: 'closeCross',
      className: 'settings-round-btn',
      title: '关闭',
      onClick: () => this.close(),
    });
    header.append(headerLeft, headerGrip, closeBtn);
    this._headerEl = header;
    this._bindHeaderDrag(header);

    const body = document.createElement('div');
    body.className = 'settings-body';

    // Section 1: 角色 + 时段纯图形快捷切替轨
    const rail = document.createElement('div');
    rail.className = 'settings-rail';

    const charGroup = document.createElement('div');
    charGroup.className = 'settings-rail__group';
    CHARACTER_PRESETS.forEach((preset, idx) => {
      const charLabel = preset.label || CHAR_LABEL_MAP[preset.id] || `角色 ${idx + 1}`;
      const btn = makeIconBtn({
        icon: `charOrb${idx % 4}`,
        className: 'settings-round-btn',
        title: charLabel,
        onClick: () => {
          this.stage?.setCharacterPreset?.(preset.id);
          this.onStateSync?.();
          this.syncLiveStates();
        },
      });
      this._charBtns.set(preset.id, btn);
      charGroup.appendChild(btn);
    });

    const divider = document.createElement('div');
    divider.className = 'settings-rail__divider';

    const timeGroup = document.createElement('div');
    timeGroup.className = 'settings-rail__group';
    TIME_LIGHTING_PRESETS.forEach((preset) => {
      const timeLabel = preset.label || TIME_LABEL_MAP[preset.id] || preset.id;
      const btn = makeIconBtn({
        icon: TIME_ICON_MAP[preset.id] || 'timeAfternoon',
        className: 'settings-round-btn',
        title: timeLabel,
        onClick: () => {
          this.stage?.setTimePreset?.(preset.id);
          this.onStateSync?.();
          this.syncLiveStates();
        },
      });
      this._timeBtns.set(preset.id, btn);
      timeGroup.appendChild(btn);
    });

    rail.append(charGroup, divider, timeGroup);
    body.appendChild(rail);

    // Section 2: 12 宫格纯图标场景元素显隐开关
    const grid = document.createElement('div');
    grid.className = 'settings-toggle-grid';
    TOGGLE_TILES.forEach(({ key, icon, title }) => {
      const btn = makeIconBtn({
        icon,
        className: 'settings-icon-tile',
        title,
        onClick: () => {
          if (key === 'showFlora') this._flushFloraVariation(true);
          const cur = this.stage?.getScenePrefs?.() || {};
          this.stage?.applyScenePrefs?.({ [key]: cur[key] === false });
          this.syncLiveStates();
        },
      });
      const pip = document.createElement('span');
      pip.className = 'settings-tile-pip';
      btn.appendChild(pip);
      this._tileBtns.set(key, btn);
      grid.appendChild(btn);
    });
    body.appendChild(grid);

    // Section 3: 奇幻植物分布方位（4x2 纯图形切换：单边四向 / 左右 / 上下 / 右下折角 / 四周）
    const scopeBar = document.createElement('div');
    scopeBar.className = 'settings-scope-bar';
    FLORA_SCOPES.forEach(({ mode, icon, title }) => {
      const btn = makeIconBtn({
        icon,
        className: 'settings-scope-btn',
        title,
        onClick: () => {
          this.stage?.applyScenePrefs?.({ showFlora: true, floraCustomEnabled: false, floraLayout: mode });
          this.syncLiveStates();
        },
      });
      this._scopeBtns.set(mode, btn);
      scopeBar.appendChild(btn);
    });
    body.appendChild(scopeBar);

    // Section 3b: 3D 书架布置与外观工坊 + 3D 路径画笔种植双入口
    if (this.onEnterBookshelfStudio || this.onEnterTableStudio || this.onEnterFloraStudio) {
      const studioLaunch = document.createElement('div');
      studioLaunch.className = 'settings-studio-launch';
      if (this.onEnterBookshelfStudio) {
        const shelfBtn = makeIconBtn({
          icon: 'studioBookshelf',
          className: 'settings-studio-btn',
          title: '书架编辑 (K)',
          onClick: () => {
            this.close(false);
            this.onEnterBookshelfStudio?.();
          },
        });
        const shelfPip = document.createElement('span');
        shelfPip.className = 'settings-tile-pip';
        shelfBtn.appendChild(shelfPip);
        this._shelfStudioBtn = shelfBtn;
        studioLaunch.appendChild(shelfBtn);
      }
      if (this.onEnterTableStudio) {
        const tableBtn = makeIconBtn({
          icon: 'studioTable',
          className: 'settings-studio-btn',
          title: '书桌编辑 (Y)',
          onClick: () => {
            this.close(false);
            this.onEnterTableStudio?.();
          },
        });
        const tablePip = document.createElement('span');
        tablePip.className = 'settings-tile-pip';
        tableBtn.appendChild(tablePip);
        this._tableStudioBtn = tableBtn;
        studioLaunch.appendChild(tableBtn);
      }
      if (this.onEnterFloraStudio) {
        const btn = makeIconBtn({
          icon: 'studioBrush',
          className: 'settings-studio-btn',
          title: '植物画笔 (B)',
          onClick: () => {
            this.close(false);
            this.onEnterFloraStudio?.(STUDIO_MODES.BRUSH);
          },
        });
        const pip = document.createElement('span');
        pip.className = 'settings-tile-pip';
        btn.appendChild(pip);
        this._studioBtns.set(STUDIO_MODES.BRUSH, btn);
        studioLaunch.appendChild(btn);
      }
      body.appendChild(studioLaunch);
    }

    // Section 4: 七分组纯图标滑块调节区（色彩 / 氛围 / 丁达尔 / 像素 / 植物 / 生灵与水波 / 镜头）
    const sliders = document.createElement('div');
    sliders.className = 'settings-sliders';
    const curPrefs = this.stage?.getScenePrefs?.() || {};
    const orbitCfg = SCENE_CONFIG.camera.orbit;

    const sliderTabs = document.createElement('div');
    sliderTabs.className = 'settings-slider-tabs';
    sliderTabs.setAttribute('role', 'tablist');
    SLIDER_TAB_SPECS.forEach(({ id, icon, title, hasPip = false }) => {
      const btn = makeIconBtn({
        icon,
        className: 'settings-slider-tab',
        title,
        active: id === this._activeSliderTab,
        onClick: () => this._setActiveSliderTab(id),
      });
      if (hasPip) {
        const pip = document.createElement('span');
        pip.className = 'settings-tile-pip';
        btn.appendChild(pip);
        if (id === 'tyndall') {
          this._tyndallTabBtn = btn;
        } else if (id === 'pixel') {
          this._pixelTabBtn = btn;
        } else if (id === 'fauna') {
          this._faunaTabBtn = btn;
        }
      }
      btn.dataset.sliderTab = id;
      this._sliderTabBtns.set(id, btn);
      sliderTabs.appendChild(btn);
    });
    sliders.appendChild(sliderTabs);

    const createSliderGroup = (tabId) => {
      const group = document.createElement('div');
      group.className = 'settings-slider-group';
      group.dataset.sliderTabGroup = tabId;
      this._sliderGroups.set(tabId, group);
      sliders.appendChild(group);
      return group;
    };

    const colorGroup = createSliderGroup('color');
    const atmosphereGroup = createSliderGroup('atmosphere');
    const tyndallGroup = createSliderGroup('tyndall');
    const pixelGroup = createSliderGroup('pixel');
    const floraGroup = createSliderGroup('flora');
    const faunaGroup = createSliderGroup('fauna');
    const cameraGroup = createSliderGroup('camera');

    this._mountPostFxSliderGroup(colorGroup, COLOR_TUNING_SLIDERS, curPrefs);
    this._mountPostFxSliderGroup(atmosphereGroup, ATMOSPHERE_TUNING_SLIDERS, curPrefs);

    // 丁达尔效应光：开关与方位预设快捷栏 + 5 项方向与体积参数滑块（零文字纯图标）
    const tyndallBar = document.createElement('div');
    tyndallBar.className = 'settings-tyndall-bar';

    const tyndallToggleBtn = makeIconBtn({
      icon: 'tyndallPower',
      className: 'settings-tyndall-toggle',
      title: '开关丁达尔光',
      active: curPrefs.tyndallEnabled !== false,
      onClick: () => {
        const cur = this.stage?.getScenePrefs?.() || {};
        this.stage?.applyScenePrefs?.(
          { tyndallEnabled: cur.tyndallEnabled === false },
          { persist: true, reconcile: false },
        );
        this.syncLiveStates();
      },
    });
    const tyndallPip = document.createElement('span');
    tyndallPip.className = 'settings-tile-pip';
    tyndallToggleBtn.appendChild(tyndallPip);
    this._tyndallToggleBtn = tyndallToggleBtn;

    const tyndallDivider = document.createElement('div');
    tyndallDivider.className = 'settings-rail__divider';

    const tyndallPresetsWrap = document.createElement('div');
    tyndallPresetsWrap.className = 'settings-tyndall-presets';

    TYNDALL_DIRECTION_PRESET_BTNS.forEach(({ id, icon, title }) => {
      const spec = TYNDALL_DIRECTION_PRESETS.find((p) => p.id === id);
      if (!spec) return;
      const presetBtn = makeIconBtn({
        icon,
        className: 'settings-tyndall-preset-btn',
        title,
        onClick: () => {
          this.stage?.applyScenePrefs?.(
            {
              tyndallEnabled: true,
              tyndallAzimuthDeg: spec.azimuthDeg,
              tyndallTiltDeg: spec.tiltDeg,
            },
            { persist: true, reconcile: false },
          );
          this.syncLiveStates();
        },
      });
      presetBtn.dataset.tyndallPreset = id;
      this._tyndallPresetBtns.set(id, presetBtn);
      tyndallPresetsWrap.appendChild(presetBtn);
    });

    const syncSunBtn = makeIconBtn({
      icon: 'tyndallDirSun',
      className: 'settings-tyndall-preset-btn',
      title: '对齐太阳方向',
      onClick: () => {
        this.stage?.syncTyndallToCurrentSun?.();
        this.syncLiveStates();
      },
    });
    tyndallPresetsWrap.appendChild(syncSunBtn);

    tyndallBar.append(tyndallToggleBtn, tyndallDivider, tyndallPresetsWrap);
    tyndallGroup.appendChild(tyndallBar);

    TYNDALL_SLIDERS.forEach(({ key, field, icon, title, resetTitle, autoEnableOnInput }) => {
      const limits = TYNDALL_LIGHT_LIMITS[key];
      this[field] = this._appendSliderRow({
        container: tyndallGroup,
        icon,
        title,
        min: limits.min,
        max: limits.max,
        step: limits.step,
        value: curPrefs[key] ?? limits.defaultValue,
        resetIcon: 'resetRing',
        resetTitle,
        prefKey: key,
        onInput: (val) => {
          const patch = autoEnableOnInput?.(val) ? { tyndallEnabled: true, [key]: val } : { [key]: val };
          this.stage?.applyScenePrefs?.(patch, { persist: true, reconcile: false });
          this.syncLiveStates();
        },
        onReset: () =>
          this.stage?.applyScenePrefs?.(
            { tyndallEnabled: true, [key]: limits.defaultValue },
            { persist: true, reconcile: false },
          ),
      });
    });

    // 像素化与高斯颗粒散点：开关与 3 种风格模式快捷栏 + 5 项参数滑块（零文字纯图标）
    const pixelBar = document.createElement('div');
    pixelBar.className = 'settings-pixel-bar';

    const pixelToggleBtn = makeIconBtn({
      icon: 'pixelPower',
      className: 'settings-pixel-toggle',
      title: '开关像素颗粒',
      active: Boolean(curPrefs.pixelEnabled),
      onClick: () => {
        const cur = this.stage?.getScenePrefs?.() || {};
        this.stage?.applyScenePrefs?.(
          { pixelEnabled: !Boolean(cur.pixelEnabled) },
          { persist: true, reconcile: false },
        );
        this.onStateSync?.();
        this.syncLiveStates();
      },
    });
    const pixelPip = document.createElement('span');
    pixelPip.className = 'settings-tile-pip';
    pixelToggleBtn.appendChild(pixelPip);
    this._pixelToggleBtn = pixelToggleBtn;

    const pixelDivider = document.createElement('div');
    pixelDivider.className = 'settings-rail__divider';

    const pixelModesWrap = document.createElement('div');
    pixelModesWrap.className = 'settings-pixel-modes';

    PIXEL_MODE_PRESET_BTNS.forEach(({ id, icon, title }) => {
      const modeBtn = makeIconBtn({
        icon,
        className: 'settings-pixel-mode-btn',
        title,
        onClick: () => {
          this.stage?.applyScenePrefs?.(
            { pixelEnabled: true, pixelMode: id },
            { persist: true, reconcile: false },
          );
          this.onStateSync?.();
          this.syncLiveStates();
        },
      });
      modeBtn.dataset.pixelMode = id;
      this._pixelModeBtns.set(id, modeBtn);
      pixelModesWrap.appendChild(modeBtn);
    });

    pixelBar.append(pixelToggleBtn, pixelDivider, pixelModesWrap);
    pixelGroup.appendChild(pixelBar);

    PIXEL_SLIDERS.forEach(({ key, field, icon, title, resetTitle }) => {
      const limits = PIXEL_FX_LIMITS[key];
      this[field] = this._appendSliderRow({
        container: pixelGroup,
        icon,
        title,
        min: limits.min,
        max: limits.max,
        step: limits.step,
        value: curPrefs[key] ?? limits.defaultValue,
        resetIcon: 'resetRing',
        resetTitle,
        prefKey: key,
        onInput: (val) => {
          this.stage?.applyScenePrefs?.(
            { pixelEnabled: true, [key]: val },
            { persist: true, reconcile: false },
          );
          this.onStateSync?.();
          this.syncLiveStates();
        },
        onReset: () => {
          this.stage?.applyScenePrefs?.(
            { [key]: limits.defaultValue },
            { persist: true, reconcile: false },
          );
          this.onStateSync?.();
        },
      });
    });

    this._densitySlider = this._appendSliderRow({
      container: floraGroup,
      icon: 'floraDensity',
      title: '植物密度',
      min: 0.25,
      max: 2.0,
      step: 0.05,
      value: curPrefs.floraDensity ?? 1.05,
      resetIcon: 'resetRing',
      resetTitle: '重置植物密度 (1.05)',
      onInput: (val) => this.stage?.applyScenePrefs?.({ showFlora: true, floraDensity: val }),
      onReset: () => this.stage?.applyScenePrefs?.({ floraDensity: 1.05 }),
    });

    this._spreadSlider = this._appendSliderRow({
      container: floraGroup,
      icon: 'floraSpread',
      title: '植物范围',
      min: 0.5,
      max: 1.8,
      step: 0.05,
      value: curPrefs.floraSpread ?? 1.7,
      resetIcon: 'resetRing',
      resetTitle: '重置植物范围 (1.7)',
      onInput: (val) => this.stage?.applyScenePrefs?.({ showFlora: true, floraSpread: val }),
      onReset: () => this.stage?.applyScenePrefs?.({ floraSpread: 1.7 }),
    });

    this._swaySlider = this._appendSliderRow({
      container: floraGroup,
      icon: 'windSway',
      title: '摇曳幅度',
      min: 0,
      max: 2.0,
      step: 0.05,
      value: curPrefs.floraSwayScale ?? 1.0,
      resetIcon: 'resetRing',
      resetTitle: '重置摇曳幅度 (1.0)',
      onInput: (val) => this.stage?.applyScenePrefs?.({ floraSwayScale: val }),
      onReset: () => this.stage?.applyScenePrefs?.({ floraSwayScale: 1.0 }),
    });

    this._rotAngleSlider = this._appendSliderRow({
      container: floraGroup,
      icon: 'floraRotAngle',
      title: '基准朝向',
      min: -180,
      max: 180,
      step: 5,
      value: curPrefs.floraRotAngle ?? 10,
      resetIcon: 'resetRing',
      resetTitle: '重置基准朝向 (+10°)',
      onInput: (val) => this._scheduleFloraVariation({ showFlora: true, floraRotAngle: val }),
      onChange: (val) => this._flushFloraVariation(true, { showFlora: true, floraRotAngle: val }),
      onReset: () => {
        this._cancelPendingFloraVariation();
        this.stage?.applyScenePrefs?.({ floraRotAngle: 10 });
      },
    });

    this._rotVarianceSlider = this._appendSliderRow({
      container: floraGroup,
      icon: 'floraRotVariance',
      title: '旋转范围',
      min: 0,
      max: 180,
      step: 5,
      value: curPrefs.floraRotVariance ?? 145,
      resetIcon: 'resetRing',
      resetTitle: '重置旋转范围 (±145°)',
      onInput: (val) => this._scheduleFloraVariation({ showFlora: true, floraRotVariance: val }),
      onChange: (val) => this._flushFloraVariation(true, { showFlora: true, floraRotVariance: val }),
      onReset: () => {
        this._cancelPendingFloraVariation();
        this.stage?.applyScenePrefs?.({ floraRotVariance: 145 });
      },
    });

    this._scaleBaseSlider = this._appendSliderRow({
      container: floraGroup,
      icon: 'floraScaleBase',
      title: '缩放基准',
      min: 0.55,
      max: 1.45,
      step: 0.05,
      value: curPrefs.floraScaleBase ?? 1.35,
      resetIcon: 'resetRing',
      resetTitle: '重置缩放基准 (1.35×)',
      onInput: (val) => this._scheduleFloraVariation({ showFlora: true, floraScaleBase: val }),
      onChange: (val) => this._flushFloraVariation(true, { showFlora: true, floraScaleBase: val }),
      onReset: () => {
        this._cancelPendingFloraVariation();
        this.stage?.applyScenePrefs?.({ floraScaleBase: 1.35 });
      },
    });

    this._scaleVarianceSlider = this._appendSliderRow({
      container: floraGroup,
      icon: 'floraScaleVariance',
      title: '缩放范围',
      min: 0,
      max: 0.6,
      step: 0.02,
      value: curPrefs.floraScaleVariance ?? 0.46,
      resetIcon: 'resetRing',
      resetTitle: '重置缩放范围 (±46%)',
      onInput: (val) => this._scheduleFloraVariation({ showFlora: true, floraScaleVariance: val }),
      onChange: (val) => this._flushFloraVariation(true, { showFlora: true, floraScaleVariance: val }),
      onReset: () => {
        this._cancelPendingFloraVariation();
        this.stage?.applyScenePrefs?.({ floraScaleVariance: 0.46 });
      },
    });

    // 生灵与深海水波：4 个独立纯图标开关 + 10 项精细调节滑块（严格无文字节点）
    const faunaBar = document.createElement('div');
    faunaBar.className = 'settings-fauna-bar';
    FAUNA_QUICK_TOGGLES.forEach(({ key, icon, title }) => {
      const toggleBtn = makeIconBtn({
        icon,
        className: 'settings-fauna-toggle-btn',
        title,
        active: curPrefs[key] !== false,
        onClick: () => {
          const cur = this.stage?.getScenePrefs?.() || {};
          this.stage?.applyScenePrefs?.(
            { [key]: cur[key] === false },
            { persist: true, reconcile: false },
          );
          this.syncLiveStates();
        },
      });
      const pip = document.createElement('span');
      pip.className = 'settings-tile-pip';
      toggleBtn.appendChild(pip);
      this._faunaToggleBtns.set(key, toggleBtn);
      faunaBar.appendChild(toggleBtn);
    });
    faunaGroup.appendChild(faunaBar);

    FAUNA_SLIDERS.forEach(({ key, field, icon, title, resetTitle, autoEnableKey, requirePositiveAutoEnable }) => {
      const limits = FAUNA_PREF_LIMITS[key];
      this[field] = this._appendSliderRow({
        container: faunaGroup,
        icon,
        title,
        min: limits.min,
        max: limits.max,
        step: limits.step,
        value: curPrefs[key] ?? limits.defaultValue,
        resetIcon: 'resetRing',
        resetTitle,
        prefKey: key,
        onInput: (val) => {
          const patch =
            autoEnableKey && (!requirePositiveAutoEnable || val > 0.001)
              ? { [autoEnableKey]: true, [key]: val }
              : { [key]: val };
          this.stage?.applyScenePrefs?.(patch, { persist: true, reconcile: false });
          this.syncLiveStates();
        },
        onReset: () =>
          this.stage?.applyScenePrefs?.(
            { [key]: limits.defaultValue },
            { persist: true, reconcile: false },
          ),
      });
    });

    const cameraBar = document.createElement('div');
    cameraBar.className = 'settings-camera-bar';
    this._camResetDefaultBtn = makeIconBtn({
      icon: 'cameraResetView',
      className: 'settings-round-btn',
      title: '复位视角 (R)',
      onClick: () => {
        this.stage?.resetCameraToDefaultView?.();
        this.onStateSync?.();
        this.syncLiveStates();
      },
    });
    this._camSaveDefaultBtn = makeIconBtn({
      icon: 'cameraSaveDefault',
      className: 'settings-round-btn',
      title: '设为默认视角',
      onClick: () => {
        this.stage?.saveCurrentViewAsDefault?.();
        this.onStateSync?.();
        this.syncLiveStates();
      },
    });
    this._camFactoryResetBtn = makeIconBtn({
      icon: 'cameraFactoryReset',
      className: 'settings-round-btn',
      title: '清除自定义默认视角',
      onClick: () => {
        this.stage?.resetFactoryDefaultView?.();
        this.onStateSync?.();
        this.syncLiveStates();
      },
    });
    cameraBar.append(this._camResetDefaultBtn, this._camSaveDefaultBtn, this._camFactoryResetBtn);
    cameraGroup.appendChild(cameraBar);

    const zoomRange = this.sceneManager?.getZoomRadiusRange?.() || { minRadius: 4.8, maxRadius: 42.0 };
    this._zoomSlider = this._appendSliderRow({
      container: cameraGroup,
      icon: 'zoomLens',
      title: '相机距离',
      min: zoomRange.minRadius,
      max: zoomRange.maxRadius,
      step: 0.05,
      value: this.sceneManager ? Number(this.sceneManager.targetRadius.toFixed(2)) : orbitCfg.defaultRadius,
      resetIcon: 'compassCenter',
      resetTitle: '复位相机距离 (R)',
      onInput: (val) => {
        this.sceneManager?.setZoomRadiusInteractive?.(val);
      },
      onReset: () => {
        this.stage?.resetCameraToDefaultView?.();
        this.syncLiveStates();
      },
    });

    const focalCfg = SCENE_CONFIG.camera.focalLength || { defaultMm: 50, minMm: 24, maxMm: 135 };
    this._focalSlider = this._appendSliderRow({
      container: cameraGroup,
      icon: 'cameraAperture',
      title: '焦距',
      min: focalCfg.minMm,
      max: focalCfg.maxMm,
      step: 1,
      value: curPrefs.cameraFocalMm ?? this.sceneManager?.getFocalLengthMm?.() ?? focalCfg.defaultMm,
      resetIcon: 'compassCenter',
      resetTitle: '重置焦距 (50mm)',
      onInput: (val) => this.stage?.applyScenePrefs?.({ cameraFocalMm: val }),
      onReset: () => this.stage?.applyScenePrefs?.({ cameraFocalMm: focalCfg.defaultMm }),
    });

    this._setActiveSliderTab(this._activeSliderTab);
    body.appendChild(sliders);

    // Footer: 快捷纯图形操作条
    const footer = document.createElement('div');
    footer.className = 'settings-footer';
    footer.appendChild(
      makeIconBtn({
        icon: 'portalPulse',
        className: 'settings-round-btn',
        title: '高亮有内容项 (F)',
        onClick: () => this.stage?.pulseAllPortals?.(),
      }),
    );
    footer.appendChild(
      makeIconBtn({
        icon: 'resetRing',
        className: 'settings-round-btn',
        title: '重置位置 (Shift+R)',
        onClick: () => {
          this.stage?.resetSheets?.();
          this.syncLiveStates();
        },
      }),
    );
    footer.appendChild(
      makeIconBtn({
        icon: 'tabVault',
        className: 'settings-round-btn',
        title: '恢复默认设置',
        onClick: () => {
          this._cancelPendingFloraVariation();
          this.stage?.resetScenePrefs?.();
          this.onStateSync?.();
          this.syncLiveStates();
        },
      }),
    );
    if (this.onOpenAdmin) {
      footer.appendChild(
        makeIconBtn({
          icon: 'tabBooks',
          className: 'settings-round-btn',
          title: '内容管理',
          onClick: () => {
            this.close(true);
            this.onOpenAdmin?.();
          },
        }),
      );
    }

    panel.append(header, body, footer);
    backdrop.appendChild(panel);
    this.mountRoot.appendChild(backdrop);
    this._backdropEl = backdrop;
    this._syncPassthroughUi();
  }
}
