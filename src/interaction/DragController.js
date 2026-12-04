import * as THREE from 'three';
import gsap from 'gsap';
import { SCENE_CONFIG } from '../config/theme.js';
import { CUSTOM_PLANTER_LIMITS } from '../entities/floraCustomContract.js';
import {
  BOOKSHELF_LIMITS,
  LADDER_LIMITS,
  LIBRARY_TABLE_LIMITS,
  computeLadderPoseOnShelf,
  normalizeBookshelfAngle,
} from '../entities/bookshelfCustomContract.js';
import {
  computeLocalRestHeights,
  computeSheetCornerFreedom,
  getCoveringSheets,
  getSheetOverlapInfo,
  worldToSheetNormalizedLocal,
} from './paperPhysics.js';

const WORLD_INTERACT_BOUND = 10000;

export class DragController {
  constructor({
    domElement,
    camera,
    sheets,
    sceneManager,
    tableProps,
    ocCenterpiece,
    bookshelves = null,
    bookshelf = null,
    libraryLadder = null,
    libraryTables = [],
    fantasyFlora = null,
    onSheetClick,
    onBookClick = null,
    hasBookContent = null,
    onEntryHoverChange,
    onInteract,
    onFocalLengthChange = null,
    onBrushStrokeCommit = null,
    onShelfSelect = null,
    onShelfPoseValidate = null,
    onShelfPoseCommit = null,
    onShelfWheelRotate = null,
    onLadderSelect = null,
    onLadderPoseResolveAndValidate = null,
    onLadderPoseCommit = null,
    onTableSelect = null,
    onTablePoseValidate = null,
    onTablePoseCommit = null,
    isBlankSheet = null,
    isBlankFloorBook = null,
    onCarrierAddSheetAt = null,
    onCarrierRemoveSheets = null,
    onCarrierAddBookAt = null,
    onCarrierRemoveBooks = null,
    onCarrierStrokeFinish = null,
  }) {
    this.domElement = domElement;
    this.camera = camera;
    this.sheets = sheets;
    this.sceneManager = sceneManager;
    this.tableProps = tableProps;
    this.ocCenterpiece = ocCenterpiece;
    this.bookshelves = Array.isArray(bookshelves) ? bookshelves : bookshelf ? [bookshelf] : [];
    this.bookshelf = this.bookshelves[0] || null;
    this.libraryLadder = libraryLadder;
    this.libraryTables = Array.isArray(libraryTables) ? libraryTables : [];
    this.fantasyFlora = fantasyFlora;
    this.onSheetClick = onSheetClick;
    this.onBookClick = onBookClick;
    this.hasBookContent = hasBookContent;
    this.onEntryHoverChange = onEntryHoverChange;
    this.onInteract = onInteract;
    this.onFocalLengthChange = onFocalLengthChange;
    this.onBrushStrokeCommit = onBrushStrokeCommit;
    this.onShelfSelect = onShelfSelect;
    this.onShelfPoseValidate = onShelfPoseValidate;
    this.onShelfPoseCommit = onShelfPoseCommit;
    this.onShelfWheelRotate = onShelfWheelRotate;
    this.onLadderSelect = onLadderSelect;
    this.onLadderPoseResolveAndValidate = onLadderPoseResolveAndValidate;
    this.onLadderPoseCommit = onLadderPoseCommit;
    this.onTableSelect = onTableSelect;
    this.onTablePoseValidate = onTablePoseValidate;
    this.onTablePoseCommit = onTablePoseCommit;
    this.isBlankSheet = isBlankSheet;
    this.isBlankFloorBook = isBlankFloorBook;
    this.onCarrierAddSheetAt = onCarrierAddSheetAt;
    this.onCarrierRemoveSheets = onCarrierRemoveSheets;
    this.onCarrierAddBookAt = onCarrierAddBookAt;
    this.onCarrierRemoveBooks = onCarrierRemoveBooks;
    this.onCarrierStrokeFinish = onCarrierStrokeFinish;

    this.raycaster = new THREE.Raycaster();
    this.pointerNdc = new THREE.Vector2();
    this.dragPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
    this.planeIntersect = new THREE.Vector3();

    this.hoveredTarget = null;
    this.hoveredSheet = null;
    this.hoveredProp = null;
    this.hoveredShelfBook = null;

    this.activeTarget = null;
    this.activeSheet = null;
    this.activeProp = null;
    this.activePointerId = null;
    this.activeShelfDropSlot = null;
    this.activeShelfDropTarget = null;
    this.userLockedShelfPosture = null;
    this.shelfWheelAccum = 0;
    this.extractionClosure = null;

    this.isOrbitDragging = false;
    this.orbitPointerId = null;
    this.lastOrbitClient = new THREE.Vector2();
    this._suppressContextMenu = false;

    this.isPanDragging = false;
    this.panPointerId = null;
    this.panButtonMask = 4;
    this.lastPanClient = new THREE.Vector2();
    this._spacePressed = false;

    this.floraStudioMode = null; // null | 'brush'
    this.floraBrushStyle = 'mixed';
    this._studioDrag = null;

    this.shelfStudioMode = false;
    this._shelfDrag = null;
    this._shelfHoverKind = null; // null | 'body' | 'rotate'

    this.carrierToolMode = null; // null | 'sheet-add' | 'sheet-clear' | 'book-add' | 'book-clear'
    this._carrierDrag = null;
    this._carrierHoverHit = false;

    this.grabLocalOffset = new THREE.Vector2(0, 0);
    this.propGrabOffset = new THREE.Vector2(0, 0);
    this.propGrabPlaneY = 0.02;
    this.propGrabBaseY = 0;
    this.lastDragWorld = new THREE.Vector2(0, 0);
    this.lastHoverWorld = new THREE.Vector2(0, 0);
    this.hasHoverWorld = false;
    this.downScreenPos = new THREE.Vector2();
    this.downWorldPos = new THREE.Vector2();
    this.downTime = 0;
    this.hasMovedBeyondClick = false;
    this.enabled = true;
    this.focusMode = true;

    this._sheetMeshes = sheets.map((s) => s.mesh);
    this._propMeshes = tableProps ? tableProps.getInteractiveMeshes() : [];
    this._ocMesh = ocCenterpiece?.mesh || null;
    this._shelfMeshes = [];
    this._tableMeshes = [];
    this._collectShelfMeshes();
    this._collectTableMeshes();

    if (this.tableProps) {
      this.tableProps.setPropSettledCallback((settledProp) => {
        this.tableProps.demoteLayer3SheetsUnderProp(settledProp, this.sheets);
        computeLocalRestHeights(this.sheets);
      });
    }

    computeLocalRestHeights(this.sheets);
    for (let i = 0; i < this.sheets.length; i++) {
      const s = this.sheets[i];
      s.onLandedFromAir = (landedSheet) => {
        this._applyDragWakeOrLandingRipple(landedSheet, landedSheet.currentPos.x, landedSheet.currentPos.y, 0.32, 4);
      };
      s.syncTransforms(true);
    }

    this._onPointerMove = this._handlePointerMove.bind(this);
    this._onPointerDown = this._handlePointerDown.bind(this);
    this._onPointerUp = this._handlePointerUp.bind(this);
    this._onPointerLeave = this._handlePointerLeave.bind(this);
    this._onWheel = this._handleWheel.bind(this);
    this._onContextMenu = this._handleContextMenu.bind(this);
    this._onMouseDown = this._handleMouseDown.bind(this);
    this._onAuxClick = this._handleAuxClick.bind(this);
    this._onWindowBlur = this._handleWindowBlur.bind(this);
    this._onKeyDown = this._handleKeyDown.bind(this);
    this._onKeyUp = this._handleKeyUp.bind(this);

    window.addEventListener('pointermove', this._onPointerMove);
    window.addEventListener('pointerdown', this._onPointerDown);
    window.addEventListener('pointerup', this._onPointerUp);
    window.addEventListener('pointercancel', this._onPointerUp);
    window.addEventListener('mousedown', this._onMouseDown);
    window.addEventListener('auxclick', this._onAuxClick);
    window.addEventListener('blur', this._onWindowBlur);
    window.addEventListener('keydown', this._onKeyDown);
    window.addEventListener('keyup', this._onKeyUp);
    domElement.addEventListener('pointerleave', this._onPointerLeave);
    window.addEventListener('wheel', this._onWheel, { passive: false });
    window.addEventListener('contextmenu', this._onContextMenu);
  }

  cancelActiveStudioDrag() {
    this._finalizeOrCancelStudioDrag(false);
    this._finalizeOrCancelShelfDrag(false);
    this._finalizeOrCancelCarrierDrag(false);
  }

  cancelActiveShelfDrag() {
    this._finalizeOrCancelShelfDrag(false);
  }

  setBookshelves(bookshelves) {
    this._finalizeOrCancelShelfDrag(false);
    this.bookshelves = Array.isArray(bookshelves) ? bookshelves : bookshelves ? [bookshelves] : [];
    this.bookshelf = this.bookshelves[0] || null;
    if (this.hoveredShelfBook && !this.bookshelves.includes(this.hoveredShelfBook.shelf)) {
      this.hoveredShelfBook = null;
      if (this.hoveredTarget?.type === 'shelfBook') this.hoveredTarget = null;
    }
    this._collectShelfMeshes();
  }

  setLibraryLadder(libraryLadder) {
    this._finalizeOrCancelShelfDrag(false);
    this.libraryLadder = libraryLadder || null;
  }

  setLibraryTables(libraryTables) {
    this._finalizeOrCancelShelfDrag(false);
    this.libraryTables = Array.isArray(libraryTables) ? libraryTables : [];
    this._collectTableMeshes();
  }

  _abortActiveEntityInteraction() {
    if (this.activePointerId !== null && this.activePointerId !== undefined) {
      try {
        if (this.domElement.hasPointerCapture(this.activePointerId)) {
          this.domElement.releasePointerCapture(this.activePointerId);
        }
      } catch {
        // ignore
      }
    }

    this.tableProps?.clearAllBookshelfPreviews?.();

    const activeProp = this.activeProp;
    const activeSheet = this.activeSheet;
    const activeTarget = this.activeTarget;

    this.activeTarget = null;
    this.activeSheet = null;
    this.activeProp = null;
    this.activePointerId = null;
    this.activeShelfDropSlot = null;
    this.activeShelfDropTarget = null;
    this.userLockedShelfPosture = null;
    this.shelfWheelAccum = 0;
    this.extractionClosure = null;

    if (activeProp) {
      activeProp.clearShelfDockTarget?.();
      if (activeProp.isDragging) {
        if (this.tableProps?.finishPropOrBookDrag) {
          this.tableProps.finishPropOrBookDrag(activeProp);
        } else if (typeof activeProp.glideAndDrop === 'function') {
          activeProp.glideAndDrop(activeProp.targetPos.x, activeProp.targetPos.y, 0);
        } else {
          activeProp.isDragging = false;
        }
      }
    }

    if (activeSheet) {
      activeSheet.endDrag?.();
      if (activeSheet.passLayer === 4) {
        activeSheet.setRenderPass?.(activeSheet.landingPass || 3);
      }
      computeLocalRestHeights(this.sheets);
    }

    if (activeTarget?.type === 'shelfBook') {
      activeTarget.item?.setHovered?.(false);
    }

    this._clearHoverStates();
  }

  setFloraStudioMode(mode, brushStyle = this.floraBrushStyle) {
    this._finalizeOrCancelStudioDrag(true);
    this._finalizeOrCancelShelfDrag(false);
    this._finalizeOrCancelCarrierDrag(false);
    this.floraStudioMode = mode === 'brush' ? 'brush' : null;
    if (this.floraStudioMode) {
      this.shelfStudioMode = false;
      this._shelfHoverKind = null;
      this.carrierToolMode = null;
      this._carrierHoverHit = false;
    }
    if (brushStyle) this.floraBrushStyle = brushStyle;
    if (this.floraStudioMode) {
      this._abortActiveEntityInteraction();
    }
    this._updateCursorState();
  }

  setShelfStudioMode(active) {
    const next = Boolean(active);
    this._finalizeOrCancelStudioDrag(false);
    this._finalizeOrCancelShelfDrag(false);
    this._finalizeOrCancelCarrierDrag(false);
    this.shelfStudioMode = next;
    this._shelfHoverKind = null;
    if (next) {
      this.floraStudioMode = null;
      this.carrierToolMode = null;
      this._carrierHoverHit = false;
      this._abortActiveEntityInteraction();
    }
    this._updateCursorState();
  }

  setCarrierToolMode(mode) {
    const valid = ['sheet-add', 'sheet-clear', 'book-add', 'book-clear'];
    const next = valid.includes(mode) ? mode : null;
    this._finalizeOrCancelStudioDrag(false);
    this._finalizeOrCancelShelfDrag(false);
    this._finalizeOrCancelCarrierDrag(false);
    this.carrierToolMode = next;
    this._carrierHoverHit = false;
    if (next) {
      this.floraStudioMode = null;
      this.shelfStudioMode = false;
      this._shelfHoverKind = null;
    }
    this._abortActiveEntityInteraction();
    this._updateCursorState();
    return this.carrierToolMode;
  }

  _finalizeOrCancelCarrierDrag(commit = true) {
    const drag = this._carrierDrag;
    if (!drag) return;
    this._carrierDrag = null;
    if (drag.pointerId !== null && drag.pointerId !== undefined) {
      try {
        if (this.domElement.hasPointerCapture(drag.pointerId)) {
          this.domElement.releasePointerCapture(drag.pointerId);
        }
      } catch {
        // ignore
      }
    }
    if (commit) {
      this.onCarrierStrokeFinish?.();
    }
    this._updateCursorState();
  }

  _getCarrierPlacementPoint(preferBookSurface = false) {
    if (preferBookSurface) {
      this.raycaster.setFromCamera(this.pointerNdc, this.camera);
      if (this._propMeshes.length > 0) {
        const propHits = this.raycaster.intersectObjects(this._propMeshes, false);
        for (let i = 0; i < propHits.length; i++) {
          const h = propHits[i];
          if (!this._isObjectVisibleInHierarchy(h.object)) continue;
          const prop = h.object.userData?.interactiveProp;
          if (prop && prop.kind === 'book' && !prop.userHidden && !prop.isCommittingToShelf) {
            return { x: h.point.x, z: h.point.z };
          }
        }
      }
      if (this._tableMeshes.length > 0) {
        const tblHits = this.raycaster.intersectObjects(this._tableMeshes, false);
        for (let i = 0; i < tblHits.length; i++) {
          const h = tblHits[i];
          if (!this._isObjectVisibleInHierarchy(h.object)) continue;
          const tbl = h.object.userData?.libraryTable;
          if (tbl?.isEffectivelyVisible?.()) {
            return { x: h.point.x, z: h.point.z };
          }
        }
      }
    }
    return this._intersectFloorZero();
  }

  _pickTopBlankSheetAtPointer() {
    this.raycaster.setFromCamera(this.pointerNdc, this.camera);
    if (this._sheetMeshes.length > 0) {
      const hits = this.raycaster.intersectObjects(this._sheetMeshes, false);
      let topSheet = null;
      let topRank = -Infinity;
      for (let i = 0; i < hits.length; i++) {
        const h = hits[i];
        if (!this._isObjectVisibleInHierarchy(h.object)) continue;
        const s = h.object.userData?.sheet;
        if (!s || s.isDragging) continue;
        const rank = (s.passLayer === 3 ? 1000000 : 0) + (s.stackIndex || 0);
        if (rank > topRank) {
          topRank = rank;
          topSheet = s;
        }
      }
      if (topSheet) {
        return this.isBlankSheet?.(topSheet) ? topSheet : null;
      }
    }

    const floorPt = this._intersectFloorZero();
    if (!floorPt) return null;
    let bestFallback = null;
    let bestFallbackRank = -Infinity;
    for (let i = 0; i < this.sheets.length; i++) {
      const s = this.sheets[i];
      if (!s || !s.mesh || !this._isObjectVisibleInHierarchy(s.mesh) || s.isDragging) continue;
      const dx = floorPt.x - s.currentPos.x;
      const dz = floorPt.z - s.currentPos.y;
      const rot = s.mesh.rotation.y || 0;
      const cos = Math.cos(rot);
      const sin = Math.sin(rot);
      const lx = dx * cos - dz * sin;
      const lz = dx * sin + dz * cos;
      if (Math.abs(lx) <= s.width * 0.5 + 0.04 && Math.abs(lz) <= s.height * 0.5 + 0.04) {
        const rank = (s.passLayer === 3 ? 1000000 : 0) + (s.stackIndex || 0);
        if (rank > bestFallbackRank) {
          bestFallbackRank = rank;
          bestFallback = s;
        }
      }
    }
    if (!bestFallback) return null;
    return this.isBlankSheet?.(bestFallback) ? bestFallback : null;
  }

  _collectBlankSheetsAlongSegment(x0, z0, x1, z1, radius = 0.36) {
    const dist = Math.hypot(x1 - x0, z1 - z0);
    const steps = Math.max(1, Math.min(28, Math.ceil(dist / 0.18)));
    const collected = new Set();

    for (let stepIdx = 0; stepIdx <= steps; stepIdx++) {
      const t = steps === 0 ? 1 : stepIdx / steps;
      const px = x0 + (x1 - x0) * t;
      const pz = z0 + (z1 - z0) * t;

      for (let i = 0; i < this.sheets.length; i++) {
        const s = this.sheets[i];
        if (!s || collected.has(s) || !s.mesh || !this._isObjectVisibleInHierarchy(s.mesh)) continue;
        if (!this.isBlankSheet?.(s)) continue;
        const dx = px - s.currentPos.x;
        const dz = pz - s.currentPos.y;
        const rot = s.mesh.rotation.y || 0;
        const cos = Math.cos(rot);
        const sin = Math.sin(rot);
        const lx = dx * cos - dz * sin;
        const lz = dx * sin + dz * cos;
        if (Math.abs(lx) <= s.width * 0.5 + radius && Math.abs(lz) <= s.height * 0.5 + radius) {
          collected.add(s);
        }
      }
    }
    return Array.from(collected);
  }

  _pickTopBlankFloorBookAtPointer() {
    this.raycaster.setFromCamera(this.pointerNdc, this.camera);
    if (this._propMeshes.length > 0) {
      const hits = this.raycaster.intersectObjects(this._propMeshes, false);
      for (let i = 0; i < hits.length; i++) {
        const h = hits[i];
        if (!this._isObjectVisibleInHierarchy(h.object)) continue;
        const prop = h.object.userData?.interactiveProp;
        if (!prop || prop.userHidden || prop.isCommittingToShelf) continue;
        if (prop.kind !== 'book') return null;
        return this.isBlankFloorBook?.(prop) ? prop : null;
      }
    }

    const floorPt = this._intersectFloorZero();
    const books = this.tableProps?.books;
    if (!floorPt || !books || books.length === 0) return null;

    const matches = [];
    for (let i = 0; i < books.length; i++) {
      const b = books[i];
      if (!b || b.userHidden || b.isCommittingToShelf) continue;
      if (b.containsWorldPoint?.(floorPt.x, floorPt.z, 0.05)) {
        matches.push(b);
      }
    }
    if (matches.length === 0) return null;
    matches.sort((a, b) => (b.getStackDepth?.() || 0) - (a.getStackDepth?.() || 0));
    const top = matches[0];
    return this.isBlankFloorBook?.(top) ? top : null;
  }

  _collectBlankFloorBooksAlongSegment(x0, z0, x1, z1, radius = 0.28) {
    const collected = new Set();
    const rayBook = this._pickTopBlankFloorBookAtPointer();
    if (rayBook) collected.add(rayBook);

    const books = this.tableProps?.books || [];
    if (books.length === 0) return Array.from(collected);

    const dist = Math.hypot(x1 - x0, z1 - z0);
    const steps = Math.max(1, Math.min(28, Math.ceil(dist / 0.18)));
    for (let stepIdx = 0; stepIdx <= steps; stepIdx++) {
      const t = steps === 0 ? 1 : stepIdx / steps;
      const px = x0 + (x1 - x0) * t;
      const pz = z0 + (z1 - z0) * t;
      for (let i = 0; i < books.length; i++) {
        const b = books[i];
        if (!b || collected.has(b) || b.userHidden || b.isCommittingToShelf) continue;
        if (!this.isBlankFloorBook?.(b)) continue;
        if (b.containsWorldPoint?.(px, pz, radius)) {
          collected.add(b);
        }
      }
    }
    return Array.from(collected);
  }

  _pickStudioShelfHit() {
    if (!this.shelfStudioMode) return null;
    const handleMeshes = [];
    const bodyMeshes = [];
    for (let i = 0; i < this.bookshelves.length; i++) {
      const shelf = this.bookshelves[i];
      const meshes = shelf?.getStudioHitMeshes?.() || [];
      for (let j = 0; j < meshes.length; j++) {
        const m = meshes[j];
        if (m.userData?.studioShelfHit?.type === 'handle') handleMeshes.push(m);
        else bodyMeshes.push(m);
      }
    }
    if (this.libraryLadder) {
      const ladderMeshes = this.libraryLadder.getStudioHitMeshes?.() || [];
      for (let j = 0; j < ladderMeshes.length; j++) {
        const m = ladderMeshes[j];
        if (m.userData?.studioLadderHit?.type === 'handle') handleMeshes.push(m);
        else bodyMeshes.push(m);
      }
    }
    for (let i = 0; i < this.libraryTables.length; i++) {
      const table = this.libraryTables[i];
      const meshes = table?.getStudioHitMeshes?.() || [];
      for (let j = 0; j < meshes.length; j++) {
        const m = meshes[j];
        if (m.userData?.studioTableHit?.type === 'handle') handleMeshes.push(m);
        else bodyMeshes.push(m);
      }
    }
    if (handleMeshes.length === 0 && bodyMeshes.length === 0) return null;

    const toHitResult = (hit) => {
      const ladderInfo = hit.object.userData?.studioLadderHit;
      if (ladderInfo && this.libraryLadder) {
        return { kind: 'ladder', ...ladderInfo, ladder: this.libraryLadder, point: hit.point };
      }
      const tableInfo = hit.object.userData?.studioTableHit;
      if (tableInfo) {
        const table = this.libraryTables.find((t) => t.id === tableInfo.tableId) || null;
        if (table) return { kind: 'table', ...tableInfo, table, point: hit.point };
      }
      const shelfInfo = hit.object.userData?.studioShelfHit;
      if (shelfInfo) {
        const shelf = this.bookshelves.find((s) => s.id === shelfInfo.shelfId) || null;
        if (shelf) return { kind: 'shelf', ...shelfInfo, shelf, point: hit.point };
      }
      return null;
    };

    this.raycaster.setFromCamera(this.pointerNdc, this.camera);
    if (handleMeshes.length > 0) {
      const hHits = this.raycaster.intersectObjects(handleMeshes, false);
      if (hHits.length > 0) {
        const res = toHitResult(hHits[0]);
        if (res) return res;
      }
    }
    if (bodyMeshes.length > 0) {
      const bHits = this.raycaster.intersectObjects(bodyMeshes, false);
      if (bHits.length > 0) {
        const res = toHitResult(bHits[0]);
        if (res) return res;
      }
    }
    return null;
  }

  _finalizeOrCancelShelfDrag(commit = true) {
    const drag = this._shelfDrag;
    if (!drag) return;
    this._shelfDrag = null;
    if (drag.pointerId !== null && drag.pointerId !== undefined) {
      try {
        if (this.domElement.hasPointerCapture(drag.pointerId)) {
          this.domElement.releasePointerCapture(drag.pointerId);
        }
      } catch {
        // ignore
      }
    }

    if (drag.targetKind === 'ladder') {
      if (drag.targetKind === 'table') {
      const targetPose = commit && drag.dirty ? drag.lastValidPose : drag.origPose;
      if (drag.table && !drag.table.userHidden) {
        const prevPose = drag.table.toSpec();
        drag.table.setPose(targetPose.x, targetPose.z, targetPose.rotY);
        this.tableProps?.transformItemsOnTable?.(drag.table.id, prevPose, targetPose);
        drag.table.setStudioGizmoState({
          active: this.shelfStudioMode,
          selected: this.shelfStudioMode,
          invalid: false,
        });
      }
      if (commit && drag.dirty && drag.table) {
        this.onTablePoseCommit?.(drag.table.id, targetPose.x, targetPose.z, targetPose.rotY, drag.origPose);
      }
      this._updateCursorState();
      return;
    }

    const targetPose = commit && drag.dirty ? drag.lastValidPose : drag.origPose;
      if (drag.ladder && !drag.ladder.userHidden) {
        drag.ladder.setPose(
          targetPose.x,
          targetPose.z,
          targetPose.rotY,
          targetPose.attachedShelfId ?? null,
          targetPose.railOffset ?? 0,
        );
        drag.ladder.setStudioGizmoState({
          active: this.shelfStudioMode,
          selected: this.shelfStudioMode,
          invalid: false,
          snapped: Boolean(targetPose.attachedShelfId),
        });
      }
      if (commit && drag.dirty && drag.ladder) {
        this.onLadderPoseCommit?.(targetPose, drag.origPose);
      }
      this._updateCursorState();
      return;
    }

    if (drag.targetKind === 'table') {
      const targetPose = commit && drag.dirty ? drag.lastValidPose : drag.origPose;
      if (drag.table && !drag.table.userHidden) {
        const prevPose = drag.table.toSpec();
        drag.table.setPose(targetPose.x, targetPose.z, targetPose.rotY);
        this.tableProps?.transformItemsOnTable?.(drag.table.id, prevPose, targetPose);
        drag.table.setStudioGizmoState({
          active: this.shelfStudioMode,
          selected: this.shelfStudioMode,
          invalid: false,
        });
      }
      if (commit && drag.dirty && drag.table) {
        this.onTablePoseCommit?.(drag.table.id, targetPose.x, targetPose.z, targetPose.rotY, drag.origPose);
      }
      this._updateCursorState();
      return;
    }

    const targetPose = commit && drag.dirty ? drag.lastValidPose : drag.origPose;
    if (drag.shelf && !drag.shelf.userHidden) {
      drag.shelf.setPose(targetPose.x, targetPose.z, targetPose.rotY);
      drag.shelf.setStudioGizmoState({
        active: this.shelfStudioMode,
        selected: this.shelfStudioMode,
        invalid: false,
      });
    }
    if (drag.attachedLadderOrig && this.libraryLadder && !this.libraryLadder.userHidden) {
      const lo = drag.attachedLadderOrig;
      if (!commit || !drag.dirty) {
        this.libraryLadder.setPose(lo.x, lo.z, lo.rotY, lo.attachedShelfId, lo.railOffset);
      } else if (drag.shelf && !drag.shelf.userHidden) {
        const lp = computeLadderPoseOnShelf(drag.shelf, lo.railOffset, lo.formId);
        if (lp) {
          this.libraryLadder.setPose(lp.x, lp.z, lp.rotY, lp.attachedShelfId, lp.railOffset);
        }
      }
    }
    if (commit && drag.dirty && drag.shelf) {
      this.onShelfPoseCommit?.(
        drag.shelf.id,
        targetPose.x,
        targetPose.z,
        targetPose.rotY,
        drag.origPose,
        drag.attachedLadderOrig || null,
      );
    }
    this._updateCursorState();
  }

  _intersectFloorZero() {
    this.dragPlane.set(new THREE.Vector3(0, 1, 0), 0);
    this.raycaster.setFromCamera(this.pointerNdc, this.camera);
    if (!this.raycaster.ray.intersectPlane(this.dragPlane, this.planeIntersect)) return null;
    return { x: this.planeIntersect.x, z: this.planeIntersect.z };
  }

  _finalizeOrCancelStudioDrag(commit = true) {
    const drag = this._studioDrag;
    if (!drag) return;
    this._studioDrag = null;
    if (drag.pointerId !== null && drag.pointerId !== undefined) {
      try {
        if (this.domElement.hasPointerCapture(drag.pointerId)) {
          this.domElement.releasePointerCapture(drag.pointerId);
        }
      } catch {
        // ignore
      }
    }
    if (commit && drag.points.length > 0) {
      const res = this.fantasyFlora?.commitBrushPath?.(drag.points, this.floraBrushStyle);
      if (res && Array.isArray(res.planters)) {
        this.onBrushStrokeCommit?.(res.addedIds || [], res.planters);
      }
    } else {
      this.fantasyFlora?.clearBrushPreview?.();
    }
    this._updateCursorState();
  }

  setFocusMode(enabled) {
    const next = Boolean(enabled);
    if (this.focusMode === next) return this.focusMode;
    this.focusMode = next;
    if (next) {
      this._abortActiveEntityInteraction();
      this._updateCursorState();
    }
    return this.focusMode;
  }

  setEnabled(enabled) {
    this.enabled = Boolean(enabled);
    if (!this.enabled) {
      this._finalizeOrCancelStudioDrag(true);
      this._finalizeOrCancelShelfDrag(true);
      this._finalizeOrCancelCarrierDrag(true);
      this._shelfHoverKind = null;
      this._carrierHoverHit = false;
      this._abortActiveEntityInteraction();
      this.isOrbitDragging = false;
      this.orbitPointerId = null;
      this._suppressContextMenu = false;
      this._spacePressed = false;
      this._endPanDrag();
      this._updateCursorState();
    }
  }

  _collectShelfMeshes() {
    this._shelfMeshes = [];
    for (let i = 0; i < this.bookshelves.length; i++) {
      const shelf = this.bookshelves[i];
      if (!shelf?.group) continue;
      shelf.group.traverse((obj) => {
        if (obj.isMesh && obj.userData.isBookshelfSolid) {
          this._shelfMeshes.push(obj);
        }
      });
    }
  }

  _collectTableMeshes() {
    this._tableMeshes = [];
    for (let i = 0; i < this.libraryTables.length; i++) {
      const table = this.libraryTables[i];
      if (!table?.group) continue;
      table.group.traverse((obj) => {
        if (obj.isMesh && obj.userData.isTableSolid) {
          this._tableMeshes.push(obj);
        }
      });
    }
  }

  refreshInteractiveTargets() {
    this._sheetMeshes = this.sheets.map((s) => s.mesh);
    this._propMeshes = this.tableProps ? this.tableProps.getInteractiveMeshes() : [];
    this._collectShelfMeshes();
    this._collectTableMeshes();
    if (this.hoveredSheet && !this.sheets.includes(this.hoveredSheet)) {
      this.hoveredSheet = null;
      this.hoveredTarget = null;
    }
    if (this.hoveredProp && this.tableProps && !this.tableProps.allProps.includes(this.hoveredProp)) {
      this.hoveredProp = null;
      this.hoveredTarget = null;
    }
    if (this.hoveredShelfBook && (this.hoveredShelfBook.isExtracted || this.hoveredShelfBook.isDeleted)) {
      this.hoveredShelfBook.setHovered(false);
      this.hoveredShelfBook = null;
      if (this.hoveredTarget?.type === 'shelfBook') {
        this.hoveredTarget = null;
      }
    }
    this._updateCursorState();
  }

  _updatePointerNdc(event) {
    const rect = this.domElement.getBoundingClientRect();
    const nx = ((event.clientX - rect.left) / Math.max(1, rect.width)) * 2 - 1;
    const ny = -((event.clientY - rect.top) / Math.max(1, rect.height)) * 2 + 1;
    this.pointerNdc.set(nx, ny);
    this.sceneManager.setPointerNdc(nx, ny);
  }

  _isObjectVisibleInHierarchy(obj) {
    let curr = obj;
    while (curr) {
      if (curr.visible === false) return false;
      curr = curr.parent;
    }
    return true;
  }

  _pickTopTarget() {
    this.raycaster.setFromCamera(this.pointerNdc, this.camera);

    const targets = [...this._shelfMeshes, ...this._tableMeshes, ...this._propMeshes];
    if (this._ocMesh) targets.push(this._ocMesh);
    for (let i = 0; i < this._sheetMeshes.length; i++) {
      targets.push(this._sheetMeshes[i]);
    }

    const hits = this.raycaster.intersectObjects(targets, false);
    if (hits.length === 0) return null;

    let minArchShelfDist = Infinity;
    let minAnyShelfDist = Infinity;
    let minTableDist = Infinity;
    let bestShelfBookHit = null;
    for (let i = 0; i < hits.length; i++) {
      const h = hits[i];
      if (h.object.userData.isTableSolid && this._isObjectVisibleInHierarchy(h.object)) {
        const tbl = h.object.userData.libraryTable;
        if (tbl?.isEffectivelyVisible?.() && minTableDist === Infinity) {
          minTableDist = h.distance;
        }
      }
      if (!this._isObjectVisibleInHierarchy(h.object) || !h.object.userData.isBookshelfSolid) continue;
      const sb = h.object.userData.shelfBook;
      if (sb?.shelf?.userHidden) continue;
      if (!sb) {
        if (minArchShelfDist === Infinity) minArchShelfDist = h.distance;
        if (minAnyShelfDist === Infinity) minAnyShelfDist = h.distance;
      } else if (!sb.isExtracted && !sb.isDeleted && !sb.isCommitting) {
        if (minAnyShelfDist === Infinity) minAnyShelfDist = h.distance;
        if (!bestShelfBookHit && h.distance <= minArchShelfDist + 0.002) {
          bestShelfBookHit = h;
        }
      }
    }

    let bestLayer4Prop = null;
    let bestLayer4Sheet = null;
    for (let i = 0; i < hits.length; i++) {
      const h = hits[i];
      if (!this._isObjectVisibleInHierarchy(h.object) || h.distance > minArchShelfDist + 0.002) continue;
      const prop = h.object.userData.interactiveProp;
      if (prop && !prop.userHidden && !prop.isCommittingToShelf && prop.passLayer === 4 && !bestLayer4Prop) {
        bestLayer4Prop = { type: 'prop', item: prop, point: h.point };
      }
      const sheet = h.object.userData.sheet;
      if (sheet && sheet.passLayer === 4 && !bestLayer4Sheet) {
        bestLayer4Sheet = { type: 'sheet', item: sheet, point: h.point };
      }
    }
    if (bestLayer4Sheet) return bestLayer4Sheet;
    if (bestLayer4Prop) return bestLayer4Prop;

    let bestLayer3SheetHit = null;
    let highestLayer3Stack = -1;
    const maxSheetDist = Math.min(minAnyShelfDist, minTableDist) + 0.002;
    for (let i = 0; i < hits.length; i++) {
      const h = hits[i];
      if (!this._isObjectVisibleInHierarchy(h.object) || h.distance > maxSheetDist) continue;
      const s = h.object.userData.sheet;
      if (!s || s.passLayer !== 3) continue;
      if (s.stackIndex > highestLayer3Stack) {
        highestLayer3Stack = s.stackIndex;
        bestLayer3SheetHit = h;
      }
    }
    if (bestLayer3SheetHit) {
      return { type: 'sheet', item: bestLayer3SheetHit.object.userData.sheet, point: bestLayer3SheetHit.point };
    }

    let bestPropHit = null;
    let bestOcHit = null;
    for (let i = 0; i < hits.length; i++) {
      const h = hits[i];
      if (!this._isObjectVisibleInHierarchy(h.object) || h.distance > minAnyShelfDist + 0.002) continue;
      const prop = h.object.userData.interactiveProp;
      if (prop && !prop.userHidden && !prop.isCommittingToShelf) {
        bestPropHit = h;
        break;
      }
      if (
        h.object.userData.isOcMesh &&
        !this.ocCenterpiece?.userHidden &&
        this.ocCenterpiece?.isOpaqueAtUv(h.uv)
      ) {
        bestOcHit = h;
        break;
      }
    }

    if (bestPropHit) return { type: 'prop', item: bestPropHit.object.userData.interactiveProp, point: bestPropHit.point };
    if (bestOcHit) return { type: 'oc', item: this.ocCenterpiece, point: bestOcHit.point };
    if (bestShelfBookHit) {
      return {
        type: 'shelfBook',
        item: bestShelfBookHit.object.userData.shelfBook,
        point: bestShelfBookHit.point,
      };
    }

    let bestSheetHit = null;
    let highestStack = -1;
    for (let i = 0; i < hits.length; i++) {
      const h = hits[i];
      if (!h.object.visible || h.distance > maxSheetDist) continue;
      const s = h.object.userData.sheet;
      if (!s || s.passLayer !== 1) continue;
      if (s.stackIndex > highestStack) {
        highestStack = s.stackIndex;
        bestSheetHit = h;
      }
    }

    if (bestSheetHit) {
      return { type: 'sheet', item: bestSheetHit.object.userData.sheet, point: bestSheetHit.point };
    }
    return null;
  }

  bringToTop(sheet) {
    const oldStack = sheet.stackIndex;
    const maxStack = this.sheets.length - 1;
    if (oldStack !== maxStack) {
      for (const item of this.sheets) {
        if (item === sheet) continue;
        if (item.stackIndex > oldStack) {
          item.setStackIndex(item.stackIndex - 1);
        }
      }
      sheet.setStackIndex(maxStack);
    }
    computeLocalRestHeights(this.sheets);
  }

  _promoteWithUpperClosure(target, closureSet) {
    const ordered = [...this.sheets].sort((a, b) => a.stackIndex - b.stackIndex);
    const lower = [];
    const upper = [];
    for (let i = 0; i < ordered.length; i++) {
      const s = ordered[i];
      if (s === target) continue;
      if (closureSet.has(s)) upper.push(s);
      else lower.push(s);
    }
    const nextOrder = [...lower, target, ...upper];
    for (let i = 0; i < nextOrder.length; i++) {
      nextOrder[i].setStackIndex(i);
    }
    computeLocalRestHeights(this.sheets);
  }

  _computeOcclusionFactor(sheet, covering, propBlocked = false) {
    let maxRatio = propBlocked ? 0.48 : 0;
    const minDim = Math.min(sheet.width, sheet.height);
    for (let i = 0; i < covering.length; i++) {
      const ratio = Math.min(1, covering[i].info.penetration / (minDim * 0.44));
      if (ratio > maxRatio) maxRatio = ratio;
    }
    return THREE.MathUtils.clamp(maxRatio, 0, 1);
  }

  _applyCoveringHoverLinkage(covering, pointWorld) {
    if (covering.length === 0) return;
    const sorted = [...covering]
      .map((item) => ({
        upper: item.sheet,
        dist: Math.hypot(item.sheet.currentPos.x - pointWorld.x, item.sheet.currentPos.y - pointWorld.z),
      }))
      .filter((entry) => entry.dist < 1.55)
      .sort((a, b) => a.upper.stackIndex - b.upper.stackIndex);

    const anchorWorld = { x: pointWorld.x, z: pointWorld.z };
    const limit = Math.min(3, sorted.length);
    for (let i = 0; i < limit; i++) {
      const { upper, dist } = sorted[i];
      const prox = THREE.MathUtils.clamp(1 - dist / 1.55, 0.28, 1.0);
      const dx = upper.currentPos.x - pointWorld.x;
      const dz = upper.currentPos.y - pointWorld.z;
      const len = Math.max(0.2, Math.hypot(dx, dz));
      const strength = 0.54 + 0.26 * prox + i * 0.05;

      upper.applyCoveringDisturbance(
        strength,
        (dx / len) * 0.022 * prox,
        (dz / len) * 0.022 * prox,
        (dz / len) * 0.014 * prox,
        -(dx / len) * 0.014 * prox,
        anchorWorld,
        i * 0.0028,
      );
    }
  }

  _applyNeighborHoverBreeze(centerSheet, covering, worldX, worldZ, sweepSpeed) {
    const exclude = new Set([centerSheet]);
    for (let i = 0; i < covering.length; i++) exclude.add(covering[i].sheet);

    const candidates = [];
    for (let i = 0; i < this.sheets.length; i++) {
      const other = this.sheets[i];
      if (exclude.has(other) || other.isDragging || other.passLayer === 4) continue;
      const dx = other.currentPos.x - worldX;
      const dz = other.currentPos.y - worldZ;
      const d = Math.hypot(dx, dz);
      if (d < 1.02) candidates.push({ other, dx, dz, d });
    }
    candidates.sort((a, b) => a.d - b.d);

    const anchorWorld = { x: worldX, z: worldZ };
    const speedBoost = THREE.MathUtils.clamp(0.45 + sweepSpeed * 0.55, 0.45, 1.0);
    const limit = Math.min(5, candidates.length);
    for (let i = 0; i < limit; i++) {
      const { other, dx, dz, d } = candidates[i];
      const prox = THREE.MathUtils.clamp(1 - d / 1.02, 0.15, 1.0);
      const len = Math.max(0.2, d);
      other.applyCoveringDisturbance(
        0.24 * prox * speedBoost,
        (dx / len) * 0.012 * prox,
        (dz / len) * 0.012 * prox,
        (dz / len) * 0.008 * prox,
        -(dx / len) * 0.008 * prox,
        anchorWorld,
        0,
      );
    }
  }

  _applyDragWakeOrLandingRipple(sourceSheet, worldX, worldZ, strength = 0.24, maxTargets = 4) {
    const nearby = [];
    for (let i = 0; i < this.sheets.length; i++) {
      const other = this.sheets[i];
      if (other === sourceSheet || other.isDragging || other.passLayer === 4) continue;
      const isBelowSource =
        other.passLayer < sourceSheet.passLayer ||
        (other.passLayer === sourceSheet.passLayer && other.stackIndex <= sourceSheet.stackIndex);
      if (!isBelowSource) continue;
      const dx = other.currentPos.x - worldX;
      const dz = other.currentPos.y - worldZ;
      const d = Math.hypot(dx, dz);
      if (d < 0.96) nearby.push({ other, dx, dz, d });
    }
    nearby.sort((a, b) => a.d - b.d);

    const anchorWorld = { x: worldX, z: worldZ };
    const limit = Math.min(maxTargets, nearby.length);
    for (let i = 0; i < limit; i++) {
      const { other, dx, dz, d } = nearby[i];
      const prox = THREE.MathUtils.clamp(1 - d / 0.96, 0.2, 1.0);
      const len = Math.max(0.2, d);
      other.applyCoveringDisturbance(
        strength * prox,
        (dx / len) * 0.016 * prox,
        (dz / len) * 0.016 * prox,
        (dz / len) * 0.01 * prox,
        -(dx / len) * 0.01 * prox,
        anchorWorld,
        0,
      );
    }
  }

  _updateCursorState() {
    this.domElement.classList.remove(
      'is-hovering-sheet',
      'is-dragging-sheet',
      'is-hovering-special',
      'is-hovering-prop',
      'is-dragging-prop',
      'is-hovering-book',
      'is-hovering-oc',
      'is-orbiting-camera',
      'is-panning-camera',
      'is-studio-brush',
      'is-studio-shelf',
      'is-studio-shelf-hover',
      'is-studio-shelf-rotate',
      'is-studio-shelf-dragging',
      'is-carrier-add',
      'is-carrier-clear',
      'is-carrier-clear-hit',
    );
    if (
      this.isPanDragging ||
      (this._spacePressed && !this._studioDrag && !this._shelfDrag && !this._carrierDrag)
    ) {
      this.domElement.classList.add('is-panning-camera');
    } else if (this.isOrbitDragging) {
      this.domElement.classList.add('is-orbiting-camera');
    } else if (this._shelfDrag) {
      this.domElement.classList.add('is-studio-shelf-dragging');
    } else if (this.shelfStudioMode) {
      if (this._shelfHoverKind === 'rotate') {
        this.domElement.classList.add('is-studio-shelf-rotate');
      } else if (this._shelfHoverKind === 'body') {
        this.domElement.classList.add('is-studio-shelf-hover');
      } else {
        this.domElement.classList.add('is-studio-shelf');
      }
    } else if (this._studioDrag || this.floraStudioMode === 'brush') {
      this.domElement.classList.add('is-studio-brush');
    } else if (this.carrierToolMode) {
      if (this.carrierToolMode === 'sheet-add' || this.carrierToolMode === 'book-add') {
        this.domElement.classList.add('is-carrier-add');
      } else if (this._carrierHoverHit) {
        this.domElement.classList.add('is-carrier-clear-hit');
      } else {
        this.domElement.classList.add('is-carrier-clear');
      }
    } else if (this.activeSheet) {
      this.domElement.classList.add('is-dragging-sheet');
    } else if (this.activeProp) {
      this.domElement.classList.add('is-dragging-prop');
    } else if (this.activeTarget?.type === 'shelfBook') {
      this.domElement.classList.add('is-hovering-book');
    } else if (this.hoveredTarget) {
      if (this.hoveredTarget.type === 'prop') {
        const prop = this.hoveredTarget.item;
        this.domElement.classList.add(prop.kind === 'book' ? 'is-hovering-book' : 'is-hovering-prop');
      } else if (this.hoveredTarget.type === 'shelfBook') {
        this.domElement.classList.add('is-hovering-book');
      } else if (this.hoveredTarget.type === 'oc') {
        this.domElement.classList.add('is-hovering-oc');
      } else if (this.hoveredSheet) {
        this.domElement.classList.add(
          this.hoveredSheet.hasContent || this.hoveredSheet.isSpecialEntry ? 'is-hovering-special' : 'is-hovering-sheet',
        );
      }
    }
  }

  _clearHoverStates() {
    if (this.hoveredSheet) {
      this.hoveredSheet.setOccludedHover(false);
      this.hoveredSheet = null;
    }
    if (this.hoveredProp) {
      this.hoveredProp.setHovered(false);
      this.hoveredProp = null;
    }
    if (this.hoveredShelfBook) {
      this.hoveredShelfBook.setHovered(false);
      this.hoveredShelfBook = null;
    }
    this.hoveredTarget = null;
    this.onEntryHoverChange?.(null);
  }

  _emitEntryHover(sheet) {
    if (!sheet?.isSpecialEntry || !sheet.entryMeta) {
      this.onEntryHoverChange?.(null);
      return;
    }
    const worldVec = new THREE.Vector3(sheet.currentPos.x, sheet.mesh.position.y + 0.06, sheet.currentPos.y);
    worldVec.project(this.camera);
    const rect = this.domElement.getBoundingClientRect();
    const sx = rect.left + (worldVec.x * 0.5 + 0.5) * rect.width;
    const sy = rect.top + (-worldVec.y * 0.5 + 0.5) * rect.height;
    this.onEntryHoverChange?.({ meta: sheet.entryMeta, screenX: sx, screenY: sy });
  }

  _isInteractiveUiTarget(target) {
    return Boolean(
      target?.closest?.(
        'button, input, textarea, select, a, .subpage-modal, .settings-panel, .flora-studio-dock, .bookshelf-studio-dock, .hud-carrier-dock',
      ),
    );
  }

  _endPanDrag(pointerId = this.panPointerId) {
    if (pointerId !== null && pointerId !== undefined) {
      try {
        if (this.domElement.hasPointerCapture(pointerId)) {
          this.domElement.releasePointerCapture(pointerId);
        }
      } catch {
        // ignore
      }
    }
    this.isPanDragging = false;
    this.panPointerId = null;
    this.panButtonMask = 4;
  }

  _handleKeyDown(event) {
    if (event.code !== 'Space') return;
    const tag = document.activeElement?.tagName;
    const isTyping =
      tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || document.activeElement?.isContentEditable;
    if (isTyping || !this.enabled) return;
    if (!event.target?.closest?.('button, input, textarea, select, a')) {
      event.preventDefault();
    }
    if (!this._spacePressed) {
      this._spacePressed = true;
      this._updateCursorState();
    }
  }

  _handleKeyUp(event) {
    if (event.code !== 'Space') return;
    if (this._spacePressed) {
      this._spacePressed = false;
      this._updateCursorState();
    }
  }

  _handleMouseDown(event) {
    if (!this.enabled || event.button !== 1) return;
    if (this._isInteractiveUiTarget(event.target)) return;
    event.preventDefault();
  }

  _handleAuxClick(event) {
    if (!this.enabled || event.button !== 1) return;
    if (this._isInteractiveUiTarget(event.target)) return;
    event.preventDefault();
  }

  _handleWindowBlur() {
    const hadSpace = this._spacePressed;
    this._spacePressed = false;
    if (!this.isPanDragging && !this.isOrbitDragging && !this._studioDrag && !this._shelfDrag && !this._carrierDrag) {
      if (hadSpace) this._updateCursorState();
      return;
    }
    this._finalizeOrCancelStudioDrag(true);
    this._finalizeOrCancelShelfDrag(true);
    this._finalizeOrCancelCarrierDrag(true);
    this._endPanDrag();
    this.isOrbitDragging = false;
    this.orbitPointerId = null;
    this._suppressContextMenu = false;
    this._updateCursorState();
  }

  _handleContextMenu(event) {
    if (
      this._suppressContextMenu ||
      (this.enabled && !event.target?.closest?.('input, textarea, select, a, .subpage-modal, .settings-panel'))
    ) {
      event.preventDefault();
    }
    this._suppressContextMenu = false;
  }

  _handlePointerDown(event) {
    if (!this.enabled) return;

    // 鼠标中键按住任意位置拖拽水平平移摄像头（浏览模式下约束于默认视角邻域，编辑模式下支持无限漫游；避开交互按钮/表单/子页面/设置面板/布置条）
    if (event.button === 1) {
      if (this._isInteractiveUiTarget(event.target)) return;
      event.preventDefault();
      if (
        this.activeTarget ||
        this._studioDrag ||
        this._shelfDrag ||
        this._carrierDrag ||
        this.isOrbitDragging ||
        this.isPanDragging
      ) {
        return;
      }
      this.isPanDragging = true;
      this.panPointerId = event.pointerId;
      this.panButtonMask = 4;
      this.lastPanClient.set(event.clientX, event.clientY);
      this._clearHoverStates();
      try {
        this.domElement.setPointerCapture(event.pointerId);
      } catch {
        // ignore
      }
      this._updateCursorState();
      return;
    }

    // 鼠标右键按住拖拽旋转画面角度（浏览模式下限制摆角与俯仰区间，编辑模式下解锁 360° 全自由视角）
    if (event.button === 2) {
      if (this._isInteractiveUiTarget(event.target)) return;
      if (this.isPanDragging || this.activeTarget || this._studioDrag || this._shelfDrag || this._carrierDrag) return;
      this.isOrbitDragging = true;
      this.orbitPointerId = event.pointerId;
      this.lastOrbitClient.set(event.clientX, event.clientY);
      this._suppressContextMenu = false;
      this._clearHoverStates();
      this._updateCursorState();
      return;
    }

    if (this.isPanDragging || this.isOrbitDragging) return;
    if (event.button !== 0 || !this.domElement.contains(event.target)) return;

    // 支持 Space + 左键水平平移镜头（浏览模式下受安全范围约束，编辑模式下无界）
    if (this._spacePressed && !this._isInteractiveUiTarget(event.target)) {
      if (this.activeTarget || this._studioDrag || this._shelfDrag || this._carrierDrag) return;
      event.preventDefault();
      this.isPanDragging = true;
      this.panPointerId = event.pointerId;
      this.panButtonMask = 1;
      this.lastPanClient.set(event.clientX, event.clientY);
      this._clearHoverStates();
      try {
        this.domElement.setPointerCapture(event.pointerId);
      } catch {
        // ignore
      }
      this._updateCursorState();
      return;
    }

    this._updatePointerNdc(event);

    if (this.carrierToolMode) {
      if (this._carrierDrag || this._isInteractiveUiTarget(event.target)) return;
      const mode = this.carrierToolMode;
      if (mode === 'sheet-add') {
        const floorPt = this._intersectFloorZero();
        if (!floorPt) return;
        this.onCarrierAddSheetAt?.(floorPt.x, floorPt.z, { jitter: false });
        this._carrierDrag = {
          mode,
          pointerId: event.pointerId,
          lastX: floorPt.x,
          lastZ: floorPt.z,
        };
      } else if (mode === 'book-add') {
        const pt = this._getCarrierPlacementPoint(true);
        if (!pt) return;
        this.onCarrierAddBookAt?.(pt.x, pt.z);
        this._carrierDrag = {
          mode,
          pointerId: event.pointerId,
          lastX: pt.x,
          lastZ: pt.z,
        };
      } else if (mode === 'sheet-clear') {
        this._clearHoverStates();
        this._carrierHoverHit = false;
        const floorPt = this._intersectFloorZero();
        const hitOne = this._pickTopBlankSheetAtPointer();
        if (hitOne) {
          this.onCarrierRemoveSheets?.([hitOne]);
        }
        this._carrierDrag = {
          mode,
          pointerId: event.pointerId,
          downClientX: event.clientX,
          downClientY: event.clientY,
          sweeping: false,
          hasFloorPt: Boolean(floorPt),
          lastX: floorPt ? floorPt.x : 0,
          lastZ: floorPt ? floorPt.z : 0,
        };
      } else if (mode === 'book-clear') {
        this._clearHoverStates();
        this._carrierHoverHit = false;
        const floorPt = this._intersectFloorZero();
        const hitOne = this._pickTopBlankFloorBookAtPointer();
        if (hitOne) {
          this.onCarrierRemoveBooks?.([hitOne]);
        }
        this._carrierDrag = {
          mode,
          pointerId: event.pointerId,
          downClientX: event.clientX,
          downClientY: event.clientY,
          sweeping: false,
          hasFloorPt: Boolean(floorPt),
          lastX: floorPt ? floorPt.x : 0,
          lastZ: floorPt ? floorPt.z : 0,
        };
      }
      if (this._carrierDrag) {
        try {
          this.domElement.setPointerCapture(event.pointerId);
        } catch {
          // ignore
        }
        this._updateCursorState();
      }
      return;
    }

    if (this.shelfStudioMode) {
      if (this._shelfDrag || this._isInteractiveUiTarget(event.target)) return;
      const floorPt = this._intersectFloorZero();
      if (!floorPt) return;

      const hit = this._pickStudioShelfHit();
      if (!hit) {
        this.onShelfSelect?.(null);
        this._shelfHoverKind = null;
        this._updateCursorState();
        return;
      }

      if (hit.kind === 'ladder' && hit.ladder) {
        const ladder = hit.ladder;
        this.onLadderSelect?.();
        const origPose = ladder.toSpec();
        if (hit.type === 'handle' && hit.handle === 'rotate') {
          let pivotX = origPose.x;
          let pivotZ = origPose.z;
          if (origPose.attachedShelfId) {
            if (this.onLadderPoseResolveAndValidate) {
              const initDetach = this.onLadderPoseResolveAndValidate(origPose.x, origPose.z, origPose.rotY, {
                allowSnap: false,
                detachOrigin: origPose,
                forInitPivot: true,
              });
              if (initDetach?.pose) {
                pivotX = initDetach.pose.x;
                pivotZ = initDetach.pose.z;
              }
            } else {
              pivotX = origPose.x + Math.sin(origPose.rotY) * 0.32;
              pivotZ = origPose.z + Math.cos(origPose.rotY) * 0.32;
            }
          }
          const dx0 = floorPt.x - pivotX;
          const dz0 = floorPt.z - pivotZ;
          const grabRotOffset =
            Math.hypot(dx0, dz0) >= 0.08 ? normalizeBookshelfAngle(origPose.rotY - Math.atan2(dx0, dz0)) : 0;
          this._shelfDrag = {
            targetKind: 'ladder',
            type: 'rotate',
            pointerId: event.pointerId,
            ladder,
            origPose,
            pivotX,
            pivotZ,
            lastValidPose: { ...origPose },
            grabRotOffset,
            dirty: false,
          };
        } else {
          this._shelfDrag = {
            targetKind: 'ladder',
            type: 'move',
            pointerId: event.pointerId,
            ladder,
            origPose,
            lastValidPose: { ...origPose },
            offsetX: floorPt.x - origPose.x,
            offsetZ: floorPt.z - origPose.z,
            dirty: false,
          };
        }
        try {
          this.domElement.setPointerCapture(event.pointerId);
        } catch {
          // ignore
        }
        this._updateCursorState();
        return;
      }

      if (hit.kind === 'table' && hit.table) {
        const table = hit.table;
        this.onTableSelect?.(table.id);
        const origPose = { x: table.x, z: table.z, rotY: table.rotationY };

        if (hit.type === 'handle' && hit.handle === 'rotate') {
          const dx0 = floorPt.x - table.x;
          const dz0 = floorPt.z - table.z;
          const grabRotOffset =
            Math.hypot(dx0, dz0) >= 0.08 ? normalizeBookshelfAngle(table.rotationY - Math.atan2(dx0, dz0)) : 0;
          this._shelfDrag = {
            targetKind: 'table',
            type: 'rotate',
            pointerId: event.pointerId,
            table,
            origPose,
            lastValidPose: { ...origPose },
            grabRotOffset,
            dirty: false,
          };
        } else {
          this._shelfDrag = {
            targetKind: 'table',
            type: 'move',
            pointerId: event.pointerId,
            table,
            origPose,
            lastValidPose: { ...origPose },
            offsetX: floorPt.x - table.x,
            offsetZ: floorPt.z - table.z,
            dirty: false,
          };
        }

        try {
          this.domElement.setPointerCapture(event.pointerId);
        } catch {
          // ignore
        }
        this._updateCursorState();
        return;
      }

      if (!hit.shelf) {
        this.onShelfSelect?.(null);
        this._shelfHoverKind = null;
        this._updateCursorState();
        return;
      }

      const shelf = hit.shelf;
      this.onShelfSelect?.(shelf.id);
      const origPose = { x: shelf.x, z: shelf.z, rotY: shelf.rotationY };
      const attachedLadderOrig =
        this.libraryLadder &&
        !this.libraryLadder.userHidden &&
        this.libraryLadder.attachedShelfId === shelf.id
          ? this.libraryLadder.toSpec()
          : null;

      if (hit.type === 'handle' && hit.handle === 'rotate') {
        const dx0 = floorPt.x - shelf.x;
        const dz0 = floorPt.z - shelf.z;
        const grabRotOffset =
          Math.hypot(dx0, dz0) >= 0.08 ? normalizeBookshelfAngle(shelf.rotationY - Math.atan2(dx0, dz0)) : 0;
        this._shelfDrag = {
          targetKind: 'shelf',
          type: 'rotate',
          pointerId: event.pointerId,
          shelf,
          origPose,
          lastValidPose: { ...origPose },
          attachedLadderOrig,
          grabRotOffset,
          dirty: false,
        };
      } else {
        this._shelfDrag = {
          targetKind: 'shelf',
          type: 'move',
          pointerId: event.pointerId,
          shelf,
          origPose,
          lastValidPose: { ...origPose },
          attachedLadderOrig,
          offsetX: floorPt.x - shelf.x,
          offsetZ: floorPt.z - shelf.z,
          dirty: false,
        };
      }

      try {
        this.domElement.setPointerCapture(event.pointerId);
      } catch {
        // ignore
      }
      this._updateCursorState();
      return;
    }

    if (this.floraStudioMode === 'brush') {
      if (this._studioDrag || this._isInteractiveUiTarget(event.target)) return;
      const floorPt = this._intersectFloorZero();
      if (!floorPt) return;

      const clampedPt = {
        x: THREE.MathUtils.clamp(floorPt.x, -CUSTOM_PLANTER_LIMITS.maxAbsX, CUSTOM_PLANTER_LIMITS.maxAbsX),
        z: THREE.MathUtils.clamp(floorPt.z, -CUSTOM_PLANTER_LIMITS.maxAbsZ, CUSTOM_PLANTER_LIMITS.maxAbsZ),
      };
      this._studioDrag = {
        type: 'brush',
        pointerId: event.pointerId,
        points: [clampedPt],
      };
      try {
        this.domElement.setPointerCapture(event.pointerId);
      } catch {
        // ignore
      }
      this.fantasyFlora?.previewBrushPath?.(this._studioDrag.points, this.floraBrushStyle);
      this._updateCursorState();
      return;
    }

    const hit = this._pickTopTarget();
    if (!hit) return;

    this.activeTarget = hit;
    this.activePointerId = event.pointerId;
    this.downScreenPos.set(event.clientX, event.clientY);
    this.downWorldPos.set(hit.point.x, hit.point.z);
    this.downTime = performance.now();
    this.hasMovedBeyondClick = false;
    this.onInteract?.();

    if (hit.type === 'oc') {
      this._updateCursorState();
      return;
    }

    if (hit.type === 'shelfBook') {
      if (this.hoveredShelfBook && this.hoveredShelfBook !== hit.item) {
        this.hoveredShelfBook.setHovered(false);
      }
      hit.item.setHovered(true);
      this.hoveredShelfBook = hit.item;
      this.onEntryHoverChange?.(null);
      try {
        this.domElement.setPointerCapture(event.pointerId);
      } catch {
        // ignore
      }
      this._updateCursorState();
      return;
    }

    if (hit.type === 'prop') {
      const prop = hit.item;
      this.activeProp = prop;
      this.activeShelfDropSlot = null;
      this.activeShelfDropTarget = null;
      this.userLockedShelfPosture = null;
      this.shelfWheelAccum = 0;
      this.propGrabOffset.set(hit.point.x - prop.currentPos.x, hit.point.z - prop.currentPos.y);
      this.propGrabPlaneY = hit.point.y;
      this.propGrabBaseY = (prop.supportY || 0) + (prop.offsetY || 0) + (prop.liftHeight || 0);
      this.lastDragWorld.set(hit.point.x, hit.point.z);
      try {
        this.domElement.setPointerCapture(event.pointerId);
      } catch {
        // ignore
      }
      this._updateCursorState();
      return;
    }

    const hitSheet = hit.item;
    this.activeSheet = hitSheet;
    this.onEntryHoverChange?.(null);

    const dxWorld = hit.point.x - hitSheet.currentPos.x;
    const dzWorld = hit.point.z - hitSheet.currentPos.y;
    const cos = Math.cos(hitSheet.mesh.rotation.y);
    const sin = Math.sin(hitSheet.mesh.rotation.y);
    this.grabLocalOffset.set(dxWorld * cos - dzWorld * sin, dxWorld * sin + dzWorld * cos);
    this.lastDragWorld.set(hit.point.x, hit.point.z);

    const grabNorm = worldToSheetNormalizedLocal(hitSheet, hit.point.x, hit.point.z);
    const covering = getCoveringSheets(hitSheet, this.sheets, 0.02);
    const propOrOcBlocked = this.tableProps
      ? hitSheet.passLayer === 1
        ? this.tableProps.isSheetCoveredByAnyPropOrOc(hitSheet, this.ocCenterpiece)
        : this.tableProps.isSheetCoveredBySolidObstacle(hitSheet, this.ocCenterpiece)
      : false;

    if (covering.length === 0 && !propOrOcBlocked) {
      this.extractionClosure = null;
      this.bringToTop(hitSheet);
      hitSheet.landingPass = 3;
      hitSheet.propSupportBoostY = 0;
      hitSheet.setRenderPass(4);
      hitSheet.beginSmoothDrag(grabNorm, 0, null, null);
    } else {
      const effectiveClosure = new Set(covering.map((c) => c.sheet));
      if (effectiveClosure.size > 0) this._promoteWithUpperClosure(hitSheet, effectiveClosure);
      this.extractionClosure = effectiveClosure;
      const freedom = computeSheetCornerFreedom(hitSheet, covering);
      const occFactor = Math.max(0.12, this._computeOcclusionFactor(hitSheet, covering, propOrOcBlocked));
      hitSheet.landingPass = hitSheet.passLayer;
      hitSheet.beginSmoothDrag(grabNorm, occFactor, freedom, covering);
      computeLocalRestHeights(this.sheets);
    }

    try {
      this.domElement.setPointerCapture(event.pointerId);
    } catch {
      // ignore
    }
    this._updateCursorState();
  }

  _promoteActiveShelfBookToFloorDrag() {
    if (this.activeTarget?.type !== 'shelfBook') return false;
    const shelfBook = this.activeTarget.item;
    const extractedBook = this.tableProps?.extractShelfBook?.(shelfBook);
    if (!extractedBook) return false;

    if (this.hoveredShelfBook === shelfBook) {
      this.hoveredShelfBook = null;
    }
    this.hasMovedBeyondClick = true;
    this.refreshInteractiveTargets();
    this.activeTarget = { type: 'prop', item: extractedBook, point: this.activeTarget.point };
    this.activeProp = extractedBook;
    this.activeShelfDropSlot = null;
    this.activeShelfDropTarget = null;
    this.userLockedShelfPosture = null;
    this.shelfWheelAccum = 0;
    this.propGrabOffset.set(0, 0);
    this.propGrabPlaneY = extractedBook.supportY || 0.03;
    this.lastDragWorld.set(extractedBook.currentPos.x, extractedBook.currentPos.y);
    this._updateCursorState();
    return true;
  }

  _handlePointerMove(event) {
    if (!this.enabled) return;

    if (this.isPanDragging && event.pointerId === this.panPointerId) {
      if (event.isTrusted && event.pointerType === 'mouse' && (event.buttons & this.panButtonMask) === 0) {
        this._endPanDrag(event.pointerId);
        this._updateCursorState();
        return;
      }
      const dx = event.clientX - this.lastPanClient.x;
      const dy = event.clientY - this.lastPanClient.y;
      this.lastPanClient.set(event.clientX, event.clientY);
      this.sceneManager?.panHorizontalByPixels?.(dx, dy);
      return;
    }

    if (this.isOrbitDragging && event.pointerId === this.orbitPointerId) {
      if (event.isTrusted && event.pointerType === 'mouse' && (event.buttons & 2) === 0) {
        this.isOrbitDragging = false;
        this.orbitPointerId = null;
        this._updateCursorState();
        return;
      }
      const dx = event.clientX - this.lastOrbitClient.x;
      const dy = event.clientY - this.lastOrbitClient.y;
      if (Math.hypot(dx, dy) > 2) this._suppressContextMenu = true;
      this.lastOrbitClient.set(event.clientX, event.clientY);
      this.sceneManager?.rotateOrbitByPixels?.(dx, dy);
      return;
    }

    if (this._shelfDrag && event.pointerId === this._shelfDrag.pointerId) {
      if (event.isTrusted && event.pointerType === 'mouse' && (event.buttons & 1) === 0) {
        this._finalizeOrCancelShelfDrag(true);
        return;
      }
      this._updatePointerNdc(event);
      const floorPt = this._intersectFloorZero();
      if (!floorPt) return;

      const drag = this._shelfDrag;

      if (drag.targetKind === 'ladder') {
        const ladder = drag.ladder;
        if (!ladder || ladder.userHidden) return;

        if (drag.type === 'move') {
          const tx = THREE.MathUtils.clamp(
            floorPt.x - drag.offsetX,
            -LADDER_LIMITS.maxAbsX,
            LADDER_LIMITS.maxAbsX,
          );
          const tz = THREE.MathUtils.clamp(
            floorPt.z - drag.offsetZ,
            -LADDER_LIMITS.maxAbsZ,
            LADDER_LIMITS.maxAbsZ,
          );
          const res = this.onLadderPoseResolveAndValidate
            ? this.onLadderPoseResolveAndValidate(tx, tz, drag.origPose.rotY, { allowSnap: !event.altKey })
            : {
                pose: { x: tx, z: tz, rotY: drag.origPose.rotY, attachedShelfId: null, railOffset: 0 },
                valid: true,
                snapped: false,
              };
          const p = res.pose;
          ladder.setPose(p.x, p.z, p.rotY, p.attachedShelfId ?? null, p.railOffset ?? 0);
          ladder.setStudioGizmoState({
            active: true,
            selected: true,
            invalid: !res.valid,
            snapped: Boolean(res.snapped),
          });
          if (res.valid) {
            const moved =
              Math.hypot(p.x - drag.origPose.x, p.z - drag.origPose.z) > 1e-4 ||
              Math.abs(normalizeBookshelfAngle(p.rotY - drag.origPose.rotY)) > 1e-4 ||
              (p.attachedShelfId ?? null) !== (drag.origPose.attachedShelfId ?? null);
            drag.lastValidPose = {
              ...drag.origPose,
              x: p.x,
              z: p.z,
              rotY: p.rotY,
              attachedShelfId: p.attachedShelfId ?? null,
              railOffset: p.railOffset ?? 0,
            };
            if (moved) drag.dirty = true;
          }
          return;
        }

        if (drag.type === 'rotate') {
          const pivotX = drag.pivotX ?? drag.origPose.x;
          const pivotZ = drag.pivotZ ?? drag.origPose.z;
          const dx = floorPt.x - pivotX;
          const dz = floorPt.z - pivotZ;
          if (Math.hypot(dx, dz) < 0.08) return;
          let nextRot = Math.atan2(dx, dz) + (drag.grabRotOffset || 0);
          if (event.shiftKey) {
            const snap = Math.PI / 12;
            nextRot = Math.round(nextRot / snap) * snap;
          }
          nextRot = normalizeBookshelfAngle(nextRot);
          const res = this.onLadderPoseResolveAndValidate
            ? this.onLadderPoseResolveAndValidate(pivotX, pivotZ, nextRot, { allowSnap: false })
            : {
                pose: { x: pivotX, z: pivotZ, rotY: nextRot, attachedShelfId: null, railOffset: 0 },
                valid: true,
                snapped: false,
              };
          const p = res.pose;
          ladder.setPose(p.x, p.z, p.rotY, null, 0);
          ladder.setStudioGizmoState({ active: true, selected: true, invalid: !res.valid, snapped: false });
          if (res.valid) {
            const rotated =
              Math.hypot(p.x - drag.origPose.x, p.z - drag.origPose.z) > 1e-4 ||
              Math.abs(normalizeBookshelfAngle(p.rotY - drag.origPose.rotY)) > 1e-4 ||
              drag.origPose.attachedShelfId !== null;
            drag.lastValidPose = {
              ...drag.origPose,
              x: p.x,
              z: p.z,
              rotY: p.rotY,
              attachedShelfId: null,
              railOffset: 0,
            };
            if (rotated) drag.dirty = true;
          }
          return;
        }
        return;
      }

      if (drag.targetKind === 'table') {
        const table = drag.table;
        if (!table || table.userHidden) return;

        if (drag.type === 'move') {
          const tx = THREE.MathUtils.clamp(
            floorPt.x - drag.offsetX,
            -LIBRARY_TABLE_LIMITS.maxAbsX,
            LIBRARY_TABLE_LIMITS.maxAbsX,
          );
          const tz = THREE.MathUtils.clamp(
            floorPt.z - drag.offsetZ,
            -LIBRARY_TABLE_LIMITS.maxAbsZ,
            LIBRARY_TABLE_LIMITS.maxAbsZ,
          );
          const check = this.onTablePoseValidate
            ? this.onTablePoseValidate(table.id, tx, tz, drag.origPose.rotY)
            : { valid: true };
          const prevPose = table.toSpec();
          const nextPose = { x: tx, z: tz, rotY: drag.origPose.rotY };
          table.setPose(tx, tz, drag.origPose.rotY);
          this.tableProps?.transformItemsOnTable?.(table.id, prevPose, nextPose);
          table.setStudioGizmoState({ active: true, selected: true, invalid: !check?.valid });
          if (check?.valid) {
            drag.lastValidPose = { x: tx, z: tz, rotY: drag.origPose.rotY };
            drag.dirty = true;
          }
          return;
        }

        if (drag.type === 'rotate') {
          const dx = floorPt.x - drag.origPose.x;
          const dz = floorPt.z - drag.origPose.z;
          if (Math.hypot(dx, dz) < 0.08) return;
          let nextRot = Math.atan2(dx, dz) + (drag.grabRotOffset || 0);
          if (event.shiftKey) {
            const snap = Math.PI / 12;
            nextRot = Math.round(nextRot / snap) * snap;
          }
          nextRot = normalizeBookshelfAngle(nextRot);
          const check = this.onTablePoseValidate
            ? this.onTablePoseValidate(table.id, drag.origPose.x, drag.origPose.z, nextRot)
            : { valid: true };
          const prevPose = table.toSpec();
          const nextPose = { x: drag.origPose.x, z: drag.origPose.z, rotY: nextRot };
          table.setPose(drag.origPose.x, drag.origPose.z, nextRot);
          this.tableProps?.transformItemsOnTable?.(table.id, prevPose, nextPose);
          table.setStudioGizmoState({ active: true, selected: true, invalid: !check?.valid });
          if (check?.valid) {
            drag.lastValidPose = { x: drag.origPose.x, z: drag.origPose.z, rotY: nextRot };
            drag.dirty = true;
          }
          return;
        }
        return;
      }

      const shelf = drag.shelf;
      if (!shelf) return;

      if (drag.type === 'move') {
        const tx = THREE.MathUtils.clamp(
          floorPt.x - drag.offsetX,
          -BOOKSHELF_LIMITS.maxAbsX,
          BOOKSHELF_LIMITS.maxAbsX,
        );
        const tz = THREE.MathUtils.clamp(
          floorPt.z - drag.offsetZ,
          -BOOKSHELF_LIMITS.maxAbsZ,
          BOOKSHELF_LIMITS.maxAbsZ,
        );
        const check = this.onShelfPoseValidate
          ? this.onShelfPoseValidate(shelf.id, tx, tz, drag.origPose.rotY)
          : { valid: true };
        shelf.setPose(tx, tz, drag.origPose.rotY);
        shelf.setStudioGizmoState({ active: true, selected: true, invalid: !check?.valid });
        if (drag.attachedLadderOrig && this.libraryLadder && !this.libraryLadder.userHidden) {
          const lp = computeLadderPoseOnShelf(
            shelf,
            drag.attachedLadderOrig.railOffset,
            drag.attachedLadderOrig.formId,
          );
          if (lp) {
            this.libraryLadder.setPose(lp.x, lp.z, lp.rotY, lp.attachedShelfId, lp.railOffset);
          }
        }
        if (check?.valid) {
          drag.lastValidPose = { x: tx, z: tz, rotY: drag.origPose.rotY };
          drag.dirty = true;
        }
        return;
      }

      if (drag.type === 'rotate') {
        const dx = floorPt.x - drag.origPose.x;
        const dz = floorPt.z - drag.origPose.z;
        if (Math.hypot(dx, dz) < 0.08) return;
        let nextRot = Math.atan2(dx, dz) + (drag.grabRotOffset || 0);
        if (event.shiftKey) {
          const snap = Math.PI / 12;
          nextRot = Math.round(nextRot / snap) * snap;
        }
        nextRot = normalizeBookshelfAngle(nextRot);
        const check = this.onShelfPoseValidate
          ? this.onShelfPoseValidate(shelf.id, drag.origPose.x, drag.origPose.z, nextRot)
          : { valid: true };
        shelf.setPose(drag.origPose.x, drag.origPose.z, nextRot);
        shelf.setStudioGizmoState({ active: true, selected: true, invalid: !check?.valid });
        if (drag.attachedLadderOrig && this.libraryLadder && !this.libraryLadder.userHidden) {
          const lp = computeLadderPoseOnShelf(
            shelf,
            drag.attachedLadderOrig.railOffset,
            drag.attachedLadderOrig.formId,
          );
          if (lp) {
            this.libraryLadder.setPose(lp.x, lp.z, lp.rotY, lp.attachedShelfId, lp.railOffset);
          }
        }
        if (check?.valid) {
          drag.lastValidPose = { x: drag.origPose.x, z: drag.origPose.z, rotY: nextRot };
          drag.dirty = true;
        }
        return;
      }
      return;
    }

    if (this.shelfStudioMode) {
      if (!this.domElement.contains(event.target)) {
        if (this._shelfHoverKind) {
          this._shelfHoverKind = null;
          this._updateCursorState();
        }
        return;
      }
      this._updatePointerNdc(event);
      const hit = this._pickStudioShelfHit();
      const nextKind = hit ? (hit.type === 'handle' ? 'rotate' : 'body') : null;
      if (nextKind !== this._shelfHoverKind) {
        this._shelfHoverKind = nextKind;
        this._updateCursorState();
      }
      return;
    }

    if (this._studioDrag && event.pointerId === this._studioDrag.pointerId) {
      if (event.isTrusted && event.pointerType === 'mouse' && (event.buttons & 1) === 0) {
        this._finalizeOrCancelStudioDrag(true);
        return;
      }
      this._updatePointerNdc(event);
      const floorPt = this._intersectFloorZero();
      if (!floorPt) return;

      const drag = this._studioDrag;
      const cx = THREE.MathUtils.clamp(floorPt.x, -CUSTOM_PLANTER_LIMITS.maxAbsX, CUSTOM_PLANTER_LIMITS.maxAbsX);
      const cz = THREE.MathUtils.clamp(floorPt.z, -CUSTOM_PLANTER_LIMITS.maxAbsZ, CUSTOM_PLANTER_LIMITS.maxAbsZ);
      const last = drag.points[drag.points.length - 1];
      if (!last || Math.hypot(cx - last.x, cz - last.z) >= 0.24) {
        drag.points.push({ x: cx, z: cz });
        this.fantasyFlora?.previewBrushPath?.(drag.points, this.floraBrushStyle);
      }
      return;
    }

    if (this.floraStudioMode === 'brush') {
      if (this.domElement.contains(event.target)) {
        this._updatePointerNdc(event);
      }
      this._updateCursorState();
      return;
    }

    if (this._carrierDrag && event.pointerId === this._carrierDrag.pointerId) {
      if (event.isTrusted && event.pointerType === 'mouse' && (event.buttons & 1) === 0) {
        this._finalizeOrCancelCarrierDrag(true);
        return;
      }
      this._updatePointerNdc(event);
      const drag = this._carrierDrag;
      if (drag.mode === 'book-add') {
        return;
      }
      const floorPt = this._intersectFloorZero();
      if (!floorPt) return;

      if (drag.mode === 'sheet-add') {
        const dx = floorPt.x - drag.lastX;
        const dz = floorPt.z - drag.lastZ;
        const dist = Math.hypot(dx, dz);
        const stepSpacing = 0.48;
        if (dist >= stepSpacing) {
          const steps = Math.min(6, Math.floor(dist / stepSpacing));
          const ux = dx / dist;
          const uz = dz / dist;
          for (let i = 1; i <= steps; i++) {
            const sx = drag.lastX + ux * stepSpacing * i;
            const sz = drag.lastZ + uz * stepSpacing * i;
            this.onCarrierAddSheetAt?.(sx, sz, { jitter: true });
          }
          if (dist > stepSpacing * 6.5) {
            drag.lastX = floorPt.x;
            drag.lastZ = floorPt.z;
          } else {
            drag.lastX += ux * stepSpacing * steps;
            drag.lastZ += uz * stepSpacing * steps;
          }
        }
        return;
      }

      if (drag.mode === 'sheet-clear' || drag.mode === 'book-clear') {
        if (!drag.sweeping) {
          if (Math.hypot(event.clientX - drag.downClientX, event.clientY - drag.downClientY) <= 6) {
            return;
          }
          drag.sweeping = true;
          if (!drag.hasFloorPt) {
            drag.lastX = floorPt.x;
            drag.lastZ = floorPt.z;
            drag.hasFloorPt = true;
          }
        }
        if (drag.mode === 'sheet-clear') {
          const hits = this._collectBlankSheetsAlongSegment(drag.lastX, drag.lastZ, floorPt.x, floorPt.z, 0.36);
          if (hits.length > 0) {
            this.onCarrierRemoveSheets?.(hits);
          }
        } else {
          const hits = this._collectBlankFloorBooksAlongSegment(drag.lastX, drag.lastZ, floorPt.x, floorPt.z, 0.28);
          if (hits.length > 0) {
            this.onCarrierRemoveBooks?.(hits);
          }
        }
        drag.lastX = floorPt.x;
        drag.lastZ = floorPt.z;
        return;
      }
      return;
    }

    if (this.carrierToolMode) {
      if (!this.domElement.contains(event.target)) {
        if (this._carrierHoverHit || this.hoveredSheet || this.hoveredProp) {
          this._carrierHoverHit = false;
          this._clearHoverStates();
          this._updateCursorState();
        }
        return;
      }
      this._updatePointerNdc(event);
      if (this.carrierToolMode === 'sheet-clear') {
        if (this.hoveredProp) {
          this.hoveredProp.setHovered(false);
          this.hoveredProp = null;
        }
        const blankSheet = this._pickTopBlankSheetAtPointer();
        this._carrierHoverHit = Boolean(blankSheet);
        if (this.hoveredSheet && this.hoveredSheet !== blankSheet) {
          this.hoveredSheet.setOccludedHover(false);
        }
        this.hoveredSheet = blankSheet || null;
        if (blankSheet) {
          const floorPt = this._intersectFloorZero();
          const hoverLocal = floorPt
            ? worldToSheetNormalizedLocal(blankSheet, floorPt.x, floorPt.z)
            : { nx: 0.4, nz: 0.4 };
          blankSheet.setOccludedHover(true, hoverLocal, null, false, []);
        }
      } else if (this.carrierToolMode === 'book-clear') {
        if (this.hoveredSheet) {
          this.hoveredSheet.setOccludedHover(false);
          this.hoveredSheet = null;
        }
        const blankBook = this._pickTopBlankFloorBookAtPointer();
        this._carrierHoverHit = Boolean(blankBook);
        if (this.hoveredProp && this.hoveredProp !== blankBook) {
          this.hoveredProp.setHovered(false);
        }
        this.hoveredProp = blankBook || null;
        if (blankBook) {
          blankBook.setHovered(true);
        }
      } else {
        if (this._carrierHoverHit || this.hoveredSheet || this.hoveredProp) {
          this._carrierHoverHit = false;
          this._clearHoverStates();
        }
      }
      this._updateCursorState();
      return;
    }

    if (!this.activeTarget && !this.domElement.contains(event.target)) {
      if (this.hoveredTarget) {
        this._clearHoverStates();
        this._updateCursorState();
      }
      return;
    }

    this._updatePointerNdc(event);

    if (this.activeTarget) {
      if (
        event.isTrusted &&
        event.pointerType === 'mouse' &&
        event.pointerId === this.activePointerId &&
        (event.buttons & 1) === 0
      ) {
        this._handlePointerUp(event);
        return;
      }
      const dist = Math.hypot(event.clientX - this.downScreenPos.x, event.clientY - this.downScreenPos.y);
      if (this.activeTarget.type === 'shelfBook') {
        if (dist <= 7) return;
        if (!this._promoteActiveShelfBookToFloorDrag()) return;
      } else if (dist > 5) {
        this.hasMovedBeyondClick = true;
      }

      if (this.activeTarget.type === 'oc') return;

      if (this.activeProp) {
        const prop = this.activeProp;
        if (!this.hasMovedBeyondClick) return;
        if (!prop.isDragging) {
          if (this.tableProps) this.tableProps.beginPropOrBookDrag(prop);
          else prop.beginDrag();
          this._updateCursorState();
        }
        const curBaseY = (prop.supportY || 0) + (prop.offsetY || 0) + (prop.liftHeight || 0);
        const dragY = this.propGrabPlaneY + (curBaseY - (this.propGrabBaseY ?? curBaseY));
        this.dragPlane.set(new THREE.Vector3(0, 1, 0), -dragY);
        this.raycaster.setFromCamera(this.pointerNdc, this.camera);

        if (prop.kind === 'book' && this.tableProps) {
          const hitTarget = this.tableProps.findBestBookshelfDropTarget(
            this.raycaster,
            prop,
            this.userLockedShelfPosture,
            this.activeShelfDropTarget,
          );
          if (hitTarget) {
            if (this.tableProps.getStackDescendants(prop).length > 0) {
              this.tableProps.detackUpperBooksOn(prop);
              prop.stackTowerHeight = 0;
            }
            this.activeShelfDropTarget = hitTarget;
            this.activeShelfDropSlot = hitTarget;
            if (prop.isOpen || prop.openProgress > 0.01) {
              prop.isOpen = false;
              prop.isAnimating = false;
              if (prop.flipLeafMesh) prop.flipLeafMesh.visible = false;
              gsap.killTweensOf(prop, 'openProgress');
              gsap.to(prop, {
                openProgress: 0,
                duration: 0.16,
                ease: 'power2.out',
                onUpdate: () => prop._applyOpenPose(),
              });
            }
            prop.setShelfDockTarget?.(hitTarget);
            const safeFloor = this.tableProps.clampPointOutsideBookshelf(
              hitTarget.worldCenter.x,
              hitTarget.worldCenter.z + 0.55,
              Math.max(prop.width, prop.height) * 0.52 + 0.12,
            );
            this.tableProps.moveDraggedProp(prop, safeFloor.x, safeFloor.z);
            prop.targetLiftHeight = THREE.MathUtils.clamp(
              hitTarget.worldCenter.y - prop.supportY - prop.thickness * 0.5,
              prop.dragLiftMax,
              3.0,
            );
            return;
          } else if (this.activeShelfDropTarget || this.activeShelfDropSlot) {
            this.activeShelfDropTarget = null;
            this.activeShelfDropSlot = null;
            this.userLockedShelfPosture = null;
            this.shelfWheelAccum = 0;
            this.tableProps.clearAllBookshelfPreviews();
            prop.clearShelfDockTarget?.();
          }
        } else if (this.activeShelfDropTarget || this.activeShelfDropSlot) {
          this.activeShelfDropTarget = null;
          this.activeShelfDropSlot = null;
          this.userLockedShelfPosture = null;
          this.shelfWheelAccum = 0;
          this.tableProps?.clearAllBookshelfPreviews?.();
          prop.clearShelfDockTarget?.();
        }

        if (this.raycaster.ray.intersectPlane(this.dragPlane, this.planeIntersect)) {
          const hitX = THREE.MathUtils.clamp(this.planeIntersect.x, -WORLD_INTERACT_BOUND, WORLD_INTERACT_BOUND);
          const hitZ = THREE.MathUtils.clamp(this.planeIntersect.z, -WORLD_INTERACT_BOUND, WORLD_INTERACT_BOUND);
          let nextX = THREE.MathUtils.clamp(hitX - this.propGrabOffset.x, -WORLD_INTERACT_BOUND, WORLD_INTERACT_BOUND);
          let nextZ = THREE.MathUtils.clamp(hitZ - this.propGrabOffset.y, -WORLD_INTERACT_BOUND, WORLD_INTERACT_BOUND);
          if (this.tableProps) {
            const pExt = prop.getHalfExtents?.();
            const safePos = this.tableProps.clampPointOutsideBookshelf(
              nextX,
              nextZ,
              Math.max(pExt?.hx || 0.45, pExt?.hz || 0.45) + 0.08,
            );
            nextX = THREE.MathUtils.clamp(safePos.x, -WORLD_INTERACT_BOUND, WORLD_INTERACT_BOUND);
            nextZ = THREE.MathUtils.clamp(safePos.z, -WORLD_INTERACT_BOUND, WORLD_INTERACT_BOUND);
            this.tableProps.moveDraggedProp(prop, nextX, nextZ);
            const isBook = prop.kind === 'book';
            const movingSet = isBook ? this.tableProps._getWholeStackSet(prop) : new Set([prop]);
            const carried = isBook ? this.tableProps.getStackDescendants(prop) : [];
            const combinedExt = isBook ? this.tableProps._buildCarriedCombinedExtents(prop, carried) : pExt;
            const obsTop = this.tableProps.computeMaxObstacleTopAt(movingSet, nextX, nextZ, combinedExt);
            const hurdleLift = THREE.MathUtils.clamp(
              Math.max(prop.dragLiftMax, obsTop - prop.supportY - prop.offsetY + 0.45),
              prop.dragLiftMax,
              9.5,
            );
            prop.targetLiftHeight = hurdleLift;
            for (let i = 0; i < carried.length; i++) {
              carried[i].targetLiftHeight = hurdleLift;
            }
          } else {
            prop.moveTo(nextX, nextZ);
          }
        }
        return;
      }

      if (this.activeSheet) {
        const sheet = this.activeSheet;
        const currentY = sheet.mesh.position.y;
        this.dragPlane.set(new THREE.Vector3(0, 1, 0), -currentY);
        this.raycaster.setFromCamera(this.pointerNdc, this.camera);

        if (this.raycaster.ray.intersectPlane(this.dragPlane, this.planeIntersect)) {
          const hitX = THREE.MathUtils.clamp(this.planeIntersect.x, -WORLD_INTERACT_BOUND, WORLD_INTERACT_BOUND);
          const hitZ = THREE.MathUtils.clamp(this.planeIntersect.z, -WORLD_INTERACT_BOUND, WORLD_INTERACT_BOUND);

          const stepDx = hitX - this.lastDragWorld.x;
          const stepDz = hitZ - this.lastDragWorld.y;
          this.lastDragWorld.set(hitX, hitZ);

          const cos = Math.cos(-sheet.targetRotationY);
          const sin = Math.sin(-sheet.targetRotationY);
          const armX = this.grabLocalOffset.x * cos - this.grabLocalOffset.y * sin;
          const armZ = this.grabLocalOffset.x * sin + this.grabLocalOffset.y * cos;
          const torque = armZ * stepDx - armX * stepDz;
          sheet.rotateBy(THREE.MathUtils.clamp(torque * 0.62, -0.058, 0.058));

          const nCos = Math.cos(-sheet.targetRotationY);
          const nSin = Math.sin(-sheet.targetRotationY);
          const rotArmX = this.grabLocalOffset.x * nCos - this.grabLocalOffset.y * nSin;
          const rotArmZ = this.grabLocalOffset.x * nSin + this.grabLocalOffset.y * nCos;

          let nextX = THREE.MathUtils.clamp(hitX - rotArmX, -WORLD_INTERACT_BOUND, WORLD_INTERACT_BOUND);
          let nextZ = THREE.MathUtils.clamp(hitZ - rotArmZ, -WORLD_INTERACT_BOUND, WORLD_INTERACT_BOUND);
          if (this.tableProps) {
            const safeSheet = this.tableProps.clampSheetOutsideObstacles(
              nextX,
              nextZ,
              Math.max(sheet.width, sheet.height) * 0.5 + 0.14,
            );
            nextX = safeSheet.x;
            nextZ = safeSheet.z;
          }
          sheet.moveTo(nextX, nextZ);

          if (!sheet.isExtracting && sheet.passLayer === 4 && this.tableProps) {
            const obsTop = this.tableProps.computeMaxObstacleTopAt(null, nextX, nextZ, {
              hx: sheet.width * 0.5,
              hz: sheet.height * 0.5,
            });
            sheet.targetLiftHeight = THREE.MathUtils.clamp(
              Math.max(SCENE_CONFIG.sheets.dragLiftY, obsTop - sheet.getRestY() + 0.18),
              SCENE_CONFIG.sheets.dragLiftY,
              9.5,
            );
          }

          if (sheet.isExtracting && this.extractionClosure) {
            const activeBlockers = [];
            const activeSet = new Set();
            const extractThreshold = 0.042;
            for (const upper of this.extractionClosure) {
              if (upper.passLayer === 4) continue;
              const info = getSheetOverlapInfo(sheet, upper, extractThreshold);
              if (info) {
                activeBlockers.push({ sheet: upper, info });
                activeSet.add(upper);
              }
            }
            for (let i = 0; i < this.sheets.length; i++) {
              const other = this.sheets[i];
              if (other === sheet || activeSet.has(other) || other.passLayer === 4) continue;
              if (other.passLayer <= sheet.passLayer) continue;
              const info = getSheetOverlapInfo(sheet, other, extractThreshold);
              if (info) {
                activeBlockers.push({ sheet: other, info });
                activeSet.add(other);
              }
            }

            const propOrOcBlocked = this.tableProps
              ? sheet.passLayer === 1
                ? this.tableProps.isSheetCoveredByAnyPropOrOc(sheet, this.ocCenterpiece)
                : this.tableProps.isSheetCoveredBySolidObstacle(sheet, this.ocCenterpiece)
              : false;

            if (activeBlockers.length === 0 && !propOrOcBlocked) {
              this.extractionClosure = null;
              this.bringToTop(sheet);
              sheet.landingPass = 3;
              sheet.propSupportBoostY = 0;
              sheet.setRenderPass(4);
              sheet.updateExtractionLift(0, null, null);
            } else {
              const occFactor = Math.max(0.12, this._computeOcclusionFactor(sheet, activeBlockers, propOrOcBlocked));
              const freedom = computeSheetCornerFreedom(sheet, activeBlockers);
              sheet.updateExtractionLift(occFactor, freedom, activeBlockers);

              if (activeBlockers.length > 0) {
                const dirLen = Math.hypot(stepDx, stepDz);
                const ndx = dirLen > 0.004 ? stepDx / dirLen : 0;
                const ndz = dirLen > 0.004 ? stepDz / dirLen : 0;
                const dragActive = dirLen > 0.008;

                activeBlockers.sort((a, b) => a.sheet.stackIndex - b.sheet.stackIndex);
                let sumCx = 0;
                let sumCz = 0;
                const upperCount = Math.min(4, activeBlockers.length);
                for (let i = 0; i < upperCount; i++) {
                  sumCx += activeBlockers[i].info.overlapCenterX;
                  sumCz += activeBlockers[i].info.overlapCenterZ;
                }
                const sharedContact = { x: sumCx / upperCount, z: sumCz / upperCount };

                for (let i = 0; i < upperCount; i++) {
                  const { sheet: upper } = activeBlockers[i];
                  upper.applyCoveringDisturbance(
                    0.55 + 0.3 * occFactor + i * 0.04,
                    ndx * 0.052,
                    ndz * 0.052,
                    ndz * 0.015,
                    -ndx * 0.015,
                    sharedContact,
                    i * 0.0028,
                  );
                  if (dragActive && !upper.isSpecialEntry) {
                    const tugX = THREE.MathUtils.clamp(upper.targetPos.x + stepDx * 0.032, -WORLD_INTERACT_BOUND, WORLD_INTERACT_BOUND);
                    const tugZ = THREE.MathUtils.clamp(upper.targetPos.y + stepDz * 0.032, -WORLD_INTERACT_BOUND, WORLD_INTERACT_BOUND);
                    upper.moveTo(tugX, tugZ);
                  }
                }
              }
              computeLocalRestHeights(this.sheets);
            }
          } else {
            this._applyDragWakeOrLandingRipple(sheet, nextX, nextZ, 0.24, 4);
          }
        }
        return;
      }
    }

    const hit = this._pickTopTarget();
    if (!hit) {
      this._clearHoverStates();
      this.hasHoverWorld = false;
      this._updateCursorState();
      return;
    }

    let sweepSpeed = 0.4;
    if (this.hasHoverWorld) {
      sweepSpeed = Math.hypot(hit.point.x - this.lastHoverWorld.x, hit.point.z - this.lastHoverWorld.y) * 14;
    }
    this.lastHoverWorld.set(hit.point.x, hit.point.z);
    this.hasHoverWorld = true;

    if (hit.type === 'shelfBook') {
      if (this.hoveredSheet) {
        this.hoveredSheet.setOccludedHover(false);
        this.hoveredSheet = null;
      }
      if (this.hoveredProp) {
        this.hoveredProp.setHovered(false);
        this.hoveredProp = null;
      }
      if (this.hoveredShelfBook !== hit.item) {
        this.hoveredShelfBook?.setHovered(false);
        this.hoveredShelfBook = hit.item;
      }
      this.hoveredShelfBook.setHovered(true);
      this.hoveredTarget = hit;
      this.onEntryHoverChange?.(null);
      this._updateCursorState();
      return;
    }

    if (this.hoveredShelfBook) {
      this.hoveredShelfBook.setHovered(false);
      this.hoveredShelfBook = null;
    }

    if (hit.type === 'prop') {
      if (this.hoveredSheet) {
        this.hoveredSheet.setOccludedHover(false);
        this.hoveredSheet = null;
      }
      if (this.hoveredProp !== hit.item) {
        this.hoveredProp?.setHovered(false);
        this.hoveredProp = hit.item;
      }
      this.hoveredProp.setHovered(true);
      this.hoveredTarget = hit;
      this.onEntryHoverChange?.(null);
      this._updateCursorState();
      return;
    }

    if (hit.type === 'oc') {
      this._clearHoverStates();
      this.hoveredTarget = hit;
      this._updateCursorState();
      return;
    }

    if (this.hoveredProp) {
      this.hoveredProp.setHovered(false);
      this.hoveredProp = null;
    }
    const hitSheet = hit.item;
    if (hitSheet !== this.hoveredSheet) {
      this.hoveredSheet?.setOccludedHover(false);
      this.hoveredSheet = hitSheet;
    }
    this.hoveredTarget = hit;

    const hoverLocal = worldToSheetNormalizedLocal(hitSheet, hit.point.x, hit.point.z);
    const covering = getCoveringSheets(hitSheet, this.sheets, 0.015);
    const freedom = computeSheetCornerFreedom(hitSheet, covering);
    const isOccluded = covering.length > 0;

    hitSheet.setOccludedHover(true, hoverLocal, freedom, isOccluded, covering);
    this._applyCoveringHoverLinkage(covering, hit.point);
    this._applyNeighborHoverBreeze(hitSheet, covering, hit.point.x, hit.point.z, sweepSpeed);
    this._emitEntryHover(hitSheet);
    this._updateCursorState();
  }

  _handlePointerUp(event) {
    if (this.isPanDragging && event.pointerId === this.panPointerId) {
      this._endPanDrag(event.pointerId);
      this._updateCursorState();
      return;
    }

    if (this.isOrbitDragging && event.pointerId === this.orbitPointerId) {
      this.isOrbitDragging = false;
      this.orbitPointerId = null;
      this._updateCursorState();
      return;
    }

    if (this._shelfDrag && event.pointerId === this._shelfDrag.pointerId) {
      this._finalizeOrCancelShelfDrag(event.type !== 'pointercancel');
      return;
    }

    if (this._studioDrag && event.pointerId === this._studioDrag.pointerId) {
      this._finalizeOrCancelStudioDrag(event.type !== 'pointercancel');
      return;
    }

    if (this._carrierDrag && event.pointerId === this._carrierDrag.pointerId) {
      this._finalizeOrCancelCarrierDrag(event.type !== 'pointercancel');
      return;
    }

    if (!this.activeTarget) return;
    const elapsedMs = performance.now() - this.downTime;
    const target = this.activeTarget;

    try {
      if (this.domElement.hasPointerCapture(event.pointerId)) {
        this.domElement.releasePointerCapture(event.pointerId);
      }
    } catch {
      // ignore
    }

    if (target.type === 'oc') {
      if (!this.hasMovedBeyondClick && elapsedMs < 380) {
        this.ocCenterpiece?.triggerGentleTouch();
      }
      this.activeTarget = null;
      this.activePointerId = null;
      this._updateCursorState();
      return;
    }

    if (target.type === 'shelfBook') {
      this.activeTarget = null;
      this.activePointerId = null;
      if (!this.hasMovedBeyondClick && elapsedMs < 2500) {
        this.onBookClick?.(target.item, target.point.x, target.point.z);
      }
      this._updateCursorState();
      return;
    }

    if (target.type === 'prop') {
      const prop = target.item;
      const wasDragged = prop.isDragging || this.hasMovedBeyondClick;
      const dropTarget = this.activeShelfDropTarget || this.activeShelfDropSlot;
      this.activeShelfDropTarget = null;
      this.activeShelfDropSlot = null;
      this.userLockedShelfPosture = null;
      this.shelfWheelAccum = 0;
      this.tableProps?.clearAllBookshelfPreviews?.();
      this.activeTarget = null;
      this.activeProp = null;
      this.activePointerId = null;

      if (
        wasDragged &&
        dropTarget &&
        prop.kind === 'book' &&
        this.tableProps?.shelveBookIntoTargetAnimated?.(prop, dropTarget, () => {
          this.refreshInteractiveTargets();
          computeLocalRestHeights(this.sheets);
          this._updateCursorState();
        })
      ) {
        this._updateCursorState();
        return;
      }

      prop.clearShelfDockTarget?.();

      if (!wasDragged && elapsedMs < 380) {
        if (prop.kind === 'book') {
          prop.handleClick(this.downWorldPos.x, this.downWorldPos.y, this.tableProps, {
            hasBookContent: this.hasBookContent,
            onOpenBook: (bookObj, wx, wz) => this.onBookClick?.(bookObj, wx, wz),
          });
        } else {
          prop.triggerClickFeedback();
        }
      } else if (prop.isDragging) {
        if (this.tableProps) {
          this.tableProps.finishPropOrBookDrag(prop);
        } else {
          prop.glideAndDrop(prop.targetPos.x, prop.targetPos.y, 0);
        }
      }
      this._updateCursorState();
      return;
    }

    const releasedSheet = this.activeSheet;
    const wasExtracting = releasedSheet.isExtracting && this.extractionClosure !== null;
    this.activeTarget = null;
    this.activeSheet = null;
    this.activePointerId = null;

    if (!this.hasMovedBeyondClick && elapsedMs < 360) {
      this.extractionClosure = null;
      if (releasedSheet.isSpecialEntry) {
        const keepPass = releasedSheet.passLayer === 3 ? 3 : 1;
        releasedSheet.landingPass = keepPass;
        releasedSheet.endDrag();
        this.bringToTop(releasedSheet);
        releasedSheet.setRenderPass(keepPass);
        releasedSheet.triggerPortalPulse();
        this.onSheetClick?.(releasedSheet);
      } else if (wasExtracting) {
        this._animatePhysicalPullToTop(releasedSheet, () => {
          if (releasedSheet.hasContent) releasedSheet.triggerPortalPulse();
          this.onSheetClick?.(releasedSheet);
        });
      } else {
        releasedSheet.endDrag();
        this.bringToTop(releasedSheet);
        computeLocalRestHeights(this.sheets);
        if (releasedSheet.hasContent) releasedSheet.triggerPortalPulse();
        this.onSheetClick?.(releasedSheet);
      }
      this._updateCursorState();
      return;
    }

    this.extractionClosure = null;
    if (releasedSheet.passLayer === 4) {
      const glideX = releasedSheet.targetPos.x + releasedSheet.velocity.x * 0.045;
      const glideZ = releasedSheet.targetPos.y + releasedSheet.velocity.y * 0.045;
      let landX = THREE.MathUtils.clamp(glideX, -WORLD_INTERACT_BOUND, WORLD_INTERACT_BOUND);
      let landZ = THREE.MathUtils.clamp(glideZ, -WORLD_INTERACT_BOUND, WORLD_INTERACT_BOUND);
      if (this.tableProps) {
        const landed = this.tableProps.resolveSheetLandingPosition(releasedSheet, landX, landZ);
        landX = THREE.MathUtils.clamp(landed.x, -WORLD_INTERACT_BOUND, WORLD_INTERACT_BOUND);
        landZ = THREE.MathUtils.clamp(landed.z, -WORLD_INTERACT_BOUND, WORLD_INTERACT_BOUND);
      }
      releasedSheet.landingPass = 3;
      releasedSheet.propSupportBoostY = this.tableProps
        ? this.tableProps.computeSheetLowPropSupportY(releasedSheet, landX, landZ)
        : 0;
      releasedSheet.moveTo(landX, landZ);
      releasedSheet.endDrag(false);
    } else {
      releasedSheet.landingPass = releasedSheet.passLayer;
      const stopX = THREE.MathUtils.clamp(
        releasedSheet.currentPos.x + releasedSheet.velocity.x * 0.015,
        -WORLD_INTERACT_BOUND,
        WORLD_INTERACT_BOUND,
      );
      const stopZ = THREE.MathUtils.clamp(
        releasedSheet.currentPos.y + releasedSheet.velocity.y * 0.015,
        -WORLD_INTERACT_BOUND,
        WORLD_INTERACT_BOUND,
      );
      releasedSheet.moveTo(stopX, stopZ);
      const currentCovering = getCoveringSheets(releasedSheet, this.sheets, 0.015);
      const hasCover = currentCovering.length > 0;
      const freedom = computeSheetCornerFreedom(releasedSheet, currentCovering);
      releasedSheet.updateFreedomMask(freedom, hasCover, currentCovering);
      releasedSheet.endDrag(hasCover);
    }
    computeLocalRestHeights(this.sheets);
    this._updateCursorState();
  }

  _animatePhysicalPullToTop(sheet, onFinished = null) {
    const covering = getCoveringSheets(sheet, this.sheets, 0.015);
    let pushX = 0;
    let pushZ = 0;
    for (const c of covering) {
      pushX -= c.info.sepAxisX;
      pushZ -= c.info.sepAxisZ;
    }
    const len = Math.hypot(pushX, pushZ);
    const dirX = len > 0.001 ? pushX / len : 0.7;
    const dirZ = len > 0.001 ? pushZ / len : 0.7;

    const origX = sheet.targetPos.x;
    const origZ = sheet.targetPos.y;
    const rawOutX = THREE.MathUtils.clamp(origX + dirX * 0.95, -WORLD_INTERACT_BOUND, WORLD_INTERACT_BOUND);
    const rawOutZ = THREE.MathUtils.clamp(origZ + dirZ * 0.95, -WORLD_INTERACT_BOUND, WORLD_INTERACT_BOUND);
    const safeOut = this.tableProps
      ? this.tableProps.resolveSheetLandingPosition(sheet, rawOutX, rawOutZ)
      : { x: rawOutX, z: rawOutZ };

    sheet.endDrag();
    gsap.to(sheet.targetPos, {
      x: safeOut.x,
      y: safeOut.z,
      duration: 0.24,
      ease: 'power2.out',
      onComplete: () => {
        this.bringToTop(sheet);
        sheet.landingPass = 3;
        sheet.setRenderPass(4);
        const landed = this.tableProps
          ? this.tableProps.resolveSheetLandingPosition(sheet, origX, origZ)
          : { x: origX, z: origZ };
        sheet.propSupportBoostY = this.tableProps
          ? this.tableProps.computeSheetLowPropSupportY(sheet, landed.x, landed.z)
          : 0;
        gsap.to(sheet.targetPos, {
          x: landed.x,
          y: landed.z,
          duration: 0.34,
          ease: 'power2.inOut',
          onComplete: () => {
            sheet.endDrag();
            computeLocalRestHeights(this.sheets);
            onFinished?.();
          },
        });
      },
    });
  }

  _handleWheel(event) {
    if (!this.enabled) return;
    if (this._isInteractiveUiTarget(event.target)) return;
    if (event.ctrlKey || event.metaKey) {
      event.preventDefault();
    }
    const primaryDelta =
      event.shiftKey && Math.abs(event.deltaY) < 0.001 && Math.abs(event.deltaX) > 0.001
        ? event.deltaX
        : event.deltaY;
    const raw =
      event.deltaMode === 1
        ? primaryDelta * 32
        : event.deltaMode === 2
          ? primaryDelta * 320
          : primaryDelta;
    const ticks = THREE.MathUtils.clamp(raw / 100, -2.5, 2.5);
    if (Math.abs(ticks) < 0.001) return;

    event.preventDefault();
    this._updatePointerNdc(event);

    if (event.ctrlKey || event.metaKey || event.altKey) {
      const mm = this.sceneManager?.adjustFocalLengthByWheel?.(-ticks);
      this.onFocalLengthChange?.(mm);
      return;
    }

    if (this.shelfStudioMode && event.shiftKey && !this._shelfDrag && this.onShelfWheelRotate) {
      const stepRad = (ticks > 0 ? 1 : -1) * (Math.PI / 12);
      if (this.onShelfWheelRotate(stepRad)) {
        return;
      }
    }

    if (
      event.shiftKey &&
      !this.activeSheet &&
      !this.activeProp &&
      this.activeTarget?.type !== 'shelfBook' &&
      !this._studioDrag &&
      !this._shelfDrag
    ) {
      this.sceneManager?.adjustPitchByWheel?.(-ticks);
      return;
    }

    // 1. 正在按住或拖动散页时：滚轮围绕散页中心旋转，同时反向保持世界抓取点力臂连续
    if (this.activeSheet) {
      this.hasMovedBeyondClick = true;
      const sheet = this.activeSheet;
      const deltaAngle = ticks * 0.16;
      const curCos = Math.cos(sheet.targetRotationY);
      const curSin = Math.sin(sheet.targetRotationY);
      const armX = this.grabLocalOffset.x * curCos + this.grabLocalOffset.y * curSin;
      const armZ = -this.grabLocalOffset.x * curSin + this.grabLocalOffset.y * curCos;

      sheet.rotateBy(deltaAngle);

      const nextCos = Math.cos(sheet.targetRotationY);
      const nextSin = Math.sin(sheet.targetRotationY);
      this.grabLocalOffset.set(
        armX * nextCos - armZ * nextSin,
        armX * nextSin + armZ * nextCos,
      );
      this._applyDragWakeOrLandingRipple(sheet, sheet.currentPos.x, sheet.currentPos.y, 0.16, 3);
      return;
    }

    if (this.activeTarget?.type === 'shelfBook') {
      this._promoteActiveShelfBookToFloorDrag();
      if (this.activeProp?.kind === 'book' && !this.activeShelfDropTarget && this.tableProps) {
        this.raycaster.setFromCamera(this.pointerNdc, this.camera);
        const initTarget = this.tableProps.findBestBookshelfDropTarget(
          this.raycaster,
          this.activeProp,
          this.userLockedShelfPosture,
          null,
        );
        if (initTarget) {
          this.activeShelfDropTarget = initTarget;
          this.activeShelfDropSlot = initTarget;
          this.activeProp.setShelfDockTarget?.(initTarget);
        }
      }
    }

    // 2. 正在按住或拖动精装书本 / 装饰性物件 / 手稿纸叠时：
    //    若悬停在书架槽位上则滚轮切换竖立/左斜靠/右斜靠/横放等姿态预览；在地面上则控制旋转角度
    if (this.activeProp) {
      this.hasMovedBeyondClick = true;
      if (!this.activeProp.isDragging) {
        if (this.tableProps) this.tableProps.beginPropOrBookDrag(this.activeProp);
        else this.activeProp.beginDrag();
        this._updateCursorState();
      }

      if (this.activeProp.kind === 'book' && this.activeShelfDropTarget && this.tableProps) {
        this.shelfWheelAccum += ticks;
        if (Math.abs(this.shelfWheelAccum) < 0.55) return;
        const stepDir = this.shelfWheelAccum > 0 ? 1 : -1;
        this.shelfWheelAccum = 0;

        const valid = this.activeShelfDropTarget.validPostures;
        if (Array.isArray(valid) && valid.length > 1) {
          const curIdx = valid.indexOf(this.activeShelfDropTarget.posture);
          const baseIdx = curIdx >= 0 ? curIdx : 0;
          const nextIdx = (baseIdx + stepDir + valid.length) % valid.length;
          this.userLockedShelfPosture = valid[nextIdx];

          this.raycaster.setFromCamera(this.pointerNdc, this.camera);
          const updated = this.tableProps.findBestBookshelfDropTarget(
            this.raycaster,
            this.activeProp,
            this.userLockedShelfPosture,
            this.activeShelfDropTarget,
          );
          if (updated) {
            this.activeShelfDropTarget = updated;
            this.activeShelfDropSlot = updated;
            this.activeProp.setShelfDockTarget?.(updated);
          }
        }
        return;
      }

      const deltaAngle = ticks * 0.16;
      if (this.tableProps) {
        this.tableProps.rotateDraggedProp(this.activeProp, deltaAngle);
      } else {
        this.activeProp.targetRotationY += deltaAngle;
      }
      return;
    }

    // 3. 页面任意处自由滚动：沿当前受约束视角射线推进放大或拉远（严格受安全俯仰角下限保护）
    this.dragPlane.set(new THREE.Vector3(0, 1, 0), 0);
    this.raycaster.setFromCamera(this.pointerNdc, this.camera);
    let cursorWorldX = 0;
    let cursorWorldZ = 0;
    if (this.raycaster.ray.intersectPlane(this.dragPlane, this.planeIntersect)) {
      cursorWorldX = this.planeIntersect.x;
      cursorWorldZ = this.planeIntersect.z;
    }
    this.sceneManager?.applyWheelZoom?.(-ticks, cursorWorldX, cursorWorldZ);
  }

  _handlePointerLeave() {
    this.hasHoverWorld = false;
    if (
      !this.activeTarget &&
      !this.isOrbitDragging &&
      !this.isPanDragging &&
      !this._studioDrag &&
      !this._shelfDrag &&
      !this._carrierDrag
    ) {
      this._shelfHoverKind = null;
      this._carrierHoverHit = false;
      this._clearHoverStates();
      this._updateCursorState();
    }
  }

  resetAllSheets() {
    this.extractionClosure = null;
    this.sheets.forEach((sheet, idx) => {
      sheet.returnHome((idx % 12) * 0.015);
      sheet.setStackIndex(sheet.homeStackIndex);
    });
    computeLocalRestHeights(this.sheets);
  }

  dispose() {
    this._finalizeOrCancelStudioDrag(false);
    this._finalizeOrCancelShelfDrag(false);
    this._finalizeOrCancelCarrierDrag(false);
    this._shelfHoverKind = null;
    this._carrierHoverHit = false;
    this._endPanDrag();
    this._abortActiveEntityInteraction();
    this.isOrbitDragging = false;
    this.orbitPointerId = null;
    this._updateCursorState();
    window.removeEventListener('pointermove', this._onPointerMove);
    window.removeEventListener('pointerdown', this._onPointerDown);
    window.removeEventListener('pointerup', this._onPointerUp);
    window.removeEventListener('pointercancel', this._onPointerUp);
    window.removeEventListener('mousedown', this._onMouseDown);
    window.removeEventListener('auxclick', this._onAuxClick);
    window.removeEventListener('blur', this._onWindowBlur);
    window.removeEventListener('keydown', this._onKeyDown);
    window.removeEventListener('keyup', this._onKeyUp);
    this.domElement.removeEventListener('pointerleave', this._onPointerLeave);
    window.removeEventListener('wheel', this._onWheel);
    window.removeEventListener('contextmenu', this._onContextMenu);
  }
}
