import * as THREE from 'three';
import { setObjectLayerPass } from '../scene/SceneManager.js';
import {
  BOOK_VARIANT_IDS,
  UPRIGHT_BASIS_QUAT,
  buildShelfBookVariantGeometriesMap,
  getBookVariantProfile,
} from './bookAnatomy.js';
import {
  BOOKSHELF_BOOK_ARRANGEMENTS,
  BOOKSHELF_BOOK_DENSITIES,
  BOOKSHELF_FINISH_IDS,
  BOOKSHELF_LIMITS,
  BOOKSHELF_STYLE_IDS,
  BOOKSHELF_STYLE_META,
  computeBookshelfDimensions,
  normalizeBookshelfAngle,
  sanitizeShelfBookManifest,
} from './bookshelfCustomContract.js';
import {
  buildBookshelfArchitectureMeshes,
  createBookshelfStudioGizmo,
} from './gosickBookshelfStyles.js';

const SHELF_POSTURES = ['upright', 'leanLeft', 'leanRight', 'flat'];

const POSTURE_LEAN_RAD = 0.18;
const COMPARTMENT_GAP = 0.011;
const TOP_ROW_MARGIN_X = 0.14;
const TOP_ROW_GAP_Y = 0.006;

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

const SHELF_LIGHT_TARGETS = {
  afternoon: { color: 0xffe4bc, intensity: 0.46 },
  dusk: { color: 0xffa252, intensity: 0.92 },
  night: { color: 0xffb166, intensity: 1.24 },
  morning: { color: 0xffeed3, intensity: 0.52 },
};

const SHELF_PULSE_GOLD = new THREE.Color('#ebb04e');

function getPostureRotationZ(posture, naturalTiltZ = 0) {
  if (posture === 'leanLeft') return POSTURE_LEAN_RAD;
  if (posture === 'leanRight') return -POSTURE_LEAN_RAD;
  if (posture === 'flat') return Math.PI * 0.5;
  return naturalTiltZ || 0;
}

function getBoxHalfAABB(hx, hy, theta) {
  const c = Math.abs(Math.cos(theta));
  const s = Math.abs(Math.sin(theta));
  return {
    halfW: hx * c + hy * s,
    halfH: hx * s + hy * c,
  };
}

/**
 * 解析计算 2D 旋转矩形 b 紧靠矩形 a 右侧且不穿插的最小水平中心 x
 */
function compute2DSATRightBound(a, b, gap) {
  const phxA = a.hx + gap * 0.5;
  const phyA = a.hy + gap * 0.5;
  const phxB = b.hx + gap * 0.5;
  const phyB = b.hy + gap * 0.5;

  const cosA = Math.cos(a.theta);
  const sinA = Math.sin(a.theta);
  const cosB = Math.cos(b.theta);
  const sinB = Math.sin(b.theta);

  const uAx = cosA;
  const uAy = sinA;
  const vAx = -sinA;
  const vAy = cosA;
  const uBx = cosB;
  const uBy = sinB;
  const vBx = -sinB;
  const vBy = cosB;

  const axes = [
    [uAx, uAy],
    [vAx, vAy],
    [uBx, uBy],
    [vBx, vBy],
  ];
  const dy = b.cy - a.cy;
  let forbStart = -Infinity;
  let forbEnd = Infinity;

  for (let k = 0; k < 4; k++) {
    let lx = axes[k][0];
    let ly = axes[k][1];
    const rA = Math.abs(uAx * lx + uAy * ly) * phxA + Math.abs(vAx * lx + vAy * ly) * phyA;
    const rB = Math.abs(uBx * lx + uBy * ly) * phxB + Math.abs(vBx * lx + vBy * ly) * phyB;
    const R = rA + rB;

    if (Math.abs(lx) < 1e-6) {
      if (Math.abs(ly * dy) >= R - 1e-7) {
        return -Infinity;
      }
      continue;
    }
    if (lx < 0) {
      lx = -lx;
      ly = -ly;
    }
    const mid = a.cx - (ly * dy) / lx;
    const half = R / lx;
    const lo = mid - half;
    const hi = mid + half;
    if (lo > forbStart) forbStart = lo;
    if (hi < forbEnd) forbEnd = hi;
    if (forbStart >= forbEnd - 1e-7) {
      return -Infinity;
    }
  }
  return forbEnd;
}

/**
 * 将木板级排版项聚合成水平书列（相邻木板平叠书籍自动垂直归叠，超高则顺延分列）
 */
function buildPlankColumns(plankItems, floorY, ceilingY) {
  const maxStackH = Math.max(0.8, ceilingY - floorY - 0.14);
  const cols = [];
  let flatStackItems = [];
  let flatStackThick = 0;

  const flushFlatStack = () => {
    if (flatStackItems.length === 0) return;
    let accumY = floorY;
    let maxHalfW = 0;
    const boxes = [];
    for (let i = 0; i < flatStackItems.length; i++) {
      const it = flatStackItems[i];
      const bw = it.dimW;
      const bh = it.dimH;
      const cy = accumY + bw * 0.5;
      accumY += bw + 0.002;
      maxHalfW = Math.max(maxHalfW, bh * 0.5);
      boxes.push({
        item: it,
        cx: 0,
        cy,
        hx: bw * 0.5,
        hy: bh * 0.5,
        theta: Math.PI * 0.5,
        halfW: bh * 0.5,
        halfH: bw * 0.5,
        zOffset: it.isInitialBook ? (i % 2 === 0 ? 0.02 : -0.02) : 0,
      });
    }
    cols.push({
      isFlatStack: true,
      items: [...flatStackItems],
      boxes,
      maxHalfW,
      maxY: accumY,
      cx: 0,
      minX: 0,
      maxX: 0,
    });
    flatStackItems = [];
    flatStackThick = 0;
  };

  for (let i = 0; i < plankItems.length; i++) {
    const it = plankItems[i];
    if (it.posture === 'flat') {
      if (flatStackItems.length > 0 && flatStackThick + it.dimW > maxStackH) {
        flushFlatStack();
      }
      flatStackItems.push(it);
      flatStackThick += it.dimW + 0.002;
    } else {
      flushFlatStack();
      const theta = getPostureRotationZ(it.posture, it.naturalTiltZ);
      const { halfW, halfH } = getBoxHalfAABB(it.dimW * 0.5, it.dimH * 0.5, theta);
      const cy = floorY + halfH;
      cols.push({
        isFlatStack: false,
        items: [it],
        boxes: [
          {
            item: it,
            cx: 0,
            cy,
            hx: it.dimW * 0.5,
            hy: it.dimH * 0.5,
            theta,
            halfW,
            halfH,
            zOffset: 0,
          },
        ],
        maxHalfW: halfW,
        maxY: cy + halfH,
        cx: 0,
        minX: 0,
        maxX: 0,
      });
    }
  }
  flushFlatStack();
  return cols;
}

/**
 * 大图书馆级欧式古典 / GOSICK 哥特多款式可定制书架（1:1 真实世界尺度 + 多姿态物理排版引擎）
 */
export class ClassicalBookshelf {
  constructor(scene, textures, options = {}) {
    this.id = options.id || 'shelf-nw';
    this.titlePrefix = options.titlePrefix || '西翼书架';
    this.seed = options.seed ?? 1908;
    this.x = options.x ?? -3.35;
    this.z = options.z ?? -3.84;
    this.rotationY = normalizeBookshelfAngle(options.rotationY ?? options.rotY ?? 0.14);

    this.styleId = BOOKSHELF_STYLE_IDS.includes(options.styleId) ? options.styleId : 'imperial';
    const styleMeta = BOOKSHELF_STYLE_META[this.styleId] || BOOKSHELF_STYLE_META.imperial;
    this.finishId = BOOKSHELF_FINISH_IDS.includes(options.finishId)
      ? options.finishId
      : styleMeta.defaultFinish || 'walnut';
    this.bays = Math.min(BOOKSHELF_LIMITS.maxBays, Math.max(BOOKSHELF_LIMITS.minBays, Math.round(options.bays ?? 2)));
    this.tiers = Math.min(BOOKSHELF_LIMITS.maxTiers, Math.max(BOOKSHELF_LIMITS.minTiers, Math.round(options.tiers ?? 4)));
    this.hasRail = typeof options.hasRail === 'boolean' ? options.hasRail : Boolean(styleMeta.defaultHasRail);
    this.bookDensity = BOOKSHELF_BOOK_DENSITIES.includes(options.bookDensity) ? options.bookDensity : 'classic';
    this.bookArrangement = BOOKSHELF_BOOK_ARRANGEMENTS.includes(options.bookArrangement)
      ? options.bookArrangement
      : 'mixed';
    this._initialManifest = Array.isArray(options.shelfBookManifest)
      ? sanitizeShelfBookManifest(options.shelfBookManifest)
      : null;
    this._hasCustomManifest = Array.isArray(this._initialManifest);

    this.dims = computeBookshelfDimensions({
      bays: this.bays,
      tiers: this.tiers,
      styleId: this.styleId,
      depth: options.depth ?? BOOKSHELF_LIMITS.defaultDepth,
    });
    this.width = options.width ?? this.dims.width;
    this.depth = options.depth ?? this.dims.depth;
    this.height = options.height ?? this.dims.height;
    this.totalHeight = this.dims.totalHeight;
    this.deletedBookSet = options.deletedBookSet || new Set();

    this.group = new THREE.Group();
    this.group.name = `classical-tall-bookshelf-${this.id}`;
    this.group.position.set(this.x, 0, this.z);
    this.group.rotation.y = this.rotationY;

    this.shelfBooks = [];
    this.compartmentsGrid = [];
    this.slotGhostGroup = null;
    this.slotGhostMat = null;
    this.studioGizmo = null;
    this._studioState = { active: false, selected: false, invalid: false };
    this.previewState = null;
    this._ghostPulseTime = 0;
    this._ownedTextures = [];
    this._currentLightIntensity = 0.46;
    this._targetLightIntensity = 0.46;
    this._currentLightColor = new THREE.Color(0xffe4bc);
    this._targetLightColor = new THREE.Color(0xffe4bc);
    this.shelfFillLight = null;
    this._bookFactories = null;
    this._variantGeos = null;
    this._textures = textures;
    this._currentTimeId = 'afternoon';
    this._nextPoolSeq = 1;
    this.userHidden = false;

    this._buildArchitecture(textures);
    setObjectLayerPass(this.group, 2);
    if (this.shelfFillLight) {
      this.shelfFillLight.layers.set(2);
    }
    if (this.slotGhostGroup) {
      this.slotGhostGroup.layers.enable(2);
      this.slotGhostGroup.layers.enable(4);
      this.slotGhostGroup.traverse((child) => {
        child.layers.enable(2);
        child.layers.enable(4);
      });
    }
    if (this.studioGizmo?.root) {
      setObjectLayerPass(this.studioGizmo.root, 4);
    }
    this._syncAllShelfBookWorldPositions();
    scene?.add?.(this.group);
  }

  _buildArchitecture(textures) {
    const rng = createRng(this.seed);
    const D = this.depth;
    const shelfYs = this.dims.shelfYs;
    const compartments = this.dims.compartmentSpans;

    const { plaqueTex, mats } = buildBookshelfArchitectureMeshes({
      targetGroup: this.group,
      textures,
      dims: this.dims,
      styleId: this.styleId,
      finishId: this.finishId,
      hasRail: this.hasRail,
    });
    if (plaqueTex) {
      this._ownedTextures.push(plaqueTex);
    }
    const woodMat = mats.wood;
    const bronzeMat = mats.bronze;

    const addBox = (w, h, d, x, y, z, mat = woodMat, castShadow = true, parent = this.group, isSolid = true) => {
      const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
      mesh.position.set(x, y, z);
      mesh.castShadow = castShadow;
      mesh.receiveShadow = true;
      if (isSolid) mesh.userData.isBookshelfSolid = true;
      parent.add(mesh);
      return mesh;
    };

    // 7. 5 种装帧解剖变体 + 7 种低饱和手绘封面色系（与地面 InteractiveBook 1:1 同构）
    const bookPalettes = [
      { paletteKey: 'emerald', coverTint: '#ffffff', ribbonColor: '#7d282b' },
      { paletteKey: 'burgundy', coverTint: '#ffffff', ribbonColor: '#8d6c3c' },
      { paletteKey: 'prussian', coverTint: '#ffffff', ribbonColor: '#8d6c3c' },
      { paletteKey: 'bronze', coverTint: '#ffffff', ribbonColor: '#6d2326' },
      { paletteKey: 'plum', coverTint: '#ffffff', ribbonColor: '#9a7b4c' },
      { paletteKey: 'celadon', coverTint: '#ffffff', ribbonColor: '#8f473e' },
      { paletteKey: 'vellum', coverTint: '#ffffff', ribbonColor: '#863733' },
      { paletteKey: 'burgundy', coverTint: '#ede2d8', ribbonColor: '#6d2326' },
      { paletteKey: 'plum', coverTint: '#f0e7ec', ribbonColor: '#9a7b4c' },
      { paletteKey: 'bronze', coverTint: '#f2e8da', ribbonColor: '#8d6c3c' },
    ];

    const initCovers = textures.timeAssets?.[this._currentTimeId]?.covers || textures.timeAssets?.afternoon?.covers || {};
    const BASE_BD = 0.92;
    const BASE_BH = 1.18;
    const BASE_BW = 0.24;
    const variantGeos = buildShelfBookVariantGeometriesMap(BASE_BD, BASE_BH, BASE_BW);
    this._variantGeos = variantGeos;

    const resolveVariantCover = (coversMap, paletteKey, variantId) => {
      const entry = coversMap?.[paletteKey] || coversMap?.emerald || {};
      return entry.variants?.[variantId] || entry;
    };

    const pageEdgeMat = new THREE.MeshStandardMaterial({
      map: textures.pageEdgeMap,
      roughness: 0.9,
      metalness: 0.01,
    });
    const headbandMat = new THREE.MeshStandardMaterial({
      color: '#7d372d',
      roughness: 0.86,
      metalness: 0.02,
    });
    const unitBoxGeo = new THREE.BoxGeometry(1, 1, 1);

    const shelf = this;
    const createStandingBookGroup = (bw, bh, bd, matIdx, variantId = 'classic_ribbed') => {
      const pal = bookPalettes[matIdx % bookPalettes.length];
      const safeVarId = variantGeos[variantId] ? variantId : 'classic_ribbed';
      const vGeo = variantGeos[safeVarId];
      const coverAsset = resolveVariantCover(initCovers, pal.paletteKey, safeVarId);
      const coverMat = new THREE.MeshStandardMaterial({
        map: coverAsset.map || null,
        roughnessMap: coverAsset.roughnessMap || null,
        bumpMap: textures.leatherBumpMap,
        bumpScale: 0.032,
        color: new THREE.Color(pal.coverTint),
        roughness: 0.88,
        metalness: 0.04,
        emissive: new THREE.Color('#3b270c'),
        emissiveIntensity: 0,
      });

      const grp = new THREE.Group();
      const coverMesh = new THREE.Mesh(vGeo.coverShellGeo, coverMat);
      coverMesh.castShadow = true;
      coverMesh.receiveShadow = true;

      const pagesMesh = new THREE.Mesh(vGeo.pageBlockGeo, pageEdgeMat);
      pagesMesh.castShadow = true;
      pagesMesh.receiveShadow = true;

      const headbandMesh = new THREE.Mesh(vGeo.headbandGeo, headbandMat);

      grp.add(coverMesh, pagesMesh, headbandMesh);
      grp.scale.set(bw / BASE_BW, bh / BASE_BH, bd / BASE_BD);
      return {
        grp,
        coverMesh,
        pagesMesh,
        headbandMesh,
        coverMat,
        variantId: safeVarId,
        sMat: coverMat,
        bMat: coverMat,
      };
    };

    const registerShelfBook = ({
      bookGrp,
      tier,
      side,
      seqInComp,
      palIdx,
      coverMesh = null,
      pagesMesh = null,
      headbandMesh = null,
      variantId = 'classic_ribbed',
      coverMat,
      sMat,
      bMat,
      floorSpec,
      dimW,
      dimH,
      dimD,
      posture = 'upright',
      flatMode = 'plank',
      naturalTiltZ = 0,
      orderIndex = 0,
      preferredX = 0,
      zJitter = 0,
      isDynamicPool = false,
      explicitId = null,
      explicitTitle = null,
      explicitPaletteKey = null,
      explicitCoverTint = null,
      explicitRibbonColor = null,
      explicitSpreadSeed = null,
      originFloorSpec = null,
      keepSnapshot = true,
    }) => {
      const pal = bookPalettes[palIdx % bookPalettes.length];
      const safeVarId = variantGeos[variantId] ? variantId : 'classic_ribbed';
      const bookId = explicitId
        ? explicitId
        : isDynamicPool
          ? `${shelf.id}-pool-${String(seqInComp).padStart(2, '0')}`
          : `${shelf.id}-t${tier}-c${side}-b${String(seqInComp).padStart(2, '0')}`;
      const defaultTitle = explicitTitle
        ? explicitTitle
        : isDynamicPool
          ? `${shelf.titlePrefix} · 典藏卷 ${String(seqInComp).padStart(2, '0')}`
          : `${shelf.titlePrefix} · 第 ${tier + 1} 层第 ${side + 1} 格藏书 ${String(seqInComp).padStart(2, '0')}`;
      const resolvedPaletteKey = explicitPaletteKey || pal.paletteKey;
      const resolvedCoverTint = explicitCoverTint || pal.coverTint;
      const resolvedRibbonColor = explicitRibbonColor || pal.ribbonColor;
      const rawSpreadSeed = Number.isFinite(explicitSpreadSeed)
        ? Math.floor(explicitSpreadSeed)
        : Math.max(0, tier) * 7 + Math.max(0, side) * 3 + Math.max(0, seqInComp);
      const resolvedSpreadSeed = ((rawSpreadSeed % 6) + 6) % 6;

      const entry = {
        id: bookId,
        kind: 'shelfBook',
        shelf,
        tier,
        compartment: side,
        title: defaultTitle,
        paletteKey: resolvedPaletteKey,
        variantId: safeVarId,
        coverTint: resolvedCoverTint,
        ribbonColor: resolvedRibbonColor,
        spreadSeed: resolvedSpreadSeed,
        floorSpec: { ...floorSpec },
        baseDimW: BASE_BW,
        baseDimH: BASE_BH,
        baseDimD: BASE_BD,
        baseScaleX: dimW / Math.max(0.01, BASE_BW),
        baseScaleY: dimH / Math.max(0.01, BASE_BH),
        baseScaleZ: dimD / Math.max(0.01, BASE_BD),
        dimW,
        dimH,
        dimD,
        posture,
        flatMode,
        naturalTiltZ,
        orderIndex,
        preferredX,
        zJitter,
        isInitialBook: !isDynamicPool,
        isDynamicPool: Boolean(isDynamicPool),
        originFloorSpec,
        originShelfSlot: null,
        group: bookGrp,
        meshes: [],
        coverMesh,
        pagesMesh,
        headbandMesh,
        coverMat: coverMat || sMat,
        spineMat: sMat,
        boardMat: bMat,
        restPos: bookGrp.position.clone(),
        restRotZ: getPostureRotationZ(posture, naturalTiltZ),
        currentPos: new THREE.Vector2(0, 0),
        isHovered: false,
        hasContent: false,
        hoverPull: 0,
        targetHoverPull: 0,
        pullDistance: 0.3,
        pulseTimer: 0,
        pulseGlow: 0,
        _lastGlow: -1,
        _lastScaleMult: 1,
        _vfxPhase: (Math.max(0, tier) * 3.1 + Math.max(0, side) * 1.7 + seqInComp * 0.65) % (Math.PI * 2),
        rippleMesh: null,
        rippleMat: null,
        starlightMesh: null,
        starlightMat: null,
        isExtracted: Boolean(isDynamicPool),
        isCommitting: false,
        isDeleted: Boolean(!isDynamicPool && shelf.deletedBookSet.has(bookId)),
        extractedFloorBook: null,
        initialSnapshot:
          isDynamicPool || !keepSnapshot
            ? null
            : {
                id: bookId,
                title: defaultTitle,
                paletteKey: resolvedPaletteKey,
                variantId: safeVarId,
                coverTint: resolvedCoverTint,
                ribbonColor: resolvedRibbonColor,
                floorSpec: { ...floorSpec },
                tier,
                compartment: side,
                dimW,
                dimH,
                dimD,
                posture,
                flatMode,
                naturalTiltZ,
                orderIndex,
                preferredX,
                zJitter,
              },
        applyVariantGeometry(nextVariantId) {
          const resolvedId = variantGeos[nextVariantId] ? nextVariantId : 'classic_ribbed';
          this.variantId = resolvedId;
          const vGeo = variantGeos[resolvedId];
          if (this.coverMesh && vGeo.coverShellGeo) this.coverMesh.geometry = vGeo.coverShellGeo;
          if (this.pagesMesh && vGeo.pageBlockGeo) this.pagesMesh.geometry = vGeo.pageBlockGeo;
          if (this.headbandMesh && vGeo.headbandGeo) this.headbandMesh.geometry = vGeo.headbandGeo;
        },
        applyCoverAsset(coversMap) {
          const asset = resolveVariantCover(coversMap, this.paletteKey, this.variantId);
          if (asset && this.coverMat) {
            this.coverMat.map = asset.map || null;
            this.coverMat.roughnessMap = asset.roughnessMap || null;
            this.coverMat.needsUpdate = true;
          }
        },
        applyDimensions(w, h, d) {
          this.dimW = w;
          this.dimH = h;
          this.dimD = d;
          this.baseScaleX = w / Math.max(0.01, this.baseDimW);
          this.baseScaleY = h / Math.max(0.01, this.baseDimH);
          this.baseScaleZ = d / Math.max(0.01, this.baseDimD);
          this._lastScaleMult = 1;
          this.group.scale.set(this.baseScaleX, this.baseScaleY, this.baseScaleZ);
        },
        ensureContentVfx() {
          const rippleMap = shelf._textures?.vfxRippleMap || null;
          const starlightMap = shelf._textures?.vfxStarlightMap || null;
          if (!this.rippleMesh && rippleMap) {
            const rGeo = new THREE.PlaneGeometry(this.baseDimW * 2.15, this.baseDimH * 1.12);
            this.rippleMat = new THREE.MeshBasicMaterial({
              map: rippleMap,
              color: '#d4a456',
              transparent: true,
              opacity: 0.14,
              blending: THREE.AdditiveBlending,
              depthWrite: false,
              side: THREE.DoubleSide,
            });
            this.rippleMesh = new THREE.Mesh(rGeo, this.rippleMat);
            this.rippleMesh.position.set(0, 0, this.baseDimD * 0.5 + 0.012);
            this.rippleMesh.raycast = () => {};
            this.rippleMesh.renderOrder = 14;
            setObjectLayerPass(this.rippleMesh, 2);
            this.group.add(this.rippleMesh);
          }
          if (!this.starlightMesh && starlightMap) {
            const sGeo = new THREE.PlaneGeometry(this.baseDimW * 1.95, this.baseDimD * 1.18);
            sGeo.rotateX(-Math.PI / 2);
            this.starlightMat = new THREE.MeshBasicMaterial({
              map: starlightMap,
              color: '#f4d38e',
              transparent: true,
              opacity: 0.12,
              blending: THREE.AdditiveBlending,
              depthWrite: false,
              side: THREE.DoubleSide,
            });
            this.starlightMesh = new THREE.Mesh(sGeo, this.starlightMat);
            this.starlightMesh.position.set(0, this.baseDimH * 0.5 + 0.014, 0);
            this.starlightMesh.raycast = () => {};
            this.starlightMesh.renderOrder = 22;
            setObjectLayerPass(this.starlightMesh, 2);
            this.group.add(this.starlightMesh);
          }
        },
        syncVisibility() {
          const vis = !this.isExtracted && !this.isDeleted && !this.isCommitting;
          this.group.visible = vis;
          for (let i = 0; i < this.meshes.length; i++) {
            this.meshes[i].visible = vis;
          }
          if (this.rippleMesh) this.rippleMesh.visible = vis && this.hasContent;
          if (this.starlightMesh) this.starlightMesh.visible = vis && this.hasContent;
        },
        setHovered(hovered) {
          const next = Boolean(hovered) && !this.isExtracted && !this.isDeleted && !this.isCommitting;
          if (this.isHovered === next) return;
          this.isHovered = next;
          this.targetHoverPull = next ? 1 : 0;
        },
        setHasContent(hasContent) {
          const next = Boolean(hasContent);
          this.hasContent = next;
          if (next) {
            this.ensureContentVfx();
          }
          this._lastGlow = -1;
          this._lastScaleMult = -1;
          this.syncVisibility();
        },
        triggerContentPulse() {
          if (this.isExtracted || this.isDeleted || this.isCommitting) return;
          this.pulseTimer = 2.35;
        },
        markExtracted(floorBook = null, skipReflow = false) {
          const prevTier = this.tier;
          const prevSide = this.compartment;
          this.isExtracted = true;
          this.isCommitting = false;
          this.extractedFloorBook = floorBook;
          this.originFloorSpec = null;
          this.originShelfSlot = null;
          if (this.isDynamicPool) {
            this.tier = -1;
            this.compartment = -1;
          }
          this.isHovered = false;
          this.targetHoverPull = 0;
          this.hoverPull = 0;
          this.pulseTimer = 0;
          this.pulseGlow = 0;
          this.group.position.z = this.restPos.z;
          this.group.scale.set(this.baseScaleX, this.baseScaleY, this.baseScaleZ);
          this._lastScaleMult = 1;
          this._lastGlow = 0;
          this.coverMat.emissive.setHex(0x3b270c);
          this.coverMat.emissiveIntensity = 0;
          this.syncVisibility();
          if (!skipReflow && prevTier >= 0 && prevSide >= 0) {
            shelf._reflowCompartment(prevTier, prevSide, { immediate: false });
          }
        },
        occupyWithBook(
          {
            id,
            title = '',
            paletteKey = 'emerald',
            variantId = 'classic_ribbed',
            coverTint = '#ffffff',
            ribbonColor = '#7d282b',
            spreadSeed = null,
            width = 0.96,
            height = 1.26,
            thickness = 0.26,
            hasContent = false,
            originFloorSpec = null,
            originShelfSlot = null,
            dimW = null,
            dimH = null,
            dimD = null,
            posture = 'upright',
            flatMode = 'plank',
            orderIndex = null,
            preferredX = 0,
            tier: targetTier = null,
            compartment: targetSide = null,
          },
          { immediateFlush = true, startCommitting = false, reflow = true } = {},
        ) {
          if (targetTier !== null && targetSide !== null) {
            this.tier = targetTier;
            this.compartment = targetSide;
          }
          this.id = id || this.initialSnapshot?.id || this.id;
          this.title =
            title ||
            originShelfSlot?.initialSnapshot?.title ||
            originShelfSlot?.title ||
            this.initialSnapshot?.title ||
            this.id;
          this.paletteKey = paletteKey || 'emerald';
          this.coverTint = coverTint || '#ffffff';
          this.ribbonColor = ribbonColor || '#7d282b';
          if (spreadSeed !== null && spreadSeed !== undefined && Number.isFinite(Number(spreadSeed))) {
            this.spreadSeed = ((Math.floor(Number(spreadSeed)) % 6) + 6) % 6;
          } else if (Number.isFinite(originShelfSlot?.spreadSeed)) {
            this.spreadSeed = ((Math.floor(originShelfSlot.spreadSeed) % 6) + 6) % 6;
          } else if (!Number.isFinite(this.spreadSeed) || this.spreadSeed < 0) {
            this.spreadSeed = 0;
          }

          const nextW = dimW ?? thickness;
          const nextH = dimH ?? height;
          const nextD = dimD ?? width;
          this.floorSpec = { width: nextD, height: nextH, thickness: nextW };
          this.originFloorSpec = originFloorSpec;
          this.originShelfSlot = originShelfSlot;
          this.extractedFloorBook = null;
          this.isExtracted = false;
          this.isDeleted = false;
          this.isCommitting = Boolean(startCommitting);
          this.isHovered = false;
          this.hasContent = Boolean(hasContent);
          this.pulseTimer = 0;
          this.pulseGlow = 0;
          this._lastGlow = -1;
          this.posture = posture || 'upright';
          this.flatMode = flatMode || 'plank';
          this.naturalTiltZ = 0;
          this.zJitter = 0;
          if (orderIndex !== null && Number.isFinite(orderIndex)) {
            this.orderIndex = orderIndex;
          }
          this.preferredX = Number.isFinite(preferredX) ? preferredX : 0;

          this.applyVariantGeometry(variantId || this.initialSnapshot?.variantId || 'classic_ribbed');
          this.applyDimensions(nextW, nextH, nextD);
          if (this.hasContent) {
            this.ensureContentVfx();
          }
          this._lastScaleMult = -1;

          const activeCovers =
            shelf._textures?.timeAssets?.[shelf._currentTimeId]?.covers ||
            shelf._textures?.timeAssets?.afternoon?.covers ||
            {};
          this.applyCoverAsset(activeCovers);
          this.coverMat.color.set(this.coverTint);
          this.coverMat.emissive.setHex(0x3b270c);
          this.coverMat.emissiveIntensity = 0;

          if (immediateFlush) {
            this.hoverPull = 0;
            this.targetHoverPull = 0;
          } else {
            this.hoverPull = 1.0;
            this.targetHoverPull = 0;
          }

          if (reflow && this.tier >= 0 && this.compartment >= 0) {
            shelf._reflowCompartment(this.tier, this.compartment, { immediate: immediateFlush });
          } else {
            this.group.position.z = this.restPos.z + (immediateFlush ? 0 : this.pullDistance);
          }
          this.syncVisibility();
        },
        resetSlotToInitial(deletedSet = shelf.deletedBookSet) {
          this.isHovered = false;
          this.isCommitting = false;
          this.hasContent = false;
          this.hoverPull = 0;
          this.targetHoverPull = 0;
          this.pulseTimer = 0;
          this.pulseGlow = 0;
          this._lastGlow = 0;
          this._lastScaleMult = 1;
          this.coverMat.emissive.setHex(0x3b270c);
          this.coverMat.emissiveIntensity = 0;

          const snap = this.initialSnapshot;
          if (!snap) {
            this.tier = -1;
            this.compartment = -1;
            this.isExtracted = true;
            this.isDeleted = false;
            this.originFloorSpec = null;
            this.originShelfSlot = null;
            this.extractedFloorBook = null;
            this.group.scale.set(this.baseScaleX, this.baseScaleY, this.baseScaleZ);
            this.syncVisibility();
            return;
          }

          this.id = snap.id;
          this.title = snap.title;
          this.paletteKey = snap.paletteKey;
          this.coverTint = snap.coverTint;
          this.ribbonColor = snap.ribbonColor;
          this.floorSpec = { ...snap.floorSpec };
          this.tier = snap.tier;
          this.compartment = snap.compartment;
          this.posture = snap.posture;
          this.flatMode = snap.flatMode;
          this.naturalTiltZ = snap.naturalTiltZ;
          this.orderIndex = snap.orderIndex;
          this.preferredX = snap.preferredX;
          this.zJitter = snap.zJitter;
          this.applyVariantGeometry(snap.variantId || 'classic_ribbed');
          this.applyDimensions(snap.dimW, snap.dimH, snap.dimD);
          this.originFloorSpec = null;
          this.originShelfSlot = null;
          this.extractedFloorBook = null;

          const activeCovers =
            shelf._textures?.timeAssets?.[shelf._currentTimeId]?.covers ||
            shelf._textures?.timeAssets?.afternoon?.covers ||
            {};
          this.applyCoverAsset(activeCovers);
          this.coverMat.color.set(snap.coverTint || '#ffffff');

          this.isDeleted = Boolean(deletedSet?.has(snap.id));
          this.isExtracted = false;
          this.restRotZ = getPostureRotationZ(snap.posture, snap.naturalTiltZ);
          this.syncVisibility();
        },
        setDeleted(deleted) {
          this.isDeleted = Boolean(deleted);
          if (this.isDeleted) {
            this.isHovered = false;
            this.isCommitting = false;
            this.targetHoverPull = 0;
            this.hoverPull = 0;
            this.pulseTimer = 0;
            this.pulseGlow = 0;
            this._lastScaleMult = 1;
            this.group.scale.set(this.baseScaleX, this.baseScaleY, this.baseScaleZ);
          }
          this.syncVisibility();
          if (this.tier >= 0 && this.compartment >= 0) {
            shelf._reflowCompartment(this.tier, this.compartment, { immediate: false });
          }
        },
        getWorldPosition(targetVec = new THREE.Vector3()) {
          shelf.group.updateMatrixWorld(true);
          return this.group.getWorldPosition(targetVec);
        },
        getProjectedScreenPose(sceneManager) {
          if (!sceneManager) return null;
          const wp = this.getWorldPosition(new THREE.Vector3());
          this.currentPos.set(wp.x, wp.z);
          const sc = sceneManager.projectWorldToScreen(wp.x, wp.y, wp.z);
          const sr = sceneManager.projectWorldToScreen(
            wp.x + Math.cos(shelf.rotationY) * 0.45,
            wp.y,
            wp.z - Math.sin(shelf.rotationY) * 0.45,
          );
          const widthPx = THREE.MathUtils.clamp(Math.hypot(sr.x - sc.x, sr.y - sc.y) * 2, 76, 180);
          const angleDeg = THREE.MathUtils.radToDeg(-shelf.rotationY) * 0.35;
          return { x: sc.x, y: sc.y, widthPx, angleDeg };
        },
      };

      bookGrp.traverse((obj) => {
        if (obj.isMesh) {
          obj.userData.isBookshelfSolid = true;
          obj.userData.shelfBook = entry;
          entry.meshes.push(obj);
        }
      });
      entry.syncVisibility();
      shelf.shelfBooks.push(entry);
      return entry;
    };

    this._bookFactories = {
      paletteCount: bookPalettes.length,
      bookPalettes,
      resolveVariantCover,
      createStandingBookGroup,
      registerShelfBook,
    };

    // 8. 动态书格（tiers × bays）物理填充：若存在自定义藏书清单 manifest 则精确恢复；否则按默认格局初始化
    this.compartmentsGrid = [];
    for (let tier = 0; tier < shelfYs.length - 1; tier++) {
      const floorY = shelfYs[tier] + 0.044;
      const ceilingY = shelfYs[tier + 1] - 0.052;
      const compHeight = ceilingY - floorY;
      const tierComps = [];
      for (let side = 0; side < compartments.length; side++) {
        const comp = compartments[side];
        const compState = {
          tier,
          side,
          xMin: comp.xMin,
          xMax: comp.xMax,
          floorY,
          ceilingY,
          bookendGroup: null,
          bookendTargetX: null,
          bookendVisible: false,
        };

        if (this._initialManifest) {
          const beGroup = new THREE.Group();
          addBox(0.14, 0.05, 0.38, 0.07, floorY + 0.025, 0.06, woodMat, true, beGroup, false);
          addBox(0.06, 0.42, 0.34, 0.03, floorY + 0.23, 0.06, bronzeMat, true, beGroup, false);
          this.group.add(beGroup);
          compState.bookendGroup = beGroup;
          tierComps.push(compState);
          continue;
        }

        const styleRoll = rng();
        const spanW = comp.xMax - comp.xMin;
        let targetFillSpan = 0;
        if (this.bookDensity === 'empty') {
          targetFillSpan = 0;
        } else if (this.bookDensity === 'sparse') {
          targetFillSpan = spanW * (0.24 + styleRoll * 0.14);
        } else if (this.bookDensity === 'full') {
          targetFillSpan = spanW * (0.74 + styleRoll * 0.14);
        } else {
          targetFillSpan =
            styleRoll < 0.28 ? spanW * 0.44 : styleRoll < 0.64 ? spanW * 0.56 : spanW * 0.66;
        }

        let usedApproxW = 0.04;
        let seqInComp = 0;
        let orderIdx = 0;
        let matCursor = Math.floor(rng() * bookPalettes.length);

        while (targetFillSpan > 0 && usedApproxW < targetFillSpan) {
          const variantId =
            BOOK_VARIANT_IDS[(tier * 5 + side * 3 + seqInComp + Math.floor(rng() * 2)) % BOOK_VARIANT_IDS.length];
          const vProf = getBookVariantProfile(variantId);
          const bw = THREE.MathUtils.clamp((0.2 + rng() * 0.06) * vProf.scaleT, 0.125, 0.34);
          const bh = THREE.MathUtils.clamp((0.98 + rng() * 0.18) * vProf.scaleH, 0.82, compHeight - 0.08);
          const bd = THREE.MathUtils.clamp((0.86 + rng() * 0.14) * vProf.scaleW, 0.72, 1.06);
          if (usedApproxW + bw > targetFillSpan) break;

          const matIdx = (matCursor + seqInComp + Math.floor(rng() * 3)) % bookPalettes.length;
          const {
            grp: bookGrp,
            coverMesh,
            pagesMesh,
            headbandMesh,
            coverMat,
            sMat,
            bMat,
          } = createStandingBookGroup(bw, bh, bd, matIdx, variantId);
          this.group.add(bookGrp);

          seqInComp++;
          registerShelfBook({
            bookGrp,
            tier,
            side,
            seqInComp,
            palIdx: matIdx,
            coverMesh,
            pagesMesh,
            headbandMesh,
            variantId,
            coverMat,
            sMat,
            bMat,
            dimW: bw,
            dimH: bh,
            dimD: bd,
            posture: 'upright',
            flatMode: 'plank',
            naturalTiltZ: this.bookArrangement === 'neat' ? (rng() - 0.5) * 0.008 : (rng() - 0.5) * 0.024,
            orderIndex: orderIdx++,
            zJitter: this.bookArrangement === 'neat' ? (rng() - 0.5) * 0.015 : (rng() - 0.5) * 0.05,
            floorSpec: { width: bd, height: bh, thickness: bw },
          });
          usedApproxW += bw + 0.016;
        }

        const allowMixedDecor = this.bookDensity !== 'empty' && this.bookArrangement !== 'neat';
        if (allowMixedDecor && styleRoll < 0.26 && this.bookDensity !== 'full') {
          const stackCount = 2 + (rng() > 0.55 ? 1 : 0);
          for (let fi = 0; fi < stackCount; fi++) {
            const flatVariants = ['slim_chapbook', 'quarter_bound', 'archival_label', 'classic_ribbed'];
            const variantId = flatVariants[(tier + side + fi) % flatVariants.length];
            const vProf = getBookVariantProfile(variantId);
            const bw = THREE.MathUtils.clamp((0.2 + rng() * 0.04) * vProf.scaleT, 0.12, 0.28);
            const bh = THREE.MathUtils.clamp((1.0 - fi * 0.05) * vProf.scaleH, 0.78, 1.08);
            const bd = THREE.MathUtils.clamp((0.84 + (rng() - 0.5) * 0.06) * vProf.scaleW, 0.72, 0.98);
            const matIdx = (tier + fi + side + 2) % bookPalettes.length;
            const {
              grp: flatGrp,
              coverMesh,
              pagesMesh,
              headbandMesh,
              coverMat,
              sMat,
              bMat,
            } = createStandingBookGroup(bw, bh, bd, matIdx, variantId);
            this.group.add(flatGrp);
            seqInComp++;
            registerShelfBook({
              bookGrp: flatGrp,
              tier,
              side,
              seqInComp,
              palIdx: matIdx,
              coverMesh,
              pagesMesh,
              headbandMesh,
              variantId,
              coverMat,
              sMat,
              bMat,
              dimW: bw,
              dimH: bh,
              dimD: bd,
              posture: 'flat',
              flatMode: 'plank',
              naturalTiltZ: 0,
              orderIndex: orderIdx++,
              zJitter: (fi % 2 === 0 ? 1 : -1) * 0.02,
              floorSpec: { width: bd, height: bh, thickness: bw },
            });
          }
        } else if (allowMixedDecor && rng() > 0.32 && this.bookDensity !== 'full') {
          const leanVarId = rng() > 0.5 ? 'archival_label' : 'quarter_bound';
          const vProf = getBookVariantProfile(leanVarId);
          const leanBw = THREE.MathUtils.clamp((0.21 + rng() * 0.04) * vProf.scaleT, 0.14, 0.28);
          const leanBh = THREE.MathUtils.clamp((1.04 + rng() * 0.12) * vProf.scaleH, 0.86, compHeight - 0.1);
          const leanBd = THREE.MathUtils.clamp(0.88 * vProf.scaleW, 0.78, 1.0);
          const matIdx = (matCursor + seqInComp + 1) % bookPalettes.length;
          const {
            grp: leanGrp,
            coverMesh,
            pagesMesh,
            headbandMesh,
            coverMat,
            sMat,
            bMat,
          } = createStandingBookGroup(leanBw, leanBh, leanBd, matIdx, leanVarId);
          this.group.add(leanGrp);
          seqInComp++;
          registerShelfBook({
            bookGrp: leanGrp,
            tier,
            side,
            seqInComp,
            palIdx: matIdx,
            coverMesh,
            pagesMesh,
            headbandMesh,
            variantId: leanVarId,
            coverMat,
            sMat,
            bMat,
            dimW: leanBw,
            dimH: leanBh,
            dimD: leanBd,
            posture: 'leanRight',
            flatMode: 'plank',
            naturalTiltZ: 0,
            orderIndex: orderIdx++,
            zJitter: 0.01,
            floorSpec: { width: leanBd, height: leanBh, thickness: leanBw },
          });
        } else if (this.bookDensity !== 'empty') {
          const beGroup = new THREE.Group();
          addBox(0.14, 0.05, 0.38, 0.07, floorY + 0.025, 0.06, woodMat, true, beGroup, false);
          addBox(0.06, 0.42, 0.34, 0.03, floorY + 0.23, 0.06, bronzeMat, true, beGroup, false);
          this.group.add(beGroup);
          compState.bookendGroup = beGroup;
        }

        tierComps.push(compState);
      }
      this.compartmentsGrid.push(tierComps);
    }

    if (this._initialManifest) {
      this._populateFromManifest(this._initialManifest);
    }

    // 预分配 6 个隐身动态池槽位，供桌面书/跨架书无需重建几何即可无缝入架
    for (let p = 0; p < 6; p++) {
      const matIdx = p % bookPalettes.length;
      const { grp, coverMesh, pagesMesh, headbandMesh, coverMat, sMat, bMat } = createStandingBookGroup(
        0.24,
        1.24,
        0.94,
        matIdx,
        BOOK_VARIANT_IDS[p % BOOK_VARIANT_IDS.length],
      );
      this.group.add(grp);
      registerShelfBook({
        bookGrp: grp,
        tier: -1,
        side: -1,
        seqInComp: this._nextPoolSeq++,
        palIdx: matIdx,
        coverMesh,
        pagesMesh,
        headbandMesh,
        variantId: BOOK_VARIANT_IDS[p % BOOK_VARIANT_IDS.length],
        coverMat,
        sMat,
        bMat,
        dimW: 0.24,
        dimH: 1.24,
        dimD: 0.94,
        floorSpec: { width: 0.94, height: 1.24, thickness: 0.24 },
        isDynamicPool: true,
      });
    }

    // 初次物理重排所有书格并令所有书籍立刻落位
    for (let tier = 0; tier < this.compartmentsGrid.length; tier++) {
      for (let side = 0; side < this.compartmentsGrid[tier].length; side++) {
        this._reflowCompartment(tier, side, { immediate: true });
      }
    }

    // 9. 纤细暖铜底面接触导引线（替代原突兀的浅黄占位方盒，仅勾勒落点接触底缘）
    this.slotGhostMat = new THREE.MeshBasicMaterial({
      color: '#dfb15b',
      transparent: true,
      opacity: 0.36,
      depthWrite: false,
    });
    const ghostGroup = new THREE.Group();
    const ghostStrip = new THREE.Mesh(unitBoxGeo, this.slotGhostMat);
    ghostStrip.scale.set(1, 0.011, 0.12);
    ghostGroup.add(ghostStrip);
    ghostGroup.visible = false;
    this.slotGhostGroup = ghostGroup;
    this._slotGhostStrip = ghostStrip;
    this.group.add(ghostGroup);

    // 10. 书架专属柔和环境补光（按层高自适应）
    this.shelfFillLight = new THREE.PointLight(0xffe4bc, 0.46, 8.6, 1.75);
    this.shelfFillLight.position.set(0, Math.min(2.35, this.height * 0.48), D * 0.5 + 1.15);
    this.shelfFillLight.castShadow = false;
    this.group.add(this.shelfFillLight);

    // 11. Layer 4 实景布置选框、方向箭头与旋转手柄
    this.studioGizmo = createBookshelfStudioGizmo({
      shelfId: this.id,
      dims: this.dims,
    });
    this.group.add(this.studioGizmo.root);
  }

  _getCompartment(tier, side) {
    return this.compartmentsGrid[tier]?.[side] || null;
  }

  _getCompartmentItems(tier, side) {
    const list = [];
    for (let i = 0; i < this.shelfBooks.length; i++) {
      const sb = this.shelfBooks[i];
      if (!sb.isExtracted && !sb.isDeleted && sb.tier === tier && sb.compartment === side) {
        list.push(sb);
      }
    }
    list.sort((a, b) => a.orderIndex - b.orderIndex);
    return list;
  }

  /**
   * 为给定书格执行 2D (X, Y) 旋转矩形物理排版求解（支持竖立/左倾/右倾/木板平叠/顶搭横放），
   * 当传入 previewSpec 时在不破坏原始 orderIndex 的前提下模拟分列让位。
   */
  _solveCompartmentLayout(tier, side, previewSpec = null) {
    const comp = this._getCompartment(tier, side);
    if (!comp) return null;

    const realItems = this._getCompartmentItems(tier, side);
    const items = [];
    for (let i = 0; i < realItems.length; i++) {
      const r = realItems[i];
      items.push({
        ref: r,
        isPreview: false,
        dimW: r.dimW,
        dimH: r.dimH,
        dimD: r.dimD,
        posture: r.posture || 'upright',
        flatMode: r.flatMode || 'plank',
        naturalTiltZ: r.naturalTiltZ || 0,
        preferredX: r.preferredX ?? r.restPos.x,
        zJitter: r.isInitialBook ? r.zJitter || 0 : 0,
      });
    }

    if (previewSpec) {
      const insertAt = THREE.MathUtils.clamp(
        previewSpec.insertIndex ?? items.length,
        0,
        items.length,
      );
      items.splice(insertAt, 0, {
        ref: null,
        isPreview: true,
        dimW: previewSpec.dimW,
        dimH: previewSpec.dimH,
        dimD: previewSpec.dimD,
        posture: previewSpec.posture || 'upright',
        flatMode: previewSpec.flatMode || 'plank',
        naturalTiltZ: 0,
        preferredX: previewSpec.preferredX ?? 0,
        zJitter: 0,
      });
    }

    const plankItems = [];
    const topRowItems = [];
    for (let i = 0; i < items.length; i++) {
      const it = items[i];
      if (it.posture === 'flat' && it.flatMode === 'topRow') {
        topRowItems.push(it);
      } else {
        plankItems.push(it);
      }
    }

    const cols = buildPlankColumns(plankItems, comp.floorY, comp.ceilingY);
    const placedBoxes = [];
    const colRecords = [];
    let plankMaxRight = comp.xMin + 0.036;
    let validPlank = true;

    for (let c = 0; c < cols.length; c++) {
      const col = cols[c];
      let targetCx = comp.xMin + 0.038 + col.maxHalfW;
      if (colRecords.length > 0) {
        targetCx = Math.max(targetCx, colRecords[colRecords.length - 1].cx + 0.045);
      }

      for (let bIdx = 0; bIdx < col.boxes.length; bIdx++) {
        const b = col.boxes[bIdx];
        if (b.cy + b.halfH > comp.ceilingY + 0.002) {
          validPlank = false;
        }
        for (let pIdx = 0; pIdx < placedBoxes.length; pIdx++) {
          const prevBox = placedBoxes[pIdx];
          const bound = compute2DSATRightBound(prevBox, b, COMPARTMENT_GAP);
          if (bound > targetCx) targetCx = bound;
        }
      }

      col.cx = targetCx;
      col.minX = targetCx - col.maxHalfW;
      col.maxX = targetCx + col.maxHalfW;
      plankMaxRight = Math.max(plankMaxRight, col.maxX);
      if (col.maxX > comp.xMax - 0.04) {
        validPlank = false;
      }

      for (let bIdx = 0; bIdx < col.boxes.length; bIdx++) {
        const b = col.boxes[bIdx];
        b.cx = targetCx;
        placedBoxes.push(b);
      }
      colRecords.push(col);
    }

    // 求解顶搭横放（posture === 'flat' && flatMode === 'topRow'）
    let validTopRow = true;
    const topRowBoxes = [];
    const topMinCenterX = comp.xMin + TOP_ROW_MARGIN_X;
    const topMaxCenterX = comp.xMax - TOP_ROW_MARGIN_X;

    for (let t = 0; t < topRowItems.length; t++) {
      const it = topRowItems[t];
      const halfSpan = it.dimH * 0.5;
      const halfThick = it.dimW * 0.5;
      const loCx = topMinCenterX + halfSpan;
      const hiCx = topMaxCenterX - halfSpan;
      if (loCx > hiCx) {
        validTopRow = false;
        break;
      }
      const cx = THREE.MathUtils.clamp(it.preferredX, loCx, hiCx);
      const spanMin = cx - halfSpan;
      const spanMax = cx + halfSpan;

      let supportY = comp.floorY;
      let coveredWidth = 0;
      let hasLeftSupport = false;
      let hasRightSupport = false;

      const checkSupportBox = (box, topY) => {
        const bMin = box.cx - box.halfW;
        const bMax = box.cx + box.halfW;
        const ovLo = Math.max(spanMin, bMin);
        const ovHi = Math.min(spanMax, bMax);
        if (ovHi > ovLo + 0.01) {
          supportY = Math.max(supportY, topY);
          coveredWidth += ovHi - ovLo;
          if (ovLo < cx - 0.04) hasLeftSupport = true;
          if (ovHi > cx + 0.04) hasRightSupport = true;
        }
      };

      for (let c = 0; c < colRecords.length; c++) {
        const col = colRecords[c];
        for (let bIdx = 0; bIdx < col.boxes.length; bIdx++) {
          const b = col.boxes[bIdx];
          checkSupportBox(b, b.cy + b.halfH);
        }
      }
      for (let prevT = 0; prevT < topRowBoxes.length; prevT++) {
        const tb = topRowBoxes[prevT];
        checkSupportBox(tb, tb.cy + tb.halfH);
      }

      const hasBridgedSupport =
        coveredWidth >= it.dimH * 0.42 && (hasLeftSupport || hasRightSupport) && supportY > comp.floorY + 0.45;
      if (!hasBridgedSupport) {
        validTopRow = false;
      }

      const cy = supportY + TOP_ROW_GAP_Y + halfThick;
      if (cy + halfThick > comp.ceilingY) {
        validTopRow = false;
      }

      topRowBoxes.push({
        item: it,
        cx,
        cy,
        hx: it.dimW * 0.5,
        hy: it.dimH * 0.5,
        theta: Math.PI * 0.5,
        halfW: halfSpan,
        halfH: halfThick,
        zOffset: 0,
        supportY,
      });
    }

    const allSolvedBoxes = [...placedBoxes, ...topRowBoxes];
    const placements = allSolvedBoxes.map((b) => {
      const it = b.item;
      const cz = (this.depth - it.dimD) * 0.5 - 0.13 + (b.zOffset || 0) + (it.zJitter || 0);
      return {
        item: it,
        ref: it.ref,
        isPreview: it.isPreview,
        cx: b.cx,
        cy: b.cy,
        cz,
        rotZ: b.theta,
        halfW: b.halfW,
        halfH: b.halfH,
        supportY: b.cy - b.halfH,
      };
    });

    return {
      comp,
      cols: colRecords,
      plankMaxRight,
      placements,
      valid: validPlank && validTopRow,
    };
  }

  _reflowCompartment(tier, side, { immediate = false, previewSpec = null } = {}) {
    const solved = this._solveCompartmentLayout(tier, side, previewSpec);
    if (!solved) return null;

    if (!previewSpec) {
      let seq = 0;
      const sorted = this._getCompartmentItems(tier, side);
      for (let i = 0; i < sorted.length; i++) {
        sorted[i].orderIndex = seq++;
      }
    }

    for (let i = 0; i < solved.placements.length; i++) {
      const pl = solved.placements[i];
      if (!pl.ref) continue;
      pl.ref.restPos.set(pl.cx, pl.cy, pl.cz);
      pl.ref.restRotZ = pl.rotZ;
      if (immediate) {
        pl.ref.group.position.set(pl.cx, pl.cy, pl.cz + (pl.ref.hoverPull || 0) * pl.ref.pullDistance);
        pl.ref.group.rotation.z = pl.rotZ;
      }
    }

    // 同步滑动青铜书挡停靠在最末木板书外缘
    const comp = solved.comp;
    if (comp.bookendGroup) {
      const room = comp.xMax - solved.plankMaxRight;
      if (solved.cols.length > 0 && room >= 0.2) {
        comp.bookendVisible = true;
        comp.bookendTargetX = solved.plankMaxRight + 0.012;
        if (immediate) {
          comp.bookendGroup.visible = true;
          comp.bookendGroup.position.x = comp.bookendTargetX;
        }
      } else {
        comp.bookendVisible = false;
        if (immediate) {
          comp.bookendGroup.visible = false;
        }
      }
    }

    if (immediate) {
      this._syncAllShelfBookWorldPositions();
    }
    return solved;
  }

  _syncAllShelfBookWorldPositions() {
    this.group.updateMatrixWorld(true);
    const tmp = new THREE.Vector3();
    for (let i = 0; i < this.shelfBooks.length; i++) {
      const sb = this.shelfBooks[i];
      sb.group.getWorldPosition(tmp);
      sb.currentPos.set(tmp.x, tmp.z);
    }
  }

  /**
   * 计算给定局部绕 Z 轴姿态角在世界坐标系下的精确精装书四元数
   */
  computeWorldBookQuaternion(localRotZ = 0, outQuat = new THREE.Quaternion()) {
    const qShelfY = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), this.rotationY);
    const qLocalZ = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), localRotZ);
    return outQuat.copy(qShelfY).multiply(qLocalZ).multiply(UPRIGHT_BASIS_QUAT);
  }

  _localPointToWorld(lx, ly, lz, outVec = new THREE.Vector3()) {
    this.group.updateMatrixWorld(true);
    return outVec.set(lx, ly, lz).applyMatrix4(this.group.matrixWorld);
  }

  _updateContactGuideFromPlacement(placement) {
    if (!this.slotGhostGroup || !placement) {
      this.clearPreviewSlot();
      return;
    }
    this.slotGhostGroup.visible = true;
    const guideW = THREE.MathUtils.clamp(placement.halfW * 2, 0.16, 1.4);
    const guideY = placement.supportY + 0.008;
    const guideZ = placement.cz + (placement.item?.dimD || 0.94) * 0.42;
    this.slotGhostGroup.position.set(placement.cx, guideY, guideZ);
    this.slotGhostGroup.rotation.set(0, 0, 0);
    if (this._slotGhostStrip) {
      this._slotGhostStrip.scale.set(guideW, 0.011, 0.1);
    }
  }

  clearPreviewSlot() {
    if (this.previewState) {
      const { tier, side } = this.previewState;
      this.previewState = null;
      this._reflowCompartment(tier, side, { immediate: false });
    }
    if (this.slotGhostGroup) {
      this.slotGhostGroup.visible = false;
    }
  }

  setPreviewSlot(slot = null) {
    if (!slot) {
      this.clearPreviewSlot();
    }
  }

  /**
   * 基于无预览态基准列中心的防抖插入序位计算（带 ±0.045m 滞回死区，防止邻书分列引发边界抖动）
   */
  _resolveInsertIndex(tier, side, lx, posture, prevTarget = null) {
    const baseSolved = this._solveCompartmentLayout(tier, side, null);
    const items = this._getCompartmentItems(tier, side);
    if (!baseSolved || items.length === 0) return 0;

    const indexByRef = new Map();
    for (let i = 0; i < items.length; i++) {
      indexByRef.set(items[i], i);
    }

    const baseCols = [];
    for (let c = 0; c < baseSolved.cols.length; c++) {
      const sc = baseSolved.cols[c];
      const firstRef = sc.items[0]?.ref;
      const lastRef = sc.items[sc.items.length - 1]?.ref;
      const firstIdx = firstRef !== undefined ? indexByRef.get(firstRef) : 0;
      const lastIdx = lastRef !== undefined ? indexByRef.get(lastRef) : firstIdx;
      baseCols.push({
        isFlat: sc.isFlatStack,
        cx: sc.cx,
        halfW: sc.maxHalfW,
        firstIdx: firstIdx ?? 0,
        lastIdx: lastIdx ?? 0,
      });
    }
    if (baseCols.length === 0) return 0;

    // 若悬停正对已有平叠列上方且姿态为 'flat'，直接叠上该平叠列顶端
    if (posture === 'flat') {
      for (let c = 0; c < baseCols.length; c++) {
        const col = baseCols[c];
        if (col.isFlat && Math.abs(lx - col.cx) <= col.halfW * 0.85) {
          return col.lastIdx + 1;
        }
      }
    }

    const boundaries = baseCols.map((c) => c.cx);
    const sameCompPrev =
      prevTarget &&
      prevTarget.shelf === this &&
      prevTarget.tier === tier &&
      prevTarget.side === side &&
      typeof prevTarget.insertIndex === 'number';

    const hyst = 0.045;
    let slotIdx = 0;
    while (slotIdx < boundaries.length) {
      let thresh = boundaries[slotIdx];
      if (sameCompPrev) {
        if (prevTarget.insertIndex <= baseCols[slotIdx].firstIdx) thresh += hyst;
        else thresh -= hyst;
      }
      if (lx < thresh) break;
      slotIdx++;
    }

    if (slotIdx === 0) return baseCols[0].firstIdx;
    if (slotIdx >= baseCols.length) return baseCols[baseCols.length - 1].lastIdx + 1;
    return baseCols[slotIdx].firstIdx;
  }

  _isOverFlatStackColumn(tier, side, lx) {
    const baseSolved = this._solveCompartmentLayout(tier, side, null);
    if (!baseSolved) return false;
    for (let c = 0; c < baseSolved.cols.length; c++) {
      const col = baseSolved.cols[c];
      if (col.isFlatStack && Math.abs(lx - col.cx) <= col.maxHalfW * 0.85) {
        return true;
      }
    }
    return false;
  }

  /**
   * 评估当前鼠标射线命中的最佳书格与可用姿态方案，并驱动邻书实时平滑分列预览
   */
  evaluateRayDropTarget(raycaster, draggedBook = null, lockedPosture = null, prevTarget = null) {
    if (!raycaster || this.userHidden) return null;
    this.group.updateMatrixWorld(true);
    const invMat = new THREE.Matrix4().copy(this.group.matrixWorld).invert();
    const localRay = raycaster.ray.clone().applyMatrix4(invMat);

    const frontZone = new THREE.Box3(
      new THREE.Vector3(-this.width * 0.5 - 0.24, 0.28, -this.depth * 0.5 - 0.16),
      new THREE.Vector3(this.width * 0.5 + 0.24, this.height - 0.16, this.depth * 0.5 + 0.88),
    );
    const frontHit = new THREE.Vector3();
    if (!localRay.intersectBox(frontZone, frontHit)) return null;

    // 求射线在书籍前端面 z = +0.24 平面的落点，精准确定 (tier, side, lx, ly)
    const targetPlane = new THREE.Plane(new THREE.Vector3(0, 0, 1), -0.22);
    const planePt = new THREE.Vector3();
    if (!localRay.intersectPlane(targetPlane, planePt)) {
      planePt.copy(frontHit);
    }

    let bestTier = -1;
    let bestSide = -1;
    let bestDist = Infinity;
    for (let t = 0; t < this.compartmentsGrid.length; t++) {
      for (let s = 0; s < this.compartmentsGrid[t].length; s++) {
        const c = this.compartmentsGrid[t][s];
        const cx = THREE.MathUtils.clamp(planePt.x, c.xMin, c.xMax);
        const cy = THREE.MathUtils.clamp(planePt.y, c.floorY, c.ceilingY);
        const d = Math.hypot(planePt.x - cx, planePt.y - cy);
        if (d < bestDist) {
          bestDist = d;
          bestTier = t;
          bestSide = s;
        }
      }
    }
    if (bestTier < 0 || bestDist > 0.72) return null;

    const comp = this._getCompartment(bestTier, bestSide);
    const lx = THREE.MathUtils.clamp(planePt.x, comp.xMin + 0.08, comp.xMax - 0.08);
    const dimW = draggedBook?.thickness || 0.25;
    const dimH = draggedBook?.height || 1.24;
    const dimD = draggedBook?.width || 0.94;

    const candidateConfigs = [];
    for (const posture of SHELF_POSTURES) {
      const insertIndex = this._resolveInsertIndex(bestTier, bestSide, lx, posture, prevTarget);
      if (posture === 'flat') {
        const plankTry = this._solveCompartmentLayout(bestTier, bestSide, {
          insertIndex,
          posture: 'flat',
          flatMode: 'plank',
          dimW,
          dimH,
          dimD,
          preferredX: lx,
        });
        if (plankTry?.valid) {
          candidateConfigs.push({ posture: 'flat', flatMode: 'plank', insertIndex, solved: plankTry });
          continue;
        }
        const topCandidatesX = [lx, lx - 0.34, lx + 0.34];
        for (let txIdx = 0; txIdx < topCandidatesX.length; txIdx++) {
          const topTry = this._solveCompartmentLayout(bestTier, bestSide, {
            insertIndex: this._getCompartmentItems(bestTier, bestSide).length,
            posture: 'flat',
            flatMode: 'topRow',
            dimW,
            dimH,
            dimD,
            preferredX: topCandidatesX[txIdx],
          });
          if (topTry?.valid) {
            candidateConfigs.push({
              posture: 'flat',
              flatMode: 'topRow',
              insertIndex: this._getCompartmentItems(bestTier, bestSide).length,
              preferredX: topCandidatesX[txIdx],
              solved: topTry,
            });
            break;
          }
        }
      } else {
        const test = this._solveCompartmentLayout(bestTier, bestSide, {
          insertIndex,
          posture,
          flatMode: 'plank',
          dimW,
          dimH,
          dimD,
          preferredX: lx,
        });
        if (test?.valid) {
          candidateConfigs.push({ posture, flatMode: 'plank', insertIndex, solved: test });
        }
      }
    }

    if (candidateConfigs.length === 0) return null;

    const validPostures = candidateConfigs.map((c) => c.posture);
    let chosen = null;
    if (lockedPosture && validPostures.includes(lockedPosture)) {
      chosen = candidateConfigs.find((c) => c.posture === lockedPosture);
    } else if (!lockedPosture && this._isOverFlatStackColumn(bestTier, bestSide, lx)) {
      chosen = candidateConfigs.find((c) => c.posture === 'flat') || candidateConfigs[0];
    } else if (!lockedPosture && draggedBook?.lastShelfPosture && validPostures.includes(draggedBook.lastShelfPosture)) {
      chosen = candidateConfigs.find((c) => c.posture === draggedBook.lastShelfPosture);
    } else {
      chosen = candidateConfigs.find((c) => c.posture === 'upright') || candidateConfigs[0];
    }

    if (
      this.previewState &&
      (this.previewState.tier !== bestTier || this.previewState.side !== bestSide)
    ) {
      const oldTier = this.previewState.tier;
      const oldSide = this.previewState.side;
      this.previewState = null;
      this._reflowCompartment(oldTier, oldSide, { immediate: false });
    }

    const previewSpec = {
      insertIndex: chosen.insertIndex,
      posture: chosen.posture,
      flatMode: chosen.flatMode,
      dimW,
      dimH,
      dimD,
      preferredX: chosen.preferredX ?? lx,
    };
    this.previewState = { tier: bestTier, side: bestSide, ...previewSpec };
    const applied = this._reflowCompartment(bestTier, bestSide, { immediate: false, previewSpec });
    const previewPl = applied?.placements.find((p) => p.isPreview);
    if (!previewPl) return null;

    this._updateContactGuideFromPlacement(previewPl);

    const restWorldCenter = this._localPointToWorld(
      previewPl.cx,
      previewPl.cy,
      previewPl.cz,
      new THREE.Vector3(),
    );
    const worldCenter = this._localPointToWorld(
      previewPl.cx,
      previewPl.cy,
      previewPl.cz + 0.3,
      new THREE.Vector3(),
    );
    const worldQuat = this.computeWorldBookQuaternion(previewPl.rotZ, new THREE.Quaternion());

    // 记录命中点大致距离用于双书架最近判决
    const camDist = this.group.position.distanceTo(raycaster.ray.origin);
    return {
      shelf: this,
      tier: bestTier,
      side: bestSide,
      colSlot: chosen.insertIndex,
      insertIndex: chosen.insertIndex,
      posture: chosen.posture,
      flatMode: chosen.flatMode,
      preferredX: previewSpec.preferredX,
      validPostures,
      dimW,
      dimH,
      dimD,
      rotZ: previewPl.rotZ,
      restPosLocal: new THREE.Vector3(previewPl.cx, previewPl.cy, previewPl.cz),
      worldCenter,
      restWorldCenter,
      worldQuat,
      score: bestDist + camDist * 0.005,
    };
  }

  /**
   * 获取或动态新建空闲槽位并将书籍按目标姿态正式插入指定书格排序队列
   */
  _acquireAvailableSlotEntry(preferredSlot = null) {
    if (
      preferredSlot &&
      preferredSlot.shelf === this &&
      preferredSlot.isExtracted &&
      !preferredSlot.isDeleted &&
      !preferredSlot.isCommitting &&
      this.shelfBooks.includes(preferredSlot)
    ) {
      return preferredSlot;
    }
    let slot = this.shelfBooks.find((sb) => sb.isDynamicPool && sb.isExtracted && !sb.isDeleted && !sb.isCommitting);
    if (!slot) {
      slot = this.shelfBooks.find((sb) => sb.isExtracted && !sb.isDeleted && !sb.isCommitting);
    }
    if (!slot && this._bookFactories) {
      const { paletteCount, createStandingBookGroup, registerShelfBook } = this._bookFactories;
      const seq = this._nextPoolSeq++;
      const matIdx = seq % paletteCount;
      const { grp, coverMesh, pagesMesh, headbandMesh, coverMat, sMat, bMat } = createStandingBookGroup(
        0.24,
        1.24,
        0.94,
        matIdx,
        BOOK_VARIANT_IDS[seq % BOOK_VARIANT_IDS.length],
      );
      this.group.add(grp);
      setObjectLayerPass(grp, 2);
      slot = registerShelfBook({
        bookGrp: grp,
        tier: -1,
        side: -1,
        seqInComp: seq,
        palIdx: matIdx,
        coverMesh,
        pagesMesh,
        headbandMesh,
        variantId: BOOK_VARIANT_IDS[seq % BOOK_VARIANT_IDS.length],
        coverMat,
        sMat,
        bMat,
        dimW: 0.24,
        dimH: 1.24,
        dimD: 0.94,
        floorSpec: { width: 0.94, height: 1.24, thickness: 0.24 },
        isDynamicPool: true,
      });
    }
    return slot || null;
  }

  commitBookIntoCompartment(
    target,
    bookMeta,
    { immediateFlush = true, startCommitting = false } = {},
  ) {
    if (!target || target.shelf !== this) return null;
    const entry = this._acquireAvailableSlotEntry(bookMeta?.originShelfSlot || null);
    if (!entry) return null;

    this.previewState = null;
    if (this.slotGhostGroup) this.slotGhostGroup.visible = false;

    const currentItems = this._getCompartmentItems(target.tier, target.side);
    const insertIdx = THREE.MathUtils.clamp(target.insertIndex ?? currentItems.length, 0, currentItems.length);
    for (let i = 0; i < currentItems.length; i++) {
      currentItems[i].orderIndex = i < insertIdx ? i : i + 1;
    }

    entry.occupyWithBook(
      {
        ...bookMeta,
        tier: target.tier,
        compartment: target.side,
        dimW: target.dimW,
        dimH: target.dimH,
        dimD: target.dimD,
        posture: target.posture,
        flatMode: target.flatMode,
        orderIndex: insertIdx,
        preferredX: target.preferredX,
      },
      { immediateFlush, startCommitting, reflow: true },
    );

    this._syncAllShelfBookWorldPositions();
    return entry;
  }

  /**
   * 兼容别名（用于外部测试或快速放回原位）
   */
  findNearestAvailableSlotForRay(raycaster, draggedBook = null) {
    const res = this.evaluateRayDropTarget(raycaster, draggedBook, null, null);
    if (!res) return null;
    return { slot: res, score: res.score };
  }

  resetAllSlotsToInitial(deletedSet = this.deletedBookSet) {
    this.previewState = null;
    if (this.slotGhostGroup) {
      this.slotGhostGroup.visible = false;
    }
    for (let i = 0; i < this.shelfBooks.length; i++) {
      this.shelfBooks[i].resetSlotToInitial(deletedSet);
    }
    for (let tier = 0; tier < this.compartmentsGrid.length; tier++) {
      for (let side = 0; side < this.compartmentsGrid[tier].length; side++) {
        this._reflowCompartment(tier, side, { immediate: false });
      }
    }
    this._syncAllShelfBookWorldPositions();
  }

  applyTimePreset(timePreset, immediate = false) {
    const id = (typeof timePreset === 'string' ? timePreset : timePreset?.id) || 'afternoon';
    this._currentTimeId = id;
    const timeCovers = this._textures?.timeAssets?.[id]?.covers;
    if (timeCovers) {
      for (let i = 0; i < this.shelfBooks.length; i++) {
        this.shelfBooks[i].applyCoverAsset(timeCovers);
      }
    }

    const target = SHELF_LIGHT_TARGETS[id] || SHELF_LIGHT_TARGETS.afternoon;
    this._targetLightColor.setHex(target.color);
    this._targetLightIntensity = target.intensity;
    if (immediate && this.shelfFillLight) {
      this._currentLightColor.copy(this._targetLightColor);
      this._currentLightIntensity = this._targetLightIntensity;
      this.shelfFillLight.color.copy(this._currentLightColor);
      this.shelfFillLight.intensity = this._currentLightIntensity;
    }
  }

  update(dt = 0.016, elapsed = 0) {
    const stepDt = Math.min(dt, 0.05);
    if (this.shelfFillLight) {
      const t = Math.min(1, stepDt * 3.8);
      this._currentLightColor.lerp(this._targetLightColor, t);
      this._currentLightIntensity = THREE.MathUtils.lerp(
        this._currentLightIntensity,
        this._targetLightIntensity,
        t,
      );
      this.shelfFillLight.color.copy(this._currentLightColor);
      this.shelfFillLight.intensity = this._currentLightIntensity;
    }

    if (this.slotGhostGroup?.visible && this.slotGhostMat) {
      this._ghostPulseTime += stepDt * 4.2;
      const pulse = 0.5 + 0.5 * Math.sin(this._ghostPulseTime);
      this.slotGhostMat.opacity = 0.24 + pulse * 0.2;
    }

    const pullRate = 1 - Math.exp(-16 * stepDt);
    const slideRate = 1 - Math.exp(-15 * stepDt);
    let movedAny = false;

    for (let i = 0; i < this.shelfBooks.length; i++) {
      const sb = this.shelfBooks[i];
      if (sb.isDeleted || sb.isExtracted) continue;

      const diffZ = sb.targetHoverPull - sb.hoverPull;
      if (Math.abs(diffZ) > 0.0005) {
        sb.hoverPull = THREE.MathUtils.lerp(sb.hoverPull, sb.targetHoverPull, pullRate);
        if (Math.abs(sb.targetHoverPull - sb.hoverPull) <= 0.0005) {
          sb.hoverPull = sb.targetHoverPull;
        }
        movedAny = true;
      } else if (sb.hoverPull !== sb.targetHoverPull) {
        sb.hoverPull = sb.targetHoverPull;
        movedAny = true;
      }

      const targetZ = sb.restPos.z + sb.hoverPull * sb.pullDistance;
      if (Math.abs(sb.group.position.z - targetZ) > 0.0004) {
        sb.group.position.z = THREE.MathUtils.lerp(sb.group.position.z, targetZ, pullRate);
        movedAny = true;
      } else if (sb.group.position.z !== targetZ) {
        sb.group.position.z = targetZ;
        movedAny = true;
      }

      if (Math.abs(sb.group.position.x - sb.restPos.x) > 0.0004) {
        sb.group.position.x = THREE.MathUtils.lerp(sb.group.position.x, sb.restPos.x, slideRate);
        movedAny = true;
      } else if (sb.group.position.x !== sb.restPos.x) {
        sb.group.position.x = sb.restPos.x;
        movedAny = true;
      }

      if (Math.abs(sb.group.position.y - sb.restPos.y) > 0.0004) {
        sb.group.position.y = THREE.MathUtils.lerp(sb.group.position.y, sb.restPos.y, slideRate);
        movedAny = true;
      } else if (sb.group.position.y !== sb.restPos.y) {
        sb.group.position.y = sb.restPos.y;
        movedAny = true;
      }

      if (Math.abs(sb.group.rotation.z - sb.restRotZ) > 0.0005) {
        sb.group.rotation.z = THREE.MathUtils.lerp(sb.group.rotation.z, sb.restRotZ, slideRate);
        movedAny = true;
      } else if (sb.group.rotation.z !== sb.restRotZ) {
        sb.group.rotation.z = sb.restRotZ;
      }

      if (sb.pulseTimer > 0) {
        sb.pulseTimer = Math.max(0, sb.pulseTimer - stepDt);
        const elapsedPulse = 2.35 - sb.pulseTimer;
        sb.pulseGlow = elapsedPulse < 0.42
          ? Math.sin((elapsedPulse / 0.42) * Math.PI * 0.5)
          : Math.pow(sb.pulseTimer / 1.93, 1.35);
      } else if (sb.pulseGlow !== 0) {
        sb.pulseGlow = 0;
      }

      const breathe = 0.5 + 0.5 * Math.sin(elapsed * 1.55 + sb._vfxPhase);
      const contentBreathe = sb.hasContent ? 0.045 + 0.035 * breathe : 0;
      const hoverIntensity = sb.hoverPull * (sb.hasContent ? 0.72 : 0.26);
      const combinedGlow = Math.max(contentBreathe, hoverIntensity, sb.pulseGlow * 0.96);
      const goldBlend = sb.hasContent
        ? Math.min(1, Math.max(sb.pulseGlow, sb.hoverPull * 0.92, 0.55))
        : sb.pulseGlow;
      if (Math.abs(combinedGlow - sb._lastGlow) > 0.001 || (combinedGlow === 0 && sb._lastGlow !== 0)) {
        sb._lastGlow = combinedGlow;
        if (sb.coverMat) {
          sb.coverMat.emissive.setHex(0x3b270c).lerp(SHELF_PULSE_GOLD, goldBlend);
          sb.coverMat.emissiveIntensity = combinedGlow;
        }
      }

      const scaleMult = sb.hasContent ? 1 + sb.hoverPull * 0.042 + sb.pulseGlow * 0.022 : 1;
      if (Math.abs(scaleMult - sb._lastScaleMult) > 0.0005) {
        sb._lastScaleMult = scaleMult;
        sb.group.scale.set(sb.baseScaleX * scaleMult, sb.baseScaleY * scaleMult, sb.baseScaleZ * scaleMult);
      }

      if (sb.hasContent && !sb.isCommitting) {
        if (sb.rippleMesh && sb.rippleMat) {
          sb.rippleMesh.visible = true;
          sb.rippleMat.opacity = 0.12 + breathe * 0.08 + sb.hoverPull * 0.24 + sb.pulseGlow * 0.28;
          const rSc = 1 + breathe * 0.04 + sb.hoverPull * 0.1 + sb.pulseGlow * 0.12;
          sb.rippleMesh.scale.set(rSc, rSc, 1);
        }
        if (sb.starlightMesh && sb.starlightMat) {
          sb.starlightMesh.visible = true;
          sb.starlightMat.opacity = 0.1 + breathe * 0.07 + sb.hoverPull * 0.24 + sb.pulseGlow * 0.28;
          const sSc = 1 + sb.hoverPull * 0.06 + sb.pulseGlow * 0.08;
          sb.starlightMesh.scale.set(sSc, 1, sSc);
          sb.starlightMesh.rotation.y = Math.sin(elapsed * 0.25 + sb._vfxPhase) * 0.14;
        }
      } else {
        if (sb.rippleMesh) sb.rippleMesh.visible = false;
        if (sb.starlightMesh) sb.starlightMesh.visible = false;
      }
    }

    // 滑动青铜书挡同步缓动
    for (let t = 0; t < this.compartmentsGrid.length; t++) {
      for (let s = 0; s < this.compartmentsGrid[t].length; s++) {
        const comp = this.compartmentsGrid[t][s];
        if (!comp.bookendGroup) continue;
        comp.bookendGroup.visible = comp.bookendVisible;
        if (comp.bookendVisible && Number.isFinite(comp.bookendTargetX)) {
          if (Math.abs(comp.bookendGroup.position.x - comp.bookendTargetX) > 0.0004) {
            comp.bookendGroup.position.x = THREE.MathUtils.lerp(
              comp.bookendGroup.position.x,
              comp.bookendTargetX,
              slideRate,
            );
          } else {
            comp.bookendGroup.position.x = comp.bookendTargetX;
          }
        }
      }
    }

    if (this.studioGizmo?.root?.visible && this._studioState.selected && this.studioGizmo.orbMesh) {
      this.studioGizmo.orbMesh.rotation.y += stepDt * 1.35;
    }

    if (movedAny) {
      this._syncAllShelfBookWorldPositions();
    }
  }

  /**
   * 60fps 零重建原地更新书架位置与朝向（用于实景拖拽移动与 360° 旋转）
   */
  setPose(x, z, rotY = this.rotationY) {
    if (Number.isFinite(x)) this.x = Number(x.toFixed(4));
    if (Number.isFinite(z)) this.z = Number(z.toFixed(4));
    if (Number.isFinite(rotY)) this.rotationY = Number(normalizeBookshelfAngle(rotY).toFixed(5));
    this.group.position.set(this.x, 0, this.z);
    this.group.rotation.y = this.rotationY;
    this._syncAllShelfBookWorldPositions();
  }

  _populateFromManifest(manifest) {
    if (!Array.isArray(manifest) || !this._bookFactories || this.compartmentsGrid.length === 0) return;
    const { bookPalettes, createStandingBookGroup, registerShelfBook } = this._bookFactories;
    const activeCovers =
      this._textures?.timeAssets?.[this._currentTimeId]?.covers ||
      this._textures?.timeAssets?.afternoon?.covers ||
      {};

    const sorted = [...manifest].sort((a, b) => {
      if ((a.tier ?? 0) !== (b.tier ?? 0)) return (a.tier ?? 0) - (b.tier ?? 0);
      if ((a.compartment ?? 0) !== (b.compartment ?? 0)) return (a.compartment ?? 0) - (b.compartment ?? 0);
      const aTop = a.posture === 'flat' && a.flatMode === 'topRow' ? 1 : 0;
      const bTop = b.posture === 'flat' && b.flatMode === 'topRow' ? 1 : 0;
      if (aTop !== bTop) return aTop - bTop;
      return (a.orderIndex ?? 0) - (b.orderIndex ?? 0);
    });

    const tiers = this.compartmentsGrid.length;
    for (let i = 0; i < sorted.length; i++) {
      const item = sorted[i];
      if (!item?.id || this.deletedBookSet.has(item.id)) continue;

      const prefT = THREE.MathUtils.clamp(item.tier ?? 0, 0, tiers - 1);
      const prefS = THREE.MathUtils.clamp(
        item.compartment ?? 0,
        0,
        (this.compartmentsGrid[prefT]?.length || 1) - 1,
      );
      const candidates = [[prefT, prefS]];
      for (let t = 0; t < tiers; t++) {
        for (let s = 0; s < this.compartmentsGrid[t].length; s++) {
          if (t === prefT && s === prefS) continue;
          candidates.push([t, s]);
        }
      }

      let placedTarget = null;
      for (let cIdx = 0; cIdx < candidates.length; cIdx++) {
        const [t, s] = candidates[cIdx];
        const comp = this._getCompartment(t, s);
        if (!comp) continue;
        const maxH = comp.ceilingY - comp.floorY - 0.08;
        const dimW = THREE.MathUtils.clamp(item.thickness ?? 0.22, 0.11, 0.42);
        const dimH = THREE.MathUtils.clamp(item.height ?? 1.06, 0.68, maxH);
        const dimD = THREE.MathUtils.clamp(item.width ?? 0.88, 0.52, 1.35);
        const curItems = this._getCompartmentItems(t, s);

        const poseTries = [
          { posture: item.posture || 'upright', flatMode: item.flatMode || 'plank' },
          { posture: 'upright', flatMode: 'plank' },
        ];
        for (const pose of poseTries) {
          const solved = this._solveCompartmentLayout(t, s, {
            insertIndex: curItems.length,
            posture: pose.posture,
            flatMode: pose.flatMode,
            dimW,
            dimH,
            dimD,
            preferredX: item.preferredX ?? 0,
          });
          if (solved?.valid) {
            placedTarget = {
              tier: t,
              side: s,
              insertIndex: curItems.length,
              posture: pose.posture,
              flatMode: pose.flatMode,
              dimW,
              dimH,
              dimD,
            };
            break;
          }
        }
        if (placedTarget) break;
      }

      if (!placedTarget) continue;

      const palIdx = Math.max(
        0,
        bookPalettes.findIndex((p) => p.paletteKey === item.paletteKey),
      );
      const { grp, coverMesh, pagesMesh, headbandMesh, coverMat, sMat, bMat } = createStandingBookGroup(
        placedTarget.dimW,
        placedTarget.dimH,
        placedTarget.dimD,
        palIdx,
        item.variantId || 'classic_ribbed',
      );
      this.group.add(grp);

      const entry = registerShelfBook({
        bookGrp: grp,
        tier: placedTarget.tier,
        side: placedTarget.side,
        seqInComp: i + 1,
        palIdx,
        coverMesh,
        pagesMesh,
        headbandMesh,
        variantId: item.variantId || 'classic_ribbed',
        coverMat,
        sMat,
        bMat,
        dimW: placedTarget.dimW,
        dimH: placedTarget.dimH,
        dimD: placedTarget.dimD,
        posture: placedTarget.posture,
        flatMode: placedTarget.flatMode,
        naturalTiltZ: item.naturalTiltZ ?? 0,
        orderIndex: placedTarget.insertIndex,
        preferredX: item.preferredX ?? 0,
        zJitter: item.zJitter ?? 0,
        floorSpec: { width: placedTarget.dimD, height: placedTarget.dimH, thickness: placedTarget.dimW },
        explicitId: item.id,
        explicitTitle: item.title || '',
        explicitPaletteKey: item.paletteKey || 'emerald',
        explicitCoverTint: item.coverTint || '#ffffff',
        explicitRibbonColor: item.ribbonColor || '#7d282b',
        explicitSpreadSeed: item.spreadSeed ?? 0,
        originFloorSpec: item.originFloorSpec || null,
      });
      entry.applyCoverAsset(activeCovers);
      entry.coverMat.color.set(entry.coverTint);
    }
  }

  exportBookManifest() {
    const active = this.shelfBooks
      .filter((sb) => !sb.isExtracted && !sb.isDeleted && !sb.isCommitting)
      .sort((a, b) => {
        if (a.tier !== b.tier) return a.tier - b.tier;
        if (a.compartment !== b.compartment) return a.compartment - b.compartment;
        return a.orderIndex - b.orderIndex;
      });
    return active.map((sb) => ({
      id: sb.id,
      title: sb.title || '',
      paletteKey: sb.paletteKey || 'emerald',
      variantId: sb.variantId || 'classic_ribbed',
      coverTint: sb.coverTint || '#ffffff',
      ribbonColor: sb.ribbonColor || '#7d282b',
      width: Number((sb.floorSpec?.width ?? sb.dimD ?? 0.88).toFixed(4)),
      height: Number((sb.floorSpec?.height ?? sb.dimH ?? 1.06).toFixed(4)),
      thickness: Number((sb.floorSpec?.thickness ?? sb.dimW ?? 0.22).toFixed(4)),
      spreadSeed: sb.spreadSeed ?? 0,
      tier: sb.tier,
      compartment: sb.compartment,
      posture: sb.posture || 'upright',
      flatMode: sb.flatMode || 'plank',
      naturalTiltZ: Number((sb.naturalTiltZ || 0).toFixed(5)),
      orderIndex: sb.orderIndex ?? 0,
      preferredX: Number((sb.preferredX || 0).toFixed(4)),
      zJitter: Number((sb.zJitter || 0).toFixed(4)),
      originFloorSpec: sb.originFloorSpec ? { ...sb.originFloorSpec } : null,
    }));
  }

  getBlankAndContentBookCounts(hasBookContentFn = null) {
    let total = 0;
    let blankCount = 0;
    let contentCount = 0;
    for (let i = 0; i < this.shelfBooks.length; i++) {
      const sb = this.shelfBooks[i];
      if (!sb || sb.isExtracted || sb.isDeleted || sb.isCommitting) continue;
      total++;
      const isProtected = Boolean(sb.hasContent || hasBookContentFn?.(sb.id) || sb.originFloorSpec);
      if (isProtected) contentCount++;
      else blankCount++;
    }
    return { total, blankCount, contentCount };
  }

  addBlankBooks(count = 4, hasBookContentFn = null) {
    const goal = Math.max(1, Math.min(24, Math.floor(Number(count) || 4)));
    if (!this._bookFactories || this.compartmentsGrid.length === 0) return [];
    const { bookPalettes } = this._bookFactories;
    const rng = createRng((this.seed + this._nextPoolSeq * 97 + Date.now()) >>> 0);
    const added = [];
    this._hasCustomManifest = true;

    for (let step = 0; step < goal; step++) {
      // 选择剩余可用横向空间最充裕的书格
      const roomCandidates = [];
      for (let t = 0; t < this.compartmentsGrid.length; t++) {
        for (let s = 0; s < this.compartmentsGrid[t].length; s++) {
          const solved = this._solveCompartmentLayout(t, s, null);
          const comp = this._getCompartment(t, s);
          if (!solved || !comp) continue;
          const room = comp.xMax - solved.plankMaxRight;
          if (room > 0.14) {
            roomCandidates.push({ t, s, comp, room });
          }
        }
      }
      if (roomCandidates.length === 0) break;
      roomCandidates.sort((a, b) => b.room - a.room);

      let committedEntry = null;
      for (let rIdx = 0; rIdx < roomCandidates.length; rIdx++) {
        const { t, s, comp } = roomCandidates[rIdx];
        const compHeight = comp.ceilingY - comp.floorY;
        const variantId = BOOK_VARIANT_IDS[(this._nextPoolSeq + step + rIdx) % BOOK_VARIANT_IDS.length];
        const vProf = getBookVariantProfile(variantId);
        const dimW = THREE.MathUtils.clamp((0.18 + rng() * 0.06) * vProf.scaleT, 0.125, 0.3);
        const dimH = THREE.MathUtils.clamp((0.96 + rng() * 0.16) * vProf.scaleH, 0.82, compHeight - 0.08);
        const dimD = THREE.MathUtils.clamp((0.84 + rng() * 0.14) * vProf.scaleW, 0.72, 1.04);
        const pal = bookPalettes[(this._nextPoolSeq + step + Math.floor(rng() * bookPalettes.length)) % bookPalettes.length];
        const curItems = this._getCompartmentItems(t, s);
        const desiredPosture =
          this.bookArrangement === 'neat'
            ? 'upright'
            : rng() > 0.86
              ? 'leanRight'
              : rng() > 0.88
                ? 'flat'
                : 'upright';

        let chosenSolve = this._solveCompartmentLayout(t, s, {
          insertIndex: curItems.length,
          posture: desiredPosture,
          flatMode: 'plank',
          dimW,
          dimH,
          dimD,
          preferredX: 0,
        });
        let finalPosture = desiredPosture;
        let finalW = dimW;
        if (!chosenSolve?.valid) {
          finalPosture = 'upright';
          finalW = Math.min(dimW, 0.17);
          chosenSolve = this._solveCompartmentLayout(t, s, {
            insertIndex: curItems.length,
            posture: 'upright',
            flatMode: 'plank',
            dimW: finalW,
            dimH,
            dimD,
            preferredX: 0,
          });
        }
        if (!chosenSolve?.valid) continue;

        const seq = this._nextPoolSeq++;
        const id = `${this.id}-blank-${Date.now().toString(36)}-${seq}`;
        const title = `${this.titlePrefix} · 空白典藏卷 ${String(seq).padStart(2, '0')}`;
        const entry = this.commitBookIntoCompartment(
          {
            shelf: this,
            tier: t,
            side: s,
            insertIndex: curItems.length,
            posture: finalPosture,
            flatMode: 'plank',
            dimW: finalW,
            dimH,
            dimD,
            preferredX: 0,
          },
          {
            id,
            title,
            paletteKey: pal.paletteKey,
            variantId,
            coverTint: pal.coverTint,
            ribbonColor: pal.ribbonColor,
            width: dimD,
            height: dimH,
            thickness: finalW,
            hasContent: Boolean(hasBookContentFn?.(id)),
          },
          { immediateFlush: false, startCommitting: false },
        );
        if (entry) {
          entry.isInitialBook = true;
          entry.isDynamicPool = false;
          entry.initialSnapshot = {
            id: entry.id,
            title: entry.title,
            paletteKey: entry.paletteKey,
            variantId: entry.variantId,
            coverTint: entry.coverTint,
            ribbonColor: entry.ribbonColor,
            floorSpec: { ...entry.floorSpec },
            tier: entry.tier,
            compartment: entry.compartment,
            dimW: entry.dimW,
            dimH: entry.dimH,
            dimD: entry.dimD,
            posture: entry.posture,
            flatMode: entry.flatMode,
            naturalTiltZ: entry.naturalTiltZ,
            orderIndex: entry.orderIndex,
            preferredX: entry.preferredX,
            zJitter: entry.zJitter,
          };
          committedEntry = entry;
          break;
        }
      }
      if (!committedEntry) break;
      added.push(committedEntry);
    }

    if (added.length > 0) {
      this._syncAllShelfBookWorldPositions();
    }
    return added;
  }

  removeBlankBooks(count = 4, hasBookContentFn = null) {
    const goal = Math.max(1, Math.min(64, Math.floor(Number(count) || 4)));
    this._hasCustomManifest = true;
    let removedCount = 0;
    const affectedComps = new Set();

    for (let step = 0; step < goal; step++) {
      // 每次从含空白书最多且书籍最稠密的书格末端挑出一本纯空白书移除
      const compCounts = new Map();
      const candidates = [];
      for (let i = 0; i < this.shelfBooks.length; i++) {
        const sb = this.shelfBooks[i];
        if (!sb || sb.isExtracted || sb.isDeleted || sb.isCommitting) continue;
        const key = `${sb.tier}:${sb.compartment}`;
        compCounts.set(key, (compCounts.get(key) || 0) + 1);
        const isProtected = Boolean(sb.hasContent || hasBookContentFn?.(sb.id) || sb.originFloorSpec);
        if (!isProtected) {
          candidates.push(sb);
        }
      }
      if (candidates.length === 0) break;

      candidates.sort((a, b) => {
        const ca = compCounts.get(`${a.tier}:${a.compartment}`) || 0;
        const cb = compCounts.get(`${b.tier}:${b.compartment}`) || 0;
        if (ca !== cb) return cb - ca;
        if (a.tier !== b.tier) return b.tier - a.tier;
        return (b.orderIndex ?? 0) - (a.orderIndex ?? 0);
      });

      const target = candidates[0];
      const prevTier = target.tier;
      const prevSide = target.compartment;
      target.initialSnapshot = null;
      target.isDynamicPool = true;
      target.isInitialBook = false;
      target.markExtracted(null, true);
      if (prevTier >= 0 && prevSide >= 0) {
        affectedComps.add(`${prevTier}:${prevSide}`);
      }
      removedCount++;
    }

    for (const key of affectedComps) {
      const [tStr, sStr] = key.split(':');
      this._reflowCompartment(Number(tStr), Number(sStr), { immediate: false });
    }
    if (removedCount > 0) {
      this._syncAllShelfBookWorldPositions();
    }
    return removedCount;
  }

  applyArrangementInPlace(nextArrangement, hasBookContentFn = null) {
    const resolved = BOOKSHELF_BOOK_ARRANGEMENTS.includes(nextArrangement) ? nextArrangement : 'mixed';
    this.bookArrangement = resolved;
    this._hasCustomManifest = true;

    for (let t = 0; t < this.compartmentsGrid.length; t++) {
      for (let s = 0; s < this.compartmentsGrid[t].length; s++) {
        const items = this._getCompartmentItems(t, s);
        for (let i = 0; i < items.length; i++) {
          const sb = items[i];
          const isProtected = Boolean(sb.hasContent || hasBookContentFn?.(sb.id) || sb.originFloorSpec);
          if (resolved === 'neat') {
            if (isProtected && sb.posture === 'flat') continue;
            const prevPosture = sb.posture;
            const prevFlat = sb.flatMode;
            sb.posture = 'upright';
            sb.flatMode = 'plank';
            sb.naturalTiltZ = 0;
            sb.zJitter = 0;
            const test = this._solveCompartmentLayout(t, s, null);
            if (!test?.valid) {
              sb.posture = prevPosture;
              sb.flatMode = prevFlat;
            }
          } else if (!isProtected) {
            sb.naturalTiltZ = ((i % 5) - 2) * 0.004;
            sb.zJitter = ((i % 3) - 1) * 0.014;
            if (i === items.length - 1 && items.length >= 2 && items.length <= 10) {
              const prevPosture = sb.posture;
              sb.posture = 'leanRight';
              const test = this._solveCompartmentLayout(t, s, null);
              if (!test?.valid) sb.posture = prevPosture;
            }
          }
          if (sb.initialSnapshot) {
            sb.initialSnapshot.posture = sb.posture;
            sb.initialSnapshot.flatMode = sb.flatMode;
            sb.initialSnapshot.naturalTiltZ = sb.naturalTiltZ;
            sb.initialSnapshot.zJitter = sb.zJitter;
          }
        }
        this._reflowCompartment(t, s, { immediate: false });
      }
    }
    this._syncAllShelfBookWorldPositions();
    return this.bookArrangement;
  }

  toSpec() {
    return {
      id: this.id,
      titlePrefix: this.titlePrefix,
      seed: this.seed,
      x: Number(this.x.toFixed(4)),
      z: Number(this.z.toFixed(4)),
      rotY: Number(normalizeBookshelfAngle(this.rotationY).toFixed(5)),
      styleId: this.styleId,
      finishId: this.finishId,
      bays: this.bays,
      tiers: this.tiers,
      hasRail: this.hasRail,
      bookDensity: this.bookDensity,
      bookArrangement: this.bookArrangement,
      shelfBookManifest: this._hasCustomManifest ? this.exportBookManifest() : null,
    };
  }

  setStudioGizmoState({ active = false, selected = false, invalid = false } = {}) {
    this._studioState = {
      active: Boolean(active) && !this.userHidden,
      selected: Boolean(selected) && !this.userHidden,
      invalid: Boolean(invalid),
    };
    this.studioGizmo?.setState?.(this._studioState);
  }

  getStudioHitMeshes() {
    if (this.userHidden || !this.studioGizmo?.root?.visible) return [];
    const list = [];
    if (this._studioState.selected && this.studioGizmo.rotateHitMesh) {
      list.push(this.studioGizmo.rotateHitMesh);
    }
    if (this.studioGizmo.bodyHitMesh) {
      list.push(this.studioGizmo.bodyHitMesh);
    }
    return list;
  }

  setUserVisible(visible) {
    this.userHidden = !visible;
    this.group.visible = Boolean(visible);
    if (this.userHidden) {
      if (typeof this.clearPreviewSlot === 'function') this.clearPreviewSlot();
      this.studioGizmo?.setState?.({ active: false, selected: false, invalid: false });
      for (let i = 0; i < this.shelfBooks.length; i++) {
        this.shelfBooks[i].setHovered(false);
      }
    } else if (this._studioState?.active) {
      this.studioGizmo?.setState?.(this._studioState);
    }
  }

  getCollisionFootprint() {
    if (this.userHidden) return null;
    return {
      id: this.id,
      x: this.x,
      z: this.z,
      rotY: this.rotationY,
      hx: this.width * 0.5 + BOOKSHELF_LIMITS.footprintPad,
      hz: this.depth * 0.5 + BOOKSHELF_LIMITS.footprintPad,
    };
  }

  containsWorldPoint(wx, wz, pad = 0.88) {
    if (this.userHidden) return false;
    const dx = wx - this.x;
    const dz = wz - this.z;
    const cos = Math.cos(this.rotationY);
    const sin = Math.sin(this.rotationY);
    const lx = dx * cos - dz * sin;
    const lz = dx * sin + dz * cos;
    return Math.abs(lx) <= this.width * 0.5 + pad && Math.abs(lz) <= this.depth * 0.5 + pad;
  }

  dispose() {
    if (this.group.parent) {
      this.group.parent.remove(this.group);
    }
    for (const tex of this._ownedTextures) {
      tex.dispose();
    }
    this._ownedTextures.length = 0;

    const disposedGeo = new Set();
    const disposedMat = new Set();
    this.group.traverse((obj) => {
      if (obj.isMesh) {
        if (obj.geometry && !disposedGeo.has(obj.geometry)) {
          disposedGeo.add(obj.geometry);
          obj.geometry.dispose();
        }
        const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
        for (const m of mats) {
          if (m && !disposedMat.has(m)) {
            disposedMat.add(m);
            m.dispose();
          }
        }
      }
    });
    if (this._variantGeos) {
      const geoBuckets = Object.values(this._variantGeos);
      for (let i = 0; i < geoBuckets.length; i++) {
        const b = geoBuckets[i];
        for (const g of [b?.coverShellGeo, b?.pageBlockGeo, b?.headbandGeo]) {
          if (g && !disposedGeo.has(g)) {
            disposedGeo.add(g);
            g.dispose();
          }
        }
      }
      this._variantGeos = null;
    }
    this.shelfBooks.length = 0;
    this.compartmentsGrid.length = 0;
    this.studioGizmo = null;
  }
}
