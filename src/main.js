import * as THREE from 'three';
import './styles/main.css';
import './styles/subpages.css';
import {
  CHARACTER_PRESETS,
  DEFAULT_CHARACTER_ID,
  DEFAULT_TIME_ID,
  TIME_LIGHTING_PRESETS,
  getTimePresetById,
} from './config/visualSchemes.js';
import { sanitizePixelFx, sanitizePostFxTuning, sanitizeTyndallLight } from './config/postFxPrefsContract.js';
import { SceneManager } from './scene/SceneManager.js';
import { BookOceanStage, CARRIER_TOOL_MODES } from './stage/BookOceanStage.js';
import { LibraryStore } from './content/LibraryStore.js';
import { SubpageSheetModal } from './ui/SubpageSheetModal.js';
import { SubpageBookModal } from './ui/SubpageBookModal.js';
import { LibraryAdminModal } from './ui/LibraryAdminModal.js';
import { SceneSettingsModal } from './ui/SceneSettingsModal.js';
import { FloraStudioBar } from './ui/FloraStudioBar.js';
import { BookshelfStudioBar } from './ui/BookshelfStudioBar.js';

async function bootstrap() {
  const loader = window.__TDEX_LOADER__ || null;
  loader?.setProgress?.(10);

  const container = document.getElementById('canvas-container');
  const charBtn = document.getElementById('switch-char-btn');
  const timeBtn = document.getElementById('switch-time-btn');
  const pixelBtn = document.getElementById('toggle-pixel-btn');
  const pulseBtn = document.getElementById('pulse-portals-btn');
  const saveCamBtn = document.getElementById('save-camera-btn');
  const resetCamBtn = document.getElementById('reset-camera-btn');
  const resetBtn = document.getElementById('reset-sheets-btn');
  const settingsBtn = document.getElementById('open-settings-btn');
  const adminBtn = document.getElementById('open-admin-btn');
  const carrierSheetAddBtn = document.getElementById('carrier-sheet-add-btn');
  const carrierSheetClearBtn = document.getElementById('carrier-sheet-clear-btn');
  const carrierBookAddBtn = document.getElementById('carrier-book-add-btn');
  const carrierBookClearBtn = document.getElementById('carrier-book-clear-btn');
  const hudOverlay = document.getElementById('hud-overlay') || document.body;
  const portalRoot = document.getElementById('subpage-portal-root');

  const store = new LibraryStore();
  await store.init();
  loader?.setProgress?.(14);

  if (adminBtn && store.canEdit) {
    adminBtn.classList.remove('hidden');
  }

  const initialTime = getTimePresetById(DEFAULT_TIME_ID);
  const sceneManager = new SceneManager(container, initialTime);

  let sheetModal = null;
  let bookModal = null;
  let adminModal = null;
  let settingsModal = null;
  let stage = null;

  const isBlockingModalOpen = () =>
    Boolean(
      sheetModal?.isOpen ||
        bookModal?.isOpen ||
        adminModal?.isOpen ||
        (settingsModal?.isOpen && !settingsModal?.isPassthrough),
    );

  const computeFreeCameraActive = () =>
    Boolean(
      stage &&
        (stage.isManualEditMode?.() ||
          stage.getStudioState?.()?.active ||
          stage.getShelfStudioState?.()?.active ||
          stage.getCarrierToolMode?.() ||
          (settingsModal?.isOpen && settingsModal?.isPassthrough)),
    );

  const syncInteractionAndCameraMode = () => {
    const locked = isBlockingModalOpen();
    stage?.dragController?.setEnabled(!locked);
    sceneManager.setParallaxEnabled(!locked);
    const freeCam = computeFreeCameraActive();
    sceneManager.setFreeCameraMode(freeCam);
    stage?.dragController?.setFocusMode(!freeCam);
    if (resetCamBtn) {
      resetCamBtn.dataset.viewMode = freeCam ? 'edit' : 'focus';
      resetCamBtn.setAttribute('aria-pressed', freeCam ? 'true' : 'false');
      const modeTitle = freeCam ? '切回默认视角 (R)' : '切换编辑视角';
      resetCamBtn.title = modeTitle;
      resetCamBtn.setAttribute('aria-label', modeTitle);
    }
    if (saveCamBtn) {
      saveCamBtn.classList.toggle('hidden', !freeCam);
      const hasCustom = Boolean(sceneManager.hasCustomDefaultView?.());
      saveCamBtn.classList.toggle('is-active', hasCustom);
      const saveTitle = hasCustom ? '覆盖默认视角' : '设为默认视角';
      saveCamBtn.title = saveTitle;
      saveCamBtn.setAttribute('aria-label', saveTitle);
    }
  };

  sheetModal = new SubpageSheetModal(portalRoot, {
    store,
    sceneManager,
    onModalOpenChange: () => syncInteractionAndCameraMode(),
  });

  bookModal = new SubpageBookModal(portalRoot, {
    store,
    sceneManager,
    onModalOpenChange: () => syncInteractionAndCameraMode(),
  });

  const openSheetSubpage = (sheet, customScreenPos = null) => {
    if (!sheet || !stage?.textures) return;
    if (stage?.getCarrierToolMode?.()) stage.setCarrierToolMode(null);
    if (bookModal.isOpen) bookModal.close(true);
    if (adminModal?.isOpen) adminModal.close();
    if (settingsModal?.isOpen) {
      settingsModal.close(true);
      settingsBtn?.setAttribute('aria-expanded', 'false');
    }
    const originPose =
      customScreenPos ||
      sheet.getProjectedScreenPose?.(sceneManager) ||
      sceneManager.projectWorldToScreen(sheet.currentPos.x, sheet.mesh?.position.y || 0.04, sheet.currentPos.y);

    sheetModal.open({
      sheet,
      skinCatalog: stage.textures.skinCatalog || [],
      skinMap: stage.textures.skinMap || {},
      originScreenPos: originPose,
    });
  };

  const openBookSubpage = (book, worldX = null, worldZ = null) => {
    if (!book) return;
    if (stage?.getCarrierToolMode?.()) stage.setCarrierToolMode(null);
    if (sheetModal.isOpen) sheetModal.close(true);
    if (adminModal?.isOpen) adminModal.close();
    if (settingsModal?.isOpen) {
      settingsModal.close(true);
      settingsBtn?.setAttribute('aria-expanded', 'false');
    }
    const originPose =
      book.getProjectedScreenPose?.(sceneManager) ||
      sceneManager.projectWorldToScreen(
        worldX ?? book.currentPos?.x ?? 0,
        (book.supportY ?? 0.5) + (book.offsetY ?? 0) + 0.14,
        worldZ ?? book.currentPos?.y ?? 0,
      );
    bookModal.open({
      book,
      originScreenPos: originPose,
      leatherGrainDataUrl: stage?.textures?.leatherGrainDataUrl || '',
    });
  };

  stage = new BookOceanStage(sceneManager, {
    store,
    onInteract: () => {},
    onEntryHoverChange: () => {},
    onSpecialSheetClick: (sheet) => {
      const meta = sheet.entryMeta;
      window.__BOOK_OCEAN_LAST_PORTAL__ = meta?.id || null;
      sheet.triggerPortalPulse?.();
    },
    onSheetClick: (sheet) => {
      window.__BOOK_OCEAN_LAST_SHEET__ = sheet.sheetKey || sheet.id;
      openSheetSubpage(sheet);
    },
    onBookClick: (book, worldX, worldZ) => {
      window.__BOOK_OCEAN_LAST_BOOK__ = book.id;
      openBookSubpage(book, worldX, worldZ);
    },
  });

  await stage.init({
    onProgress: (stageRatio) => {
      loader?.setProgress?.(14 + stageRatio * 82);
    },
  });
  store.bindStage(stage);
  loader?.setProgress?.(97);

  adminModal = new LibraryAdminModal(portalRoot, {
    store,
    stage,
    onOpenSheet: (sheet) => openSheetSubpage(sheet),
    onOpenBook: (book) => openBookSubpage(book),
    onModalOpenChange: () => syncInteractionAndCameraMode(),
  });

  const syncControlAttributes = () => {
    if (charBtn) {
      charBtn.dataset.characterId = stage.currentCharacter.id;
    }
    if (timeBtn) {
      timeBtn.dataset.timeId = stage.currentTime.id;
    }
    document.body.dataset.characterId = stage.currentCharacter.id;
    document.body.dataset.timeId = stage.currentTime.id;

    const curPrefs = stage.getScenePrefs?.() || {};
    const pixelOn = Boolean(curPrefs.pixelEnabled);
    document.body.dataset.pixelFx = pixelOn ? 'on' : 'off';
    if (pixelBtn) {
      pixelBtn.classList.toggle('is-active', pixelOn);
      pixelBtn.setAttribute('aria-pressed', pixelOn ? 'true' : 'false');
      pixelBtn.dataset.pixelMode = curPrefs.pixelMode || 'gaussian';
      const pixelTitle = pixelOn ? '关闭像素颗粒风格 (P)' : '开启像素颗粒风格 (P)';
      pixelBtn.title = pixelTitle;
      pixelBtn.setAttribute('aria-label', pixelTitle);
    }

    const carrierMode = stage.getCarrierToolMode?.() || null;
    const carrierStats = stage.getBlankCarrierStats?.();
    const syncCarrierBtn = (btn, mode, activeDesc, idleDesc) => {
      if (!btn) return;
      const isActive = carrierMode === mode;
      btn.classList.toggle('is-active', isActive);
      btn.setAttribute('aria-pressed', isActive ? 'true' : 'false');
      const text = isActive ? activeDesc : idleDesc;
      btn.title = text;
      btn.setAttribute('aria-label', text);
    };

    const sheetStatsSuffix = carrierStats
      ? ` (${carrierStats.blankSheetCount} 空白 / ${carrierStats.contentSheetCount} 已写)`
      : '';
    const bookStatsSuffix = carrierStats
      ? ` (${carrierStats.blankFloorBookCount} 空白 / ${carrierStats.contentFloorBookCount} 已写)`
      : '';

    syncCarrierBtn(
      carrierSheetAddBtn,
      CARRIER_TOOL_MODES.SHEET_ADD,
      `关闭添加空白纸张 (Esc)${sheetStatsSuffix}`,
      `添加空白纸张${sheetStatsSuffix}`,
    );
    syncCarrierBtn(
      carrierSheetClearBtn,
      CARRIER_TOOL_MODES.SHEET_CLEAR,
      `关闭清除空白纸张 (Esc)${sheetStatsSuffix}`,
      carrierStats && carrierStats.blankSheetCount <= 0
        ? `无空白纸张可清除 (${carrierStats.contentSheetCount} 已写)`
        : `清除空白纸张${sheetStatsSuffix}`,
    );
    syncCarrierBtn(
      carrierBookAddBtn,
      CARRIER_TOOL_MODES.BOOK_ADD,
      `关闭添加空白书本 (Esc)${bookStatsSuffix}`,
      `添加空白书本${bookStatsSuffix}`,
    );
    syncCarrierBtn(
      carrierBookClearBtn,
      CARRIER_TOOL_MODES.BOOK_CLEAR,
      `关闭清除空白书本 (Esc)${bookStatsSuffix}`,
      carrierStats && carrierStats.blankFloorBookCount <= 0
        ? `无空白书本可清除 (${carrierStats.contentFloorBookCount} 已写)`
        : `清除空白书本${bookStatsSuffix}`,
    );

    syncInteractionAndCameraMode();
    settingsModal?.syncLiveStates?.();
  };

  const studioBar = new FloraStudioBar(hudOverlay, {
    onBrushStyleChange: (style) => stage.setFloraBrushStyle(style),
    onUndoBrushStroke: () => stage.undoLastBrushStroke(),
    onClearAll: () => stage.clearAllCustomPlanters(),
    onRestorePreset: () => stage.restorePresetFloraLayout(),
    onClose: () => stage.exitFloraStudio(),
  });

  const bookshelfStudioBar = new BookshelfStudioBar(hudOverlay, {
    onApplyLayoutPreset: (presetId) => stage.applyBookshelfLayoutPreset(presetId),
    onAddShelf: () => stage.addCustomBookshelf(),
    onFocusOrShowLadder: () => stage.focusOrShowLibraryLadder(),
    onFocusOrAddTable: () => stage.focusOrAddLibraryTable(),
    onAddTable: () => stage.addCustomLibraryTable(),
    onDuplicateSelected: () => stage.duplicateSelectedStudioItem(),
    onDeleteSelected: () => stage.deleteSelectedStudioItem(),
    onUndo: () => stage.undoBookshelfStudio(),
    onRestoreDefault: () => stage.restoreDefaultBookshelves(),
    onClose: () => stage.exitBookshelfStudio(),
    onSelectStyle: (styleId) => stage.setSelectedBookshelfStyle(styleId),
    onSelectFinish: (finishId) => stage.setSelectedBookshelfFinish(finishId),
    onCycleBays: () => stage.cycleSelectedBookshelfBays(),
    onCycleTiers: () => stage.cycleSelectedBookshelfTiers(),
    onToggleRail: () => stage.toggleSelectedBookshelfRail(),
    onAddShelfBlankBooks: () => {
      stage.addBlankBooksToSelectedShelf();
      syncControlAttributes();
    },
    onRemoveShelfBlankBooks: () => {
      stage.removeBlankBooksFromSelectedShelf();
      syncControlAttributes();
    },
    onToggleBookArrangement: () => stage.toggleSelectedBookshelfBookArrangement(),
    onSelectLadderForm: (formId) => stage.setLibraryLadderForm(formId),
    onSelectLadderFinish: (finishId) => stage.setLibraryLadderFinish(finishId),
    onToggleLadderSnap: () => stage.toggleLibraryLadderSnap(),
    onSelectTableStyle: (styleId) => stage.setSelectedTableStyle(styleId),
    onSelectTableFinish: (finishId) => stage.setSelectedTableFinish(finishId),
    onToggleTableLamp: () => stage.toggleSelectedTableLamp(),
  });

  stage.setStudioStateChangeHandler((studioState) => {
    if (studioState.active) {
      studioBar.open(studioState);
    } else {
      studioBar.close();
    }
    syncControlAttributes();
  });

  stage.setShelfStudioStateChangeHandler((shelfStudioState) => {
    if (shelfStudioState.active) {
      bookshelfStudioBar.open(shelfStudioState);
    } else {
      bookshelfStudioBar.close();
    }
    syncControlAttributes();
  });

  stage.setCarrierToolModeChangeHandler(() => {
    syncControlAttributes();
  });

  settingsModal = new SceneSettingsModal(portalRoot, {
    stage,
    sceneManager,
    onOpenAdmin: store.canEdit ? () => adminModal.open() : null,
    onEnterFloraStudio: () => {
      if (sheetModal.isOpen) sheetModal.close(true);
      if (bookModal.isOpen) bookModal.close(true);
      if (adminModal.isOpen) adminModal.close();
      stage.enterFloraStudio();
    },
    onEnterBookshelfStudio: () => {
      if (sheetModal.isOpen) sheetModal.close(true);
      if (bookModal.isOpen) bookModal.close(true);
      if (adminModal.isOpen) adminModal.close();
      stage.enterBookshelfStudio();
    },
    onEnterTableStudio: () => {
      if (sheetModal.isOpen) sheetModal.close(true);
      if (bookModal.isOpen) bookModal.close(true);
      if (adminModal.isOpen) adminModal.close();
      stage.enterBookshelfStudio({ preferTarget: 'table' });
    },
    onStateSync: () => syncControlAttributes(),
    onPassthroughChange: () => syncInteractionAndCameraMode(),
    onModalOpenChange: (open) => {
      if (settingsBtn) {
        settingsBtn.setAttribute('aria-expanded', open ? 'true' : 'false');
      }
      syncInteractionAndCameraMode();
    },
  });

  syncControlAttributes();

  const selectCharacter = (charId) => {
    const applied = stage.setCharacterPreset(charId);
    syncControlAttributes();
    return applied;
  };

  const selectTime = (timeId) => {
    const applied = stage.setTimePreset(timeId);
    syncControlAttributes();
    return applied;
  };

  charBtn?.addEventListener('click', () => {
    stage.cycleCharacter();
    syncControlAttributes();
  });

  timeBtn?.addEventListener('click', () => {
    stage.cycleTime();
    syncControlAttributes();
  });

  pixelBtn?.addEventListener('click', () => {
    stage.togglePixelFx();
    syncControlAttributes();
  });

  pulseBtn?.addEventListener('click', () => {
    stage.pulseAllPortals();
  });

  saveCamBtn?.addEventListener('click', () => {
    stage.saveCurrentViewAsDefault();
    syncControlAttributes();
  });

  resetCamBtn?.addEventListener('click', () => {
    resetCamBtn.classList.remove('is-pulsing');
    void resetCamBtn.offsetWidth;
    resetCamBtn.classList.add('is-pulsing');
    const wasFree = computeFreeCameraActive();
    if (wasFree) {
      if (settingsModal.isOpen && settingsModal.isPassthrough) {
        settingsModal.close();
      }
      if (stage.getCarrierToolMode?.()) {
        stage.setCarrierToolMode(null);
      }
      stage.setManualEditMode(false, { resetViewOnFocus: true });
    } else {
      stage.setManualEditMode(true);
    }
    syncControlAttributes();
  });

  [carrierSheetAddBtn, carrierSheetClearBtn, carrierBookAddBtn, carrierBookClearBtn].forEach((btn) => {
    btn?.addEventListener('click', () => {
      const mode = btn.dataset.carrierMode;
      if (!mode) return;
      if (sheetModal.isOpen) sheetModal.close(true);
      if (bookModal.isOpen) bookModal.close(true);
      if (adminModal.isOpen) adminModal.close();
      if (settingsModal.isOpen && !settingsModal.isPassthrough) {
        settingsModal.close(true);
        settingsBtn?.setAttribute('aria-expanded', 'false');
      }
      stage.toggleCarrierToolMode(mode);
      syncControlAttributes();
    });
  });

  resetBtn?.addEventListener('click', () => {
    resetBtn.classList.remove('is-pulsing');
    void resetBtn.offsetWidth;
    resetBtn.classList.add('is-pulsing');
    stage.resetSheets();
    syncControlAttributes();
  });

  settingsBtn?.addEventListener('click', () => {
    if (settingsModal.isOpen) {
      settingsModal.close();
      return;
    }
    stage.setCarrierToolMode(null);
    stage.exitFloraStudio();
    stage.exitBookshelfStudio();
    if (sheetModal.isOpen) sheetModal.close(true);
    if (bookModal.isOpen) bookModal.close(true);
    if (adminModal.isOpen) adminModal.close();
    settingsModal.open();
  });

  adminBtn?.addEventListener('click', () => {
    stage.setCarrierToolMode(null);
    stage.exitFloraStudio();
    stage.exitBookshelfStudio();
    if (sheetModal.isOpen) sheetModal.close(true);
    if (bookModal.isOpen) bookModal.close(true);
    if (settingsModal.isOpen) {
      settingsModal.close(true);
      settingsBtn?.setAttribute('aria-expanded', 'false');
    }
    adminModal.open();
  });

  window.addEventListener('keydown', (e) => {
    const tag = document.activeElement?.tagName;
    const isTyping = tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || document.activeElement?.isContentEditable;
    const key = e.key;
    const lower = key.toLowerCase();
    const mod = e.ctrlKey || e.metaKey;

    if (mod && e.shiftKey && lower === 'm') {
      e.preventDefault();
      if (adminModal.isOpen) {
        adminModal.close();
      } else {
        stage.setCarrierToolMode(null);
        stage.exitFloraStudio();
        stage.exitBookshelfStudio();
        if (sheetModal.isOpen) sheetModal.close(true);
        if (bookModal.isOpen) bookModal.close(true);
        if (settingsModal.isOpen) {
          settingsModal.close(true);
          settingsBtn?.setAttribute('aria-expanded', 'false');
        }
        adminModal.open();
      }
      return;
    }

    if (isTyping || sheetModal.isOpen || bookModal.isOpen || adminModal.isOpen) return;

    if (!mod && !e.altKey && !e.shiftKey && key === ',') {
      e.preventDefault();
      if (settingsModal.isOpen) {
        settingsModal.close();
      } else {
        stage.setCarrierToolMode(null);
        stage.exitFloraStudio();
        stage.exitBookshelfStudio();
        settingsModal.open();
      }
      return;
    }

    if (settingsModal.isOpen && !settingsModal.isPassthrough) return;
    if (settingsModal.isOpen && settingsModal.isPassthrough && key === 'Escape') return;

    const carrierToolMode = stage.getCarrierToolMode?.();
    if (carrierToolMode && key === 'Escape') {
      e.preventDefault();
      stage.setCarrierToolMode(null);
      syncControlAttributes();
      return;
    }

    const studioState = stage.getStudioState();
    const shelfStudioState = stage.getShelfStudioState();
    if (studioState.active) {
      if (key === 'Escape') {
        e.preventDefault();
        stage.exitFloraStudio();
        return;
      }
      if (mod && !e.shiftKey && !e.altKey && lower === 'z') {
        e.preventDefault();
        stage.undoLastBrushStroke();
        return;
      }
    }
    if (shelfStudioState.active) {
      if (key === 'Escape') {
        e.preventDefault();
        stage.exitBookshelfStudio();
        return;
      }
      if (mod && !e.shiftKey && !e.altKey && lower === 'z') {
        e.preventDefault();
        stage.undoBookshelfStudio();
        return;
      }
      if (!mod && !e.altKey && !e.shiftKey && (key === 'Delete' || key === 'Backspace')) {
        e.preventDefault();
        stage.deleteSelectedStudioItem();
        return;
      }
    }

    // Ctrl/Cmd + 0 或纯 0：归位视角与焦距至当前默认视角（阻止浏览器页面缩放重置）
    if ((mod || (!e.altKey && !e.shiftKey)) && key === '0') {
      e.preventDefault();
      stage.resetCameraToDefaultView();
      syncControlAttributes();
      return;
    }

    // [ / ] 或 - / =（含 Ctrl+- / Ctrl+= 替代浏览器缩放）：按 5mm 步进调节相机焦距（浏览模式受安全域约束，编辑模式全范围）
    if (!e.altKey && (key === '[' || key === ']' || key === '-' || key === '=' || key === '+')) {
      const step = (key === ']' || key === '=' || key === '+') ? 5 : -5;
      if (mod || !e.shiftKey || key === '+') {
        e.preventDefault();
        const nextMm = sceneManager.adjustFocalLengthInteractive(step);
        stage.applyScenePrefs({ cameraFocalMm: nextMm }, { persist: true, reconcile: false, immediateCamera: false });
        syncControlAttributes();
        return;
      }
    }

    if (mod || e.altKey) return;

    const idx = ['1', '2', '3', '4'].indexOf(key);
    if (idx >= 0 && CHARACTER_PRESETS[idx]) {
      selectCharacter(CHARACTER_PRESETS[idx].id);
      return;
    }

    if (lower === 't' && !e.shiftKey) {
      e.preventDefault();
      stage.cycleTime();
      syncControlAttributes();
      return;
    }

    if (lower === 'p' && !e.shiftKey) {
      e.preventDefault();
      stage.togglePixelFx();
      syncControlAttributes();
      return;
    }

    if (lower === 'f' && !e.shiftKey) {
      e.preventDefault();
      stage.pulseAllPortals();
      return;
    }

    if (lower === 'b' && !e.shiftKey) {
      e.preventDefault();
      if (studioState.active) {
        stage.exitFloraStudio();
      } else {
        if (settingsModal.isOpen) settingsModal.close();
        stage.enterFloraStudio();
      }
      return;
    }

    if (lower === 'k' && !e.shiftKey) {
      e.preventDefault();
      if (shelfStudioState.active) {
        stage.exitBookshelfStudio();
      } else {
        if (settingsModal.isOpen) settingsModal.close();
        stage.enterBookshelfStudio();
      }
      return;
    }

    if (lower === 'y' && !e.shiftKey) {
      e.preventDefault();
      if (shelfStudioState.active && shelfStudioState.selectedTargetType === 'table') {
        stage.exitBookshelfStudio();
      } else {
        if (settingsModal.isOpen) settingsModal.close();
        stage.enterBookshelfStudio({ preferTarget: 'table' });
      }
      return;
    }

    if (lower === 'r') {
      e.preventDefault();
      if (e.shiftKey) {
        stage.resetSheets();
        stage.resetCameraToDefaultView();
      } else {
        stage.resetCameraToDefaultView();
      }
      syncControlAttributes();
    }
  });

  const timer = new THREE.Timer();
  timer.connect(document);

  sceneManager.renderer.setAnimationLoop(() => {
    timer.update();
    const delta = timer.getDelta();
    const elapsed = timer.getElapsed();
    sceneManager.update(delta, elapsed);
    stage.update(elapsed, delta);
    sceneManager.render();
  });

  // 立即完成首帧 WebGL 渲染后再温和揭幕，杜绝加载页退场瞬间闪黑或提前露按钮
  sceneManager.update(0.016, 0);
  stage.update(0, 0.016);
  sceneManager.render();
  loader?.setProgress?.(100);
  loader?.finish?.();

  window.__BOOK_OCEAN__ = {
    getSheetCount: () => stage.sheets.length,
    getPortalCount: () => stage.portalSheets.length,
    getCharacters: () => CHARACTER_PRESETS.map((c) => c.id),
    getCurrentCharacter: () => stage.currentCharacter.id,
    setCharacter: (id) => selectCharacter(id),
    cycleCharacter: () => {
      const next = stage.cycleCharacter();
      syncControlAttributes();
      return next;
    },
    getTimes: () => TIME_LIGHTING_PRESETS.map((t) => t.id),
    getCurrentTime: () => stage.currentTime.id,
    setTime: (id) => selectTime(id),
    cycleTime: () => {
      const next = stage.cycleTime();
      syncControlAttributes();
      return next;
    },
    resetSheets: () => stage.resetSheets(),
    pulsePortals: () => stage.pulseAllPortals(),
    openSettings: () => {
      stage.exitFloraStudio();
      stage.exitBookshelfStudio();
      if (sheetModal.isOpen) sheetModal.close(true);
      if (bookModal.isOpen) bookModal.close(true);
      if (adminModal.isOpen) adminModal.close();
      settingsModal.open();
    },
    closeSettings: () => settingsModal.close(),
    setPassthroughSettings: (enabled) => {
      if (!settingsModal.isOpen && enabled) window.__BOOK_OCEAN__.openSettings();
      const res = settingsModal.setPassthrough(enabled);
      syncControlAttributes();
      return res;
    },
    getCameraMode: () => ({
      viewMode: computeFreeCameraActive() ? 'edit' : 'focus',
      freeCameraMode: Boolean(sceneManager.freeCameraMode),
      focusMode: Boolean(stage.dragController?.focusMode),
      manualEditMode: Boolean(stage.isManualEditMode?.()),
      carrierToolMode: stage.getCarrierToolMode?.() || null,
      hasCustomDefaultView: Boolean(sceneManager.hasCustomDefaultView?.()),
      view: sceneManager.captureCurrentViewAsSpec?.() || null,
    }),
    getViewMode: () => (computeFreeCameraActive() ? 'edit' : 'focus'),
    setEditMode: (enabled) => {
      const next = Boolean(enabled);
      if (!next && settingsModal.isOpen && settingsModal.isPassthrough) {
        settingsModal.close();
      }
      stage.setManualEditMode(next, { resetViewOnFocus: !next });
      syncControlAttributes();
      return window.__BOOK_OCEAN__.getViewMode();
    },
    toggleViewMode: () => {
      resetCamBtn?.click();
      return window.__BOOK_OCEAN__.getViewMode();
    },
    resetCameraToDefaultView: (immediate = false) => {
      const view = stage.resetCameraToDefaultView(immediate);
      syncControlAttributes();
      return view;
    },
    saveCurrentViewAsDefault: () => {
      const spec = stage.saveCurrentViewAsDefault();
      syncControlAttributes();
      return spec;
    },
    resetFactoryDefaultView: () => {
      const view = stage.resetFactoryDefaultView();
      syncControlAttributes();
      return view;
    },
    addBlankSheetAt: (x = 0, z = 2.2) => {
      const sheet = stage.addBlankSheetAt(x, z);
      syncControlAttributes();
      return sheet ? sheet.sheetKey : null;
    },
    addBlankFloorBookAt: (x = 0, z = 2.2) => {
      const book = stage.addBlankFloorBookAt(x, z);
      syncControlAttributes();
      return book ? book.id : null;
    },
    addShelfBlankBooks: (count = 4) => {
      const added = stage.addBlankBooksToSelectedShelf(count);
      syncControlAttributes();
      return added.length;
    },
    removeShelfBlankBooks: (count = 4) => {
      const n = stage.removeBlankBooksFromSelectedShelf(count);
      syncControlAttributes();
      return n;
    },
    getBlankCarrierStats: () => stage.getBlankCarrierStats(),
    getCarrierToolMode: () => stage.getCarrierToolMode(),
    setCarrierToolMode: (mode) => {
      const res = stage.setCarrierToolMode(mode);
      syncControlAttributes();
      return res;
    },
    toggleCarrierToolMode: (mode) => {
      const res = stage.toggleCarrierToolMode(mode);
      syncControlAttributes();
      return res;
    },
    getScenePrefs: () => stage.getScenePrefs(),
    setScenePrefs: (partial) => {
      const next = stage.applyScenePrefs(partial);
      syncControlAttributes();
      return next;
    },
    resetScenePrefs: () => {
      const next = stage.resetScenePrefs();
      syncControlAttributes();
      return next;
    },
    setFocalLengthMm: (mm, immediate = false) => {
      const next = stage.applyScenePrefs(
        { cameraFocalMm: Number(mm) },
        { persist: true, reconcile: false, immediateCamera: Boolean(immediate) },
      );
      syncControlAttributes();
      return next.cameraFocalMm;
    },
    getFocalLengthMm: () => sceneManager.getFocalLengthMm(),
    setPostFxIntensity: (val) => {
      const next = stage.applyScenePrefs(
        { postFxIntensity: Number(val) },
        { persist: true, reconcile: false },
      );
      syncControlAttributes();
      return next.postFxIntensity;
    },
    getPostFxState: () => sceneManager.getPostFxState?.() || null,
    getPostFxTuning: () => sceneManager.getPostFxTuning?.() || null,
    setPostFxTuning: (partial = {}) => {
      const next = stage.applyScenePrefs(partial, { persist: true, reconcile: false });
      syncControlAttributes();
      return sanitizePostFxTuning(next);
    },
    getTyndallLight: () => sceneManager.getTyndallLight?.() || null,
    setTyndallLight: (partial = {}) => {
      const next = stage.applyScenePrefs(partial, { persist: true, reconcile: false });
      syncControlAttributes();
      return sanitizeTyndallLight(next);
    },
    getPixelFx: () => sceneManager.getPixelFx?.() || null,
    setPixelFx: (partial = {}) => {
      const next = stage.applyScenePrefs(partial, { persist: true, reconcile: false });
      syncControlAttributes();
      return sanitizePixelFx(next);
    },
    togglePixelFx: () => {
      const next = stage.togglePixelFx();
      syncControlAttributes();
      return sanitizePixelFx(next);
    },
    setCameraView: (opts = {}, immediate = true) => {
      sceneManager.setCameraView(opts, immediate);
      stage.update(0, 0);
      sceneManager.render();
      return window.__BOOK_OCEAN__.getDebugState();
    },
    renderOnce: () => {
      sceneManager.update(0.05);
      stage.update(0, 0);
      sceneManager.render();
    },
    enterFloraStudio: () => stage.enterFloraStudio(),
    exitFloraStudio: () => stage.exitFloraStudio(),
    getStudioState: () => stage.getStudioState(),
    enterBookshelfStudio: (opts) => stage.enterBookshelfStudio(opts),
    enterTableStudio: () => stage.enterBookshelfStudio({ preferTarget: 'table' }),
    exitBookshelfStudio: () => stage.exitBookshelfStudio(),
    getShelfStudioState: () => stage.getShelfStudioState(),
    getLibraryTables: () => (stage.libraryTables || []).map((t) => t.toSpec()),
    applyBookshelfLayoutPreset: (presetId) => stage.applyBookshelfLayoutPreset(presetId),
    openAdmin: (tab = 'books') => {
      stage.exitFloraStudio();
      stage.exitBookshelfStudio();
      if (sheetModal.isOpen) sheetModal.close(true);
      if (bookModal.isOpen) bookModal.close(true);
      if (settingsModal.isOpen) {
        settingsModal.close(true);
        settingsBtn?.setAttribute('aria-expanded', 'false');
      }
      adminModal.open(tab);
    },
    openSheetById: (id) => {
      const target = stage.sheets.find((s) => s.sheetKey === id || String(s.id) === String(id));
      if (target) openSheetSubpage(target);
      return Boolean(target);
    },
    openBookById: (id) => {
      let target = stage.tableProps?.books?.find((b) => b.id === id) || null;
      if (!target && stage.bookshelves) {
        for (let i = 0; i < stage.bookshelves.length; i++) {
          const sb = stage.bookshelves[i].shelfBooks.find((b) => b.id === id && !b.isExtracted && !b.isDeleted);
          if (sb) {
            target = sb;
            break;
          }
        }
      }
      if (target) openBookSubpage(target);
      return Boolean(target);
    },
    getStoreSnapshot: () => ({
      canEdit: store.canEdit,
      isWritableDev: store.isWritableDev,
      saveState: store.saveState,
      bookCount: stage.tableProps?.books?.length || 0,
      sheetCount: stage.sheets.length,
    }),
    getDebugState: () => ({
      viewMode: computeFreeCameraActive() ? 'edit' : 'focus',
      freeCameraMode: Boolean(sceneManager.freeCameraMode),
      focusMode: Boolean(stage.dragController?.focusMode),
      manualEditMode: Boolean(stage.isManualEditMode?.()),
      carrierToolMode: stage.getCarrierToolMode?.() || null,
      hasCustomDefaultView: Boolean(sceneManager.hasCustomDefaultView?.()),
      settingsPassthrough: Boolean(settingsModal?.isOpen && settingsModal?.isPassthrough),
      cameraFov: sceneManager.camera.fov,
      cameraFocalMm: sceneManager.getFocalLengthMm(),
      cameraRadius: Number(sceneManager.targetRadius.toFixed(3)),
      cameraPitchDeg: Number(THREE.MathUtils.radToDeg(sceneManager.targetPitch).toFixed(2)),
      cameraYawDeg: Number(THREE.MathUtils.radToDeg(sceneManager.targetYaw).toFixed(2)),
      cameraPan: sceneManager.getCameraPan(),
      cameraPos: {
        x: Number(sceneManager.camera.position.x.toFixed(3)),
        y: Number(sceneManager.camera.position.y.toFixed(3)),
        z: Number(sceneManager.camera.position.z.toFixed(3)),
      },
      bookshelfBounds: stage.bookshelf?.getCollisionFootprint() || null,
      bookshelves: (stage.bookshelves || []).map((shelf) => ({
        id: shelf.id,
        styleId: shelf.styleId,
        finishId: shelf.finishId,
        bays: shelf.bays,
        tiers: shelf.tiers,
        hasRail: shelf.hasRail,
        bookDensity: shelf.bookDensity,
        bookArrangement: shelf.bookArrangement,
        bounds: shelf.getCollisionFootprint(),
        shelfBookCount: shelf.shelfBooks.length,
        extractedCount: shelf.shelfBooks.filter((sb) => sb.isExtracted).length,
      })),
      libraryLadder: stage.libraryLadder ? {
        ...stage.libraryLadder.toSpec(),
        bounds: stage.libraryLadder.getCollisionFootprint(),
      } : null,
      libraryTables: (stage.libraryTables || []).map((t) => ({
        ...t.toSpec(),
        bounds: t.getCollisionFootprint(),
      })),
      maxBookStackDepth: Math.max(0, ...stage.tableProps.books.map((b) => b.getStackDepth())),
      currentCharacter: stage.currentCharacter.id,
      currentTime: stage.currentTime.id,
      postFx: sceneManager.getPostFxState?.() || null,
      tyndall: sceneManager.getTyndallLight?.() || null,
      pixelFx: sceneManager.getPixelFx?.() || null,
      atmosphereTuning: stage.tableProps?.getAtmosphereTuning?.() || null,
      floorStyle: 'checkerboard',
      sheetCount: stage.sheets.length,
      portalCount: stage.portalSheets.length,
      bookCount: stage.tableProps.books.length,
      bookVariants: Array.from(new Set(stage.tableProps.books.map((b) => b.variantId))),
      propItemCount: stage.tableProps.propItems.length,
      floraClusterCount: stage.fantasyFlora?.clusters?.length || 0,
      activeFloraClusters: stage.fantasyFlora?.getActiveClusterCount?.() || 0,
      maxFloraHeight: stage.fantasyFlora?.getEstimatedMaxHeight?.() || 0,
      butterflyCount: stage.fantasyFlora?.butterflies?.length || 0,
      fauna: stage.animalLayer?.getDiagnostics?.() || null,
      floraPlanterCount: stage.fantasyFlora?.getCollisionFootprints?.().length || 0,
      floraPlanterMaxOuterWidth: Math.max(0, ...(stage.fantasyFlora?.getCollisionFootprints?.() || []).map(p => p.hx * 2)),
      floraPlanterDiagnostics: stage.fantasyFlora?.getPlanterDiagnostics?.() || null,
      scenePrefs: stage.getScenePrefs(),
      ocBounds: stage.ocCenterpiece?.getCollisionBounds() || null,
      ocSize: stage.ocCenterpiece
        ? { w: stage.ocCenterpiece.charWidth, h: stage.ocCenterpiece.charHeight }
        : null,
      books: stage.tableProps.books.map((b) => ({
        id: b.id,
        paletteKey: b.paletteKey,
        variantId: b.variantId,
        isOpen: b.isOpen,
        spreadIndex: b.spreadIndex,
        isAnimating: b.isAnimating,
        passLayer: b.passLayer,
        stackedOn: b.stackedOn ? b.stackedOn.id : null,
        hasContent: store.hasBookContent(b.id),
      })),
      lastPortal: window.__BOOK_OCEAN_LAST_PORTAL__ || null,
      lastSheet: window.__BOOK_OCEAN_LAST_SHEET__ || null,
      lastBook: window.__BOOK_OCEAN_LAST_BOOK__ || null,
    }),
  };

  window.addEventListener('beforeunload', () => {
    sceneManager.renderer.setAnimationLoop(null);
    studioBar.dispose();
    bookshelfStudioBar.dispose();
    timer.dispose();
    stage.dispose();
    sceneManager.dispose();
  });
}

bootstrap().catch((err) => {
  console.error('[Tdex] Bootstrap failed:', err);
  window.__TDEX_LOADER__?.finish?.();
});
