import * as THREE from 'three';
import { PORTAL_ENTRIES, SCENE_CONFIG } from '../config/theme.js';
import {
  CHARACTER_PRESETS,
  DEFAULT_CHARACTER_ID,
  DEFAULT_TIME_ID,
  TIME_LIGHTING_PRESETS,
  getCharacterPresetById,
  getTimePresetById,
} from '../config/visualSchemes.js';
import {
  DEFAULT_PIXEL_FX,
  DEFAULT_POST_FX_TUNING,
  DEFAULT_TYNDALL_LIGHT,
  computeTyndallAnglesFromSunPos,
  sanitizePixelFx,
  sanitizePostFxTuning,
  sanitizeTyndallLight,
} from '../config/postFxPrefsContract.js';
import { DEFAULT_FAUNA_PREFS, sanitizeFaunaPrefs } from '../config/faunaPrefsContract.js';
import { createUnifiedArtPack } from '../textures/proceduralArt.js';
import { createMoundField } from '../scene/moundField.js';
import { PaperSheet } from '../entities/PaperSheet.js';
import { TableProps } from '../entities/TableProps.js';
import { ClassicalBookshelf } from '../entities/ClassicalBookshelf.js';
import { LibraryLadder } from '../entities/LibraryLadder.js';
import { LibraryTable } from '../entities/LibraryTable.js';
import { OriginCharacterCenterpiece } from '../entities/OriginCharacterCenterpiece.js';
import { FantasyEdgeFlora, FLORA_LAYOUT_MODES } from '../entities/FantasyEdgeFlora.js';
import { AnimalDecorationLayer, getSceneWaterCausticsMood } from '../entities/fauna/AnimalDecorationLayer.js';
import {
  BRUSH_STYLES,
  STUDIO_MODES,
  sanitizeCustomPlanters,
} from '../entities/floraCustomContract.js';
import {
  BOOKSHELF_BOOK_ARRANGEMENTS,
  BOOKSHELF_FINISH_IDS,
  BOOKSHELF_LAYOUT_PRESET_IDS,
  BOOKSHELF_LIMITS,
  BOOKSHELF_STYLE_IDS,
  BOOKSHELF_STYLE_META,
  LADDER_FORM_IDS,
  LIBRARY_TABLE_LIMITS,
  LIBRARY_TABLE_STYLE_IDS,
  cloneDefaultBookshelves,
  cloneDefaultLibraryLadder,
  cloneDefaultLibraryTables,
  computeLadderPoseOnShelf,
  findValidBookshelfPlacement,
  findValidLadderPlacement,
  findValidLibraryTablePlacement,
  getBookshelfLayoutPreset,
  nextCustomBookshelfId,
  nextCustomLibraryTableId,
  normalizeBookshelfAngle,
  resolveLadderDragPose,
  sanitizeCustomBookshelf,
  sanitizeCustomBookshelves,
  sanitizeCustomLibraryTable,
  sanitizeCustomLibraryTables,
  sanitizeEvacuatedShelfBooks,
  sanitizeLibraryLadder,
  validateBookshelfPose,
  validateLadderPose,
  validateLibraryTablePose,
} from '../entities/bookshelfCustomContract.js';
import { DragController } from '../interaction/DragController.js';
import { computeLocalRestHeights } from '../interaction/paperPhysics.js';
import { sanitizeCameraViewSpec, setObjectLayerPass } from '../scene/SceneManager.js';
import { BOOK_VARIANT_IDS, getBookVariantProfile } from '../entities/bookAnatomy.js';
import { BOOK_COVER_PALETTES } from '../content/LibraryStore.js';

const SCENE_PREFS_STORAGE_KEY = 'book_ocean_scene_prefs_v4';

export const CARRIER_TOOL_MODES = {
  SHEET_ADD: 'sheet-add',
  SHEET_CLEAR: 'sheet-clear',
  BOOK_ADD: 'book-add',
  BOOK_CLEAR: 'book-clear',
};

const DEFAULT_SCENE_PREFS = {
  showFlora: true,
  ...DEFAULT_FAUNA_PREFS,
  showBookshelves: true,
  showLibraryTable: true,
  showCharacter: true,
  showFloorBooks: true,
  showDeskProps: true,
  showAtmosphereVfx: true,
  showVignette: true,
  floraLayout: 'right',
  floraDensity: 1.05,
  floraSpread: 1.7,
  floraSwayScale: 1.0,
  floraRotAngle: 10,
  floraRotVariance: 145,
  floraScaleBase: 1.35,
  floraScaleVariance: 0.46,
  floraCustomEnabled: false,
  floraBrushStyle: BRUSH_STYLES.MIXED,
  customPlanters: [],
  bookshelfCustomEnabled: false,
  bookshelfLayoutPreset: 'twin_wings',
  customBookshelves: null,
  tableCustomEnabled: false,
  customLibraryTables: cloneDefaultLibraryTables(),
  libraryLadder: cloneDefaultLibraryLadder(),
  evacuatedShelfBooks: [],
  savedDefaultView: null,
  cameraFocalMm: SCENE_CONFIG.camera.focalLength?.defaultMm ?? 50,
  ...DEFAULT_POST_FX_TUNING,
  ...DEFAULT_TYNDALL_LIGHT,
  ...DEFAULT_PIXEL_FX,
};

function clampFinite(val, fallback, min, max) {
  if (val === null || val === undefined || val === '') {
    return THREE.MathUtils.clamp(fallback, min, max);
  }
  const num = Number(val);
  return THREE.MathUtils.clamp(Number.isFinite(num) ? num : fallback, min, max);
}

function sanitizeScenePrefs(raw) {
  const src = raw && typeof raw === 'object' ? raw : {};
  const focalCfg = SCENE_CONFIG.camera.focalLength || { defaultMm: 50, minMm: 24, maxMm: 135 };
  const bookshelfCustomEnabled = Boolean(src.bookshelfCustomEnabled);
  const customBookshelves = Array.isArray(src.customBookshelves)
    ? sanitizeCustomBookshelves(src.customBookshelves)
    : null;
  const bookshelfLayoutPreset =
    src.bookshelfLayoutPreset === null
      ? null
      : BOOKSHELF_LAYOUT_PRESET_IDS.includes(src.bookshelfLayoutPreset)
        ? src.bookshelfLayoutPreset
        : DEFAULT_SCENE_PREFS.bookshelfLayoutPreset;

  return {
    ...DEFAULT_SCENE_PREFS,
    ...src,
    floraLayout: FLORA_LAYOUT_MODES.includes(src.floraLayout) ? src.floraLayout : DEFAULT_SCENE_PREFS.floraLayout,
    floraDensity: clampFinite(src.floraDensity, DEFAULT_SCENE_PREFS.floraDensity, 0.25, 2.0),
    floraSpread: clampFinite(src.floraSpread, DEFAULT_SCENE_PREFS.floraSpread, 0.5, 1.8),
    floraSwayScale: clampFinite(src.floraSwayScale, DEFAULT_SCENE_PREFS.floraSwayScale, 0, 2),
    floraRotAngle: clampFinite(src.floraRotAngle, DEFAULT_SCENE_PREFS.floraRotAngle, -180, 180),
    floraRotVariance: clampFinite(src.floraRotVariance, DEFAULT_SCENE_PREFS.floraRotVariance, 0, 180),
    floraScaleBase: clampFinite(src.floraScaleBase, DEFAULT_SCENE_PREFS.floraScaleBase, 0.55, 1.45),
    floraScaleVariance: clampFinite(src.floraScaleVariance, DEFAULT_SCENE_PREFS.floraScaleVariance, 0, 0.6),
    floraCustomEnabled: Boolean(src.floraCustomEnabled),
    floraBrushStyle: Object.values(BRUSH_STYLES).includes(src.floraBrushStyle)
      ? src.floraBrushStyle
      : DEFAULT_SCENE_PREFS.floraBrushStyle,
    customPlanters: sanitizeCustomPlanters(src.customPlanters),
    bookshelfCustomEnabled,
    bookshelfLayoutPreset,
    customBookshelves,
    showLibraryTable: src.showLibraryTable !== false,
    tableCustomEnabled: Boolean(src.tableCustomEnabled),
    customLibraryTables: Array.isArray(src.customLibraryTables)
      ? sanitizeCustomLibraryTables(src.customLibraryTables)
      : cloneDefaultLibraryTables(),
    libraryLadder: sanitizeLibraryLadder(src.libraryLadder),
    evacuatedShelfBooks: sanitizeEvacuatedShelfBooks(src.evacuatedShelfBooks),
    savedDefaultView: sanitizeCameraViewSpec(src.savedDefaultView),
    cameraFocalMm: clampFinite(src.cameraFocalMm, focalCfg.defaultMm, focalCfg.minMm, focalCfg.maxMm),
    ...sanitizePostFxTuning(src),
    ...sanitizeTyndallLight(src),
    ...sanitizePixelFx(src),
    ...sanitizeFaunaPrefs(src),
  };
}

function createRng(seed) {
  let a = seed >>> 0;
  return function rng() {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * 个人图书馆书页海舞台编排：
 * - 四通道零穿模 Three.js 架构（Layer 1 黑白石砖棋盘格+书页海 -> Layer 2 古籍/水彩器物/OC -> Layer 3 抽拉落定页 -> Layer 4 拖拽/翻页/斜阳流尘）
 * - 角色切换与昼夜时间光影切换完全独立，统一铺设经典石纹黑白格地面
 */
export class BookOceanStage {
  constructor(
    sceneManager,
    { store = null, onInteract, onSpecialSheetClick, onSheetClick, onBookClick, onEntryHoverChange } = {},
  ) {
    this.sceneManager = sceneManager;
    this.store = store;
    this.onInteract = onInteract;
    this.onSpecialSheetClick = onSpecialSheetClick;
    this.onSheetClick = onSheetClick;
    this.onBookClick = onBookClick;
    this.onEntryHoverChange = onEntryHoverChange;

    this.currentCharacter = getCharacterPresetById(DEFAULT_CHARACTER_ID);
    this.currentTime = getTimePresetById(DEFAULT_TIME_ID);
    this.moundField = createMoundField(20261201);

    this.textures = null;
    this.floorMesh = null;
    this.floorMaterial = null;
    this.sheetGroup = null;
    this.sheets = [];
    this.portalSheets = [];
    this.bookshelf = null;
    this.bookshelves = [];
    this.libraryLadder = null;
    this.libraryTables = [];
    this.tableProps = null;
    this.ocCenterpiece = null;
    this.fantasyFlora = null;
    this.animalLayer = null;
    this._disposed = false;
    this._airflowTrackMap = new WeakMap();
    this._airflowFrame = 0;
    this._airflowSources = [];
    this._airflowSuppressUntil = 0;
    this._wasOcTouching = false;
    this.dragController = null;
    this.scenePrefs = this._loadScenePrefs();
    this._manualEditMode = false;
    this._studioActive = false;
    this._studioMode = STUDIO_MODES.BRUSH;
    this._brushUndoStack = [];
    this._shelfStudioActive = false;
    this._selectedTargetType = null; // 'shelf' | 'ladder' | 'table' | null
    this._selectedShelfId = null;
    this._selectedTableId = null;
    this._shelfUndoStack = [];
    this._shelfInvalidTimer = null;
    this._ladderInvalidTimer = null;
    this._tableInvalidTimer = null;
    this._pulseTimers = [];
    this._unsubscribeStore = null;
    this._onStudioStateChange = null;
    this._onShelfStudioStateChange = null;
    this._carrierToolMode = null;
    this._onCarrierToolModeChange = null;
    this._lastRandomBookCombo = '';
    this._blankSpawnSeq = 0;
    this._deletedBookSet = new Set();
  }

  _loadScenePrefs() {
    try {
      const raw = typeof localStorage !== 'undefined' ? localStorage.getItem(SCENE_PREFS_STORAGE_KEY) : null;
      if (!raw) return sanitizeScenePrefs(DEFAULT_SCENE_PREFS);
      return sanitizeScenePrefs(JSON.parse(raw));
    } catch {
      return sanitizeScenePrefs(DEFAULT_SCENE_PREFS);
    }
  }

  async init(options = {}) {
    const { onProgress = null } = options || {};
    const reportStageProgress = (ratio) => {
      if (typeof onProgress === 'function') {
        onProgress(Math.max(0, Math.min(1, ratio)));
      }
    };
    const yieldFrame = () =>
      new Promise((resolve) => {
        let done = false;
        const finish = () => {
          if (done) return;
          done = true;
          resolve();
        };
        if (typeof requestAnimationFrame === 'function') {
          requestAnimationFrame(finish);
        }
        setTimeout(finish, 32);
      });

    this.textures = await createUnifiedArtPack(this.sceneManager.renderer, PORTAL_ENTRIES, (p) => {
      reportStageProgress(p * 0.86);
    });
    await yieldFrame();
    const storeData = this.store?.data || null;

    this._buildDeskFloor();
    this._buildOceanBaseShadow();

    const deletedBookSet = new Set(Array.isArray(storeData?.deletedBookIds) ? storeData.deletedBookIds : []);
    this._deletedBookSet = deletedBookSet;
    const initShelfSpecs =
      this.scenePrefs.bookshelfCustomEnabled && Array.isArray(this.scenePrefs.customBookshelves)
        ? this.scenePrefs.customBookshelves
        : cloneDefaultBookshelves();
    this.bookshelves = initShelfSpecs.map((spec) => this._createBookshelfInstance(spec, deletedBookSet));
    this.bookshelf = this.bookshelves[0] || null;
    this.libraryLadder = new LibraryLadder(this.sceneManager.scene, this.textures, this.scenePrefs.libraryLadder);
    const initTableSpecs =
      this.scenePrefs.tableCustomEnabled && Array.isArray(this.scenePrefs.customLibraryTables)
        ? this.scenePrefs.customLibraryTables
        : cloneDefaultLibraryTables();
    this.libraryTables = initTableSpecs.map((spec) => this._createLibraryTableInstance(spec));

    const maxAniso = this.sceneManager.renderer?.capabilities?.getMaxAnisotropy?.() || 8;
    this.fantasyFlora = new FantasyEdgeFlora(this.sceneManager.scene, this.currentTime, maxAniso, {
      bookshelves: this.bookshelves,
      initialPrefs: this.scenePrefs,
    });
    this.fantasyFlora.setLibraryLadder(this.libraryLadder);
    this.fantasyFlora.setLibraryTables(this.libraryTables);
    this._populateLibraryPaperOcean(storeData);
    reportStageProgress(0.92);
    await yieldFrame();

    computeLocalRestHeights(this.sheets);
    for (let i = 0; i < this.sheets.length; i++) {
      this.sheets[i].syncTransforms(true);
    }

    const initOcAssets = this.textures.characterAssets[this.currentCharacter.id];
    this.ocCenterpiece = new OriginCharacterCenterpiece(
      this.sceneManager.scene,
      this.currentCharacter,
      initOcAssets,
      this.currentTime,
    );
    this.ocCenterpiece.snapToSupportSurface(this.sheets);
    this.fantasyFlora?.setOcCenterpiece?.(this.ocCenterpiece);

    this.tableProps = new TableProps(
      this.sceneManager.scene,
      this.textures,
      this.currentTime,
      this.ocCenterpiece,
      this.bookshelves,
      storeData,
      this.fantasyFlora,
    );
    this.tableProps.setLibraryLadder(this.libraryLadder);
    this.tableProps.setLibraryTables(this.libraryTables);
    this.tableProps.snapToPaperSurface(this.sheets);
    this.ocCenterpiece.updateSunDirection(this.currentTime.lighting.sunPos, true);
    this.tableProps.updateSunDirection(this.currentTime.lighting.sunPos, true);

    this.dragController = new DragController({
      domElement: this.sceneManager.renderer.domElement,
      camera: this.sceneManager.camera,
      sheets: this.sheets,
      sceneManager: this.sceneManager,
      tableProps: this.tableProps,
      ocCenterpiece: this.ocCenterpiece,
      bookshelves: this.bookshelves,
      libraryLadder: this.libraryLadder,
      libraryTables: this.libraryTables,
      fantasyFlora: this.fantasyFlora,
      onInteract: this.onInteract,
      onEntryHoverChange: this.onEntryHoverChange,
      onFocalLengthChange: (mm) => {
        this.applyScenePrefs({ cameraFocalMm: mm }, { persist: true, reconcile: false, immediateCamera: false });
      },
      onBrushStrokeCommit: (addedIds, planters) => {
        if (Array.isArray(addedIds) && addedIds.length > 0) {
          this._brushUndoStack.push(addedIds);
          if (this._brushUndoStack.length > 24) this._brushUndoStack.shift();
        }
        this.commitCustomPlanters(planters, { reconcile: true });
      },
      onShelfSelect: (shelfId) => {
        this.selectStudioBookshelf(shelfId);
      },
      onShelfPoseValidate: (shelfId, x, z, rotY) => this.validateStudioBookshelfPose(shelfId, x, z, rotY),
      onShelfPoseCommit: (shelfId, x, z, rotY, origPose, origLadderPose) =>
        this.commitStudioBookshelfPose(shelfId, x, z, rotY, origPose, origLadderPose),
      onShelfWheelRotate: (deltaRad) => this.rotateSelectedBookshelfBy(deltaRad),
      onLadderSelect: () => {
        this.selectStudioLadder();
      },
      onLadderPoseResolveAndValidate: (rawX, rawZ, rotY, opts) =>
        this.resolveAndValidateLadderPose(rawX, rawZ, rotY, opts),
      onLadderPoseCommit: (nextPose, origPose) => this.commitStudioLadderPose(nextPose, origPose),
      onTableSelect: (tableId) => {
        this.selectStudioTable(tableId);
      },
      onTablePoseValidate: (tableId, x, z, rotY) => this.validateStudioTablePose(tableId, x, z, rotY),
      onTablePoseCommit: (tableId, x, z, rotY, origPose) =>
        this.commitStudioTablePose(tableId, x, z, rotY, origPose),
      hasBookContent: (bookId) => Boolean(this.store?.hasBookContent?.(bookId)),
      isBlankSheet: (sheet) =>
        Boolean(sheet && !sheet.isSpecialEntry && !sheet.hasContent && !this.store?.hasSheetContent?.(sheet.sheetKey)),
      isBlankFloorBook: (book) =>
        Boolean(book && book.kind === 'book' && !book.hasContent && !this.store?.hasBookContent?.(book.id)),
      onCarrierAddSheetAt: (wx, wz, opts) => this.addBlankSheetAt(wx, wz, opts),
      onCarrierRemoveSheets: (sheets) => this.removeBlankSheetsList(sheets),
      onCarrierAddBookAt: (wx, wz) => this.addBlankFloorBookAt(wx, wz),
      onCarrierRemoveBooks: (books) => this.removeBlankFloorBooksList(books),
      onCarrierStrokeFinish: () => this._onCarrierToolModeChange?.(this._carrierToolMode),
      onBookClick: (book, worldX, worldZ) => {
        this.onBookClick?.(book, worldX, worldZ);
      },
      onSheetClick: (sheet) => {
        if (sheet.isSpecialEntry) {
          this.onSpecialSheetClick?.(sheet);
        }
        if (this.onSheetClick) {
          this.onSheetClick(sheet);
        } else {
          this.sceneManager.nudgeFocusAt(sheet.currentPos.x, sheet.currentPos.y);
        }
      },
    });

    this.applyScenePrefs(this.scenePrefs, { persist: false, reconcile: false, immediateCamera: true });
    if (this.scenePrefs.savedDefaultView) {
      this.sceneManager.setSavedDefaultView?.(this.scenePrefs.savedDefaultView);
      this.sceneManager.resetToDefaultView?.(true);
    }
    // 启动后校验已恢复书架与角色/软枕/自定义花槽零冲突，并恢复撤离/防丢稿藏书与全局 bookId 唯一性
    this._validateAndResolveBookshelvesOnStartup();
    this._restorePersistedEvacuatedBooks();
    this._reconcileBookUniquenessAndEvacuatedPrefs({ persist: false });
    // 全部实体初始化完毕后，按已加载的植物/书架偏好做一次静默零重叠整理（覆盖刷新恢复 left/bottom/all/custom 场景）
    this.tableProps?.reconcileObstaclesAfterShow?.({ immediate: true });
    this._reconcileFloraSheets({ immediate: true });
    this.syncContentHighlights();
    this.dragController?.refreshInteractiveTargets();

    if (this._disposed) return;
    this._syncSceneWaterCaustics(this.scenePrefs, this.currentTime);
    const animalLayer = new AnimalDecorationLayer(this.sceneManager.scene, {
      sampleRestY: (x, z) => this._sampleFeatherRestY(x, z),
      useExternalSceneCaustics: this.sceneManager.supportsOverheadWaterCaustics(),
    });
    this.animalLayer = animalLayer;
    try {
      const loaded = await animalLayer.load(this.sceneManager.renderer, this.currentTime, this.scenePrefs);
      if (this._disposed || this.animalLayer !== animalLayer) {
        animalLayer.dispose();
        return;
      }
      if (loaded) {
        animalLayer.setUseExternalSceneCaustics(this.sceneManager.supportsOverheadWaterCaustics());
        animalLayer.setPreferences(this.scenePrefs);
        animalLayer.setAtmosphereGlow(this.scenePrefs.showAtmosphereVfx !== false);
        this._syncSceneWaterCaustics(this.scenePrefs, this.currentTime);
        this._applyFloraPreferences(this.scenePrefs);
      } else {
        this.animalLayer = null;
        this._applyFloraPreferences(this.scenePrefs);
      }
    } catch (err) {
      animalLayer.dispose();
      if (this.animalLayer === animalLayer) this.animalLayer = null;
      if (this._disposed) return;
      console.warn('[BookOceanStage] AnimalDecorationLayer load skipped:', err);
      this._applyFloraPreferences(this.scenePrefs);
    }

    if (this._disposed) return;
    reportStageProgress(1);
    if (this.store?.subscribe) {
      this._unsubscribeStore = this.store.subscribe(() => {
        this._getDeletedBookSet();
        this.syncContentHighlights();
        this._syncEvacuatedBooksPrefIfChanged();
      });
    }
  }

  syncContentHighlights() {
    if (!this.store) return;
    for (let i = 0; i < this.sheets.length; i++) {
      const sheet = this.sheets[i];
      const hasContent = Boolean(this.store.hasSheetContent?.(sheet.sheetKey));
      sheet.setHasContent?.(hasContent, this.sheetGroup);
    }
    const floorBooks = this.tableProps?.books || [];
    for (let i = 0; i < floorBooks.length; i++) {
      const book = floorBooks[i];
      book.setHasContent?.(Boolean(this.store.hasBookContent?.(book.id)));
    }
    for (let i = 0; i < this.bookshelves.length; i++) {
      const shelf = this.bookshelves[i];
      if (!shelf?.shelfBooks) continue;
      for (let j = 0; j < shelf.shelfBooks.length; j++) {
        const sb = shelf.shelfBooks[j];
        sb.setHasContent?.(Boolean(this.store.hasBookContent?.(sb.id)));
      }
    }
  }

  getScenePrefs() {
    return { ...this.scenePrefs };
  }

  applyScenePrefs(partial = {}, { persist = true, reconcile = true, immediateCamera = false } = {}) {
    const prevPrefs = this.scenePrefs;
    const prevShowShelves = this.scenePrefs.showBookshelves !== false;
    const prevShowTables = this.scenePrefs.showLibraryTable !== false;
    const prevShowChar = this.scenePrefs.showCharacter !== false;

    const next = sanitizeScenePrefs({
      ...this.scenePrefs,
      ...partial,
    });
    delete next.floraSeedOffset;
    this.scenePrefs = next;
    const customChanged =
      prevPrefs.floraCustomEnabled !== next.floraCustomEnabled ||
      JSON.stringify(prevPrefs.customPlanters) !== JSON.stringify(next.customPlanters);
    const ladderChanged = JSON.stringify(prevPrefs.libraryLadder) !== JSON.stringify(next.libraryLadder);
    const tablesChanged =
      prevPrefs.showLibraryTable !== next.showLibraryTable ||
      prevPrefs.tableCustomEnabled !== next.tableCustomEnabled ||
      JSON.stringify(prevPrefs.customLibraryTables) !== JSON.stringify(next.customLibraryTables);
    const floraObstaclesChanged =
      customChanged ||
      ladderChanged ||
      tablesChanged ||
      ['showFlora', 'floraLayout', 'floraDensity', 'floraSpread', 'showBookshelves'].some(
        (key) => prevPrefs[key] !== next[key],
      );

    if (prevShowShelves && next.showBookshelves === false) {
      this.tableProps?.flushPendingShelfCommits?.();
    }

    for (let i = 0; i < this.bookshelves.length; i++) {
      this.bookshelves[i].setUserVisible(next.showBookshelves !== false);
    }
    for (let i = 0; i < this.libraryTables.length; i++) {
      this.libraryTables[i].setUserVisible(next.showLibraryTable !== false);
    }
    if (this._shelfStudioActive && next.showLibraryTable === false && this._selectedTargetType === 'table') {
      this._selectedTableId = null;
      this._selectedShelfId = this.bookshelves[0]?.id || null;
      this._selectedTargetType = this._selectedShelfId
        ? 'shelf'
        : this.libraryLadder?.isEffectivelyVisible?.()
          ? 'ladder'
          : null;
      this._syncShelfStudioGizmos();
      this._emitShelfStudioState();
    } else if (prevShowTables !== (next.showLibraryTable !== false)) {
      this._syncShelfStudioGizmos();
      this._emitShelfStudioState();
    }
    if (this.libraryLadder) {
      const lSpec = next.libraryLadder || cloneDefaultLibraryLadder();
      if (this.libraryLadder.formId !== lSpec.formId || this.libraryLadder.finishId !== lSpec.finishId) {
        this.libraryLadder.applyAppearance({ formId: lSpec.formId, finishId: lSpec.finishId });
      }
      this.libraryLadder.setPose(lSpec.x, lSpec.z, lSpec.rotY, lSpec.attachedShelfId, lSpec.railOffset);
      this.libraryLadder.setUserVisible(Boolean(lSpec.visible));
      this.libraryLadder.setSuppressedByShelfToggle(
        next.showBookshelves === false && Boolean(lSpec.attachedShelfId),
      );
    }
    const prevCharVisible = this.ocCenterpiece ? !this.ocCenterpiece.userHidden : null;
    this.ocCenterpiece?.setUserVisible(next.showCharacter !== false);
    const nextCharVisible = this.ocCenterpiece ? !this.ocCenterpiece.userHidden : null;
    if (prevCharVisible !== null && prevCharVisible !== nextCharVisible) {
      this.animalLayer?.syncFeatherGroundHeights?.();
    }
    this.tableProps?.setFloorBooksVisible?.(next.showFloorBooks !== false);
    this.tableProps?.setDeskPropsVisible?.(next.showDeskProps !== false);
    this.tableProps?.setAtmosphereVfxVisible?.(next.showAtmosphereVfx !== false);
    this.sceneManager?.setAtmosphereVfxEnabled?.(next.showAtmosphereVfx !== false);
    const postFxTuning = sanitizePostFxTuning(next);
    this.sceneManager?.setPostFxTuning?.(postFxTuning);
    this.sceneManager?.setPostFxIntensity?.(postFxTuning.postFxIntensity);
    const tyndallConfig = sanitizeTyndallLight(next);
    this.sceneManager?.setTyndallLight?.(tyndallConfig);
    const pixelConfig = sanitizePixelFx(next);
    this.sceneManager?.setPixelFx?.(pixelConfig);
    this.tableProps?.setTyndallActive?.(
      Boolean(tyndallConfig.tyndallEnabled && tyndallConfig.tyndallIntensity > 0.001),
    );
    this.tableProps?.setAtmosphereTuning?.({
      sunbeamScale: postFxTuning.fxSunbeam,
      dustScale: postFxTuning.fxDust,
    });

    this.sceneManager?.setFocalLengthMm?.(next.cameraFocalMm, immediateCamera);

    if (this.fantasyFlora) {
      this.fantasyFlora.group.visible = next.showFlora !== false;
      this._applyFloraPreferences(next);
    }
    if (this.animalLayer) {
      this.animalLayer.setUseExternalSceneCaustics(Boolean(this.sceneManager?.supportsOverheadWaterCaustics?.()));
      this.animalLayer.setPreferences(next);
      this.animalLayer.setAtmosphereGlow(next.showAtmosphereVfx !== false);
    }
    this._syncSceneWaterCaustics(next, this.currentTime);

    if (typeof document !== 'undefined') {
      const appEl = document.getElementById('app');
      if (appEl) {
        appEl.classList.toggle('hide-vignette', next.showVignette === false);
      }
    }

    if (
      reconcile &&
      (floraObstaclesChanged ||
        (!prevShowShelves && next.showBookshelves !== false) ||
        prevShowTables !== (next.showLibraryTable !== false) ||
        (!prevShowChar && next.showCharacter !== false))
    ) {
      if (
        this.libraryLadder &&
        (customChanged ||
          (!prevShowShelves && next.showBookshelves !== false) ||
          (!prevShowChar && next.showCharacter !== false))
      ) {
        const ladderReconciled = this._syncLadderWithBookshelves({ persist: false });
        if (ladderReconciled) {
          next.libraryLadder = this.libraryLadder.toSpec();
          this.scenePrefs = next;
          if (this.fantasyFlora && !next.floraCustomEnabled) {
            this._applyFloraPreferences(next);
          }
          this._syncShelfStudioGizmos();
          this._emitShelfStudioState();
        }
      }
      this.tableProps?.reconcileObstaclesAfterShow?.();
      this._reconcileFloraSheets();
    }

    this.dragController?.refreshInteractiveTargets();

    if (persist) {
      try {
        if (typeof localStorage !== 'undefined') {
          localStorage.setItem(SCENE_PREFS_STORAGE_KEY, JSON.stringify(next));
        }
      } catch {
        // Ignore quota / private mode storage errors
      }
    }

    return this.getScenePrefs();
  }

  resetScenePrefs() {
    if (this._carrierToolMode) this.setCarrierToolMode(null);
    this.exitFloraStudio();
    this.exitBookshelfStudio();
    this._brushUndoStack = [];
    this._shelfUndoStack = [];
    const preservedEvacuated = this._collectEvacuatedShelfBooksSnapshot();
    const hadCustomShelves = Boolean(this.scenePrefs.bookshelfCustomEnabled);
    const hadCustomTables =
      Boolean(this.scenePrefs.tableCustomEnabled) ||
      JSON.stringify(this.libraryTables.map((t) => t.toSpec())) !== JSON.stringify(cloneDefaultLibraryTables());
    const res = this.applyScenePrefs(
      {
        ...DEFAULT_SCENE_PREFS,
        libraryLadder: cloneDefaultLibraryLadder(),
        customLibraryTables: cloneDefaultLibraryTables(),
        evacuatedShelfBooks: preservedEvacuated,
        savedDefaultView: this.scenePrefs.savedDefaultView ?? null,
      },
      { persist: true, reconcile: true },
    );
    if (hadCustomShelves) {
      this._replaceAllBookshelves(cloneDefaultBookshelves(), {
        customEnabled: false,
        presetId: 'twin_wings',
        recordUndo: false,
        restoreLadderSpec: cloneDefaultLibraryLadder(),
      });
    } else {
      this._syncLadderWithBookshelves({ persist: true, targetSpec: cloneDefaultLibraryLadder() });
      this._reconcileBookUniquenessAndEvacuatedPrefs({ persist: true });
    }
    if (hadCustomTables) {
      this._replaceAllLibraryTables(cloneDefaultLibraryTables(), {
        customEnabled: false,
        recordUndo: false,
      });
    }
    return res;
  }

  setStudioStateChangeHandler(fn) {
    this._onStudioStateChange = typeof fn === 'function' ? fn : null;
  }

  setShelfStudioStateChangeHandler(fn) {
    this._onShelfStudioStateChange = typeof fn === 'function' ? fn : null;
  }

  setCarrierToolModeChangeHandler(fn) {
    this._onCarrierToolModeChange = typeof fn === 'function' ? fn : null;
  }

  getCarrierToolMode() {
    return this._carrierToolMode || null;
  }

  setCarrierToolMode(mode) {
    const validModes = Object.values(CARRIER_TOOL_MODES);
    const next = validModes.includes(mode) ? mode : null;
    if (next) {
      this.exitFloraStudio();
      this.exitBookshelfStudio();
      if (
        (next === CARRIER_TOOL_MODES.BOOK_ADD || next === CARRIER_TOOL_MODES.BOOK_CLEAR) &&
        this.scenePrefs.showFloorBooks === false
      ) {
        this.applyScenePrefs({ showFloorBooks: true }, { persist: true, reconcile: true });
      }
    }
    this._carrierToolMode = next;
    this.dragController?.setCarrierToolMode?.(this._carrierToolMode);
    this._onCarrierToolModeChange?.(this._carrierToolMode);
    return this._carrierToolMode;
  }

  toggleCarrierToolMode(mode) {
    return this.setCarrierToolMode(this._carrierToolMode === mode ? null : mode);
  }

  getStudioState() {
    return {
      active: this._studioActive,
      mode: STUDIO_MODES.BRUSH,
      brushStyle: this.scenePrefs.floraBrushStyle || BRUSH_STYLES.MIXED,
      planterCount: this.scenePrefs.customPlanters?.length || 0,
      canUndoStroke: this._brushUndoStack.length > 0,
      customEnabled: Boolean(this.scenePrefs.floraCustomEnabled),
    };
  }

  _emitStudioState() {
    this._onStudioStateChange?.(this.getStudioState());
  }

  enterFloraStudio() {
    if (this._carrierToolMode) this.setCarrierToolMode(null);
    this.exitBookshelfStudio();
    this._studioActive = true;
    this._studioMode = STUDIO_MODES.BRUSH;

    if (!this.scenePrefs.floraCustomEnabled) {
      this._brushUndoStack = [];
      const exported = this.fantasyFlora?.exportCurrentAsCustomPlanters?.() || [];
      this.applyScenePrefs(
        { showFlora: true, floraCustomEnabled: true, customPlanters: exported },
        { persist: true, reconcile: false },
      );
    } else if (this.scenePrefs.showFlora === false) {
      this.applyScenePrefs({ showFlora: true }, { persist: true, reconcile: true });
    }

    this.fantasyFlora?.setStudioEditState?.({ active: true });
    this.dragController?.setFloraStudioMode?.(STUDIO_MODES.BRUSH, this.scenePrefs.floraBrushStyle);
    this._emitStudioState();
    return this.getStudioState();
  }

  setFloraBrushStyle(style) {
    const validStyle = Object.values(BRUSH_STYLES).includes(style) ? style : BRUSH_STYLES.MIXED;
    this.applyScenePrefs({ floraBrushStyle: validStyle }, { persist: true, reconcile: false });
    if (this._studioActive) {
      this.dragController?.setFloraStudioMode?.(STUDIO_MODES.BRUSH, validStyle);
    }
    this._emitStudioState();
    return validStyle;
  }

  exitFloraStudio() {
    if (!this._studioActive) return;
    this.dragController?.setFloraStudioMode?.(null);
    this._studioActive = false;
    this.fantasyFlora?.clearBrushPreview?.();
    this.fantasyFlora?.setStudioEditState?.({ active: false });
    this._emitStudioState();
  }

  commitCustomPlanters(planters, { reconcile = true } = {}) {
    const clean = sanitizeCustomPlanters(planters);
    const liveIds = new Set(clean.map((p) => p.id));
    this._brushUndoStack = this._brushUndoStack
      .map((ids) => ids.filter((id) => liveIds.has(id)))
      .filter((ids) => ids.length > 0);
    this.applyScenePrefs(
      { showFlora: true, floraCustomEnabled: true, customPlanters: clean },
      { persist: true, reconcile },
    );
    this._emitStudioState();
    return clean;
  }

  undoLastBrushStroke() {
    this.dragController?.cancelActiveStudioDrag?.();
    const ids = this._brushUndoStack.pop();
    if (!ids?.length) {
      this._emitStudioState();
      return null;
    }
    const nextPlanters = this.fantasyFlora?.deleteCustomPlantersByIds?.(ids);
    if (Array.isArray(nextPlanters)) {
      this.commitCustomPlanters(nextPlanters, { reconcile: true });
      return nextPlanters;
    }
    this._emitStudioState();
    return null;
  }

  clearAllCustomPlanters() {
    this.dragController?.cancelActiveStudioDrag?.();
    this._brushUndoStack = [];
    const nextPlanters = this.fantasyFlora?.clearCustomPlanters?.() || [];
    this.commitCustomPlanters(nextPlanters, { reconcile: true });
    return nextPlanters;
  }

  restorePresetFloraLayout() {
    this.dragController?.cancelActiveStudioDrag?.();
    this.exitFloraStudio();
    this._brushUndoStack = [];
    this.applyScenePrefs({ showFlora: true, floraCustomEnabled: false }, { persist: true, reconcile: true });
    this._emitStudioState();
  }

  // ==================== 3D 书架自定义布置与欧式古典/GOSICK 外观工坊 ====================

  _getDeletedBookSet() {
    const merged = new Set(this._deletedBookSet || []);
    const storeDeleted = this.store?.data?.deletedBookIds;
    if (Array.isArray(storeDeleted)) {
      for (let i = 0; i < storeDeleted.length; i++) {
        merged.add(storeDeleted[i]);
      }
    }
    this._deletedBookSet = merged;
    return merged;
  }

  _collectEvacuatedShelfBooksSnapshot() {
    const deletedSet = this._getDeletedBookSet();
    const out = [];
    const seen = new Set();

    // 1. 地面上由删架/缩层撤离下来的书（仍存活且未被删除）
    const floorBooks = this.tableProps?.books || [];
    for (let i = 0; i < floorBooks.length; i++) {
      const b = floorBooks[i];
      if (!b || !b.isEvacuatedShelfBook || deletedSet.has(b.id) || seen.has(b.id)) continue;
      seen.add(b.id);
      const saved = this.store?.data?.booksContent?.[b.id];
      out.push({
        id: b.id,
        title: saved?.title || '',
        paletteKey: saved?.paletteKey || b.paletteKey || 'emerald',
        variantId: saved?.variantId || b.variantId || 'classic_ribbed',
        coverTint: b.coverTint || '#ffffff',
        ribbonColor: saved?.ribbonColor || b.ribbonColor || '#7d282b',
        width: b.width,
        height: b.height,
        thickness: b.thickness,
        spreadSeed: b.spreadIndex ?? 0,
        x: b.currentPos?.x ?? b.homePos?.x ?? 0,
        z: b.currentPos?.y ?? b.homePos?.y ?? 2.2,
        rotY: b.targetRotationY ?? b.homeRotationY ?? 0,
      });
    }

    // 2. 仍停留在书架动态槽（无 initialSnapshot）且含用户写作内容的书（刷新时无法由初始槽再生，必须持久恢复记录）
    for (let i = 0; i < this.bookshelves.length; i++) {
      const shelf = this.bookshelves[i];
      const fwdX = Math.sin(shelf.rotationY || 0);
      const fwdZ = Math.cos(shelf.rotationY || 0);
      for (let j = 0; j < shelf.shelfBooks.length; j++) {
        const sb = shelf.shelfBooks[j];
        if (sb.isExtracted || sb.isDeleted || sb.initialSnapshot || sb.originFloorSpec) continue;
        if (deletedSet.has(sb.id) || seen.has(sb.id)) continue;
        if (!sb.hasContent && !this.store?.hasBookContent?.(sb.id)) continue;
        seen.add(sb.id);
        const wp = sb.getWorldPosition(new THREE.Vector3());
        const saved = this.store?.data?.booksContent?.[sb.id];
        out.push({
          id: sb.id,
          title: saved?.title || sb.title || '',
          paletteKey: saved?.paletteKey || sb.paletteKey || 'emerald',
          variantId: saved?.variantId || sb.variantId || 'classic_ribbed',
          coverTint: sb.coverTint || '#ffffff',
          ribbonColor: saved?.ribbonColor || sb.ribbonColor || '#7d282b',
          width: sb.floorSpec?.width ?? sb.dimD ?? 0.86,
          height: sb.floorSpec?.height ?? sb.dimH ?? 1.1,
          thickness: sb.floorSpec?.thickness ?? sb.dimW ?? 0.22,
          spreadSeed: sb.spreadSeed ?? 0,
          x: wp.x + fwdX * 1.05,
          z: wp.z + fwdZ * 1.05,
          rotY: shelf.rotationY || 0,
        });
      }
    }

    return sanitizeEvacuatedShelfBooks(out);
  }

  _syncEvacuatedBooksPrefIfChanged() {
    const nextEvac = this._collectEvacuatedShelfBooksSnapshot();
    const prevJson = JSON.stringify(this.scenePrefs.evacuatedShelfBooks || []);
    const nextJson = JSON.stringify(nextEvac);
    if (prevJson !== nextJson) {
      this.applyScenePrefs({ evacuatedShelfBooks: nextEvac }, { persist: true, reconcile: false });
    }
  }

  _validateAndResolveBookshelvesOnStartup() {
    const ocBounds = this.ocCenterpiece?.getCollisionBounds?.() || null;
    const ocCushionFootprint = this.ocCenterpiece?.getCushionFootprint?.() || null;
    const customPlanters = this.fantasyFlora?.getCustomPlanterFootprints?.() || [];
    const placedFootprints = [];
    let adjusted = false;

    for (let i = 0; i < this.bookshelves.length; i++) {
      const shelf = this.bookshelves[i];
      const spec = shelf.toSpec();
      const ctx = {
        siblings: placedFootprints,
        ocBounds,
        ocCushionFootprint,
        customPlanters,
        ignoreId: spec.id,
      };
      if (!validateBookshelfPose(spec, ctx).valid) {
        const safe = findValidBookshelfPlacement(spec, ctx);
        if (safe) {
          shelf.setPose(safe.x, safe.z, safe.rotY);
          adjusted = true;
        }
      }
      const fp = shelf.getCollisionFootprint();
      if (fp) placedFootprints.push(fp);
    }

    const ladderAdjusted = this._syncLadderWithBookshelves({ persist: false });
    const tablesAdjusted = this._resolveTablesAgainstScene({ persist: false });

    if (adjusted) {
      this.fantasyFlora?.setBookshelves?.(this.bookshelves);
      this._persistBookshelfSpecs({ customEnabled: true, presetId: null, reconcile: false });
    } else if (ladderAdjusted && this.libraryLadder) {
      this.fantasyFlora?.setLibraryLadder?.(this.libraryLadder);
      this.applyScenePrefs(
        { libraryLadder: this.libraryLadder.toSpec() },
        { persist: true, reconcile: false },
      );
    }
    if (tablesAdjusted) {
      this._persistLibraryTableSpecs({ tableCustomEnabled: true, reconcile: false });
    }
  }

  _restorePersistedEvacuatedBooks() {
    if (!this.tableProps) return;
    const deletedSet = this._getDeletedBookSet();
    const liveIds = new Set((this.tableProps.books || []).map((b) => b.id));
    for (let i = 0; i < this.bookshelves.length; i++) {
      for (let j = 0; j < this.bookshelves[i].shelfBooks.length; j++) {
        const sb = this.bookshelves[i].shelfBooks[j];
        if (!sb.isExtracted && !sb.isDeleted) liveIds.add(sb.id);
      }
    }

    const persisted = Array.isArray(this.scenePrefs.evacuatedShelfBooks) ? this.scenePrefs.evacuatedShelfBooks : [];
    for (let i = 0; i < persisted.length; i++) {
      const rec = persisted[i];
      if (!rec?.id || deletedSet.has(rec.id) || liveIds.has(rec.id)) continue;
      const spawned = this.tableProps.spawnEvacuatedShelfBook(
        {
          ...rec,
          hasContent: Boolean(this.store?.hasBookContent?.(rec.id)),
        },
        { x: rec.x, z: rec.z },
      );
      if (spawned) liveIds.add(rec.id);
    }

    // 兜底防丢稿：Store 中已有正文内容、未删除但当前场景无实体入口的藏书，一律自动在地面安全恢复
    const booksContent = this.store?.data?.booksContent;
    if (booksContent && typeof booksContent === 'object') {
      const ids = Object.keys(booksContent);
      for (let i = 0; i < ids.length; i++) {
        const bookId = ids[i];
        if (deletedSet.has(bookId) || liveIds.has(bookId)) continue;
        if (!this.store?.hasBookContent?.(bookId)) continue;
        const rec = this.store.getBookRecord(bookId);
        const angle = (i * 1.47) % (Math.PI * 2);
        const spawned = this.tableProps.spawnEvacuatedShelfBook(
          {
            id: bookId,
            title: rec?.title || '',
            paletteKey: rec?.paletteKey || 'emerald',
            variantId: rec?.variantId || 'classic_ribbed',
            ribbonColor: rec?.ribbonColor || '#7d282b',
            hasContent: true,
          },
          { x: Math.cos(angle) * 3.4, z: Math.sin(angle) * 2.5 + 1.2 },
        );
        if (spawned) liveIds.add(bookId);
      }
    }
  }

  /**
   * 强一致性去重与撤离清单同步：
   * 确保每个 bookId 在地面之间、地面与书架之间、书架之间均至多只有一个存活实体，并剔除已删除 ID。
   */
  _reconcileBookUniquenessAndEvacuatedPrefs({ persist = false } = {}) {
    const deletedSet = this._getDeletedBookSet();
    const floorBookMap = new Map();

    // 1. 地面书籍内部去重 + 剔除已删除 ID（不依赖 Map 静默覆盖）
    if (this.tableProps && Array.isArray(this.tableProps.books)) {
      const floorSnapshot = [...this.tableProps.books];
      for (let i = 0; i < floorSnapshot.length; i++) {
        const b = floorSnapshot[i];
        if (!b?.id) continue;
        if (deletedSet.has(b.id) || floorBookMap.has(b.id)) {
          this.tableProps.detackUpperBooksOn?.(b);
          const bIdx = this.tableProps.books.indexOf(b);
          if (bIdx >= 0) this.tableProps.books.splice(bIdx, 1);
          const aIdx = this.tableProps.allProps?.indexOf(b) ?? -1;
          if (aIdx >= 0) this.tableProps.allProps.splice(aIdx, 1);
          if (b.group?.parent) b.group.parent.remove(b.group);
          b.dispose?.();
          continue;
        }
        floorBookMap.set(b.id, b);
      }
    }

    const occupiedIds = new Set(floorBookMap.keys());

    // 2. 书架与地面/书架之间去重 + 剔除已删除 ID
    for (let i = 0; i < this.bookshelves.length; i++) {
      const shelf = this.bookshelves[i];
      for (let j = 0; j < shelf.shelfBooks.length; j++) {
        const sb = shelf.shelfBooks[j];
        if (sb.isExtracted || sb.isDeleted) continue;
        if (deletedSet.has(sb.id)) {
          sb.setDeleted(true);
          continue;
        }
        if (occupiedIds.has(sb.id)) {
          const floorMatch = floorBookMap.get(sb.id) || null;
          sb.markExtracted(floorMatch, false);
          if (floorMatch && floorMatch.isExtractedFromShelf && !floorMatch.sourceShelfBook) {
            floorMatch.sourceShelfBook = sb;
          }
          continue;
        }
        occupiedIds.add(sb.id);
      }
    }

    const nextEvac = this._collectEvacuatedShelfBooksSnapshot();
    this.scenePrefs.evacuatedShelfBooks = nextEvac;
    if (persist) {
      this.applyScenePrefs({ evacuatedShelfBooks: nextEvac }, { persist: true, reconcile: false });
    }
    return nextEvac;
  }

  _createBookshelfInstance(rawSpec, deletedBookSet = null) {
    const activeDeleted = deletedBookSet || this._getDeletedBookSet();
    const spec = sanitizeCustomBookshelf(rawSpec) || cloneDefaultBookshelves()[0];
    const shelf = new ClassicalBookshelf(this.sceneManager.scene, this.textures, {
      id: spec.id,
      titlePrefix: spec.titlePrefix,
      seed: spec.seed,
      x: spec.x,
      z: spec.z,
      rotationY: spec.rotY,
      styleId: spec.styleId,
      finishId: spec.finishId,
      bays: spec.bays,
      tiers: spec.tiers,
      hasRail: spec.hasRail,
      bookDensity: spec.bookDensity,
      bookArrangement: spec.bookArrangement,
      shelfBookManifest: spec.shelfBookManifest ?? null,
      deletedBookSet: activeDeleted,
    });
    shelf.setUserVisible(this.scenePrefs.showBookshelves !== false);
    shelf.applyTimePreset(this.currentTime, true);
    for (let j = 0; j < shelf.shelfBooks.length; j++) {
      const sb = shelf.shelfBooks[j];
      this.store?.registerBookFallbackMeta?.(sb.id, {
        title: sb.title,
        paletteKey: sb.paletteKey,
        ribbonColor: sb.ribbonColor,
      });
    }
    return shelf;
  }

  _createLibraryTableInstance(rawSpec = {}) {
    const clean = sanitizeCustomLibraryTable(rawSpec) || cloneDefaultLibraryTables()[0];
    const table = new LibraryTable(this.sceneManager.scene, this.textures, {
      ...clean,
      visible: this.scenePrefs?.showLibraryTable !== false,
    });
    table.applyTimePreset(this.currentTime, true);
    return table;
  }

  getShelfStudioState() {
    const sel =
      this._selectedTargetType === 'shelf'
        ? this.bookshelves.find((s) => s.id === this._selectedShelfId) || null
        : null;
    const selTable =
      this._selectedTargetType === 'table'
        ? this.libraryTables.find((t) => t.id === this._selectedTableId) || null
        : null;
    const ladder = this.libraryLadder ? this.libraryLadder.toSpec() : null;
    const hasContentFn = (id) => Boolean(this.store?.hasBookContent?.(id));
    const counts = sel ? sel.getBlankAndContentBookCounts(hasContentFn) : null;
    const selSpec = sel ? sel.toSpec() : null;
    return {
      active: this._shelfStudioActive,
      activePresetId: this.scenePrefs.bookshelfLayoutPreset || null,
      selectedTargetType: this._selectedTargetType,
      selectedShelf: selSpec
        ? {
            ...selSpec,
            blankBookCount: counts?.blankCount ?? 0,
            contentBookCount: counts?.contentCount ?? 0,
          }
        : null,
      selectedTable: selTable ? selTable.toSpec() : null,
      ladder,
      shelfCount: this.bookshelves.length,
      maxCount: BOOKSHELF_LIMITS.maxCount,
      tableCount: this.libraryTables.length,
      maxTableCount: LIBRARY_TABLE_LIMITS.maxCount,
      showLibraryTable: this.scenePrefs.showLibraryTable !== false,
      canUndo: this._shelfUndoStack.length > 0,
      customEnabled: Boolean(this.scenePrefs.bookshelfCustomEnabled),
    };
  }

  _emitShelfStudioState() {
    this._onShelfStudioStateChange?.(this.getShelfStudioState());
  }

  _syncShelfStudioGizmos(invalidShelfId = null, invalidLadder = false, invalidTableId = null) {
    for (let i = 0; i < this.bookshelves.length; i++) {
      const shelf = this.bookshelves[i];
      const isSelected =
        this._shelfStudioActive &&
        this._selectedTargetType === 'shelf' &&
        shelf.id === this._selectedShelfId;
      shelf.setStudioGizmoState({
        active: this._shelfStudioActive,
        selected: isSelected,
        invalid: Boolean(invalidShelfId && shelf.id === invalidShelfId),
      });
    }
    if (this.libraryLadder) {
      const ladderShown = this.libraryLadder.isEffectivelyVisible();
      const ladderSelected =
        this._shelfStudioActive && this._selectedTargetType === 'ladder' && ladderShown;
      this.libraryLadder.setStudioGizmoState({
        active: this._shelfStudioActive && ladderShown,
        selected: ladderSelected,
        invalid: Boolean(invalidLadder),
        snapped: Boolean(this.libraryLadder.attachedShelfId),
      });
    }
    for (let i = 0; i < this.libraryTables.length; i++) {
      const table = this.libraryTables[i];
      const shown = table.isEffectivelyVisible();
      const isSelected =
        this._shelfStudioActive &&
        shown &&
        this._selectedTargetType === 'table' &&
        table.id === this._selectedTableId;
      table.setStudioGizmoState({
        active: this._shelfStudioActive && shown,
        selected: isSelected,
        invalid: Boolean(invalidTableId && table.id === invalidTableId),
      });
    }
  }

  _flashShelfInvalid(shelfId) {
    if (!this._shelfStudioActive || !shelfId) return;
    if (this._shelfInvalidTimer) {
      clearTimeout(this._shelfInvalidTimer);
      this._shelfInvalidTimer = null;
    }
    this._syncShelfStudioGizmos(shelfId, false, null);
    this._shelfInvalidTimer = setTimeout(() => {
      this._shelfInvalidTimer = null;
      this._syncShelfStudioGizmos(null, false, null);
    }, 560);
  }

  _flashLadderInvalid() {
    if (!this._shelfStudioActive || !this.libraryLadder) return;
    if (this._ladderInvalidTimer) {
      clearTimeout(this._ladderInvalidTimer);
      this._ladderInvalidTimer = null;
    }
    this._syncShelfStudioGizmos(null, true, null);
    this._ladderInvalidTimer = setTimeout(() => {
      this._ladderInvalidTimer = null;
      this._syncShelfStudioGizmos(null, false, null);
    }, 560);
  }

  _flashTableInvalid(tableId) {
    if (!this._shelfStudioActive || !tableId) return;
    if (this._tableInvalidTimer) {
      clearTimeout(this._tableInvalidTimer);
      this._tableInvalidTimer = null;
    }
    this._syncShelfStudioGizmos(null, false, tableId);
    this._tableInvalidTimer = setTimeout(() => {
      this._tableInvalidTimer = null;
      this._syncShelfStudioGizmos(null, false, null);
    }, 560);
  }

  _getBookshelfValidationContext(ignoreId = null) {
    const siblings = this.bookshelves
      .filter((s) => !ignoreId || s.id !== ignoreId)
      .map((s) => s.getCollisionFootprint())
      .filter(Boolean);
    const ocBounds = this.ocCenterpiece?.getCollisionBounds?.() || null;
    const ocCushionFootprint = this.ocCenterpiece?.getCushionFootprint?.() || null;
    const customPlanters = this.fantasyFlora?.getCustomPlanterFootprints?.() || [];
    const libraryTables = this.libraryTables
      .map((t) => t?.getCollisionFootprint?.())
      .filter(Boolean);
    return {
      siblings,
      libraryTables,
      ocBounds,
      ocCushionFootprint,
      customPlanters,
      ignoreId,
    };
  }

  _getLadderValidationContext() {
    const libraryTables = this.libraryTables
      .map((t) => t?.getCollisionFootprint?.())
      .filter(Boolean);
    return {
      bookshelves: this.bookshelves,
      libraryTables,
      ocBounds: this.ocCenterpiece?.getCollisionBounds?.() || null,
      ocCushionFootprint: this.ocCenterpiece?.getCushionFootprint?.() || null,
      customPlanters: this.fantasyFlora?.getCustomPlanterFootprints?.() || [],
    };
  }

  _getTableValidationContext(ignoreId = null) {
    const siblings = this.libraryTables
      .filter((t) => t && (!ignoreId || t.id !== ignoreId))
      .map((t) => t.getCollisionFootprint())
      .filter(Boolean);
    const bookshelves = this.bookshelves
      .map((s) => s?.getCollisionFootprint?.())
      .filter(Boolean);
    const ladderFootprint = this.libraryLadder?.getCollisionFootprint?.() || null;
    return {
      siblings,
      bookshelves,
      ladderFootprint,
      ocBounds: this.ocCenterpiece?.getCollisionBounds?.() || null,
      ocCushionFootprint: this.ocCenterpiece?.getCushionFootprint?.() || null,
      customPlanters: this.fantasyFlora?.getCustomPlanterFootprints?.() || [],
      ignoreId,
    };
  }

  _pushShelfUndoSnapshot(overrideLadder = null, overrideTables = null) {
    this._shelfUndoStack.push({
      specs: this.bookshelves.map((s) => s.toSpec()),
      presetId: this.scenePrefs.bookshelfLayoutPreset || null,
      customEnabled: Boolean(this.scenePrefs.bookshelfCustomEnabled),
      ladder: overrideLadder
        ? sanitizeLibraryLadder(overrideLadder)
        : this.libraryLadder
          ? this.libraryLadder.toSpec()
          : cloneDefaultLibraryLadder(),
      tables: Array.isArray(overrideTables)
        ? sanitizeCustomLibraryTables(overrideTables)
        : this.libraryTables.map((t) => t.toSpec()),
      tableCustomEnabled: Boolean(this.scenePrefs.tableCustomEnabled),
      showLibraryTable: this.scenePrefs.showLibraryTable !== false,
      selectedTargetType: this._selectedTargetType || null,
      selectedShelfId: this._selectedShelfId || null,
      selectedTableId: this._selectedTableId || null,
    });
    if (this._shelfUndoStack.length > 24) {
      this._shelfUndoStack.shift();
    }
  }

  _syncLadderWithBookshelves({ persist = false, targetSpec = null } = {}) {
    if (!this.libraryLadder) return false;
    const beforeJson = JSON.stringify(this.libraryLadder.toSpec());

    if (targetSpec) {
      const cleanTarget = sanitizeLibraryLadder(targetSpec);
      if (
        this.libraryLadder.formId !== cleanTarget.formId ||
        this.libraryLadder.finishId !== cleanTarget.finishId
      ) {
        this.libraryLadder.applyAppearance({
          formId: cleanTarget.formId,
          finishId: cleanTarget.finishId,
        });
      }
      this.libraryLadder.setPose(
        cleanTarget.x,
        cleanTarget.z,
        cleanTarget.rotY,
        cleanTarget.attachedShelfId,
        cleanTarget.railOffset,
      );
      this.libraryLadder.setUserVisible(Boolean(cleanTarget.visible));
      this.libraryLadder.setSuppressedByShelfToggle(
        this.scenePrefs.showBookshelves === false && Boolean(cleanTarget.attachedShelfId),
      );
    }

    const cur = this.libraryLadder.toSpec();
    if (!cur.visible) {
      if (cur.attachedShelfId && !this.bookshelves.some((s) => s && s.id === cur.attachedShelfId)) {
        this.libraryLadder.setPose(cur.x, cur.z, cur.rotY, null, 0);
      }
      this.libraryLadder.setSuppressedByShelfToggle(false);
    } else {
      const ctx = this._getLadderValidationContext();
      if (cur.attachedShelfId) {
        const host = this.bookshelves.find((s) => s && s.id === cur.attachedShelfId);
        if (host) {
          const snapped = { ...cur, ...computeLadderPoseOnShelf(host, cur.railOffset, cur.formId) };
          if (host.userHidden || this.scenePrefs.showBookshelves === false) {
            // 宿主书架存在但因「隐藏书架」开关整体隐藏：保持挂靠关系与贴轨坐标，严禁误判为删架脱轨
            this.libraryLadder.setPose(
              snapped.x,
              snapped.z,
              snapped.rotY,
              snapped.attachedShelfId,
              snapped.railOffset,
            );
          } else if (validateLadderPose(snapped, ctx).valid) {
            this.libraryLadder.setPose(
              snapped.x,
              snapped.z,
              snapped.rotY,
              snapped.attachedShelfId,
              snapped.railOffset,
            );
          } else {
            const safe = findValidLadderPlacement(snapped, ctx);
            if (safe) {
              this.libraryLadder.setPose(safe.x, safe.z, safe.rotY, safe.attachedShelfId, safe.railOffset);
            }
          }
        } else {
          // 宿主书架确实已被删除：安全脱离为合法自由位并确保不与其他书架/障碍物重叠
          const detached = { ...cur, attachedShelfId: null, railOffset: 0 };
          const safe = validateLadderPose(detached, ctx).valid
            ? detached
            : findValidLadderPlacement(detached, { ...ctx, allowSnap: false }) ||
              findValidLadderPlacement(detached, ctx);
          if (safe) {
            this.libraryLadder.setPose(safe.x, safe.z, safe.rotY, safe.attachedShelfId, safe.railOffset);
          } else {
            this.libraryLadder.setUserVisible(false);
            this.libraryLadder.setPose(cur.x, cur.z, cur.rotY, null, 0);
          }
        }
      } else if (!validateLadderPose(cur, ctx).valid) {
        const safe =
          findValidLadderPlacement(cur, { ...ctx, allowSnap: false }) ||
          findValidLadderPlacement(cur, ctx);
        if (safe) {
          this.libraryLadder.setPose(safe.x, safe.z, safe.rotY, safe.attachedShelfId, safe.railOffset);
        }
      }
      this.libraryLadder.setSuppressedByShelfToggle(
        this.scenePrefs.showBookshelves === false && Boolean(this.libraryLadder.attachedShelfId),
      );
    }

    const afterSpec = this.libraryLadder.toSpec();
    const changed = JSON.stringify(afterSpec) !== beforeJson || Boolean(targetSpec);
    if (changed && persist) {
      this.applyScenePrefs({ libraryLadder: afterSpec }, { persist: true, reconcile: false });
    }
    return changed;
  }

  _persistLibraryLadder({ reconcile = true } = {}) {
    if (!this.libraryLadder) return null;
    const spec = this.libraryLadder.toSpec();
    this.applyScenePrefs({ libraryLadder: spec }, { persist: true, reconcile });
    this._syncShelfStudioGizmos();
    this._emitShelfStudioState();
    return spec;
  }

  _syncBookshelfSystemRefs({ reconcile = true, restoreLadderSpec = null } = {}) {
    this.bookshelf = this.bookshelves[0] || null;
    this._syncLadderWithBookshelves({ persist: false, targetSpec: restoreLadderSpec });
    this.tableProps?.setBookshelf?.(this.bookshelves);
    this.dragController?.setBookshelves?.(this.bookshelves);
    this.fantasyFlora?.setBookshelves?.(this.bookshelves);
    this.syncContentHighlights();
    if (reconcile) {
      this.tableProps?.reconcileObstaclesAfterShow?.();
      this._reconcileFloraSheets();
    }
    this.dragController?.refreshInteractiveTargets?.();
    this._syncShelfStudioGizmos();
  }

  _persistBookshelfSpecs({ customEnabled = true, presetId = null, reconcile = false } = {}) {
    const specs = this.bookshelves.map((s) => s.toSpec());
    const evacuatedShelfBooks = this._collectEvacuatedShelfBooksSnapshot();
    const ladderSpec = this.libraryLadder ? this.libraryLadder.toSpec() : this.scenePrefs.libraryLadder;
    this.applyScenePrefs(
      {
        showBookshelves: true,
        bookshelfCustomEnabled: customEnabled,
        bookshelfLayoutPreset: presetId,
        customBookshelves: customEnabled ? specs : null,
        libraryLadder: ladderSpec,
        evacuatedShelfBooks,
      },
      { persist: true, reconcile },
    );
    this._emitShelfStudioState();
    return specs;
  }

  _syncTableSystemRefs({ reconcile = true } = {}) {
    this.tableProps?.setLibraryTables?.(this.libraryTables);
    this.dragController?.setLibraryTables?.(this.libraryTables);
    this.fantasyFlora?.setLibraryTables?.(this.libraryTables);
    if (reconcile) {
      this.tableProps?.reconcileObstaclesAfterShow?.();
      this._reconcileFloraSheets();
    }
    this.dragController?.refreshInteractiveTargets?.();
    this._syncShelfStudioGizmos();
  }

  _persistLibraryTableSpecs({ tableCustomEnabled = true, reconcile = false, showLibraryTable } = {}) {
    const specs = this.libraryTables.map((t) => t.toSpec());
    const patch = {
      tableCustomEnabled,
      customLibraryTables: sanitizeCustomLibraryTables(specs),
    };
    if (typeof showLibraryTable === 'boolean') {
      patch.showLibraryTable = showLibraryTable;
    }
    this.applyScenePrefs(patch, { persist: true, reconcile });
    this._emitShelfStudioState();
    return specs;
  }

  _resolveTablesAgainstScene({ persist = false } = {}) {
    if (!this.libraryTables || this.libraryTables.length === 0) return false;
    const ocBounds = this.ocCenterpiece?.getCollisionBounds?.() || null;
    const ocCushionFootprint = this.ocCenterpiece?.getCushionFootprint?.() || null;
    const customPlanters = this.fantasyFlora?.getCustomPlanterFootprints?.() || [];
    const bookshelves = this.bookshelves.map((s) => s?.getCollisionFootprint?.()).filter(Boolean);
    const ladderFootprint = this.libraryLadder?.getCollisionFootprint?.() || null;
    const placedFootprints = [];
    let adjusted = false;

    for (let i = 0; i < this.libraryTables.length; i++) {
      const table = this.libraryTables[i];
      const spec = table.toSpec();
      const ctx = {
        siblings: placedFootprints,
        bookshelves,
        ladderFootprint,
        ocBounds,
        ocCushionFootprint,
        customPlanters,
        ignoreId: spec.id,
      };
      if (!validateLibraryTablePose(spec, ctx).valid) {
        const safe = findValidLibraryTablePlacement(spec, ctx);
        if (safe) {
          const prevPose = { x: spec.x, z: spec.z, rotY: spec.rotY };
          table.setPose(safe.x, safe.z, safe.rotY);
          this.tableProps?.transformItemsOnTable?.(table.id, prevPose, safe);
          adjusted = true;
        }
      }
      const fp = table.getCollisionFootprint();
      if (fp) placedFootprints.push(fp);
    }

    if (adjusted) {
      this._syncTableSystemRefs({ reconcile: false });
      if (persist) {
        this._persistLibraryTableSpecs({ tableCustomEnabled: true, reconcile: false });
      }
    }
    return adjusted;
  }

  _replaceAllLibraryTables(targetSpecs, { customEnabled = true, showLibraryTable, recordUndo = false } = {}) {
    this.dragController?.cancelActiveShelfDrag?.();
    if (recordUndo) this._pushShelfUndoSnapshot();

    const oldMap = new Map();
    for (let i = 0; i < this.libraryTables.length; i++) {
      const old = this.libraryTables[i];
      if (old) oldMap.set(old.id, old.toSpec());
      old?.dispose?.();
    }
    this.libraryTables = [];

    const cleanSpecs = sanitizeCustomLibraryTables(targetSpecs);
    const ocBounds = this.ocCenterpiece?.getCollisionBounds?.() || null;
    const ocCushionFootprint = this.ocCenterpiece?.getCushionFootprint?.() || null;
    const customPlanters = this.fantasyFlora?.getCustomPlanterFootprints?.() || [];
    const bookshelves = this.bookshelves.map((s) => s?.getCollisionFootprint?.()).filter(Boolean);
    const ladderFootprint = this.libraryLadder?.getCollisionFootprint?.() || null;
    const placedFootprints = [];

    for (let i = 0; i < cleanSpecs.length; i++) {
      let spec = cleanSpecs[i];
      const ctx = {
        siblings: placedFootprints,
        bookshelves,
        ladderFootprint,
        ocBounds,
        ocCushionFootprint,
        customPlanters,
        ignoreId: spec.id,
      };
      if (!validateLibraryTablePose(spec, ctx).valid) {
        const safe = findValidLibraryTablePlacement(spec, ctx);
        if (!safe) continue;
        spec = safe;
      }
      const table = this._createLibraryTableInstance(spec);
      if (typeof showLibraryTable === 'boolean') {
        table.setUserVisible(showLibraryTable);
      }
      this.libraryTables.push(table);
      const prevPose = oldMap.get(table.id);
      if (prevPose) {
        this.tableProps?.transformItemsOnTable?.(table.id, prevPose, table.toSpec());
      }
      const fp = table.getCollisionFootprint();
      if (fp) placedFootprints.push(fp);
    }

    if (this._selectedTargetType === 'table' && !this.libraryTables.some((t) => t.id === this._selectedTableId)) {
      this._selectedTableId = this.libraryTables[0]?.id || null;
      if (!this._selectedTableId) {
        this._selectedShelfId = this.bookshelves[0]?.id || null;
        this._selectedTargetType = this._selectedShelfId
          ? 'shelf'
          : this.libraryLadder?.isEffectivelyVisible?.()
            ? 'ladder'
            : null;
      }
    }

    this._syncTableSystemRefs({ reconcile: true });
    this._persistLibraryTableSpecs({
      tableCustomEnabled: customEnabled,
      reconcile: false,
      showLibraryTable,
    });
    return this.libraryTables;
  }

  enterBookshelfStudio(opts = {}) {
    const preferTarget = typeof opts === 'string' ? opts : opts?.preferTarget || null;
    if (this._carrierToolMode) this.setCarrierToolMode(null);
    this.exitFloraStudio();
    this._shelfStudioActive = true;
    if (preferTarget === 'table') {
      if (this.scenePrefs.showLibraryTable === false) {
        this.applyScenePrefs({ showLibraryTable: true }, { persist: true, reconcile: true });
      }
      if (this.libraryTables.length === 0) {
        const created = this.addCustomLibraryTable();
        if (!created) {
          this._selectedTableId = null;
          this._selectedTargetType = this.bookshelves.length > 0 ? 'shelf' : null;
          this._selectedShelfId = this.bookshelves[0]?.id || null;
        }
      } else {
        const curValid = this._selectedTableId && this.libraryTables.some((t) => t.id === this._selectedTableId);
        this._selectedTableId = curValid ? this._selectedTableId : this.libraryTables[0].id;
        this._selectedShelfId = null;
        this._selectedTargetType = 'table';
      }
    } else {
      if (this.scenePrefs.showBookshelves === false) {
        this.applyScenePrefs({ showBookshelves: true }, { persist: true, reconcile: true });
      }
      if (this._selectedTargetType === 'ladder' && this.libraryLadder?.isEffectivelyVisible?.()) {
        this._selectedShelfId = null;
        this._selectedTableId = null;
      } else if (
        this._selectedTargetType === 'table' &&
        this._selectedTableId &&
        this.libraryTables.some((t) => t.id === this._selectedTableId && t.isEffectivelyVisible())
      ) {
        this._selectedShelfId = null;
      } else if (this._selectedShelfId && this.bookshelves.some((s) => s.id === this._selectedShelfId)) {
        this._selectedTargetType = 'shelf';
        this._selectedTableId = null;
      } else if (this.bookshelves.length > 0) {
        this._selectedShelfId = this.bookshelves[0].id;
        this._selectedTargetType = 'shelf';
        this._selectedTableId = null;
      } else if (this.libraryTables.some((t) => t.isEffectivelyVisible())) {
        this._selectedShelfId = null;
        this._selectedTableId = this.libraryTables.find((t) => t.isEffectivelyVisible()).id;
        this._selectedTargetType = 'table';
      } else if (this.libraryLadder?.isEffectivelyVisible?.()) {
        this._selectedShelfId = null;
        this._selectedTableId = null;
        this._selectedTargetType = 'ladder';
      } else {
        this._selectedShelfId = null;
        this._selectedTableId = null;
        this._selectedTargetType = null;
      }
    }
    this._syncShelfStudioGizmos();
    this.dragController?.setShelfStudioMode?.(true);
    this._emitShelfStudioState();
    return this.getShelfStudioState();
  }

  exitBookshelfStudio() {
    if (!this._shelfStudioActive) return;
    if (this._shelfInvalidTimer) {
      clearTimeout(this._shelfInvalidTimer);
      this._shelfInvalidTimer = null;
    }
    if (this._ladderInvalidTimer) {
      clearTimeout(this._ladderInvalidTimer);
      this._ladderInvalidTimer = null;
    }
    if (this._tableInvalidTimer) {
      clearTimeout(this._tableInvalidTimer);
      this._tableInvalidTimer = null;
    }
    this.dragController?.setShelfStudioMode?.(false);
    this._shelfStudioActive = false;
    this._syncShelfStudioGizmos();
    this._emitShelfStudioState();
  }

  selectStudioBookshelf(shelfId) {
    const exists = Boolean(shelfId && this.bookshelves.some((s) => s.id === shelfId));
    this._selectedShelfId = exists ? shelfId : null;
    this._selectedTableId = null;
    this._selectedTargetType = exists ? 'shelf' : null;
    this._syncShelfStudioGizmos();
    this._emitShelfStudioState();
    return this._selectedShelfId;
  }

  selectStudioLadder() {
    if (!this.libraryLadder || !this.libraryLadder.isEffectivelyVisible()) return false;
    this._selectedShelfId = null;
    this._selectedTableId = null;
    this._selectedTargetType = 'ladder';
    this._syncShelfStudioGizmos();
    this._emitShelfStudioState();
    return true;
  }

  selectStudioTable(tableId) {
    const exists = Boolean(
      tableId && this.libraryTables.some((t) => t.id === tableId && t.isEffectivelyVisible()),
    );
    this._selectedTableId = exists ? tableId : null;
    this._selectedShelfId = null;
    this._selectedTargetType = exists ? 'table' : null;
    this._syncShelfStudioGizmos();
    this._emitShelfStudioState();
    return this._selectedTableId;
  }

  validateStudioTablePose(tableId, x, z, rotY) {
    const table = this.libraryTables.find((t) => t.id === tableId);
    if (!table) return { valid: false, reason: 'missing' };
    const candidate = { ...table.toSpec(), x, z, rotY };
    return validateLibraryTablePose(candidate, this._getTableValidationContext(tableId));
  }

  commitStudioTablePose(tableId, x, z, rotY, origPose = null) {
    const table = this.libraryTables.find((t) => t.id === tableId);
    if (!table) return false;
    const prevSpecs = this.libraryTables.map((t) => t.toSpec());
    const idx = prevSpecs.findIndex((t) => t.id === tableId);
    if (idx >= 0 && origPose) {
      prevSpecs[idx] = { ...prevSpecs[idx], x: origPose.x, z: origPose.z, rotY: origPose.rotY };
    }
    this._pushShelfUndoSnapshot(null, prevSpecs);

    const beforePose = table.toSpec();
    table.setPose(x, z, rotY);
    if (
      Math.hypot(x - beforePose.x, z - beforePose.z) > 1e-4 ||
      Math.abs(normalizeBookshelfAngle(rotY - beforePose.rotY)) > 1e-4
    ) {
      this.tableProps?.transformItemsOnTable?.(table.id, beforePose, { x, z, rotY });
    }
    this._syncTableSystemRefs({ reconcile: true });
    this._persistLibraryTableSpecs({ tableCustomEnabled: true, reconcile: false });
    return true;
  }

  validateStudioBookshelfPose(shelfId, x, z, rotY) {
    const shelf = this.bookshelves.find((s) => s.id === shelfId);
    if (!shelf) return { valid: false, reason: 'missing' };
    const candidate = { ...shelf.toSpec(), x, z, rotY };
    return validateBookshelfPose(candidate, this._getBookshelfValidationContext(shelfId));
  }

  commitStudioBookshelfPose(shelfId, x, z, rotY, origPose = null, origLadderPose = null) {
    const shelf = this.bookshelves.find((s) => s.id === shelfId);
    if (!shelf) return false;
    const prevSpecs = this.bookshelves.map((s) => s.toSpec());
    const idx = prevSpecs.findIndex((s) => s.id === shelfId);
    if (idx >= 0 && origPose) {
      prevSpecs[idx] = { ...prevSpecs[idx], x: origPose.x, z: origPose.z, rotY: origPose.rotY };
    }
    this._shelfUndoStack.push({
      specs: prevSpecs,
      presetId: this.scenePrefs.bookshelfLayoutPreset || null,
      customEnabled: Boolean(this.scenePrefs.bookshelfCustomEnabled),
      ladder: origLadderPose
        ? sanitizeLibraryLadder(origLadderPose)
        : this.libraryLadder
          ? this.libraryLadder.toSpec()
          : cloneDefaultLibraryLadder(),
    });
    if (this._shelfUndoStack.length > 24) this._shelfUndoStack.shift();

    shelf.setPose(x, z, rotY);
    this._syncBookshelfSystemRefs({ reconcile: true });
    this._persistBookshelfSpecs({ customEnabled: true, presetId: null, reconcile: false });
    return true;
  }

  resolveAndValidateLadderPose(rawX, rawZ, rotY, { allowSnap = true, detachOrigin = null, forInitPivot = false } = {}) {
    const formId = this.libraryLadder?.formId || 'rolling_rail';
    const baseSpec = this.libraryLadder ? this.libraryLadder.toSpec() : cloneDefaultLibraryLadder();
    const ctx = this._getLadderValidationContext();

    if (!allowSnap && forInitPivot && detachOrigin?.attachedShelfId) {
      const fwdX = Math.sin(detachOrigin.rotY || 0);
      const fwdZ = Math.cos(detachOrigin.rotY || 0);
      const steps = [0.32, 0.48, 0.66, 0.86];
      let firstPreview = null;
      let firstReason = 'shelf';
      for (let i = 0; i < steps.length; i++) {
        const step = steps[i];
        const cand = resolveLadderDragPose(
          detachOrigin.x + fwdX * step,
          detachOrigin.z + fwdZ * step,
          rotY,
          formId,
          this.bookshelves,
          { allowSnap: false },
        );
        const check = validateLadderPose({ ...baseSpec, ...cand }, ctx);
        if (i === 0) {
          firstPreview = cand;
          firstReason = check.reason;
        }
        if (check.valid) {
          return { pose: cand, valid: true, reason: 'ok', snapped: false };
        }
      }

      const fallbackFree = findValidLadderPlacement(
        {
          ...baseSpec,
          x: detachOrigin.x + fwdX * 0.32,
          z: detachOrigin.z + fwdZ * 0.32,
          rotY,
          attachedShelfId: null,
          railOffset: 0,
        },
        { ...ctx, allowSnap: false },
      );
      if (fallbackFree) {
        return {
          pose: {
            x: fallbackFree.x,
            z: fallbackFree.z,
            rotY: fallbackFree.rotY,
            attachedShelfId: null,
            railOffset: 0,
            snapped: false,
          },
          valid: true,
          reason: 'ok',
          snapped: false,
        };
      }

      return {
        pose: firstPreview || resolveLadderDragPose(rawX, rawZ, rotY, formId, this.bookshelves, { allowSnap: false }),
        valid: false,
        reason: firstReason,
        snapped: false,
      };
    }

    const resolved = resolveLadderDragPose(rawX, rawZ, rotY, formId, this.bookshelves, { allowSnap });
    const check = validateLadderPose({ ...baseSpec, ...resolved }, ctx);
    return {
      pose: resolved,
      valid: check.valid,
      reason: check.reason,
      snapped: Boolean(resolved.snapped),
    };
  }

  commitStudioLadderPose(nextPose, origPose = null) {
    if (!this.libraryLadder || !nextPose) return false;
    const prev = origPose ? sanitizeLibraryLadder(origPose) : this.libraryLadder.toSpec();
    const next = sanitizeLibraryLadder({
      ...prev,
      x: nextPose.x,
      z: nextPose.z,
      rotY: nextPose.rotY,
      attachedShelfId: nextPose.attachedShelfId ?? null,
      railOffset: nextPose.railOffset ?? 0,
      visible: true,
    });
    const unchanged =
      Math.hypot(next.x - prev.x, next.z - prev.z) < 1e-4 &&
      Math.abs(normalizeBookshelfAngle(next.rotY - prev.rotY)) < 1e-4 &&
      next.attachedShelfId === prev.attachedShelfId;
    if (unchanged) {
      this._syncShelfStudioGizmos();
      this._emitShelfStudioState();
      return false;
    }

    this._pushShelfUndoSnapshot(prev);
    this.libraryLadder.setPose(next.x, next.z, next.rotY, next.attachedShelfId, next.railOffset);
    this._persistLibraryLadder({ reconcile: true });
    return true;
  }

  focusOrShowLibraryLadder() {
    this.dragController?.cancelActiveShelfDrag?.();
    if (!this.libraryLadder) return false;
    if (!this.libraryLadder.isEffectivelyVisible()) {
      const curSpec = this.libraryLadder.toSpec();
      const placed = findValidLadderPlacement(
        { ...curSpec, visible: true },
        this._getLadderValidationContext(),
      );
      if (!placed) {
        this._flashLadderInvalid();
        return false;
      }
      this._pushShelfUndoSnapshot();
      this.libraryLadder.setPose(
        placed.x,
        placed.z,
        placed.rotY,
        placed.attachedShelfId,
        placed.railOffset,
      );
      this.libraryLadder.setUserVisible(true);
      this.libraryLadder.setSuppressedByShelfToggle(false);
      this._selectedShelfId = null;
      this._selectedTargetType = 'ladder';
      this._persistLibraryLadder({ reconcile: true });
      return true;
    }
    return this.selectStudioLadder();
  }

  hideLibraryLadder() {
    this.dragController?.cancelActiveShelfDrag?.();
    if (!this.libraryLadder || this.libraryLadder.userHidden) return false;
    this._pushShelfUndoSnapshot();
    this.libraryLadder.setUserVisible(false);
    if (this._selectedTargetType === 'ladder') {
      this._selectedShelfId = this.bookshelves[0]?.id || null;
      this._selectedTargetType = this._selectedShelfId ? 'shelf' : null;
    }
    this._persistLibraryLadder({ reconcile: true });
    return true;
  }

  deleteSelectedStudioItem() {
    if (this._selectedTargetType === 'ladder') {
      return this.hideLibraryLadder();
    }
    if (this._selectedTargetType === 'table') {
      return this.deleteSelectedLibraryTable();
    }
    return this.deleteSelectedBookshelf();
  }

  duplicateSelectedStudioItem() {
    if (this._selectedTargetType === 'table') {
      return this.duplicateSelectedLibraryTable();
    }
    return this.duplicateSelectedBookshelf();
  }

  focusOrAddLibraryTable() {
    this.dragController?.cancelActiveShelfDrag?.();
    if (this.scenePrefs.showLibraryTable === false) {
      this.applyScenePrefs({ showLibraryTable: true }, { persist: true, reconcile: true });
    }
    const visible = this.libraryTables.filter((t) => t.isEffectivelyVisible());
    if (visible.length === 0) {
      return this.addCustomLibraryTable();
    }
    if (this._selectedTargetType === 'table') {
      if (visible.length > 1) {
        const curIdx = visible.findIndex((t) => t.id === this._selectedTableId);
        const nextTable = visible[(curIdx + 1) % visible.length];
        this.selectStudioTable(nextTable.id);
        return nextTable;
      }
      this._emitShelfStudioState();
      return visible[0];
    }
    this.selectStudioTable(visible[0].id);
    return visible[0];
  }

  addCustomLibraryTable() {
    if (this.libraryTables.length >= LIBRARY_TABLE_LIMITS.maxCount) return null;
    this.dragController?.cancelActiveShelfDrag?.();
    if (this.scenePrefs.showLibraryTable === false) {
      this.applyScenePrefs({ showLibraryTable: true }, { persist: false, reconcile: false });
    }

    const selected = this.libraryTables.find((t) => t.id === this._selectedTableId) || null;
    const lookCfg = SCENE_CONFIG.camera.lookAt;
    const pan = this.sceneManager?.smoothManualPan || { x: 0, y: 0 };
    const zPan = this.sceneManager?.smoothZoomPan || { x: 0, y: 0 };
    const cx = lookCfg.x + pan.x + zPan.x;
    const cz = lookCfg.z + pan.y + zPan.y + 1.2;

    const template = {
      id: nextCustomLibraryTableId('table-c'),
      seed: 4100 + Math.floor(Math.random() * 80000),
      x: cx,
      z: cz,
      rotY: selected ? selected.rotationY : 0,
      styleId: selected?.styleId || 'gosick_refectory',
      finishId: selected?.finishId || 'walnut',
      hasLamp: selected ? selected.hasLamp : true,
    };

    const placed = findValidLibraryTablePlacement(template, this._getTableValidationContext(null));
    if (!placed) {
      if (this._selectedTableId) this._flashTableInvalid(this._selectedTableId);
      return null;
    }

    this._pushShelfUndoSnapshot();
    const newTable = this._createLibraryTableInstance(placed);
    this.libraryTables.push(newTable);
    this._selectedTableId = newTable.id;
    this._selectedShelfId = null;
    this._selectedTargetType = 'table';
    this._syncTableSystemRefs({ reconcile: true });
    this._persistLibraryTableSpecs({ tableCustomEnabled: true, showLibraryTable: true, reconcile: false });
    return newTable;
  }

  duplicateSelectedLibraryTable() {
    if (this.libraryTables.length >= LIBRARY_TABLE_LIMITS.maxCount) return null;
    if (this._selectedTargetType !== 'table') return null;
    const src = this.libraryTables.find((t) => t.id === this._selectedTableId);
    if (!src) return null;
    this.dragController?.cancelActiveShelfDrag?.();

    const spec = src.toSpec();
    const fp = src.getCollisionFootprint();
    const shiftDist = (fp?.hx || 1.3) * 2 + 0.55;
    const rightX = Math.cos(spec.rotY) * shiftDist;
    const rightZ = -Math.sin(spec.rotY) * shiftDist;
    const template = {
      ...spec,
      id: nextCustomLibraryTableId('table-dup'),
      seed: (spec.seed + 913 + Math.floor(Math.random() * 9000)) % 999983,
      x: spec.x + rightX,
      z: spec.z + rightZ,
    };

    const placed = findValidLibraryTablePlacement(template, this._getTableValidationContext(null));
    if (!placed) {
      this._flashTableInvalid(src.id);
      return null;
    }

    this._pushShelfUndoSnapshot();
    const newTable = this._createLibraryTableInstance(placed);
    this.libraryTables.push(newTable);
    this._selectedTableId = newTable.id;
    this._selectedShelfId = null;
    this._selectedTargetType = 'table';
    this._syncTableSystemRefs({ reconcile: true });
    this._persistLibraryTableSpecs({ tableCustomEnabled: true, showLibraryTable: true, reconcile: false });
    return newTable;
  }

  deleteSelectedLibraryTable() {
    this.dragController?.cancelActiveShelfDrag?.();
    if (this._selectedTargetType !== 'table') return false;
    const idx = this.libraryTables.findIndex((t) => t.id === this._selectedTableId);
    if (idx < 0) return false;

    this._pushShelfUndoSnapshot();
    const [removed] = this.libraryTables.splice(idx, 1);
    removed.dispose();

    const nextTable = this.libraryTables[Math.min(idx, this.libraryTables.length - 1)] || null;
    this._selectedTableId = nextTable?.id || null;
    this._selectedShelfId = this._selectedTableId ? null : this.bookshelves[0]?.id || null;
    this._selectedTargetType = this._selectedTableId
      ? 'table'
      : this._selectedShelfId
        ? 'shelf'
        : this.libraryLadder?.isEffectivelyVisible?.()
          ? 'ladder'
          : null;

    this._syncTableSystemRefs({ reconcile: true });
    this._persistLibraryTableSpecs({ tableCustomEnabled: true, reconcile: false });
    return true;
  }

  _updateSelectedTableAppearance(patch = {}) {
    const table = this.libraryTables.find((t) => t.id === this._selectedTableId);
    if (!table) return null;

    const current = table.toSpec();
    const nextSpec = sanitizeCustomLibraryTable({ ...current, ...patch, id: current.id });
    if (!nextSpec) return null;

    if (nextSpec.styleId !== current.styleId) {
      const ctx = this._getTableValidationContext(current.id);
      if (!validateLibraryTablePose(nextSpec, ctx).valid) {
        const shifted = findValidLibraryTablePlacement(nextSpec, ctx);
        if (!shifted) {
          this._flashTableInvalid(current.id);
          return null;
        }
        nextSpec.x = shifted.x;
        nextSpec.z = shifted.z;
        nextSpec.rotY = shifted.rotY;
      }
    }

    this._pushShelfUndoSnapshot();
    const prevPose = { x: current.x, z: current.z, rotY: current.rotY };
    if (
      Math.hypot(nextSpec.x - current.x, nextSpec.z - current.z) > 1e-4 ||
      Math.abs(normalizeBookshelfAngle(nextSpec.rotY - current.rotY)) > 1e-4
    ) {
      table.setPose(nextSpec.x, nextSpec.z, nextSpec.rotY);
    }
    table.applyAppearance({
      styleId: nextSpec.styleId,
      finishId: nextSpec.finishId,
      hasLamp: nextSpec.hasLamp,
    });
    this.tableProps?.transformItemsOnTable?.(table.id, prevPose, {
      x: table.x,
      z: table.z,
      rotY: table.rotationY,
    });
    this._syncTableSystemRefs({ reconcile: true });
    this._persistLibraryTableSpecs({ tableCustomEnabled: true, reconcile: false });
    return table;
  }

  setSelectedTableStyle(styleId) {
    if (!LIBRARY_TABLE_STYLE_IDS.includes(styleId)) return null;
    return this._updateSelectedTableAppearance({ styleId });
  }

  setSelectedTableFinish(finishId) {
    if (!BOOKSHELF_FINISH_IDS.includes(finishId)) return null;
    return this._updateSelectedTableAppearance({ finishId });
  }

  toggleSelectedTableLamp() {
    const table = this.libraryTables.find((t) => t.id === this._selectedTableId);
    if (!table) return null;
    return this._updateSelectedTableAppearance({ hasLamp: !table.hasLamp });
  }

  setLibraryLadderForm(formId) {
    this.dragController?.cancelActiveShelfDrag?.();
    if (!this.libraryLadder || !LADDER_FORM_IDS.includes(formId)) return false;
    if (this.libraryLadder.formId === formId) return true;

    const cur = this.libraryLadder.toSpec();
    const ctx = this._getLadderValidationContext();
    let candidate = { ...cur, formId };
    let hostHidden = false;
    if (cur.attachedShelfId) {
      const host = this.bookshelves.find((s) => s && s.id === cur.attachedShelfId);
      if (host) {
        hostHidden = Boolean(host.userHidden || this.scenePrefs.showBookshelves === false);
        candidate = { ...candidate, ...computeLadderPoseOnShelf(host, cur.railOffset, formId) };
      } else {
        candidate.attachedShelfId = null;
        candidate.railOffset = 0;
      }
    }
    const finalSpec =
      hostHidden || validateLadderPose(candidate, ctx).valid
        ? candidate
        : candidate.attachedShelfId
          ? findValidLadderPlacement(candidate, ctx)
          : findValidLadderPlacement(candidate, { ...ctx, allowSnap: false }) ||
            findValidLadderPlacement(candidate, ctx);
    if (!finalSpec) {
      this._flashLadderInvalid();
      return false;
    }

    this._pushShelfUndoSnapshot();
    this.libraryLadder.applyAppearance({ formId });
    this.libraryLadder.setPose(
      finalSpec.x,
      finalSpec.z,
      finalSpec.rotY,
      finalSpec.attachedShelfId,
      finalSpec.railOffset,
    );
    this._persistLibraryLadder({ reconcile: true });
    return true;
  }

  setLibraryLadderFinish(finishId) {
    this.dragController?.cancelActiveShelfDrag?.();
    if (!this.libraryLadder || !BOOKSHELF_FINISH_IDS.includes(finishId)) return false;
    if (this.libraryLadder.finishId === finishId) return true;

    this._pushShelfUndoSnapshot();
    this.libraryLadder.applyAppearance({ finishId });
    this._persistLibraryLadder({ reconcile: false });
    return true;
  }

  toggleLibraryLadderSnap() {
    this.dragController?.cancelActiveShelfDrag?.();
    if (!this.libraryLadder || !this.libraryLadder.isEffectivelyVisible()) return false;

    const cur = this.libraryLadder.toSpec();
    const ctx = this._getLadderValidationContext();

    if (cur.attachedShelfId) {
      // 从书架导轨平滑解绑：优先沿梯身正面推出 >= 0.32m，保证完全退出宿主书架全角度安全边界
      const fwdX = Math.sin(cur.rotY);
      const fwdZ = Math.cos(cur.rotY);
      let detached = null;
      for (const step of [0.32, 0.48, 0.66, 0.86]) {
        const cand = {
          ...cur,
          x: Number((cur.x + fwdX * step).toFixed(4)),
          z: Number((cur.z + fwdZ * step).toFixed(4)),
          attachedShelfId: null,
          railOffset: 0,
        };
        if (validateLadderPose(cand, ctx).valid) {
          detached = cand;
          break;
        }
      }
      if (!detached) {
        detached = findValidLadderPlacement(
          {
            ...cur,
            x: Number((cur.x + fwdX * 0.32).toFixed(4)),
            z: Number((cur.z + fwdZ * 0.32).toFixed(4)),
            attachedShelfId: null,
            railOffset: 0,
          },
          { ...ctx, allowSnap: false },
        );
      }
      if (!detached || detached.attachedShelfId || !validateLadderPose(detached, ctx).valid) {
        this._flashLadderInvalid();
        return false;
      }
      this._pushShelfUndoSnapshot();
      this.libraryLadder.setPose(detached.x, detached.z, detached.rotY, null, 0);
      this._persistLibraryLadder({ reconcile: true });
      return true;
    }

    // 当前为自由态：寻找最近且合法的书架挂轨贴靠（rolling_rail 优先选择带挂轨的高书架）
    const visibleShelves = this.bookshelves
      .filter((s) => s && !s.userHidden)
      .map((s) => ({
        shelf: s,
        dist: Math.hypot(cur.x - s.x, cur.z - s.z),
        railBonus: cur.formId === 'rolling_rail' && s.hasRail && s.tiers >= 3 ? 0 : 1,
      }))
      .sort((a, b) => (a.railBonus !== b.railBonus ? a.railBonus - b.railBonus : a.dist - b.dist));

    let snapped = null;
    for (let i = 0; i < visibleShelves.length; i++) {
      const shelf = visibleShelves[i].shelf;
      const cos = Math.cos(shelf.rotationY || 0);
      const sin = Math.sin(shelf.rotationY || 0);
      const projLx = (cur.x - shelf.x) * cos - (cur.z - shelf.z) * sin;
      const offsets = [projLx, 0, -0.75, 0.75, -1.45, 1.45];
      for (let k = 0; k < offsets.length; k++) {
        const pose = computeLadderPoseOnShelf(shelf, offsets[k], cur.formId);
        if (!pose) continue;
        const cand = { ...cur, ...pose };
        if (validateLadderPose(cand, ctx).valid) {
          snapped = cand;
          break;
        }
      }
      if (snapped) break;
    }

    if (!snapped) {
      this._flashLadderInvalid();
      return false;
    }

    this._pushShelfUndoSnapshot();
    this.libraryLadder.setPose(
      snapped.x,
      snapped.z,
      snapped.rotY,
      snapped.attachedShelfId,
      snapped.railOffset,
    );
    this._persistLibraryLadder({ reconcile: true });
    return true;
  }

  rotateSelectedBookshelfBy(deltaRad) {
    if (!this._shelfStudioActive) return false;
    if (
      this._selectedTargetType === 'ladder' &&
      this.libraryLadder &&
      this.libraryLadder.isEffectivelyVisible()
    ) {
      const cur = this.libraryLadder.toSpec();
      const nextRot = normalizeBookshelfAngle(cur.rotY + deltaRad);
      const ctx = this._getLadderValidationContext();
      const fwdX = Math.sin(cur.rotY);
      const fwdZ = Math.cos(cur.rotY);
      const steps = cur.attachedShelfId ? [0.32, 0.48, 0.66, 0.86, 0.18, 0] : [0];
      let validPose = null;
      for (let i = 0; i < steps.length; i++) {
        const s = steps[i];
        const cand = {
          ...cur,
          x: Number((cur.x + fwdX * s).toFixed(4)),
          z: Number((cur.z + fwdZ * s).toFixed(4)),
          rotY: nextRot,
          attachedShelfId: null,
          railOffset: 0,
        };
        if (validateLadderPose(cand, ctx).valid) {
          validPose = cand;
          break;
        }
      }
      if (!validPose) {
        this._flashLadderInvalid();
        return true;
      }
      this._pushShelfUndoSnapshot();
      this.libraryLadder.setPose(validPose.x, validPose.z, validPose.rotY, null, 0);
      this._persistLibraryLadder({ reconcile: true });
      return true;
    }

    if (this._selectedTargetType === 'table' && this._selectedTableId) {
      const table = this.libraryTables.find((t) => t.id === this._selectedTableId);
      if (!table || !table.isEffectivelyVisible()) return false;
      const nextRot = normalizeBookshelfAngle(table.rotationY + deltaRad);
      const check = this.validateStudioTablePose(table.id, table.x, table.z, nextRot);
      if (!check.valid) {
        this._flashTableInvalid(table.id);
        return true;
      }
      this._pushShelfUndoSnapshot();
      const prevPose = { x: table.x, z: table.z, rotY: table.rotationY };
      table.setPose(table.x, table.z, nextRot);
      this.tableProps?.transformItemsOnTable?.(table.id, prevPose, { x: table.x, z: table.z, rotY: nextRot });
      this._syncTableSystemRefs({ reconcile: true });
      this._persistLibraryTableSpecs({ tableCustomEnabled: true, reconcile: false });
      return true;
    }

    if (this._selectedTargetType !== 'shelf' || !this._selectedShelfId) return false;
    const shelf = this.bookshelves.find((s) => s.id === this._selectedShelfId);
    if (!shelf) return false;
    const nextRot = normalizeBookshelfAngle(shelf.rotationY + deltaRad);
    const check = this.validateStudioBookshelfPose(shelf.id, shelf.x, shelf.z, nextRot);
    if (!check.valid) {
      this._flashShelfInvalid(shelf.id);
      return true;
    }
    this._pushShelfUndoSnapshot();
    shelf.setPose(shelf.x, shelf.z, nextRot);
    this._syncBookshelfSystemRefs({ reconcile: true });
    this._persistBookshelfSpecs({ customEnabled: true, presetId: null, reconcile: false });
    return true;
  }

  _tryPlacePreservedBookOnShelf(newShelf, meta) {
    if (!newShelf || !meta || newShelf.bookDensity === 'empty') return false;
    const tiers = newShelf.compartmentsGrid.length;
    if (tiers === 0) return false;
    const prefTier = Math.min(Math.max(0, meta.tier ?? 0), tiers - 1);
    const prefSide = Math.min(Math.max(0, meta.compartment ?? 0), (newShelf.compartmentsGrid[prefTier]?.length || 1) - 1);

    const candidatePairs = [[prefTier, prefSide]];
    for (let t = 0; t < tiers; t++) {
      for (let s = 0; s < newShelf.compartmentsGrid[t].length; s++) {
        if (t === prefTier && s === prefSide) continue;
        candidatePairs.push([t, s]);
      }
    }

    for (let i = 0; i < candidatePairs.length; i++) {
      const [t, s] = candidatePairs[i];
      const items = newShelf._getCompartmentItems(t, s);
      const solved = newShelf._solveCompartmentLayout(t, s, {
        insertIndex: items.length,
        posture: meta.posture || 'upright',
        flatMode: meta.flatMode || 'plank',
        dimW: meta.thickness || 0.22,
        dimH: meta.height || 1.1,
        dimD: meta.width || 0.86,
        preferredX: meta.preferredX || 0,
      });
      if (solved?.valid) {
        const committed = newShelf.commitBookIntoCompartment(
          {
            shelf: newShelf,
            tier: t,
            side: s,
            insertIndex: items.length,
            posture: meta.posture || 'upright',
            flatMode: meta.flatMode || 'plank',
            dimW: meta.thickness || 0.22,
            dimH: meta.height || 1.1,
            dimD: meta.width || 0.86,
            preferredX: meta.preferredX || 0,
          },
          meta,
          { immediateFlush: true, startCommitting: false },
        );
        if (committed) return true;
      }
    }
    return false;
  }

  _rebuildSingleBookshelf(shelfId, nextSpec, { recordUndo = true, presetId = null } = {}) {
    const idx = this.bookshelves.findIndex((s) => s.id === shelfId);
    if (idx < 0) return null;

    this.dragController?.cancelActiveShelfDrag?.();
    this.tableProps?.flushPendingShelfCommits?.();
    if (recordUndo) this._pushShelfUndoSnapshot();

    const oldShelf = this.bookshelves[idx];
    const hasContentFn = (id) => Boolean(this.store?.hasBookContent?.(id));
    const preservedBooks = [];
    const fwdX = Math.sin(oldShelf.rotationY || 0);
    const fwdZ = Math.cos(oldShelf.rotationY || 0);
    for (let i = 0; i < oldShelf.shelfBooks.length; i++) {
      const sb = oldShelf.shelfBooks[i];
      if (sb.isExtracted || sb.isDeleted) continue;
      if (hasContentFn(sb.id) || Boolean(sb.originFloorSpec)) {
        const wp = sb.getWorldPosition(new THREE.Vector3());
        preservedBooks.push({
          id: sb.id,
          title: sb.title,
          paletteKey: sb.paletteKey,
          variantId: sb.variantId,
          coverTint: sb.coverTint,
          ribbonColor: sb.ribbonColor,
          width: sb.floorSpec?.width ?? sb.dimD,
          height: sb.floorSpec?.height ?? sb.dimH,
          thickness: sb.floorSpec?.thickness ?? sb.dimW,
          spreadSeed: sb.spreadSeed,
          hasContent: Boolean(sb.hasContent || hasContentFn(sb.id)),
          originFloorSpec: sb.originFloorSpec,
          tier: sb.tier,
          compartment: sb.compartment,
          posture: sb.posture,
          flatMode: sb.flatMode,
          preferredX: sb.preferredX,
          worldPos: { x: wp.x + fwdX * 1.05, z: wp.z + fwdZ * 1.05 },
        });
      }
    }

    this.tableProps?.detachShelfReferences?.(oldShelf);
    const shouldPreserveManifest =
      !Array.isArray(nextSpec.shelfBookManifest) &&
      nextSpec.seed === oldShelf.seed &&
      nextSpec.bookDensity === oldShelf.bookDensity;
    const preservedManifest = shouldPreserveManifest ? oldShelf.exportBookManifest() : nextSpec.shelfBookManifest;
    oldShelf.dispose();

    const newShelf = this._createBookshelfInstance({
      ...nextSpec,
      shelfBookManifest: Array.isArray(preservedManifest) ? preservedManifest : null,
    });
    this.bookshelves[idx] = newShelf;

    // 优先将含用户内容/原桌面归架藏书放回新书架；若已存在于地面或其他书架则不重复创建；放不下则安全落至地面绝不丢稿
    const activeDeleted = this._getDeletedBookSet();
    const occupiedElsewhere = new Set((this.tableProps?.books || []).map((b) => b.id));
    for (let i = 0; i < this.bookshelves.length; i++) {
      if (i === idx) continue;
      for (let j = 0; j < this.bookshelves[i].shelfBooks.length; j++) {
        const sb = this.bookshelves[i].shelfBooks[j];
        if (!sb.isExtracted && !sb.isDeleted) occupiedElsewhere.add(sb.id);
      }
    }

    for (let i = 0; i < preservedBooks.length; i++) {
      const meta = preservedBooks[i];
      if (activeDeleted.has(meta.id) || occupiedElsewhere.has(meta.id)) continue;
      const existing = newShelf.shelfBooks.find((sb) => sb.id === meta.id && !sb.isExtracted && !sb.isDeleted);
      if (existing) {
        existing.setHasContent?.(meta.hasContent);
        continue;
      }
      const placed = this._tryPlacePreservedBookOnShelf(newShelf, meta);
      if (!placed) {
        this.tableProps?.spawnEvacuatedShelfBook?.(meta, meta.worldPos);
      }
    }

    this._reconcileBookUniquenessAndEvacuatedPrefs({ persist: false });
    this._syncBookshelfSystemRefs({ reconcile: true });
    this._persistBookshelfSpecs({ customEnabled: true, presetId, reconcile: false });
    return newShelf;
  }

  _replaceAllBookshelves(
    targetSpecs,
    { customEnabled = true, presetId = null, recordUndo = true, restoreLadderSpec = null } = {},
  ) {
    this.dragController?.cancelActiveShelfDrag?.();
    this.tableProps?.flushPendingShelfCommits?.();
    if (recordUndo) this._pushShelfUndoSnapshot();

    const hasContentFn = (id) => Boolean(this.store?.hasBookContent?.(id));
    for (let i = 0; i < this.bookshelves.length; i++) {
      const oldShelf = this.bookshelves[i];
      this.tableProps?.evacuateImportantBooksFromShelf?.(oldShelf, hasContentFn);
      oldShelf.dispose();
    }
    this.bookshelves = [];

    const ocBounds = this.ocCenterpiece?.getCollisionBounds?.() || null;
    const ocCushionFootprint = this.ocCenterpiece?.getCushionFootprint?.() || null;
    const customPlanters = this.fantasyFlora?.getCustomPlanterFootprints?.() || [];
    const placedFootprints = [];
    let wasAdjusted = false;

    const cleanSpecs = sanitizeCustomBookshelves(targetSpecs);
    for (let i = 0; i < cleanSpecs.length; i++) {
      let spec = cleanSpecs[i];
      const ctx = {
        siblings: placedFootprints,
        ocBounds,
        ocCushionFootprint,
        customPlanters,
        ignoreId: spec.id,
      };
      if (!validateBookshelfPose(spec, ctx).valid) {
        const safe = findValidBookshelfPlacement(spec, ctx);
        wasAdjusted = true;
        if (!safe) continue;
        spec = safe;
      }
      const shelf = this._createBookshelfInstance(spec);
      this.bookshelves.push(shelf);
      const fp = shelf.getCollisionFootprint();
      if (fp) placedFootprints.push(fp);
    }

    if (this._selectedTargetType === 'ladder' && this.libraryLadder?.isEffectivelyVisible?.()) {
      this._selectedShelfId = null;
      this._selectedTableId = null;
    } else if (
      this._selectedTargetType === 'table' &&
      this._selectedTableId &&
      this.libraryTables.some((t) => t.id === this._selectedTableId && t.isEffectivelyVisible())
    ) {
      this._selectedShelfId = null;
    } else if (!this.bookshelves.some((s) => s.id === this._selectedShelfId)) {
      this._selectedShelfId = this.bookshelves[0]?.id || null;
      this._selectedTableId = null;
      this._selectedTargetType = this._selectedShelfId ? 'shelf' : null;
    } else {
      this._selectedTargetType = 'shelf';
      this._selectedTableId = null;
    }

    // 若默认双翼等预设因自定义花槽/角色保护区发生避让偏移，必须持久化真实避让后的布局坐标（P0 #6）
    const effectiveCustomEnabled = customEnabled || wasAdjusted;
    const effectivePresetId = wasAdjusted ? null : presetId;

    this._reconcileBookUniquenessAndEvacuatedPrefs({ persist: false });
    this._syncBookshelfSystemRefs({ reconcile: true, restoreLadderSpec });
    const tablesAdjusted = this._resolveTablesAgainstScene({ persist: false });
    if (tablesAdjusted) {
      this._persistLibraryTableSpecs({ tableCustomEnabled: true, reconcile: false });
    }
    if (this._selectedTargetType === 'ladder' && !this.libraryLadder?.isEffectivelyVisible?.()) {
      this._selectedShelfId = this.bookshelves[0]?.id || null;
      this._selectedTargetType = this._selectedShelfId ? 'shelf' : null;
      this._syncShelfStudioGizmos();
    }
    this._persistBookshelfSpecs({
      customEnabled: effectiveCustomEnabled,
      presetId: effectivePresetId,
      reconcile: false,
    });
    return this.bookshelves;
  }

  applyBookshelfLayoutPreset(presetId) {
    const preset = getBookshelfLayoutPreset(presetId);
    const isDefaultTwin = preset.id === 'twin_wings';
    this._replaceAllBookshelves(preset.shelves, {
      customEnabled: !isDefaultTwin,
      presetId: preset.id,
      recordUndo: true,
    });
    return this.getShelfStudioState();
  }

  addCustomBookshelf() {
    if (this.bookshelves.length >= BOOKSHELF_LIMITS.maxCount) return null;
    this.dragController?.cancelActiveShelfDrag?.();

    const selected = this.bookshelves.find((s) => s.id === this._selectedShelfId) || null;
    const lookCfg = SCENE_CONFIG.camera.lookAt;
    const pan = this.sceneManager?.smoothManualPan || { x: 0, y: 0 };
    const zPan = this.sceneManager?.smoothZoomPan || { x: 0, y: 0 };
    const cx = lookCfg.x + pan.x + zPan.x;
    const cz = lookCfg.z + pan.y + zPan.y - 3.6;

    const template = {
      id: nextCustomBookshelfId('shelf-c'),
      titlePrefix: `典藏书架 ${this.bookshelves.length + 1}`,
      seed: 2400 + Math.floor(Math.random() * 80000),
      x: cx,
      z: cz,
      rotY: 0,
      styleId: selected?.styleId || 'gothic_spire',
      finishId: selected?.finishId || (selected ? selected.finishId : 'ebony'),
      bays: selected?.bays || 2,
      tiers: selected?.tiers || 4,
      hasRail: selected ? selected.hasRail : true,
      bookDensity: 'sparse',
      bookArrangement: selected?.bookArrangement || 'mixed',
      shelfBookManifest: null,
    };

    const placed = findValidBookshelfPlacement(template, this._getBookshelfValidationContext(null));
    if (!placed) {
      if (this._selectedShelfId) this._flashShelfInvalid(this._selectedShelfId);
      return null;
    }

    this._pushShelfUndoSnapshot();
    const newShelf = this._createBookshelfInstance(placed);
    this.bookshelves.push(newShelf);
    this._selectedShelfId = newShelf.id;
    this._selectedTargetType = 'shelf';
    this._reconcileBookUniquenessAndEvacuatedPrefs({ persist: false });
    this._syncBookshelfSystemRefs({ reconcile: true });
    this._persistBookshelfSpecs({ customEnabled: true, presetId: null, reconcile: false });
    return newShelf;
  }

  duplicateSelectedBookshelf() {
    if (this.bookshelves.length >= BOOKSHELF_LIMITS.maxCount) return null;
    if (this._selectedTargetType !== 'shelf') return null;
    const src = this.bookshelves.find((s) => s.id === this._selectedShelfId);
    if (!src) return null;
    this.dragController?.cancelActiveShelfDrag?.();

    const spec = src.toSpec();
    const rightX = Math.cos(spec.rotY) * (src.width + 0.55);
    const rightZ = -Math.sin(spec.rotY) * (src.width + 0.55);
    const template = {
      ...spec,
      id: nextCustomBookshelfId('shelf-dup'),
      titlePrefix: `${spec.titlePrefix.slice(0, 12)} 复本`,
      seed: (spec.seed + 791 + Math.floor(Math.random() * 9000)) % 999983,
      x: spec.x + rightX,
      z: spec.z + rightZ,
      shelfBookManifest: null,
    };

    const placed = findValidBookshelfPlacement(template, this._getBookshelfValidationContext(null));
    if (!placed) {
      this._flashShelfInvalid(src.id);
      return null;
    }

    this._pushShelfUndoSnapshot();
    const newShelf = this._createBookshelfInstance(placed);
    this.bookshelves.push(newShelf);
    this._selectedShelfId = newShelf.id;
    this._selectedTargetType = 'shelf';
    this._reconcileBookUniquenessAndEvacuatedPrefs({ persist: false });
    this._syncBookshelfSystemRefs({ reconcile: true });
    this._persistBookshelfSpecs({ customEnabled: true, presetId: null, reconcile: false });
    return newShelf;
  }

  deleteSelectedBookshelf() {
    this.dragController?.cancelActiveShelfDrag?.();
    if (this._selectedTargetType !== 'shelf') return false;
    const idx = this.bookshelves.findIndex((s) => s.id === this._selectedShelfId);
    if (idx < 0) return false;

    this.tableProps?.flushPendingShelfCommits?.();
    this._pushShelfUndoSnapshot();

    const [removed] = this.bookshelves.splice(idx, 1);
    const hasContentFn = (id) => Boolean(this.store?.hasBookContent?.(id));
    this.tableProps?.evacuateImportantBooksFromShelf?.(removed, hasContentFn);
    removed.dispose();

    this._selectedShelfId = this.bookshelves[Math.min(idx, this.bookshelves.length - 1)]?.id || null;
    this._selectedTargetType = this._selectedShelfId
      ? 'shelf'
      : this.libraryLadder?.isEffectivelyVisible?.()
        ? 'ladder'
        : null;
    this._reconcileBookUniquenessAndEvacuatedPrefs({ persist: false });
    this._syncBookshelfSystemRefs({ reconcile: true });
    this._persistBookshelfSpecs({ customEnabled: true, presetId: null, reconcile: false });
    return true;
  }

  updateSelectedBookshelfProps(patch = {}) {
    const shelf = this.bookshelves.find((s) => s.id === this._selectedShelfId);
    if (!shelf) return null;

    const current = shelf.toSpec();
    const nextSpec = sanitizeCustomBookshelf({ ...current, ...patch, id: current.id });
    if (!nextSpec) return null;

    // 当开间宽度改变导致占位变宽时，先校验原位；若原位碰撞则尝试就近微调合法位，否则红框警示拒绝
    if (nextSpec.bays !== current.bays) {
      const ctx = this._getBookshelfValidationContext(current.id);
      if (!validateBookshelfPose(nextSpec, ctx).valid) {
        const shifted = findValidBookshelfPlacement(nextSpec, ctx);
        if (!shifted) {
          this._flashShelfInvalid(current.id);
          return null;
        }
        nextSpec.x = shifted.x;
        nextSpec.z = shifted.z;
        nextSpec.rotY = shifted.rotY;
      }
    }

    return this._rebuildSingleBookshelf(current.id, nextSpec, { recordUndo: true, presetId: null });
  }

  setSelectedBookshelfStyle(styleId) {
    if (!BOOKSHELF_STYLE_IDS.includes(styleId)) return null;
    const meta = BOOKSHELF_STYLE_META[styleId];
    const patch = { styleId };
    if (styleId === 'conservatory_low') {
      patch.hasRail = false;
    } else if (meta) {
      patch.hasRail = Boolean(meta.defaultHasRail);
    }
    return this.updateSelectedBookshelfProps(patch);
  }

  setSelectedBookshelfFinish(finishId) {
    if (!BOOKSHELF_FINISH_IDS.includes(finishId)) return null;
    return this.updateSelectedBookshelfProps({ finishId });
  }

  cycleSelectedBookshelfBays() {
    const shelf = this.bookshelves.find((s) => s.id === this._selectedShelfId);
    if (!shelf) return null;
    const nextBays = shelf.bays >= BOOKSHELF_LIMITS.maxBays ? BOOKSHELF_LIMITS.minBays : shelf.bays + 1;
    return this.updateSelectedBookshelfProps({ bays: nextBays });
  }

  cycleSelectedBookshelfTiers() {
    const shelf = this.bookshelves.find((s) => s.id === this._selectedShelfId);
    if (!shelf) return null;
    const nextTiers = shelf.tiers >= BOOKSHELF_LIMITS.maxTiers ? BOOKSHELF_LIMITS.minTiers : shelf.tiers + 1;
    return this.updateSelectedBookshelfProps({ tiers: nextTiers });
  }

  toggleSelectedBookshelfRail() {
    const shelf = this.bookshelves.find((s) => s.id === this._selectedShelfId);
    if (!shelf || shelf.tiers <= 2) return null;
    return this.updateSelectedBookshelfProps({ hasRail: !shelf.hasRail });
  }

  toggleSelectedBookshelfBookArrangement() {
    const shelf = this.bookshelves.find((s) => s.id === this._selectedShelfId);
    if (!shelf) return null;
    this.dragController?.cancelActiveShelfDrag?.();
    this.tableProps?.flushPendingShelfCommits?.();
    this._pushShelfUndoSnapshot();
    const idx = BOOKSHELF_BOOK_ARRANGEMENTS.indexOf(shelf.bookArrangement);
    const nextArr = BOOKSHELF_BOOK_ARRANGEMENTS[(idx + 1) % BOOKSHELF_BOOK_ARRANGEMENTS.length];
    const hasContentFn = (id) => Boolean(this.store?.hasBookContent?.(id));
    shelf.applyArrangementInPlace(nextArr, hasContentFn);
    this._persistBookshelfSpecs({ customEnabled: true, presetId: null, reconcile: false });
    return shelf;
  }

  addBlankBooksToSelectedShelf(count = 4) {
    const shelf = this.bookshelves.find((s) => s.id === this._selectedShelfId);
    if (!shelf) return [];
    this.dragController?.cancelActiveShelfDrag?.();
    this.tableProps?.flushPendingShelfCommits?.();
    this._pushShelfUndoSnapshot();
    const hasContentFn = (id) => Boolean(this.store?.hasBookContent?.(id));
    const added = shelf.addBlankBooks(count, hasContentFn);
    if (added.length === 0) {
      this._shelfUndoStack.pop();
      this._flashShelfInvalid(shelf.id);
      this._emitShelfStudioState();
      return [];
    }
    for (let i = 0; i < added.length; i++) {
      const sb = added[i];
      this.store?.registerBookFallbackMeta?.(sb.id, {
        title: sb.title,
        paletteKey: sb.paletteKey,
        ribbonColor: sb.ribbonColor,
      });
    }
    this.syncContentHighlights();
    this.dragController?.refreshInteractiveTargets();
    this._persistBookshelfSpecs({ customEnabled: true, presetId: null, reconcile: false });
    return added;
  }

  removeBlankBooksFromSelectedShelf(count = 4) {
    const shelf = this.bookshelves.find((s) => s.id === this._selectedShelfId);
    if (!shelf) return 0;
    const hasContentFn = (id) => Boolean(this.store?.hasBookContent?.(id));
    const counts = shelf.getBlankAndContentBookCounts(hasContentFn);
    if (counts.blankCount <= 0) {
      this._emitShelfStudioState();
      return 0;
    }
    this.dragController?.cancelActiveShelfDrag?.();
    this.tableProps?.flushPendingShelfCommits?.();
    this._pushShelfUndoSnapshot();
    const removed = shelf.removeBlankBooks(count, hasContentFn);
    if (removed > 0) {
      this.syncContentHighlights();
      this.dragController?.refreshInteractiveTargets();
      this._persistBookshelfSpecs({ customEnabled: true, presetId: null, reconcile: false });
    } else {
      this._shelfUndoStack.pop();
      this._emitShelfStudioState();
    }
    return removed;
  }

  undoBookshelfStudio() {
    this.dragController?.cancelActiveShelfDrag?.();
    const prev = this._shelfUndoStack.pop();
    if (!prev) {
      this._emitShelfStudioState();
      return false;
    }

    const currentSpecs = this.bookshelves.map((s) => s.toSpec());
    const currentTableSpecs = this.libraryTables.map((t) => t.toSpec());
    const shelvesUnchanged =
      JSON.stringify(prev.specs) === JSON.stringify(currentSpecs) &&
      Boolean(prev.customEnabled) === Boolean(this.scenePrefs.bookshelfCustomEnabled) &&
      (prev.presetId || null) === (this.scenePrefs.bookshelfLayoutPreset || null);
    const tablesUnchanged =
      !Array.isArray(prev.tables) ||
      (JSON.stringify(prev.tables) === JSON.stringify(currentTableSpecs) &&
        Boolean(prev.tableCustomEnabled) === Boolean(this.scenePrefs.tableCustomEnabled) &&
        Boolean(prev.showLibraryTable ?? true) === (this.scenePrefs.showLibraryTable !== false));

    if (!shelvesUnchanged) {
      this._replaceAllBookshelves(prev.specs, {
        customEnabled: prev.customEnabled,
        presetId: prev.presetId,
        recordUndo: false,
        restoreLadderSpec: prev.ladder || null,
      });
    } else if (prev.ladder && this.libraryLadder) {
      this._syncLadderWithBookshelves({ persist: false, targetSpec: prev.ladder });
      this._persistLibraryLadder({ reconcile: true });
    }

    if (!tablesUnchanged && Array.isArray(prev.tables)) {
      this._replaceAllLibraryTables(prev.tables, {
        customEnabled: Boolean(prev.tableCustomEnabled),
        showLibraryTable: prev.showLibraryTable ?? true,
        recordUndo: false,
      });
    }

    if (prev.selectedTargetType === 'table' && prev.selectedTableId && this.libraryTables.some((t) => t.id === prev.selectedTableId && t.isEffectivelyVisible())) {
      this._selectedTargetType = 'table';
      this._selectedTableId = prev.selectedTableId;
      this._selectedShelfId = null;
    } else if (prev.selectedTargetType === 'ladder' && this.libraryLadder?.isEffectivelyVisible?.()) {
      this._selectedTargetType = 'ladder';
      this._selectedShelfId = null;
      this._selectedTableId = null;
    } else if (prev.selectedShelfId && this.bookshelves.some((s) => s.id === prev.selectedShelfId)) {
      this._selectedTargetType = 'shelf';
      this._selectedShelfId = prev.selectedShelfId;
      this._selectedTableId = null;
    }
    this._syncShelfStudioGizmos();
    this._emitShelfStudioState();
    return true;
  }

  restoreDefaultBookshelves() {
    this.dragController?.cancelActiveShelfDrag?.();
    this._shelfUndoStack = [];
    this._replaceAllLibraryTables(cloneDefaultLibraryTables(), {
      customEnabled: false,
      showLibraryTable: true,
      recordUndo: false,
    });
    this._replaceAllBookshelves(cloneDefaultBookshelves(), {
      customEnabled: false,
      presetId: 'twin_wings',
      recordUndo: false,
      restoreLadderSpec: cloneDefaultLibraryLadder(),
    });
    this._resolveTablesAgainstScene({ persist: false });
    this.tableProps?.reconcileObstaclesAfterShow?.();
    return this.getShelfStudioState();
  }

  _buildDeskFloor() {
    const periodX = SCENE_CONFIG.deskBounds.width / 28.5;
    const periodZ = SCENE_CONFIG.deskBounds.depth / 22.1;
    const repeatX = 82;
    const repeatZ = 82;
    const floorW = periodX * repeatX;
    const floorD = periodZ * repeatZ;
    this._floorAngle = 0.14;
    this._floorPeriodX = periodX;
    this._floorPeriodZ = periodZ;

    this.textures.floorMap.repeat.set(repeatX, repeatZ);
    this.textures.floorBumpMap.repeat.set(repeatX, repeatZ);

    const floorGeo = new THREE.PlaneGeometry(floorW, floorD);
    floorGeo.rotateX(-Math.PI / 2);

    this.floorMaterial = new THREE.MeshStandardMaterial({
      map: this.textures.floorMap,
      bumpMap: this.textures.floorBumpMap,
      bumpScale: 0.034,
      color: '#ffffff',
      roughness: 0.78,
      metalness: 0.04,
    });
    this.floorMesh = new THREE.Mesh(floorGeo, this.floorMaterial);
    this.floorMesh.receiveShadow = true;
    this.floorMesh.position.y = 0;
    this.floorMesh.rotation.y = this._floorAngle;
    this.floorMesh.renderOrder = 0;
    this.floorMesh.name = 'library-desk-floor';
    setObjectLayerPass(this.floorMesh, 1);
    this.sceneManager.scene.add(this.floorMesh);
  }

  _syncInfiniteFloorToCamera() {
    if (!this.floorMesh || !this.sceneManager || !this._floorPeriodX || !this._floorPeriodZ) return;
    const lookCfg = SCENE_CONFIG.camera.lookAt;
    const lookX = lookCfg.x + this.sceneManager.smoothZoomPan.x + this.sceneManager.smoothManualPan.x;
    const lookZ = lookCfg.z + this.sceneManager.smoothZoomPan.y + this.sceneManager.smoothManualPan.y;
    const c = Math.cos(this._floorAngle || 0.14);
    const s = Math.sin(this._floorAngle || 0.14);
    const lx = lookX * c - lookZ * s;
    const lz = lookX * s + lookZ * c;
    const snapLX = Math.round(lx / this._floorPeriodX) * this._floorPeriodX;
    const snapLZ = Math.round(lz / this._floorPeriodZ) * this._floorPeriodZ;
    this.floorMesh.position.set(snapLX * c + snapLZ * s, 0, -snapLX * s + snapLZ * c);
  }

  _buildOceanBaseShadow() {
    const shadowGeo = new THREE.PlaneGeometry(23.6, 15.2);
    shadowGeo.rotateX(-Math.PI / 2);
    const shadowMat = new THREE.MeshBasicMaterial({
      map: this.textures.oceanFloorShadowMap,
      transparent: true,
      opacity: 0.48,
      depthWrite: false,
      depthTest: false,
    });
    const oceanShadow = new THREE.Mesh(shadowGeo, shadowMat);
    oceanShadow.position.set(0.08, 0.004, 0.08);
    oceanShadow.renderOrder = 10;
    oceanShadow.name = 'paper-ocean-base-shadow';
    setObjectLayerPass(oceanShadow, 1);
    this.sceneManager.scene.add(oceanShadow);
  }

  isInsideAnyBookshelf(wx, wz, pad = 0.88) {
    for (let i = 0; i < this.bookshelves.length; i++) {
      if (this.bookshelves[i].containsWorldPoint(wx, wz, pad)) return true;
    }
    return false;
  }

  isInsideAnyLibraryTable(wx, wz, pad = 0.72) {
    for (let i = 0; i < this.libraryTables.length; i++) {
      if (this.libraryTables[i].containsWorldPoint(wx, wz, pad)) return true;
    }
    return false;
  }

  isInsideAnyFloraPlanter(wx, wz, pad = 0.08) {
    return this.fantasyFlora?.containsWorldPoint(wx, wz, pad) || false;
  }

  _reconcileFloraSheets({ immediate = false } = {}) {
    if (!this.tableProps) return;
    this._floraEvictedSheets ||= new Set();
    const movedImmediate = [];
    for (const sheet of this.sheets) {
      if (sheet.isDragging || sheet.isExtracting) continue;
      const pad = Math.hypot(sheet.width, sheet.height) * 0.5 + 0.1;
      if (
        !this.isInsideAnyFloraPlanter(sheet.currentPos.x, sheet.currentPos.y, pad) &&
        !this.isInsideAnyFloraPlanter(sheet.targetPos.x, sheet.targetPos.y, pad) &&
        !this.isInsideAnyLibraryTable(sheet.currentPos.x, sheet.currentPos.y, pad) &&
        !this.isInsideAnyLibraryTable(sheet.targetPos.x, sheet.targetPos.y, pad)
      ) continue;
      const safe = this.tableProps.resolveSheetLandingPosition(sheet, sheet.targetPos.x, sheet.targetPos.y);
      if (Math.hypot(safe.x - sheet.currentPos.x, safe.z - sheet.currentPos.y) < 0.005) continue;
      sheet.homePosition.set(safe.x, 0, safe.z);
      sheet.moundBaseY = this.moundField.sampleBaseHeight(safe.x, safe.z);
      sheet.propSupportBoostY = this.tableProps.computeSheetLowPropSupportY(sheet, safe.x, safe.z);
      if (immediate) {
        sheet.currentPos.set(safe.x, safe.z);
        sheet.targetPos.set(safe.x, safe.z);
        movedImmediate.push(sheet);
      } else {
        sheet.moveTo(safe.x, safe.z);
        sheet.landingPass = sheet.passLayer === 4 ? sheet.landingPass : sheet.passLayer;
        sheet.setRenderPass(4);
        sheet.liftHeight = Math.max(sheet.liftHeight, 0.68);
        sheet.targetLiftHeight = 0.68;
        this._floraEvictedSheets.add(sheet);
      }
    }
    computeLocalRestHeights(this.sheets);
    for (let i = 0; i < movedImmediate.length; i++) {
      movedImmediate[i].syncTransforms(true);
    }
  }

  _settleFloraEvictedSheets() {
    if (!this._floraEvictedSheets?.size) return;
    let changed = false;
    for (const sheet of this._floraEvictedSheets) {
      if (sheet.isDragging || !this.sheets.includes(sheet)) {
        this._floraEvictedSheets.delete(sheet);
        continue;
      }
      if (Math.hypot(sheet.currentPos.x - sheet.targetPos.x, sheet.currentPos.y - sheet.targetPos.y) < 0.025) {
        sheet.targetLiftHeight = 0;
        this._floraEvictedSheets.delete(sheet);
        changed = true;
      }
    }
    if (changed) computeLocalRestHeights(this.sheets);
  }

  _populateLibraryPaperOcean(storeData = null) {
    const rng = createRng(20261201);
    const pageAssets = this.textures.pages;
    const shadowTex = this.textures.shadowMap;
    const paperBump = this.textures.paperBumpMap;
    const totalRegular = SCENE_CONFIG.sheets.totalCount;
    const deletedSheetSet = new Set(Array.isArray(storeData?.deletedSheetIds) ? storeData.deletedSheetIds : []);

    const sheetGroup = new THREE.Group();
    sheetGroup.name = 'paper-sheets-ocean';
    sheetGroup.layers.enableAll();
    this.sheetGroup = sheetGroup;

    // 结合环形露底山谷与四角口袋留白，使下方经典黑白石砖棋盘格呼吸露底
    const peekPockets = [
      { x: -6.45, z: -2.92, r: 0.82 },
      { x: 0.25, z: -3.55, r: 0.72 },
      { x: 5.35, z: -2.58, r: 0.72 },
      { x: 5.45, z: -0.35, r: 0.72 },
      { x: 5.55, z: 3.65, r: 0.82 },
      { x: -0.35, z: 4.18, r: 0.76 },
      { x: -6.85, z: 3.45, r: 0.84 },
      { x: -7.25, z: -0.65, r: 0.74 },
    ];

    const isOccupiedPlace = (x, z) =>
      this.isInsideAnyBookshelf(x, z, 0.88) ||
      this.isInsideAnyLibraryTable(x, z, 0.72) ||
      this.isInsideAnyFloraPlanter(x, z, 0.72);

    const nearPeekPocket = (x, z, scale = 1.0) => {
      if (isOccupiedPlace(x, z)) return true;
      for (let i = 0; i < peekPockets.length; i++) {
        const pk = peekPockets[i];
        if (Math.hypot(x - pk.x, z - pk.z) < pk.r * scale) return true;
      }
      return false;
    };

    const placements = [];
    const cols = 27;
    const rows = 18;
    const spanX = 19.6;
    const spanZ = 12.0;
    const stepX = spanX / (cols - 1);
    const stepZ = spanZ / (rows - 1);

    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const gx = -spanX * 0.5 + c * stepX + (rng() - 0.5) * stepX * 0.68;
        const gz = -spanZ * 0.5 + r * stepZ + (rng() - 0.5) * stepZ * 0.68;
        if (isOccupiedPlace(gx, gz)) continue;
        if (Math.hypot(gx / 9.9, gz / 6.1) > 1.18 && rng() < 0.65) continue;
        const valley = this.moundField.sampleValleyMask(gx, gz);
        if (valley > 0.58 || nearPeekPocket(gx, gz, 1.0)) {
          if (rng() < 0.82) continue;
        }
        placements.push({
          x: gx,
          z: gz,
          stratum: 0,
          phaseKey: ((r % 3) * 3 + (c % 3)) + rng() * 0.25,
        });
      }
    }

    // 围绕中央沉睡少女的一圈书巢散页
    for (let i = 0; i < 82; i++) {
      const a = (i / 82) * Math.PI * 2 + rng() * 0.35;
      const rad = 0.24 + rng() * 0.94;
      const rx = Math.cos(a) * 2.95 * rad + (rng() - 0.5) * 0.36;
      const rz = 0.2 + Math.sin(a) * 3.35 * rad + (rng() - 0.5) * 0.36;
      if (isOccupiedPlace(rx, rz)) continue;
      placements.push({
        x: rx,
        z: rz,
        stratum: 1,
        phaseKey: rng(),
      });
    }

    const remaining = Math.max(0, totalRegular - placements.length);
    for (let i = 0; i < remaining; i++) {
      let x = (rng() * 2 - 1) * 9.3;
      let z = (rng() * 2 - 1) * 5.4;
      let tries = 0;
      while (
        (isOccupiedPlace(x, z) ||
          nearPeekPocket(x, z, 1.15) ||
          this.moundField.sampleValleyMask(x, z) > 0.55) &&
        tries < 8
      ) {
        x = (rng() * 2 - 1) * 9.2;
        z = (rng() * 2 - 1) * 5.3;
        tries++;
      }
      if (isOccupiedPlace(x, z)) continue;
      placements.push({ x, z, stratum: 2, phaseKey: rng() });
    }

    placements.sort((a, b) => (a.stratum !== b.stratum ? a.stratum - b.stratum : a.phaseKey - b.phaseKey));

    let regularSeq = 0;
    let currentStack = 0;
    const tintColor = new THREE.Color();

    placements.forEach((p) => {
      let idx = Math.floor(rng() * pageAssets.length);
      if (idx === 2 && rng() < 0.72) {
        idx = (idx + 3 + Math.floor(rng() * 6)) % pageAssets.length;
      }
      const chosen = pageAssets[idx];
      const baseH = 0.6 + rng() * 0.12;
      const aspect = chosen.aspect || 0.75;
      const w = baseH * aspect;
      const h = baseH;
      const initRot = (rng() - 0.5) * Math.PI * 1.9;
      const seedPhase = rng() * Math.PI * 2;

      regularSeq++;
      const sheetKey = `sheet-${String(regularSeq).padStart(3, '0')}`;
      if (deletedSheetSet.has(sheetKey)) return;

      const moundBaseY = this.moundField.sampleBaseHeight(p.x, p.z);
      this.moundField.sampleElevationColor(p.x, p.z, this.currentTime.elevationStops, tintColor);

      const savedSkinId = storeData?.sheetsContent?.[sheetKey]?.skinId;
      const activeSkin = (savedSkinId && this.textures.skinMap[savedSkinId]) || chosen;

      const sheet = new PaperSheet({
        id: regularSeq,
        sheetKey,
        skinId: activeSkin.skinId,
        skinLabel: activeSkin.skinLabel,
        width: w,
        height: h,
        texture: activeSkin.texture,
        bumpMap: paperBump,
        shadowTexture: shadowTex,
        vfxRippleMap: this.textures.vfxRippleMap,
        vfxStarlightMap: this.textures.vfxStarlightMap,
        initialX: p.x,
        initialZ: p.z,
        initialRotationY: initRot,
        stackIndex: currentStack,
        seedPhase,
        moundBaseY,
        elevationTint: tintColor,
        hasContent: Boolean(this.store?.hasSheetContent?.(sheetKey)),
      });

      this.sheets.push(sheet);
      sheetGroup.add(sheet.shadowMesh);
      if (sheet.rippleMesh) sheetGroup.add(sheet.rippleMesh);
      sheetGroup.add(sheet.mesh);
      if (sheet.starlightMesh) sheetGroup.add(sheet.starlightMesh);
      currentStack++;
    });

    // 4 张克制页角信物入口书页
    PORTAL_ENTRIES.forEach((entry, idx) => {
      const sheetKey = `portal-${entry.id}`;
      if (deletedSheetSet.has(sheetKey)) return;

      const defaultAsset = this.textures.portalSheets[idx];
      const savedSkinId = storeData?.sheetsContent?.[sheetKey]?.skinId;
      const activeSkin = (savedSkinId && this.textures.skinMap[savedSkinId]) || defaultAsset;

      const moundBaseY = this.moundField.sampleBaseHeight(entry.position.x, entry.position.z);
      this.moundField.sampleElevationColor(entry.position.x, entry.position.z, this.currentTime.elevationStops, tintColor);
      tintColor.lerp(new THREE.Color('#fff5e4'), 0.35);

      const w = entry.height * (defaultAsset.aspect || 0.75);
      const h = entry.height;

      const sheet = new PaperSheet({
        id: sheetKey,
        sheetKey,
        skinId: activeSkin.skinId,
        skinLabel: activeSkin.skinLabel,
        width: w,
        height: h,
        texture: activeSkin.texture,
        bumpMap: paperBump,
        shadowTexture: shadowTex,
        vfxRippleMap: this.textures.vfxRippleMap,
        vfxStarlightMap: this.textures.vfxStarlightMap,
        initialX: entry.position.x,
        initialZ: entry.position.z,
        initialRotationY: entry.rotationY,
        stackIndex: currentStack,
        seedPhase: idx * 1.4,
        moundBaseY: moundBaseY + 0.018,
        elevationTint: tintColor,
        isSpecialEntry: true,
        hasContent: Boolean(this.store ? this.store.hasSheetContent?.(sheetKey) : true),
        entryMeta: entry,
      });

      this.sheets.push(sheet);
      this.portalSheets.push(sheet);
      sheetGroup.add(sheet.shadowMesh);
      if (sheet.rippleMesh) sheetGroup.add(sheet.rippleMesh);
      sheetGroup.add(sheet.mesh);
      if (sheet.starlightMesh) sheetGroup.add(sheet.starlightMesh);
      currentStack++;
    });

    // 还原用户通过后台新增的自定义散页
    const customSheets = Array.isArray(storeData?.customSheets) ? storeData.customSheets : [];
    for (let i = 0; i < customSheets.length; i++) {
      const cs = customSheets[i];
      if (!cs?.id || deletedSheetSet.has(cs.id)) continue;
      this.addDynamicSheet(cs, true);
    }

    this.sceneManager.scene.add(sheetGroup);
  }

  addDynamicSheet(spec, isInitialLoad = false) {
    if (!this.textures || !this.sheetGroup) return null;
    const pageAssets = this.textures.pages;
    const chosen =
      (spec.skinId && this.textures.skinMap[spec.skinId]) ||
      pageAssets[this.sheets.length % pageAssets.length];

    const h = 0.68;
    const w = h * (chosen.aspect || 0.75);
    const idx = this.sheets.length;
    const angle = (idx * 1.73) % (Math.PI * 2);
    const seedX = Number.isFinite(Number(spec.x))
      ? Number(spec.x)
      : THREE.MathUtils.clamp(Math.cos(angle) * 3.6, -6.8, 6.8);
    const seedZ = Number.isFinite(Number(spec.z))
      ? Number(spec.z)
      : THREE.MathUtils.clamp(Math.sin(angle) * 2.8, -4.2, 4.2);
    const rotY = Number.isFinite(Number(spec.rotY))
      ? Number(spec.rotY)
      : ((idx % 7) - 3) * 0.14;

    const tintColor = new THREE.Color();
    this.moundField.sampleElevationColor(seedX, seedZ, this.currentTime.elevationStops, tintColor);

    const sheet = new PaperSheet({
      id: spec.id,
      sheetKey: spec.id,
      skinId: chosen.skinId,
      skinLabel: chosen.skinLabel,
      width: w,
      height: h,
      texture: chosen.texture,
      bumpMap: this.textures.paperBumpMap,
      shadowTexture: this.textures.shadowMap,
      vfxRippleMap: this.textures.vfxRippleMap,
      vfxStarlightMap: this.textures.vfxStarlightMap,
      initialX: seedX,
      initialZ: seedZ,
      initialRotationY: rotY,
      stackIndex: this.sheets.length,
      seedPhase: (idx * 0.7) % (Math.PI * 2),
      moundBaseY: this.moundField.sampleBaseHeight(seedX, seedZ),
      elevationTint: tintColor,
      hasContent: Boolean(this.store?.hasSheetContent?.(spec.id)),
    });

    if (this.tableProps) {
      const safePos = this.tableProps.resolveSheetLandingPosition(sheet, seedX, seedZ);
      sheet.homePosition.set(safePos.x, 0, safePos.z);
      sheet.currentPos.set(safePos.x, safePos.z);
      sheet.targetPos.set(safePos.x, safePos.z);
      sheet.propSupportBoostY = this.tableProps.computeSheetLowPropSupportY(sheet, safePos.x, safePos.z);
    }

    sheet.landingPass = 3;
    sheet.setRenderPass(3);
    sheet.onLandedFromAir = (landed) => {
      this.dragController?._applyDragWakeOrLandingRipple(landed, landed.currentPos.x, landed.currentPos.y, 0.28, 4);
    };

    this.sheets.push(sheet);
    this.sheetGroup.add(sheet.shadowMesh);
    if (sheet.rippleMesh) this.sheetGroup.add(sheet.rippleMesh);
    this.sheetGroup.add(sheet.mesh);
    if (sheet.starlightMesh) this.sheetGroup.add(sheet.starlightMesh);
    computeLocalRestHeights(this.sheets);

    if (!isInitialLoad) {
      sheet.liftHeight = 0.26;
      sheet.targetLiftHeight = 0;
      this.dragController?.refreshInteractiveTargets();
    }
    sheet.syncTransforms(true);
    return sheet;
  }

  removeSheetById(sheetId) {
    const idx = this.sheets.findIndex((s) => s.sheetKey === sheetId || String(s.id) === String(sheetId));
    if (idx < 0) return false;
    const sheet = this.sheets[idx];
    this.sheets.splice(idx, 1);

    const pIdx = this.portalSheets.indexOf(sheet);
    if (pIdx >= 0) this.portalSheets.splice(pIdx, 1);

    if (this.sheetGroup) {
      this.sheetGroup.remove(sheet.shadowMesh);
      this.sheetGroup.remove(sheet.mesh);
      if (sheet.rippleMesh) this.sheetGroup.remove(sheet.rippleMesh);
      if (sheet.starlightMesh) this.sheetGroup.remove(sheet.starlightMesh);
    }
    sheet.dispose();

    const ordered = [...this.sheets].sort((a, b) => a.stackIndex - b.stackIndex);
    for (let i = 0; i < ordered.length; i++) {
      ordered[i].setStackIndex(i);
    }
    computeLocalRestHeights(this.sheets);
    this.dragController?.refreshInteractiveTargets();
    return true;
  }

  updateSheetSkinById(sheetId, skinId) {
    const skinInfo = this.textures?.skinMap?.[skinId];
    if (!skinInfo) return false;
    const sheet = this.sheets.find((s) => s.sheetKey === sheetId || String(s.id) === String(sheetId));
    if (!sheet) return false;
    sheet.setSkinAsset(skinInfo);
    return true;
  }

  addDynamicBook(spec) {
    if (!this.tableProps) return null;
    const book = this.tableProps.addBookDynamic(spec, false);
    this.syncContentHighlights();
    this.dragController?.refreshInteractiveTargets();
    return book;
  }

  removeBookById(bookId) {
    if (bookId) {
      this._deletedBookSet.add(bookId);
    }
    let changed = false;
    if (this.tableProps?.removeBookDynamic(bookId)) {
      changed = true;
    }
    for (let i = 0; i < this.bookshelves.length; i++) {
      const sb = this.bookshelves[i].shelfBooks.find((b) => b.id === bookId);
      if (sb && !sb.isDeleted) {
        sb.setDeleted(true);
        changed = true;
      }
    }
    if (changed) {
      this._syncEvacuatedBooksPrefIfChanged();
      computeLocalRestHeights(this.sheets);
      this.dragController?.refreshInteractiveTargets();
    }
    return changed;
  }

  getBlankCarrierStats() {
    let blankSheetCount = 0;
    let contentSheetCount = 0;
    for (let i = 0; i < this.sheets.length; i++) {
      const s = this.sheets[i];
      if (!s) continue;
      if (s.isSpecialEntry || this.store?.hasSheetContent?.(s.sheetKey)) {
        contentSheetCount++;
      } else {
        blankSheetCount++;
      }
    }

    let blankFloorBookCount = 0;
    let contentFloorBookCount = 0;
    const books = this.tableProps?.books || [];
    for (let i = 0; i < books.length; i++) {
      const b = books[i];
      if (!b) continue;
      if (b.hasContent || this.store?.hasBookContent?.(b.id)) {
        contentFloorBookCount++;
      } else {
        blankFloorBookCount++;
      }
    }
    return {
      blankSheetCount,
      contentSheetCount,
      blankFloorBookCount,
      contentFloorBookCount,
    };
  }

  addBlankSheetAt(worldX, worldZ, { jitter = false } = {}) {
    if (!this.textures || !this.sheetGroup) return null;
    const pageAssets = this.textures.pages || [];
    if (pageAssets.length === 0) return null;

    const chosen = pageAssets[Math.floor(Math.random() * pageAssets.length)];
    const baseH = 0.6 + Math.random() * 0.12;
    const w = baseH * (chosen.aspect || 0.75);
    const rotY = (Math.random() - 0.5) * Math.PI * 1.85;
    const jx = jitter ? (Math.random() - 0.5) * 0.22 : 0;
    const jz = jitter ? (Math.random() - 0.5) * 0.22 : 0;
    const rawX = Number(worldX) + jx;
    const rawZ = Number(worldZ) + jz;
    if (!Number.isFinite(rawX) || !Number.isFinite(rawZ)) return null;

    const idx = this.sheets.length;
    const id = `sheet-blank-${Date.now().toString(36)}-${++this._blankSpawnSeq}-${Math.floor(Math.random() * 1e4).toString(36)}`;
    const tintColor = new THREE.Color();
    this.moundField.sampleElevationColor(rawX, rawZ, this.currentTime.elevationStops, tintColor);

    const sheet = new PaperSheet({
      id,
      sheetKey: id,
      skinId: chosen.skinId,
      skinLabel: chosen.skinLabel,
      width: w,
      height: baseH,
      texture: chosen.texture,
      bumpMap: this.textures.paperBumpMap,
      shadowTexture: this.textures.shadowMap,
      vfxRippleMap: this.textures.vfxRippleMap,
      vfxStarlightMap: this.textures.vfxStarlightMap,
      initialX: rawX,
      initialZ: rawZ,
      initialRotationY: rotY,
      stackIndex: idx,
      seedPhase: Math.random() * Math.PI * 2,
      moundBaseY: this.moundField.sampleBaseHeight(rawX, rawZ),
      elevationTint: tintColor,
      hasContent: false,
    });

    let finalX = rawX;
    let finalZ = rawZ;
    if (this.tableProps) {
      const safePos = this.tableProps.resolveSheetLandingPosition(sheet, rawX, rawZ);
      finalX = safePos.x;
      finalZ = safePos.z;
      sheet.homePosition.set(finalX, 0, finalZ);
      sheet.currentPos.set(finalX, finalZ);
      sheet.targetPos.set(finalX, finalZ);
      sheet.moundBaseY = this.moundField.sampleBaseHeight(finalX, finalZ);
      this.moundField.sampleElevationColor(finalX, finalZ, this.currentTime.elevationStops, tintColor);
      sheet.setElevationTint?.(tintColor, true);
      sheet.propSupportBoostY = this.tableProps.computeSheetLowPropSupportY(sheet, finalX, finalZ);
    }

    sheet.landingPass = 3;
    sheet.setRenderPass(3);
    sheet.liftHeight = 0.24;
    sheet.targetLiftHeight = 0;
    sheet.onLandedFromAir = (landed) => {
      this.dragController?._applyDragWakeOrLandingRipple(landed, landed.currentPos.x, landed.currentPos.y, 0.24, 4);
    };

    this.sheets.push(sheet);
    this.sheetGroup.add(sheet.shadowMesh);
    if (sheet.rippleMesh) this.sheetGroup.add(sheet.rippleMesh);
    this.sheetGroup.add(sheet.mesh);
    if (sheet.starlightMesh) this.sheetGroup.add(sheet.starlightMesh);

    computeLocalRestHeights(this.sheets);
    sheet.syncTransforms(true);
    this.dragController?.refreshInteractiveTargets();
    this.store?.addBlankSheetsBatch?.([{ id, skinId: chosen.skinId, x: finalX, z: finalZ, rotY }]);
    return sheet;
  }

  removeBlankSheetsList(targetSheets = []) {
    if (!Array.isArray(targetSheets) || targetSheets.length === 0) return 0;
    const candidateSet = new Set(targetSheets);
    const removeSet = new Set();
    for (let i = 0; i < this.sheets.length; i++) {
      const s = this.sheets[i];
      if (!candidateSet.has(s)) continue;
      if (s.isSpecialEntry || s.isDragging || s.hasContent || this.store?.hasSheetContent?.(s.sheetKey)) {
        continue;
      }
      removeSet.add(s);
    }
    if (removeSet.size === 0) return 0;

    const removedIds = [];
    let writeIdx = 0;
    for (let i = 0; i < this.sheets.length; i++) {
      const s = this.sheets[i];
      if (!removeSet.has(s)) {
        this.sheets[writeIdx++] = s;
        continue;
      }
      removedIds.push(s.sheetKey || String(s.id));
      if (this.sheetGroup) {
        this.sheetGroup.remove(s.shadowMesh);
        this.sheetGroup.remove(s.mesh);
        if (s.rippleMesh) this.sheetGroup.remove(s.rippleMesh);
        if (s.starlightMesh) this.sheetGroup.remove(s.starlightMesh);
      }
      s.dispose();
    }
    this.sheets.length = writeIdx;

    const ordered = [...this.sheets].sort((a, b) => a.stackIndex - b.stackIndex);
    for (let i = 0; i < ordered.length; i++) {
      ordered[i].setStackIndex(i);
    }
    computeLocalRestHeights(this.sheets);
    this.dragController?.refreshInteractiveTargets();
    this.store?.batchDeleteSheets?.(removedIds, { skipStageRemove: true });
    return removedIds.length;
  }

  addBlankFloorBookAt(worldX, worldZ) {
    if (!this.tableProps) return null;
    const rawX = Number(worldX);
    const rawZ = Number(worldZ);
    if (!Number.isFinite(rawX) || !Number.isFinite(rawZ)) return null;

    const paletteKeys = Object.keys(BOOK_COVER_PALETTES);
    let paletteKey = paletteKeys[Math.floor(Math.random() * paletteKeys.length)] || 'emerald';
    let variantId = BOOK_VARIANT_IDS[Math.floor(Math.random() * BOOK_VARIANT_IDS.length)] || 'classic_ribbed';
    if (`${paletteKey}:${variantId}` === this._lastRandomBookCombo && (paletteKeys.length > 1 || BOOK_VARIANT_IDS.length > 1)) {
      paletteKey = paletteKeys[Math.floor(Math.random() * paletteKeys.length)] || paletteKey;
      variantId = BOOK_VARIANT_IDS[Math.floor(Math.random() * BOOK_VARIANT_IDS.length)] || variantId;
    }
    this._lastRandomBookCombo = `${paletteKey}:${variantId}`;

    const pal = BOOK_COVER_PALETTES[paletteKey];
    const vProf = getBookVariantProfile(variantId);
    const scaleWH = 0.95 + Math.random() * 0.1;
    const scaleT = 0.92 + Math.random() * 0.16;
    const rot = Number(((Math.random() - 0.5) * Math.PI * 1.85).toFixed(4));
    const id = `book-blank-${Date.now().toString(36)}-${++this._blankSpawnSeq}-${Math.floor(Math.random() * 1e4).toString(36)}`;

    const spec = {
      id,
      paletteKey,
      variantId,
      width: Number((0.82 * vProf.scaleW * scaleWH).toFixed(2)),
      height: Number((1.06 * vProf.scaleH * scaleWH).toFixed(2)),
      thickness: Number((0.21 * vProf.scaleT * scaleT).toFixed(2)),
      spreadSeed: Math.floor(Math.random() * 6),
      ribbonColor: pal?.ribbon || '#7d282b',
      initiallyOpen: false,
      x: rawX,
      z: rawZ,
      rot,
    };

    const book = this.tableProps.spawnBlankBookAtWorld(spec);
    if (!book) return null;

    this.syncContentHighlights();
    this.dragController?.refreshInteractiveTargets();
    this.store?.addBlankBooksBatch?.([
      {
        ...spec,
        x: book.homePos.x,
        z: book.homePos.y,
        rot: book.homeRotationY,
        stackedOnId: book.stackedOn ? book.stackedOn.id : undefined,
      },
    ]);
    return book;
  }

  removeBlankFloorBooksList(targetBooks = []) {
    if (!this.tableProps || !Array.isArray(targetBooks) || targetBooks.length === 0) return 0;
    const liveBooks = this.tableProps.books || [];
    const liveSet = new Set(liveBooks);
    const seen = new Set();
    const toRemove = [];
    for (let i = 0; i < targetBooks.length; i++) {
      const b = targetBooks[i];
      if (!b || seen.has(b) || !liveSet.has(b)) continue;
      if (b.isDragging || b.isCommittingToShelf || b.hasContent || this.store?.hasBookContent?.(b.id)) {
        continue;
      }
      seen.add(b);
      toRemove.push(b);
    }
    if (toRemove.length === 0) return 0;

    // 从堆叠最顶层向下移除，避免拆底时把同样待删除的上层空白书弹出
    toRemove.sort((a, b) => (b.getStackDepth?.() || 0) - (a.getStackDepth?.() || 0));

    const removedPersistentIds = [];
    let touchedShelves = false;
    let removedCount = 0;

    for (let i = 0; i < toRemove.length; i++) {
      const book = toRemove[i];
      const wasExtracted = Boolean(book.isExtractedFromShelf);
      const srcSb = book.sourceShelfBook || null;
      if (!this.tableProps.removeBookDynamic(book.id, { keepFloorSpec: false })) continue;
      removedCount++;
      if (wasExtracted && srcSb) {
        srcSb.initialSnapshot = null;
        srcSb.isDynamicPool = true;
        srcSb.isInitialBook = false;
        srcSb.markExtracted(null, true);
        if (srcSb.shelf) {
          srcSb.shelf._hasCustomManifest = true;
          touchedShelves = true;
        }
      } else {
        removedPersistentIds.push(book.id);
        this._deletedBookSet.add(book.id);
      }
    }

    if (removedPersistentIds.length > 0) {
      this.store?.batchDeleteBooks?.(removedPersistentIds, { skipStageRemove: true });
      const mergedDeleted = this._getDeletedBookSet();
      for (let i = 0; i < this.bookshelves.length; i++) {
        this.bookshelves[i].deletedBookSet = mergedDeleted;
      }
    }
    if (touchedShelves) {
      this._persistBookshelfSpecs({
        customEnabled: Boolean(this.scenePrefs.bookshelfCustomEnabled) || true,
        presetId: this.scenePrefs.bookshelfLayoutPreset || null,
        reconcile: false,
      });
    }
    if (removedCount > 0) {
      this._reconcileBookUniquenessAndEvacuatedPrefs({ persist: true });
      computeLocalRestHeights(this.sheets);
      this.dragController?.refreshInteractiveTargets();
    }
    return removedCount;
  }

  isManualEditMode() {
    return Boolean(this._manualEditMode);
  }

  setManualEditMode(enabled, { resetViewOnFocus = true } = {}) {
    const next = Boolean(enabled);
    this._manualEditMode = next;
    if (!next) {
      if (this._carrierToolMode) {
        this.setCarrierToolMode(null);
      }
      if (this._studioActive) {
        this.exitFloraStudio();
      }
      if (this._shelfStudioActive) {
        this.exitBookshelfStudio();
      }
      if (resetViewOnFocus) {
        this.resetCameraToDefaultView(false);
      }
    }
    return this._manualEditMode;
  }

  resetCameraToDefaultView(immediate = false) {
    const view = this.sceneManager?.resetToDefaultView?.(immediate);
    if (view) {
      this.applyScenePrefs(
        { cameraFocalMm: view.focalMm },
        { persist: true, reconcile: false, immediateCamera: Boolean(immediate) },
      );
    }
    return view || null;
  }

  saveCurrentViewAsDefault() {
    const spec = this.sceneManager?.captureCurrentViewAsSpec?.();
    if (!spec) return null;
    this.sceneManager.setSavedDefaultView(spec);
    this.applyScenePrefs(
      { savedDefaultView: spec, cameraFocalMm: spec.focalMm },
      { persist: true, reconcile: false, immediateCamera: false },
    );
    return spec;
  }

  resetFactoryDefaultView() {
    const view = this.sceneManager?.resetToFactoryDefaultView?.(false);
    this.applyScenePrefs(
      { savedDefaultView: null, cameraFocalMm: view?.focalMm ?? this.sceneManager?.defaultFocalMm ?? 50 },
      { persist: true, reconcile: false, immediateCamera: false },
    );
    return view || null;
  }

  locateSheet(sheetId) {
    const sheet = this.sheets.find((s) => s.sheetKey === sheetId || String(s.id) === String(sheetId));
    if (!sheet) return null;
    this.dragController?.bringToTop(sheet);
    sheet.setRenderPass(3);
    sheet.triggerPortalPulse();
    this.sceneManager.nudgeFocusAt(sheet.currentPos.x, sheet.currentPos.y);
    return sheet;
  }

  locateBook(bookId) {
    const book = this.tableProps?.books?.find((b) => b.id === bookId);
    if (book) {
      book.setHovered(true);
      book.triggerContentPulse?.();
      window.setTimeout(() => book.setHovered(false), 1200);
      this.sceneManager.nudgeFocusAt(book.currentPos.x, book.currentPos.y);
      return book;
    }
    for (let i = 0; i < this.bookshelves.length; i++) {
      const sb = this.bookshelves[i].shelfBooks.find((b) => b.id === bookId && !b.isExtracted && !b.isDeleted);
      if (sb) {
        sb.setHovered(true);
        sb.triggerContentPulse?.();
        window.setTimeout(() => sb.setHovered(false), 1200);
        this.sceneManager.nudgeFocusAt(sb.currentPos.x, sb.currentPos.y);
        return sb;
      }
    }
    return null;
  }

  setCharacterPreset(charId) {
    const charPreset = getCharacterPresetById(charId);
    this.currentCharacter = charPreset;

    const ocAssets = this.textures.characterAssets[charPreset.id];
    if (ocAssets) {
      this.ocCenterpiece?.applyCharacterPreset(charPreset, ocAssets);
      this.ocCenterpiece?.triggerGentleTouch();
      this.animalLayer?.syncFeatherGroundHeights?.();
    }

    if (this._syncLadderWithBookshelves({ persist: true })) {
      this.tableProps?.reconcileObstaclesAfterShow?.();
      this._syncShelfStudioGizmos();
      this._emitShelfStudioState();
    }

    return charPreset;
  }

  cycleCharacter() {
    const idx = CHARACTER_PRESETS.findIndex((c) => c.id === this.currentCharacter.id);
    const next = CHARACTER_PRESETS[(idx + 1) % CHARACTER_PRESETS.length];
    return this.setCharacterPreset(next.id);
  }

  setTimePreset(timeId) {
    const timePreset = getTimePresetById(timeId);
    this.currentTime = timePreset;

    this.sceneManager.applyLightingScheme(timePreset, false);
    for (let i = 0; i < this.bookshelves.length; i++) {
      this.bookshelves[i].applyTimePreset(timePreset, false);
    }
    for (let i = 0; i < this.libraryTables.length; i++) {
      this.libraryTables[i].applyTimePreset(timePreset, false);
    }
    this.tableProps?.applyTimePreset(timePreset, false);
    this.tableProps?.updateSunDirection(timePreset.lighting.sunPos, false);
    this.ocCenterpiece?.setLightingTint(timePreset.ocTint, false);
    this.ocCenterpiece?.updateSunDirection(timePreset.lighting.sunPos, false);
    this.fantasyFlora?.applyTimePreset(timePreset, false);
    this.animalLayer?.applyTimePreset(timePreset);
    this._syncSceneWaterCaustics(this.scenePrefs, timePreset);

    // 同步刷新全部散页的海拔冷暖色调
    const tint = new THREE.Color();
    const portalLight = new THREE.Color('#fff5e4');
    for (let i = 0; i < this.sheets.length; i++) {
      const s = this.sheets[i];
      this.moundField.sampleElevationColor(s.currentPos.x, s.currentPos.y, timePreset.elevationStops, tint);
      if (s.isSpecialEntry) tint.lerp(portalLight, 0.35);
      s.setElevationTint(tint, false);
    }

    return timePreset;
  }

  cycleTime() {
    const idx = TIME_LIGHTING_PRESETS.findIndex((t) => t.id === this.currentTime.id);
    const next = TIME_LIGHTING_PRESETS[(idx + 1) % TIME_LIGHTING_PRESETS.length];
    return this.setTimePreset(next.id);
  }

  syncTyndallToCurrentSun() {
    const angles = computeTyndallAnglesFromSunPos(this.currentTime?.lighting?.sunPos);
    return this.applyScenePrefs(
      { tyndallEnabled: true, ...angles },
      { persist: true, reconcile: false },
    );
  }

  togglePixelFx() {
    const nextEnabled = !Boolean(this.scenePrefs?.pixelEnabled);
    return this.applyScenePrefs(
      { pixelEnabled: nextEnabled },
      { persist: true, reconcile: false },
    );
  }

  _clearPulseTimers() {
    if (!Array.isArray(this._pulseTimers)) return;
    for (let i = 0; i < this._pulseTimers.length; i++) {
      clearTimeout(this._pulseTimers[i]);
    }
    this._pulseTimers.length = 0;
  }

  pulseAllPortals() {
    this._clearPulseTimers();
    const hasStore = Boolean(this.store);
    const contentSheets = this.sheets.filter((sheet) => {
      if (!sheet?.mesh?.visible) return false;
      return hasStore ? Boolean(this.store.hasSheetContent?.(sheet.sheetKey)) : Boolean(sheet.isSpecialEntry);
    });
    const contentBooks = (this.tableProps?.books || []).filter(
      (book) => !book.userHidden && book.group?.visible && Boolean(this.store?.hasBookContent?.(book.id)),
    );
    const contentShelfBooks = [];
    for (let i = 0; i < this.bookshelves.length; i++) {
      const shelf = this.bookshelves[i];
      if (!shelf || shelf.userHidden || !shelf.group?.visible) continue;
      for (let j = 0; j < shelf.shelfBooks.length; j++) {
        const sb = shelf.shelfBooks[j];
        if (!sb.isExtracted && !sb.isDeleted && !sb.isCommitting && Boolean(this.store?.hasBookContent?.(sb.id))) {
          contentShelfBooks.push(sb);
        }
      }
    }

    const targets = [
      ...contentSheets.map((item) => () => item.triggerPortalPulse?.()),
      ...contentBooks.map((item) => () => item.triggerContentPulse?.()),
      ...contentShelfBooks.map((item) => () => item.triggerContentPulse?.()),
    ];
    const stepMs = Math.min(55, Math.floor(420 / Math.max(1, targets.length)));
    targets.forEach((trigger, idx) => {
      if (idx === 0) {
        trigger();
      } else {
        const timerId = setTimeout(trigger, idx * stepMs);
        this._pulseTimers.push(timerId);
      }
    });

    return {
      sheets: contentSheets.length,
      books: contentBooks.length,
      shelfBooks: contentShelfBooks.length,
      total: targets.length,
    };
  }

  _syncSceneWaterCaustics(prefs = this.scenePrefs, timePreset = this.currentTime) {
    if (!this.sceneManager || this._disposed) return;
    const safeFauna = sanitizeFaunaPrefs(prefs || DEFAULT_FAUNA_PREFS);
    const mood = getSceneWaterCausticsMood(timePreset);
    this.sceneManager.setWaterCausticsConfig?.({
      enabled: safeFauna.showCaustics !== false,
      intensity: safeFauna.causticsIntensity,
      colorA: mood.colorA,
      colorB: mood.colorB,
      opacity: mood.opacity,
      sunPos: timePreset?.lighting?.sunPos,
    });
  }

  _applyFloraPreferences(prefs) {
    if (!this.fantasyFlora || this._disposed) return;
    this.fantasyFlora.setPreferences(this.animalLayer ? { ...prefs, showButterflies: false } : prefs);
  }

  resetSheets() {
    this.dragController?.resetAllSheets();
    this.tableProps?.resetAllProps((id) => Boolean(this.store?.hasBookContent?.(id)));
    this._reconcileBookUniquenessAndEvacuatedPrefs({ persist: true });
    this.syncContentHighlights();
    this.dragController?.refreshInteractiveTargets();
    computeLocalRestHeights(this.sheets);
    for (let i = 0; i < this.sheets.length; i++) {
      this.sheets[i].velocity?.set?.(0, 0);
    }
    this._airflowTrackMap = new WeakMap();
    this._airflowSuppressUntil = (typeof performance !== 'undefined' ? performance.now() : Date.now()) + 960;
    this.animalLayer?.resetFeathers();
  }

  _sampleFeatherRestY(x, z) {
    let surfaceY = (this.moundField?.sampleBaseHeight?.(x, z) || 0) + SCENE_CONFIG.sheets.baseY;
    for (let i = 0; i < this.sheets.length; i++) {
      const s = this.sheets[i];
      if (!s || s.isDragging || s.passLayer === 4 || !s.mesh?.visible) continue;
      const halfSpan = Math.max(s.width, s.height) * 0.56;
      if (Math.abs(s.currentPos.x - x) <= halfSpan && Math.abs(s.currentPos.y - z) <= halfSpan) {
        const sheetY = s.mesh.position.y;
        if (sheetY > surfaceY && sheetY < 0.42) {
          surfaceY = sheetY;
        }
      }
    }
    const ocSurfaceY = this.ocCenterpiece?.sampleSurfaceYAtWorld?.(x, z);
    if (Number.isFinite(ocSurfaceY) && ocSurfaceY > surfaceY) {
      surfaceY = ocSurfaceY;
    }
    return surfaceY;
  }

  _collectFeatherAirflowSources(delta) {
    this._airflowFrame += 1;
    const frame = this._airflowFrame;
    const sources = this._airflowSources;
    sources.length = 0;

    const nowMs = typeof performance !== 'undefined' ? performance.now() : Date.now();
    if (nowMs < this._airflowSuppressUntil) return sources;

    const dt = Math.min(Math.max(0, Number(delta) || 0), 0.05);
    if (dt < 0.0005) return sources;

    const invDt = 1 / dt;
    const maxSpeed = 14.0;
    const trackMap = this._airflowTrackMap;

    // 1. 采集正在拖拽、抽离、腾空或滑行落地的书页气流源（首帧仅建档不注入速度，杜绝残余/瞬移尖峰）
    for (let i = 0; i < this.sheets.length; i++) {
      const s = this.sheets[i];
      if (!s || !s.mesh?.visible) continue;
      const active =
        s.isDragging ||
        s.isExtracting ||
        s.passLayer === 4 ||
        s.liftHeight > 0.015 ||
        s.velocity.lengthSq() > 0.025;
      if (!active) continue;

      const x = s.mesh.position.x;
      const y = s.mesh.position.y;
      const z = s.mesh.position.z;
      const prev = trackMap.get(s);
      let vx = 0;
      let vy = 0;
      let vz = 0;
      if (prev && prev.frame === frame - 1) {
        vx = THREE.MathUtils.clamp((x - prev.x) * invDt, -maxSpeed, maxSpeed);
        vy = THREE.MathUtils.clamp((y - prev.y) * invDt, -maxSpeed, maxSpeed);
        vz = THREE.MathUtils.clamp((z - prev.z) * invDt, -maxSpeed, maxSpeed);
      }
      if (prev) {
        prev.x = x;
        prev.y = y;
        prev.z = z;
        prev.frame = frame;
      } else {
        trackMap.set(s, { x, y, z, frame });
      }

      if (vx * vx + vy * vy + vz * vz > 0.03) {
        sources.push({
          kind: 'sheet',
          x,
          y,
          z,
          vx,
          vy,
          vz,
          radius: Math.hypot(s.width, s.height) * 0.55,
          strength: 1.0,
        });
      }
    }

    // 2. 采集正在拖拽、堆叠携带或下落归位的 3D 书本气流源（体积更大、激发尾流更强）
    const books = this.tableProps?.books || [];
    for (let i = 0; i < books.length; i++) {
      const b = books[i];
      if (!b || b.userHidden || !b.group?.visible) continue;
      const moveDistSq =
        (b.targetPos.x - b.currentPos.x) ** 2 + (b.targetPos.y - b.currentPos.y) ** 2;
      const active =
        b.isDragging ||
        b.isCarriedInStack ||
        b.isCommittingToShelf ||
        b.liftHeight > 0.015 ||
        moveDistSq > 0.0001;
      if (!active) continue;

      const x = b.group.position.x;
      const y = b.group.position.y + (b.thickness || 0.24) * 0.5;
      const z = b.group.position.z;
      const prev = trackMap.get(b);
      let vx = 0;
      let vy = 0;
      let vz = 0;
      if (prev && prev.frame === frame - 1) {
        vx = THREE.MathUtils.clamp((x - prev.x) * invDt, -maxSpeed, maxSpeed);
        vy = THREE.MathUtils.clamp((y - prev.y) * invDt, -maxSpeed, maxSpeed);
        vz = THREE.MathUtils.clamp((z - prev.z) * invDt, -maxSpeed, maxSpeed);
      }
      if (prev) {
        prev.x = x;
        prev.y = y;
        prev.z = z;
        prev.frame = frame;
      } else {
        trackMap.set(b, { x, y, z, frame });
      }

      if (vx * vx + vy * vy + vz * vz > 0.03) {
        const effW = b.width * (b.isOpen ? 1.55 : 0.92);
        sources.push({
          kind: 'book',
          x,
          y,
          z,
          vx,
          vy,
          vz,
          radius: Math.max(effW, b.height) * 0.68,
          strength: 1.65,
        });
      }
    }

    return sources;
  }

  update(elapsed, delta) {
    if (this._disposed) return;
    this._syncInfiniteFloorToCamera();
    for (let i = 0; i < this.sheets.length; i++) {
      this.sheets[i].update(elapsed, delta);
    }
    for (let i = 0; i < this.bookshelves.length; i++) {
      this.bookshelves[i].update(delta, elapsed);
    }
    for (let i = 0; i < this.libraryTables.length; i++) {
      this.libraryTables[i].update(delta);
    }
    this.libraryLadder?.update(delta);
    this.tableProps?.update(elapsed, delta);
    this.ocCenterpiece?.update(elapsed);
    this.fantasyFlora?.update(elapsed, delta);
    this._settleFloraEvictedSheets();
    if (this.animalLayer?.isVisible?.()) {
      const airflowSources = this.animalLayer.hasVisibleFeathers()
        ? this._collectFeatherAirflowSources(delta)
        : ((this._airflowFrame += 1), (this._airflowSources.length = 0), this._airflowSources);
      this.animalLayer.setPixelRatio(this.sceneManager.renderer?.getPixelRatio?.() || 1);
      this.animalLayer.update(elapsed, delta, airflowSources);
      const ocTouching = Boolean(
        this.animalLayer.hasVisibleFeathers() &&
          this.ocCenterpiece &&
          !this.ocCenterpiece.userHidden &&
          this.ocCenterpiece.touchPulse > 0.0005,
      );
      if (ocTouching || this._wasOcTouching) {
        this.animalLayer.syncFeatherGroundHeights?.();
      }
      this._wasOcTouching = ocTouching;
    } else {
      this._wasOcTouching = false;
      this._airflowFrame += 1;
      if (this._airflowSources.length > 0) {
        this._airflowSources.length = 0;
      }
    }
  }

  dispose() {
    if (this._disposed) return;
    this._disposed = true;
    if (this._shelfInvalidTimer) {
      clearTimeout(this._shelfInvalidTimer);
      this._shelfInvalidTimer = null;
    }
    if (this._ladderInvalidTimer) {
      clearTimeout(this._ladderInvalidTimer);
      this._ladderInvalidTimer = null;
    }
    if (this._tableInvalidTimer) {
      clearTimeout(this._tableInvalidTimer);
      this._tableInvalidTimer = null;
    }
    this._clearPulseTimers();
    this._unsubscribeStore?.();
    this._unsubscribeStore = null;
    this.dragController?.dispose();
    this.sheets.forEach((s) => s.dispose());
    this.bookshelves.forEach((shelf) => shelf.dispose());
    this.libraryTables.forEach((table) => table.dispose());
    this.libraryLadder?.dispose();
    this.tableProps?.dispose();
    this.ocCenterpiece?.dispose();
    this.fantasyFlora?.dispose();
    this.animalLayer?.dispose();
    this.animalLayer = null;
  }
}
