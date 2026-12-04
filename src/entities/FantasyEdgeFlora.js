import * as THREE from 'three';
import gsap from 'gsap';
import { setObjectLayerPass } from '../scene/SceneManager.js';
import { finalizeTexture } from '../textures/alphaTrimTexture.js';
import { buildFloraGouacheTextures } from '../textures/floraGouacheTextures.js';
import { PLANTER, buildClusterGeometry, createPlanterMesh, solvePlanterLayout, containsFootprint, footprintsOverlap, pointInPlanterWall, worldXZ, plantersFromBrushPath } from './gosickPlanterSystem.js';

import { CUSTOM_PLANTER_LIMITS, PLANTER_KINDS, BRUSH_STYLES, sanitizeCustomPlanters, customPlanterToFootprint, nextCustomPlanterId } from './floraCustomContract.js';

export const FLORA_LAYOUT_MODES = [
  'left',
  'right',
  'top',
  'bottom',
  'sides',
  'topBottom',
  'bottomRight',
  'all',
];

const FLORA_TIME_STYLES = {
  afternoon: {
    foliageTint: '#ffffff',
    bloomTint: '#fff9f2',
    foliageEmissive: 0.14,
    bloomEmissive: 0.34,
    butterflyEmissive: 0.56,
    butterflyOpacity: 0.94,
    sporeOpacity: 0.72,
  },
  dusk: {
    foliageTint: '#edd2de',
    bloomTint: '#ffe3ca',
    foliageEmissive: 0.22,
    bloomEmissive: 0.48,
    butterflyEmissive: 0.85,
    butterflyOpacity: 0.96,
    sporeOpacity: 0.84,
  },
  night: {
    foliageTint: '#b8c8ec',
    bloomTint: '#e6ecff',
    foliageEmissive: 0.36,
    bloomEmissive: 0.74,
    butterflyEmissive: 1.25,
    butterflyOpacity: 0.98,
    sporeOpacity: 0.96,
  },
  morning: {
    foliageTint: '#f6fafc',
    bloomTint: '#fffcf7',
    foliageEmissive: 0.18,
    bloomEmissive: 0.38,
    butterflyEmissive: 0.62,
    butterflyOpacity: 0.94,
    sporeOpacity: 0.76,
  },
};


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

function makeFloraCanvas(w, h) {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  return { canvas, ctx };
}


function buildEffectTextures(maxAniso) {
 const ownedTextures = [];
 const register = canvas => { const tex = finalizeTexture(canvas, maxAniso, true); ownedTextures.push(tex); return tex; };
  const makeButterflyWingTex = (innerHex, midHex, rimHex) => {
    const W = 128;
    const H = 192;
    const { canvas, ctx } = makeFloraCanvas(W, H);

    const upperGrad = ctx.createRadialGradient(8, 86, 6, 64, 58, 82);
    upperGrad.addColorStop(0, innerHex);
    upperGrad.addColorStop(0.62, midHex);
    upperGrad.addColorStop(1, rimHex);
    ctx.fillStyle = upperGrad;
    ctx.beginPath();
    ctx.moveTo(4, 92);
    ctx.bezierCurveTo(22, 16, 114, 10, 118, 66);
    ctx.bezierCurveTo(118, 104, 52, 108, 4, 96);
    ctx.closePath();
    ctx.fill();

    const lowerGrad = ctx.createRadialGradient(8, 116, 4, 48, 146, 62);
    lowerGrad.addColorStop(0, innerHex);
    lowerGrad.addColorStop(0.68, midHex);
    lowerGrad.addColorStop(1, rimHex);
    ctx.fillStyle = lowerGrad;
    ctx.beginPath();
    ctx.moveTo(4, 98);
    ctx.bezierCurveTo(64, 104, 102, 146, 72, 178);
    ctx.bezierCurveTo(38, 184, 12, 148, 4, 104);
    ctx.closePath();
    ctx.fill();

    ctx.strokeStyle = 'rgba(255, 255, 255, 0.68)';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(6, 94);
    ctx.quadraticCurveTo(60, 52, 106, 64);
    ctx.moveTo(6, 98);
    ctx.quadraticCurveTo(46, 134, 68, 166);
    ctx.stroke();

    return register(canvas);
  };

  const butterflyBlueTex = makeButterflyWingTex(
    'rgba(240, 254, 255, 0.98)',
    'rgba(116, 232, 255, 0.9)',
    'rgba(58, 154, 240, 0.72)',
  );
  const butterflyVioletTex = makeButterflyWingTex(
    'rgba(252, 238, 255, 0.98)',
    'rgba(202, 136, 255, 0.9)',
    'rgba(128, 72, 224, 0.72)',
  );
  const butterflyGoldPinkTex = makeButterflyWingTex(
    'rgba(255, 248, 224, 0.98)',
    'rgba(255, 188, 118, 0.9)',
    'rgba(232, 106, 142, 0.72)',
  );

  // 10. 发光花粉孢子柔光贴图 + 根部地面投射暗影
  const sporeGlowTex = (() => {
    const S = 64;
    const { canvas, ctx } = makeFloraCanvas(S, S);
    const g = ctx.createRadialGradient(32, 32, 2, 32, 32, 30);
    g.addColorStop(0, 'rgba(255, 255, 255, 1)');
    g.addColorStop(0.35, 'rgba(255, 240, 198, 0.82)');
    g.addColorStop(1, 'rgba(255, 210, 140, 0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, S, S);
    return register(canvas);
  })();

  const floraShadowTex = (() => {
    const S = 128;
    const { canvas, ctx } = makeFloraCanvas(S, S);
    const g = ctx.createRadialGradient(64, 64, 8, 64, 64, 62);
    g.addColorStop(0, 'rgba(10, 18, 14, 0.74)');
    g.addColorStop(0.6, 'rgba(12, 20, 16, 0.32)');
    g.addColorStop(1, 'rgba(12, 20, 16, 0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, S, S);
    return register(canvas);
  })();


return { ownedTextures, butterflyBlueTex, butterflyVioletTex, butterflyGoldPinkTex, sporeGlowTex, floraShadowTex };
}


export class FantasyEdgeFlora {
  constructor(scene, initialTimePreset, maxAniso = 8, { bookshelves = [], ocCenterpiece = null, initialPrefs = {} } = {}) {
    this.group = new THREE.Group();
    this.group.name = 'fantasy-edge-flora';
    this.floraGroup = new THREE.Group();
    this.floraGroup.name = 'edge-flora-clusters';
    this.plantersGroup = new THREE.Group();
    this.plantersGroup.name = 'gosick-blind-arcade-planters';
    this.butterfliesGroup = new THREE.Group();
    this.sporesGroup = new THREE.Group();
    this.group.add(this.floraGroup, this.plantersGroup, this.butterfliesGroup, this.sporesGroup);
    this.ocCenterpiece = ocCenterpiece;
    this.customEnabled = false;
    this.customPlanters = [];
    this._customEntries = new Map();
    this._customFootprints = [];
    this._studioEditActive = false;
    this._brushPreviewGroup = new THREE.Group();
    this._brushPreviewGroup.name = 'flora-brush-preview';
    this.group.add(this._brushPreviewGroup);
    this._initStudioBrushAssets();
    this.tex = buildEffectTextures(maxAniso);
    this.gouache = buildFloraGouacheTextures(maxAniso);
    this.bookshelves = Array.isArray(bookshelves) ? bookshelves : bookshelves ? [bookshelves] : [];
    this.libraryLadder = null;
    this.libraryTables = [];
    this.swayScale = 1;
    this.floraVisible = true;
    this.butterfliesVisible = true;
    this.layoutMode = 'right';
    this.density = 1.05;
    this.spread = 1.7;
    this.rotAngle = 10;
    this.rotVariance = 145;
    this.scaleBase = 1.35;
    this.scaleVariance = 0.46;
    this.clusters = [];
    this.planters = [];
    this.butterflies = [];
    this.swayingNodes = [];
    this.sporeSpecs = [];
    this._foliageMaterials = [];
    this._bloomMaterials = [];
    this._butterflyMaterials = [];
    this._geos = {};
    this.mats = {};
    const blooms = ['coral', 'hydrangea', 'lily', 'lotus', 'bellLantern', 'garland'];
    for (const [kind, maps] of Object.entries(this.gouache)) {
      if (kind === 'ownedTextures') continue;
      const plant = !['bark', 'soil', 'stone', 'gold'].includes(kind);
      const m = new THREE.MeshStandardMaterial({ ...maps, color: '#ffffff', roughness: 1,
        normalScale: new THREE.Vector2(kind === 'bark' ? 0.8 : 0.47, kind === 'bark' ? 0.8 : 0.47),
        side: plant ? THREE.DoubleSide : THREE.FrontSide, alphaTest: plant ? 0.36 : 0,
        metalness: kind === 'gold' ? 0.32 : 0, emissive: plant ? '#283325' : '#242015',
        emissiveMap: plant ? maps.map : null, emissiveIntensity: plant ? 0.08 : 0.015 });
      m.name = 'flora-gouache-' + kind;
      if (kind === 'hydrangea') {
        m.vertexColors = true;
        m.alphaTest = 0.42;
        m.normalScale.set(0.62, 0.62);
        m.emissive.set('#223058');
      } else if (kind === 'groundGrass') {
        m.alphaTest = 0.34;
        m.normalScale.set(0.48, 0.48);
        m.emissive.set('#1d2e1b');
        m.emissiveIntensity = 0.06;
      }
      this.mats[kind] = m;
      if (plant) (blooms.includes(kind) ? this._bloomMaterials : this._foliageMaterials).push(m);
    }
    this.mats.trunk = this.mats.bark;
    this.mats.stem = this.mats.bark;
    this.mats.recess = this.mats.stone.clone();
    this.mats.recess.color.set('#b4a68f');
    this.mats.shadow = new THREE.MeshBasicMaterial({ map: this.tex.floraShadowTex, transparent: true, opacity: 0.44, depthWrite: false });
    this.mats.shadowSoft = this.mats.shadow.clone();
    this.mats.shadowSoft.opacity = 0.19;
    this._buildAllClusters();
    this._presetClusters = this.clusters;
    this._buildButterflies();
    this._buildFloatingSpores();
    this.setPreferences(initialPrefs);
    this._refreshClusterLayouts();
    this.applyTimePreset(initialTimePreset, true);
    setObjectLayerPass(this.group, 2);
    setObjectLayerPass(this._brushPreviewGroup, 4);
    scene.add(this.group);
  }

  setOcCenterpiece(oc) { this.ocCenterpiece = oc; }

  _getKeepOutZones() {
    if (!this.ocCenterpiece || this.ocCenterpiece.userHidden) return [];
    const bounds = this.ocCenterpiece.getCollisionBounds?.();
    const zones = [{
      id: 'oc-keepout',
      x: bounds?.x ?? 0,
      z: bounds?.z ?? 0,
      rotY: this.ocCenterpiece.currentRotationY ?? 0,
      hx: Math.max(CUSTOM_PLANTER_LIMITS.ocHalfX, (bounds?.rx ?? 0) + 0.14),
      hz: Math.max(CUSTOM_PLANTER_LIMITS.ocHalfZ, (bounds?.rz ?? 0) + 0.14),
    }];
    const cushionFp = this.ocCenterpiece.getCushionFootprint?.();
    if (cushionFp) {
      zones.push({
        ...cushionFp,
        hx: cushionFp.hx + 0.08,
        hz: cushionFp.hz + 0.08,
      });
    }
    return zones;
  }

  _variation() {
    return { rotAngle: this.rotAngle, rotVariance: this.rotVariance, scaleBase: this.scaleBase, scaleVariance: this.scaleVariance };
  }

  _disposeGeometryTree(root) {
    const geometries = new Set();
    root.traverse(o => { if (o.geometry) geometries.add(o.geometry); });
    geometries.forEach(g => g.dispose()); root.clear();
  }

  _disposeCustomEntry(entry) {
    for (const c of entry.clusters) c.updateVariation = null;
    this._disposeGeometryTree(entry.pivot); entry.pivot.removeFromParent();
  }

  _buildCustomClusters(entry) {
    for (const c of entry.clusters) { c.updateVariation = null; this._disposeGeometryTree(c.root); c.root.removeFromParent(); }
    entry.clusters = [];
    const { spec, fp, pivot } = entry;
    const count = spec.kind === PLANTER_KINDS.POT ? 1 : THREE.MathUtils.clamp(Math.round(spec.length / 1.12), 1, 6);
    const usableHalfL = fp.hz - 0.27;
    for (let i = 0; i < count; i++) {
      const localZ = count === 1 ? 0 : -usableHalfL + (i + 0.5) * usableHalfL * 2 / count;
      const root = new THREE.Group(); root.position.set(0, 0, localZ); pivot.add(root);
      const c = { root, planter: fp, localZ, rootHalfL: Math.min(0.48, usableHalfL / count - 0.025), seed: spec.seed + i * 37, sideTag: 'custom', items: [], organs: [] };
      const built = buildClusterGeometry(c, this.spread, this.density, this._shelfFootprints(), this._customFootprints, this._variation());
      c.organs = built.organs; c.updateVariation = built.updateVariation;
      this._relaxationAdjustments += built.adjustments;
      for (const [kind, geometry] of built.geometries) {
        const node = new THREE.Mesh(geometry, this.mats[kind]);
        node.name = kind; node.castShadow = true; node.receiveShadow = true;
        node.userData.customPlanterId = spec.id;
        this._updateSwayWeights(geometry, c); root.add(node); c.items.push({ node, densityRank: 0 });
      }
      entry.clusters.push(c);
    }
    fp.members = entry.clusters;
    setObjectLayerPass(pivot, 2);
  }

  _syncCustomEntries() {
    if (this._disposed) return;
    if (!this._renderingCustom) {
      this._disposeGeometryTree(this.plantersGroup);
      for (const c of this._presetClusters) {
        this._disposeGeometryTree(c.root); c.root.visible = false;
        c.items = []; c.organs = []; c.updateVariation = null; c.planter = null;
      }
      this._renderingCustom = true; this._customLayoutKey = null;
    }
    const layoutKey = JSON.stringify([this.density, this.spread, this._shelfFootprints()]);
    const variationKey = JSON.stringify(this._variation());
    const layoutChanged = this._customLayoutKey !== layoutKey;
    const variationChanged = this._customVariationKey !== variationKey;
    const wanted = new Set(this.customPlanters.map(s => s.id));
    let occupancyChanged = false;
    for (const [id, entry] of this._customEntries) if (!wanted.has(id)) {
      this._disposeCustomEntry(entry); this._customEntries.delete(id); occupancyChanged = true;
    }
    // Keep the array identity: the zero-allocation variation writers retain it.
    this._customFootprints.splice(0, this._customFootprints.length, ...this.customPlanters.map(spec => {
      const old = this._customEntries.get(spec.id);
      return old && JSON.stringify(old.spec) === JSON.stringify(spec) ? old.fp : customPlanterToFootprint(spec);
    }));
    this._relaxationAdjustments = 0;
    const rebuilt = new Set();
    for (let i = 0; i < this.customPlanters.length; i++) {
      const spec = this.customPlanters[i];
      let entry = this._customEntries.get(spec.id);
      const changed = !entry || JSON.stringify(entry.spec) !== JSON.stringify(spec);
      if (changed) {
        occupancyChanged = true;
        const seedOnly = entry && ['kind', 'x', 'z', 'rotY', 'length'].every(k => entry.spec[k] === spec[k]);
        if (entry && !seedOnly) { this._disposeCustomEntry(entry); entry = null; }
        if (!entry) {
          const pivot = new THREE.Group(), fp = this._customFootprints[i];
          pivot.name = spec.id; pivot.position.set(spec.x, 0, spec.z); pivot.rotation.y = spec.rotY;
          const planterMesh = createPlanterMesh(fp, this.mats);
          planterMesh.position.set(0, 0, 0); planterMesh.rotation.y = 0;
          planterMesh.traverse(o => { o.userData.customPlanterId = spec.id; });
          pivot.add(planterMesh); this.plantersGroup.add(pivot); fp.mesh = planterMesh;
          entry = { spec: { ...spec }, fp, pivot, planterMesh, clusters: [] };
          this._customEntries.set(spec.id, entry);
        } else {
          entry.spec = { ...spec };
          this._customFootprints[i] = entry.fp;
        }
      }
      if (changed || layoutChanged) { this._buildCustomClusters(entry); rebuilt.add(entry); }
    }
    for (const entry of this._customEntries.values()) if (!rebuilt.has(entry) && (variationChanged || occupancyChanged)) {
      for (const c of entry.clusters) {
        this._relaxationAdjustments += c.updateVariation(this._variation());
        for (const { node } of c.items) this._updateSwayWeights(node.geometry, c);
      }
    }
    this.planters = this._customFootprints;
    this.clusters = [...this._customEntries.values()].flatMap(e => e.clusters);
    this._customLayoutKey = layoutKey; this._customVariationKey = variationKey;
  }

  exportCurrentAsCustomPlanters() {
    if (this.customEnabled) return this.getCustomPlanters();
    const specs = [];
    for (const [i, p] of this.planters.entries()) {
      const count = Math.ceil(p.hz * 2 / CUSTOM_PLANTER_LIMITS.maxTroughLength), step = p.hz * 2 / count;
      for (let j = 0; j < count; j++) {
        const center = worldXZ(p, 0, -p.hz + (j + 0.5) * step);
        specs.push({ id: `cp-preset-${i}-${j}`, kind: PLANTER_KINDS.TROUGH, ...center, rotY: p.rotY, length: step - (count > 1 ? 0.14 : 0), seed: (p.members?.[0]?.seed ?? 200 + i * 37) + j });
      }
    }
    return sanitizeCustomPlanters(specs);
  }

  getCustomPlanters() { return this.customPlanters.map(s => ({ ...s })); }

  _initStudioBrushAssets() {
    this._studioGold = new THREE.LineBasicMaterial({ color: '#e6bf70', transparent: true, opacity: 0.95, depthTest: false, depthWrite: false });
    this._studioRed = new THREE.LineDashedMaterial({ color: '#8e3540', dashSize: 0.10, gapSize: 0.07, transparent: true, opacity: 0.9, depthTest: false, depthWrite: false });
    this._studioPathMat = new THREE.MeshBasicMaterial({ color: '#e6bf70', transparent: true, opacity: 0.32, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, depthTest: false, depthWrite: false });
    const box = new THREE.BoxGeometry(1, 0.06, 1);
    this._studioFrameGeo = new THREE.EdgesGeometry(box);
    box.dispose();
    this._brushPreviewGroup.visible = false;
    setObjectLayerPass(this._brushPreviewGroup, 4);
  }

  _positionStudioFrame(frame, spec) {
    const fp = customPlanterToFootprint(spec);
    frame.position.set(spec.x, 0.09, spec.z); frame.rotation.y = spec.rotY;
    frame.scale.set(fp.hx * 2 + 0.12, 1, fp.hz * 2 + 0.12);
  }

  setStudioEditState({ active = false } = {}) {
    this._studioEditActive = !!active;
    if (!active) {
      this.clearBrushPreview();
    }
  }

  deleteCustomPlantersByIds(ids) {
    const removed = new Set(ids);
    this.customPlanters = this.customPlanters.filter(s => !removed.has(s.id));
    this._refreshClusterLayouts(); return this.getCustomPlanters();
  }

  clearCustomPlanters() {
    this.customEnabled = true; this.customPlanters = []; this.clearBrushPreview();
    this._refreshClusterLayouts(); return [];
  }

  _solveBrush(worldPoints, brushStyle) {
    const baseSeed = 400 + ((this._brushStrokeCursor || 0) * 197 + this.customPlanters.length * 41) % 900000;
    return plantersFromBrushPath(worldPoints, {
      brushStyle,
      shelves: this._shelfFootprints(),
      existingPlanters: this.customEnabled ? this._customFootprints : this.getCollisionFootprints(),
      keepOutZones: this._getKeepOutZones(),
      baseSeed,
      maxAdd: CUSTOM_PLANTER_LIMITS.maxCount - this.customPlanters.length,
    });
  }

  previewBrushPath(worldPoints, brushStyle = BRUSH_STYLES.MIXED) {
    this.clearBrushPreview();
    const result = this._solveBrush(worldPoints, brushStyle);
    const points = (Array.isArray(worldPoints) ? worldPoints : []).filter(p => p && Number.isFinite(p.x) && Number.isFinite(p.z));
    if (points.length > 1) {
      const geometry = new THREE.BufferGeometry().setFromPoints(points.map(p => new THREE.Vector3(p.x, 0.08, p.z)));
      this._brushPreviewGroup.add(new THREE.Line(geometry, this._studioGold));
      const vertices = [];
      for (let i = 1; i < points.length; i++) {
        const a = points[i - 1], b = points[i], length = Math.hypot(b.x - a.x, b.z - a.z);
        if (length < 1e-6) continue;
        const nx = -(b.z - a.z) / length * 0.055, nz = (b.x - a.x) / length * 0.055;
        vertices.push(a.x + nx, 0.075, a.z + nz, a.x - nx, 0.075, a.z - nz, b.x + nx, 0.075, b.z + nz,
          b.x + nx, 0.075, b.z + nz, a.x - nx, 0.075, a.z - nz, b.x - nx, 0.075, b.z - nz);
      }
      const band = new THREE.BufferGeometry(); band.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3));
      this._brushPreviewGroup.add(new THREE.Mesh(band, this._studioPathMat));
    }
    for (const { spec, valid } of result.previewItems) {
      const frame = new THREE.LineSegments(this._studioFrameGeo.clone(), valid ? this._studioGold : this._studioRed);
      this._positionStudioFrame(frame, spec); frame.computeLineDistances(); this._brushPreviewGroup.add(frame);
    }
    setObjectLayerPass(this._brushPreviewGroup, 4);
    this._brushPreviewGroup.visible = this._studioEditActive && this.floraVisible;
    return { validCount: result.specs.length, totalCount: result.previewItems.length };
  }

  clearBrushPreview() { this._disposeGeometryTree(this._brushPreviewGroup); this._brushPreviewGroup.visible = false; }

  commitBrushPath(worldPoints, brushStyle = BRUSH_STYLES.MIXED) {
    if (!this.customEnabled) this.setPreferences({ floraCustomEnabled: true, customPlanters: this.exportCurrentAsCustomPlanters() });
    const { specs } = this._solveBrush(worldPoints, brushStyle);
    const stamped = specs.map((spec) => ({ ...spec, id: nextCustomPlanterId('cpb') }));
    if (stamped.length) this._brushStrokeCursor = (this._brushStrokeCursor || 0) + 1;
    this.customPlanters.push(...stamped); this.clearBrushPreview(); this._refreshClusterLayouts();
    return { addedIds: stamped.map(s => s.id), planters: this.getCustomPlanters() };
  }

  _buildAllClusters() {
    const positions = { right: [-2.2, -1.1, 0, 1.15, 2.25, 3.2], left: [-2.2, -1.1, 0, 1.15, 2.25, 3.2], bottom: [-4.8, -2.4, 0, 2.4, 4.8], top: [-4.8, -2.4, 0, 2.4, 4.8] };
    let seed = 200;
    for (const [sideTag, values] of Object.entries(positions)) values.forEach((v, i) => {
      const vertical = sideTag === 'left' || sideTag === 'right';
      const root = new THREE.Group(); root.name = 'giant-flora-' + sideTag + '-' + i;
      this.floraGroup.add(root);
      this.clusters.push({ root, sideTag, seed: seed++, baseX: vertical ? (sideTag === 'left' ? -6.67 : 6.67) : v,
        baseZ: vertical ? v : sideTag === 'top' ? -5.4 : 4.32, densityRank: [0.12, 0.24, 0.46, 0.72, 1.02, 1.45][i],
        baseScale: 1, canopyHeight: 4.5, items: [], organs: [] });
    });
  }

  _buildButterflies() {
    const specs = [
      { x: 6.45, y: 4.9, z: 3.15, sideTag: 'right', densityRank: 0.1, colorIdx: 0, scale: 0.44, phase: 0.2, speed: 9.2 },
      { x: 7.4, y: 3.2, z: 4.15, sideTag: 'right', densityRank: 0.25, colorIdx: 1, scale: 0.48, phase: 1.5, speed: 8.4 },
      { x: 6.8, y: 5.8, z: 1.65, sideTag: 'right', densityRank: 0.45, colorIdx: 2, scale: 0.42, phase: 2.7, speed: 10.1 },
      { x: 7.35, y: 2.15, z: -1.45, sideTag: 'right', densityRank: 0.7, colorIdx: 0, scale: 0.38, phase: 3.1, speed: 9.0 },
      { x: 6.15, y: 1.85, z: 4.55, sideTag: 'right', densityRank: 1.1, colorIdx: 1, scale: 0.36, phase: 4.3, speed: 9.8 },
      { x: 7.9, y: 4.4, z: -3.45, sideTag: 'right', densityRank: 1.45, colorIdx: 2, scale: 0.4, phase: 0.8, speed: 8.6 },

      { x: -6.55, y: 4.8, z: 3.1, sideTag: 'left', densityRank: 0.15, colorIdx: 1, scale: 0.44, phase: 1.2, speed: 8.8 },
      { x: -7.5, y: 3.1, z: 4.0, sideTag: 'left', densityRank: 0.32, colorIdx: 0, scale: 0.46, phase: 2.4, speed: 9.6 },
      { x: -6.9, y: 5.65, z: 1.4, sideTag: 'left', densityRank: 0.55, colorIdx: 2, scale: 0.4, phase: 3.8, speed: 8.5 },
      { x: -7.4, y: 2.25, z: -1.65, sideTag: 'left', densityRank: 0.85, colorIdx: 0, scale: 0.38, phase: 5.0, speed: 9.3 },
      { x: -6.2, y: 1.9, z: 4.6, sideTag: 'left', densityRank: 1.25, colorIdx: 1, scale: 0.35, phase: 0.6, speed: 9.9 },

      { x: 2.45, y: 2.85, z: 4.65, sideTag: 'bottom', densityRank: 0.14, colorIdx: 0, scale: 0.42, phase: 1.9, speed: 9.4 },
      { x: -2.45, y: 2.75, z: 4.7, sideTag: 'bottom', densityRank: 0.34, colorIdx: 2, scale: 0.4, phase: 3.3, speed: 8.7 },
      { x: 4.85, y: 3.45, z: 4.75, sideTag: 'bottom', densityRank: 0.68, colorIdx: 1, scale: 0.38, phase: 0.9, speed: 9.1 },
      { x: -0.15, y: 2.35, z: 4.95, sideTag: 'bottom', densityRank: 1.05, colorIdx: 0, scale: 0.36, phase: 4.2, speed: 9.5 },

      { x: 0.15, y: 4.75, z: -5.15, sideTag: 'top', densityRank: 0.16, colorIdx: 1, scale: 0.44, phase: 4.7, speed: 9.1 },
      { x: 6.95, y: 3.95, z: -4.45, sideTag: 'top', densityRank: 0.36, colorIdx: 0, scale: 0.42, phase: 2.1, speed: 8.9 },
      { x: -6.95, y: 3.85, z: -4.45, sideTag: 'top', densityRank: 0.66, colorIdx: 2, scale: 0.4, phase: 5.3, speed: 9.3 },
      { x: 6.45, y: 4.65, z: -5.35, sideTag: 'top', densityRank: 1.08, colorIdx: 1, scale: 0.38, phase: 1.4, speed: 8.6 },
    ];

    const wingGeo = new THREE.PlaneGeometry(0.68, 1.0, 2, 2);
    wingGeo.rotateX(-Math.PI / 2);
    wingGeo.translate(0.34, 0, 0);
    this._geos.butterflyWing = wingGeo;

    const bodyGeo = new THREE.CapsuleGeometry(0.024, 0.26, 4, 6);
    bodyGeo.rotateX(Math.PI / 2);
    this._geos.butterflyBody = bodyGeo;

    const bodyMat = new THREE.MeshStandardMaterial({
      color: '#2c2044',
      emissive: '#4d3678',
      emissiveIntensity: 0.55,
      roughness: 0.45,
    });

    const texList = [this.tex.butterflyBlueTex, this.tex.butterflyVioletTex, this.tex.butterflyGoldPinkTex];
    const emissiveHexList = ['#6ae2ff', '#c994ff', '#ffb886'];

    for (let i = 0; i < specs.length; i++) {
      const sp = specs[i];
      const mat = new THREE.MeshStandardMaterial({
        map: texList[sp.colorIdx],
        transparent: true,
        opacity: 0.94,
        alphaTest: 0.08,
        side: THREE.DoubleSide,
        roughness: 0.32,
        metalness: 0.08,
        emissive: new THREE.Color(emissiveHexList[sp.colorIdx]),
        emissiveIntensity: 0.65,
        depthWrite: false,
      });
      this._butterflyMaterials.push(mat);

      const root = new THREE.Group();
      root.position.set(sp.x, sp.y, sp.z);
      root.scale.setScalar(sp.scale);
      root.rotation.order = 'YXZ';

      const body = new THREE.Mesh(bodyGeo, bodyMat);
      root.add(body);

      const leftWing = new THREE.Mesh(wingGeo, mat);
      const rightWing = new THREE.Mesh(wingGeo, mat);
      rightWing.scale.x = -1;
      root.add(leftWing, rightWing);

      this.butterfliesGroup.add(root);
      this.butterflies.push({
        root,
        leftWing,
        rightWing,
        sideTag: sp.sideTag,
        densityRank: sp.densityRank,
        baseX: sp.x,
        baseY: sp.y,
        baseZ: sp.z,
        phase: sp.phase,
        speed: sp.speed,
        baseYaw: sp.phase * 0.9,
      });
    }
  }

  _buildFloatingSpores() {
    const rng = createRng(7717);
    const total = 150;
    const positions = new Float32Array(total * 3);
    const colors = new Float32Array(total * 3);
    const colorChoices = [
      new THREE.Color('#ffe088'),
      new THREE.Color('#86efff'),
      new THREE.Color('#f4a6ff'),
      new THREE.Color('#ff9a6a'),
    ];

    for (let i = 0; i < total; i++) {
      const sideRoll = rng();
      let sideTag = 'right';
      let sx = 6.2 + rng() * 2.8;
      let sz = (rng() - 0.5) * 9.5;
      if (sideRoll >= 0.28 && sideRoll < 0.56) {
        sideTag = 'left';
        sx = -(6.2 + rng() * 2.8);
      } else if (sideRoll >= 0.56 && sideRoll < 0.78) {
        sideTag = 'top';
        sx = (rng() - 0.5) * 11.2;
        sz = -(4.15 + rng() * 1.75);
      } else if (sideRoll >= 0.78) {
        sideTag = 'bottom';
        sx = (rng() - 0.5) * 11.2;
        sz = 4.15 + rng() * 1.65;
      }
      const sy = 0.6 + rng() * 6.4;
      const densityRank = 0.1 + rng() * 1.8;
      const col = colorChoices[i % colorChoices.length];

      positions[i * 3] = sx;
      positions[i * 3 + 1] = sy;
      positions[i * 3 + 2] = sz;
      colors[i * 3] = col.r;
      colors[i * 3 + 1] = col.g;
      colors[i * 3 + 2] = col.b;

      this.sporeSpecs.push({
        baseX: sx,
        baseY: sy,
        baseZ: sz,
        sideTag,
        densityRank,
        phase: rng() * Math.PI * 2,
      });
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));

    this._sporeMaterial = new THREE.PointsMaterial({
      size: 0.24,
      map: this.tex.sporeGlowTex,
      transparent: true,
      opacity: 0.78,
      vertexColors: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      sizeAttenuation: true,
    });

    this.sporesPoints = new THREE.Points(geo, this._sporeMaterial);
    this.sporesPoints.name = 'flora-luminescent-spores';
    this.sporesGroup.add(this.sporesPoints);
  }



  _isSideActive(side) {
    const modes = { left: ['left'], right: ['right'], top: ['top'], bottom: ['bottom'], sides: ['left', 'right'], topBottom: ['top', 'bottom'], bottomRight: ['bottom', 'right'] };
    return !modes[this.layoutMode] || modes[this.layoutMode].includes(side);
  }

  _computeRadialAdjustedAnchor(baseX, baseZ, spread) {
    const factor = 0.99 + (spread - 1) * 0.025;
    return { x: baseX * factor, z: baseZ * factor };
  }

  _shelfFootprints() {
    const list = this.bookshelves.map(s => s?.getCollisionFootprint?.()).filter(Boolean);
    const ladderFp = this.libraryLadder?.getCollisionFootprint?.();
    if (ladderFp) list.push(ladderFp);
    for (let i = 0; i < this.libraryTables.length; i++) {
      const tblFp = this.libraryTables[i]?.getCollisionFootprint?.();
      if (tblFp) list.push(tblFp);
    }
    return list;
  }

  _clampPrefNum(val, fallback, min, max) {
    if (val === null || val === undefined || val === '') return THREE.MathUtils.clamp(fallback, min, max);
    const num = Number(val);
    return THREE.MathUtils.clamp(Number.isFinite(num) ? num : fallback, min, max);
  }

  _updateSwayWeights(geometry, cluster) {
    const rest = geometry.userData.restPositions;
    const count = rest.length / 3;
    let weights = geometry.userData.swayWeights;
    if (!weights || weights.length !== count) {
      weights = new Float32Array(count);
      geometry.userData.swayWeights = weights;
    }
    const hx = cluster.planter.hx;
    const hz = cluster.planter.hz;
    const localZ = cluster.localZ;
    for (let i = 0; i < count; i++) {
      const x = rest[i * 3], y = rest[i * 3 + 1], z = rest[i * 3 + 2] + localZ;
      const high = THREE.MathUtils.smoothstep(y, 0.67, 3.4);
      const outside = Math.max(Math.abs(x) - hx, Math.abs(z) - hz);
      weights[i] = Math.max(high, THREE.MathUtils.smoothstep(outside, 0.14, 0.65) * 0.35);
    }
  }

  _refreshClusterLayouts() {
    if (this._disposed) return;
    if (this.customEnabled) {
      this._syncCustomEntries();
      this._refreshEffectVisibility();
      return;
    }
    if (this._renderingCustom) {
      for (const entry of this._customEntries.values()) this._disposeCustomEntry(entry);
      this._customEntries.clear(); this._customFootprints.length = 0;
      this.clusters = this._presetClusters;
      this._renderingCustom = false; this._planterKey = null; this._floraKey = null;
    }
    const shelves = this._shelfFootprints();
    const planterKey = JSON.stringify([this.floraVisible, this.layoutMode, this.density, this.spread, shelves]);
    const floraKey = JSON.stringify([
      planterKey,
      this.rotAngle,
      this.rotVariance,
      this.scaleBase,
      this.scaleVariance,
    ]);
    const planterChanged = planterKey !== this._planterKey;
    const floraChanged = floraKey !== this._floraKey;
    if (planterChanged || floraChanged) {
      this._planterKey = planterKey;
      this._floraKey = floraKey;
      const variation = {
        rotAngle: this.rotAngle,
        rotVariance: this.rotVariance,
        scaleBase: this.scaleBase,
        scaleVariance: this.scaleVariance,
      };

      if (!planterChanged) {
        this._relaxationAdjustments = 0;
        for (const c of this.clusters) {
          if (!c.root.visible || !c.updateVariation) continue;
          this._relaxationAdjustments += c.updateVariation(variation);
          for (let i = 0; i < c.items.length; i++) {
            this._updateSwayWeights(c.items[i].node.geometry, c);
          }
        }
      } else {
        const active = this.clusters.filter(c => this.floraVisible && this._isSideActive(c.sideTag) && c.densityRank <= this.density);
        const oldPlanterGeos = new Set();
        this.plantersGroup.traverse(o => { if (o.geometry) oldPlanterGeos.add(o.geometry); });
        oldPlanterGeos.forEach(g => g.dispose());
        this.plantersGroup.clear();
        this.planters = solvePlanterLayout(active, this.spread, shelves);
        for (const fp of this.planters) { fp.mesh = createPlanterMesh(fp, this.mats); this.plantersGroup.add(fp.mesh); }

        const oldFloraGeos = new Set();
        this.floraGroup.traverse(o => { if (o.geometry) oldFloraGeos.add(o.geometry); });
        oldFloraGeos.forEach(g => g.dispose());

        this._relaxationAdjustments = 0;
        for (const c of this.clusters) {
          c.root.clear(); c.items = []; c.organs = []; c.updateVariation = null; c.root.visible = active.includes(c) && Boolean(c.planter);
          if (!c.root.visible) { c.planter = null; continue; }
          const anchor = worldXZ(c.planter, 0, c.localZ);
          c.root.position.set(anchor.x, 0, anchor.z); c.root.rotation.y = c.planter.rotY;
          const built = buildClusterGeometry(c, this.spread, this.density, shelves, this.planters, variation);
          c.organs = built.organs;
          c.updateVariation = built.updateVariation;
          this._relaxationAdjustments += built.adjustments;
          for (const [kind, geometry] of built.geometries) {
            const mesh = new THREE.Mesh(geometry, this.mats[kind]);
            mesh.name = kind; mesh.castShadow = true; mesh.receiveShadow = true;
            this._updateSwayWeights(geometry, c);
            c.root.add(mesh); c.items.push({ node: mesh, densityRank: 0 });
          }
        }
        setObjectLayerPass(this.group, 2);
      }
    }
    this._refreshEffectVisibility();
  }

  _refreshEffectVisibility() {
    this.floraGroup.visible = this.floraVisible;
    this.plantersGroup.visible = this.floraVisible;
    this.sporesGroup.visible = this.floraVisible;
    this.butterfliesGroup.visible = this.butterfliesVisible;
    if (!this.floraVisible) { this._brushPreviewGroup.visible = false; }
    for (const bf of this.butterflies) {
      bf.root.visible = this.butterfliesVisible && this._isSideActive(bf.sideTag) && bf.densityRank <= Math.max(0.45, this.density * 1.05);
      const { x, z } = this._computeRadialAdjustedAnchor(bf.baseX, bf.baseZ, this.spread);
      bf.currentBaseX = x; bf.currentBaseZ = z; bf.currentBaseY = bf.baseY * (0.8 + this.spread * 0.15);
    }
    setObjectLayerPass(this._brushPreviewGroup, 4);
    this.update(0, 0);
  }

  setPreferences(prefs = {}) {
    if ('floraCustomEnabled' in prefs) this.customEnabled = prefs.floraCustomEnabled === true;
    if ('customPlanters' in prefs) this.customPlanters = sanitizeCustomPlanters(prefs.customPlanters);
    if ('showFlora' in prefs) this.floraVisible = prefs.showFlora !== false;
    if ('showButterflies' in prefs) this.butterfliesVisible = prefs.showButterflies !== false;
    if (FLORA_LAYOUT_MODES.includes(prefs.floraLayout)) this.layoutMode = prefs.floraLayout;
    if ('floraDensity' in prefs) this.density = this._clampPrefNum(prefs.floraDensity, 1.05, 0.25, 2);
    if ('floraSpread' in prefs) this.spread = this._clampPrefNum(prefs.floraSpread, 1.7, 0.5, 1.8);
    if ('floraSwayScale' in prefs) this.setSwayScale(prefs.floraSwayScale);
    if ('floraRotAngle' in prefs) this.rotAngle = this._clampPrefNum(prefs.floraRotAngle, 10, -180, 180);
    if ('floraRotVariance' in prefs) this.rotVariance = this._clampPrefNum(prefs.floraRotVariance, 145, 0, 180);
    if ('floraScaleBase' in prefs) this.scaleBase = this._clampPrefNum(prefs.floraScaleBase, 1.35, 0.55, 1.45);
    if ('floraScaleVariance' in prefs) this.scaleVariance = this._clampPrefNum(prefs.floraScaleVariance, 0.46, 0, 0.6);
    this._refreshClusterLayouts();
  }

  setSwayScale(value) { this.swayScale = this._clampPrefNum(value, 1.0, 0, 2); }
  setBookshelves(bookshelves) {
    this.bookshelves = Array.isArray(bookshelves) ? bookshelves : bookshelves ? [bookshelves] : [];
    this._refreshClusterLayouts();
  }
  setLibraryLadder(libraryLadder) {
    this.libraryLadder = libraryLadder || null;
    this._refreshClusterLayouts();
  }
  setLibraryTables(libraryTables) {
    this.libraryTables = Array.isArray(libraryTables) ? libraryTables : libraryTables ? [libraryTables] : [];
    this._refreshClusterLayouts();
  }

  applyTimePreset(timePreset, immediate = false) {
    const id = (typeof timePreset === 'string' ? timePreset : timePreset?.id) || 'afternoon';
    const spec = FLORA_TIME_STYLES[id] || FLORA_TIME_STYLES.afternoon;
    const stoneTints = { afternoon: '#fff5e4', dusk: '#edc29b', night: '#a9b8ce', morning: '#edf1e4' };
    const goldTints = { afternoon: '#fff0cf', dusk: '#f7c17b', night: '#a1aec7', morning: '#eee7ce' };
    const change = (material, color, intensity) => {
      const tint = new THREE.Color(color);
      gsap.killTweensOf([material.color, material]);
      if (immediate) { material.color.copy(tint); material.emissiveIntensity = intensity; }
      else { gsap.to(material.color, { r: tint.r, g: tint.g, b: tint.b, duration: 0.65 }); gsap.to(material, { emissiveIntensity: intensity, duration: 0.65 }); }
    };
    this._foliageMaterials.forEach(m => change(m, spec.foliageTint, spec.foliageEmissive * 0.32));
    this._bloomMaterials.forEach(m => change(m, spec.bloomTint, spec.bloomEmissive * 0.3));
    change(this.mats.stone, stoneTints[id] || stoneTints.afternoon, id === 'night' ? 0.075 : 0.02);
    const recessTint = new THREE.Color(stoneTints[id] || stoneTints.afternoon).multiply(new THREE.Color('#b4a68f'));
    change(this.mats.recess, recessTint, id === 'night' ? 0.04 : 0.01);
    change(this.mats.gold, goldTints[id] || goldTints.afternoon, id === 'dusk' ? 0.085 : 0.035);
    for (const m of this._butterflyMaterials) {
      gsap.killTweensOf(m);
      if (immediate) { m.emissiveIntensity = spec.butterflyEmissive; m.opacity = spec.butterflyOpacity; }
      else gsap.to(m, { emissiveIntensity: spec.butterflyEmissive, opacity: spec.butterflyOpacity, duration: 0.65 });
    }
    if (this._sporeMaterial) {
      gsap.killTweensOf(this._sporeMaterial);
      if (immediate) this._sporeMaterial.opacity = spec.sporeOpacity;
      else gsap.to(this._sporeMaterial, { opacity: spec.sporeOpacity, duration: 0.65 });
    }
  }

  getActiveClusterCount() { return this.group.visible && this.floraVisible ? this.clusters.filter(c => c.root.visible).length : 0; }
  getEstimatedMaxHeight() {
    let height = 0;
    for (const c of this.clusters) if (c.root.visible && this.floraVisible && this.group.visible) c.root.traverse(o => {
      if (!o.geometry) return;
      if (!o.geometry.boundingBox) o.geometry.computeBoundingBox();
      height = Math.max(height, o.geometry.boundingBox.max.y + 0.035 * this.swayScale);
    });
    return Number(height.toFixed(2));
  }
  getCollisionFootprints() {
    if (!this.floraVisible || !this.group.visible || this._disposed) return [];
    if (this.customEnabled) return [...this._customEntries.values()].map(entry => customPlanterToFootprint(entry.spec));
    return this.planters.filter(p => p.mesh.visible).map(({ id, kind, sideTag, x, z, rotY, hx, hz, topY }) => ({ id, kind, sideTag, x, z, rotY, hx, hz, topY }));
  }
  getCustomPlanterFootprints() {
    if (!this.customEnabled || !this.floraVisible || !this.group.visible || this._disposed) return [];
    return [...this._customEntries.values()].map(entry => customPlanterToFootprint(entry.spec));
  }
  containsWorldPoint(wx, wz, pad = 0.08) { return this.getCollisionFootprints().some(p => containsFootprint(p, wx, wz, pad)); }

  getPlanterDiagnostics() {
    const fps = this.getCollisionFootprints(), shelves = this._shelfFootprints();
    let planterOverlaps = 0, shelfOverlaps = 0, sampledVertices = 0, grassSampledVertices = 0, grassWallViolations = 0, wallViolations = 0, shelfVertexViolations = 0, rootViolations = 0, groundViolations = 0;
    for (let i = 0; i < fps.length; i++) {
      for (let j = i + 1; j < fps.length; j++) if (footprintsOverlap(fps[i], fps[j])) planterOverlaps++;
      shelves.forEach(s => { if (footprintsOverlap(fps[i], s, 0.2)) shelfOverlaps++; });
    }
    if (this.floraVisible && this.group.visible && fps.length) {
      for (const fp of this.planters) {
        if (!fp.mesh?.visible) continue;
        const grassMesh = fp.mesh.getObjectByName('planter-ground-grass');
        const gPos = grassMesh?.geometry?.attributes?.position;
        if (!gPos) continue;
        for (let i = 0; i < gPos.count; i++) {
          const p = worldXZ(fp, gPos.getX(i), gPos.getZ(i)), y = gPos.getY(i);
          grassSampledVertices++;
          sampledVertices++;
          if (y < 0.03) groundViolations++;
          if (fps.some(other => pointInPlanterWall(other, p.x, y, p.z))) {
            grassWallViolations++;
            wallViolations++;
          }
        }
      }
    }
    for (const c of this.clusters) {
      if (!c.root.visible || !fps.length) continue;
      const pose = c.planter;
      for (const o of c.organs) if (Math.abs(o.root.x) > PLANTER.innerHalfW - o.root.radius - 0.025 + 1e-6 || Math.abs(o.root.z) > c.planter.hz - o.root.radius - 0.17 + 1e-6) rootViolations++;
      for (const { node } of c.items) {
        const pos = node.geometry.attributes.position;
        for (let i = 0; i < pos.count; i++) {
          const p = worldXZ(pose, pos.getX(i), pos.getZ(i) + c.localZ), y = pos.getY(i);
          sampledVertices++;
          if (y < 0.03) groundViolations++;
          if (fps.some(fp => pointInPlanterWall(fp, p.x, y, p.z))) wallViolations++;
          if (y < 7.45 && shelves.some(s => containsFootprint(s, p.x, p.z, 0.02))) shelfVertexViolations++;
        }
      }
    }
    return { activePlanters: fps.length, maxOuterWidth: fps.length ? Math.max(...fps.map(p => p.hx * 2)) : 0,
      activeClusters: this.getActiveClusterCount(), orphanPlanters: this.planters.filter(p => this.floraVisible && !p.members.some(c => c.root.visible)).length,
      unbasedClusters: this.clusters.filter(c => c.root.visible && !c.planter?.mesh?.visible).length,
      planterOverlaps, shelfOverlaps, sampledVertices, grassSampledVertices, grassWallViolations, wallViolations, groundViolations, shelfVertexViolations, rootViolations,
      relaxationIterations: 10, relaxationAdjustments: this._relaxationAdjustments || 0,
      zeroCollisions: !(planterOverlaps || shelfOverlaps || wallViolations || groundViolations || shelfVertexViolations || rootViolations) };
  }

  update(elapsed, delta = 0.016) {
    void delta;
    if (this._disposed) return;
    if (this.floraVisible) for (const c of this.clusters) {
      if (!c.root.visible) continue;
      const waveX = Math.sin(elapsed * 1.15 + c.seed) * 0.035 * this.swayScale;
      const waveZ = Math.cos(elapsed * 0.85 + c.seed * 0.7) * 0.029 * this.swayScale;
      for (const { node } of c.items) {
        const g = node.geometry, rest = g.userData.restPositions, weights = g.userData.swayWeights, pos = g.attributes.position;
        for (let i = 0; i < pos.count; i++) {
          const weight = weights[i], x = rest[i * 3] + waveX * weight, z = rest[i * 3 + 2] + waveZ * weight;
          let y = Math.max(0.035, rest[i * 3 + 1] + waveZ * weight * 0.2);
          if (y < PLANTER.rimTopY + 0.09) {
            const world = worldXZ(c.planter, x, z + c.localZ);
            for (const fp of this.planters) if (pointInPlanterWall(fp, world.x, y, world.z, 0.065)) y = PLANTER.rimTopY + 0.09;
          }
          pos.setXYZ(i, x, y, z);
        }
        pos.needsUpdate = true;
      }
    }
    if (this.butterfliesVisible) {
      const orbitAmp = Math.max(0.25, this.swayScale * 0.6 + 0.4);
      for (let i = 0; i < this.butterflies.length; i++) {
        const bf = this.butterflies[i];
        if (!bf.root.visible) continue;
        const t = elapsed + bf.phase * 1.7;
        const flap = Math.sin(elapsed * bf.speed + bf.phase) * 0.78 + 0.16;
        bf.leftWing.rotation.z = flap;
        bf.rightWing.rotation.z = -flap;

        const bx = bf.currentBaseX ?? bf.baseX;
        const by = bf.currentBaseY ?? bf.baseY;
        const bz = bf.currentBaseZ ?? bf.baseZ;
        bf.root.position.x = bx + Math.sin(t * 0.75) * 0.48 * orbitAmp;
        bf.root.position.y = by + Math.sin(t * 1.65) * 0.22 + Math.cos(elapsed * bf.speed * 0.5) * 0.03;
        bf.root.position.z = bz + Math.cos(t * 0.58) * 0.42 * orbitAmp;
        bf.root.rotation.y = bf.baseYaw + Math.sin(t * 0.75) * 0.65;
        bf.root.rotation.x = -0.18 + Math.cos(t * 1.1) * 0.12;
      }
    }

    if (this.floraVisible && this.sporesPoints) {
      const pos = this.sporesPoints.geometry.attributes.position;
      const spreadScale = THREE.MathUtils.clamp(0.58 + this.spread * 0.4, 0.72, 1.38);
      for (let i = 0; i < this.sporeSpecs.length; i++) {
        const sp = this.sporeSpecs[i];
        const visible = this._isSideActive(sp.sideTag) && sp.densityRank <= this.density;
        if (!visible) {
          pos.setXYZ(i, 0, -999, 0);
          continue;
        }
        const { x, z } = this._computeRadialAdjustedAnchor(sp.baseX, sp.baseZ, this.spread);
        pos.setXYZ(
          i,
          x + Math.sin(elapsed * 0.48 + sp.phase) * 0.35,
          sp.baseY * spreadScale + Math.cos(elapsed * 0.62 + sp.phase * 1.4) * 0.28,
          z + Math.cos(elapsed * 0.42 + sp.phase * 0.8) * 0.35,
        );
      }
      pos.needsUpdate = true;
    }
  }


  dispose() {
    if (this._disposed) return;
    this._disposed = true;
    const geometries = new Set(Object.values(this._geos)), materials = new Set([...Object.values(this.mats), this._studioGold, this._studioRed, this._studioPathMat]);
    if (this._studioFrameGeo) geometries.add(this._studioFrameGeo);
    const textures = new Set([...this.tex.ownedTextures, ...this.gouache.ownedTextures]);
    this.group.traverse(o => {
      if (o.geometry) geometries.add(o.geometry);
      if (o.material) (Array.isArray(o.material) ? o.material : [o.material]).forEach(m => materials.add(m));
    });
    for (const m of materials) {
      gsap.killTweensOf([m, m.color]);
      for (const value of Object.values(m)) if (value?.isTexture) textures.add(value);
      m.dispose();
    }
    textures.forEach(t => t.dispose()); geometries.forEach(g => g.dispose());
    this.group.removeFromParent(); this.group.clear(); this.planters = [];
    for (const c of this.clusters) c.updateVariation = null;
    this._customEntries.clear(); this._customFootprints.length = 0;
    this._presetClusters.length = 0;
    this.customPlanters = [];
    this.clusters.length = 0; this.butterflies.length = 0; this.sporeSpecs.length = 0;
  }
}
