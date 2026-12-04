import * as THREE from 'three';
import gsap from 'gsap';
import { MAX_BOOK_STACK_COUNT, OC_SANCTUARY } from '../config/theme.js';
import { InteractiveBook } from './InteractiveBook.js';
import { BOOK_VARIANT_IDS, getBookVariantProfile } from './bookAnatomy.js';
import { setObjectLayerPass } from '../scene/SceneManager.js';
import { getOBBOverlapSAT, getSheetOverlapInfo } from '../interaction/paperPhysics.js';
import { sampleReliefHeight, sampleTrimmedAlpha } from '../textures/alphaTrimTexture.js';

const WORLD_INTERACT_BOUND = 10000;

function computeSunbeamPoseFromSunPos(sunPos) {
  const sx = Number(sunPos?.[0]) || -5.2;
  const sy = Math.max(4.0, Number(sunPos?.[1]) || 10.4);
  const sz = Number(sunPos?.[2]) || -2.8;
  const rx = -sx;
  const rz = -sz;
  const rotY = Math.hypot(rx, rz) > 1e-4 ? Math.atan2(rx, rz) - Math.PI * 0.25 : 0;
  const x = THREE.MathUtils.clamp(sx / sy, -0.9, 0.9) * 1.15;
  const z = THREE.MathUtils.clamp(sz / sy, -0.9, 0.9) * 1.05;
  return { x, z, rotY };
}

function normalizeAtmosphereScale(value) {
  if (value === null || typeof value === 'boolean' || typeof value === 'symbol') return 1.0;
  if (typeof value === 'string') {
    if (value.trim() === '') return 1.0;
  } else if (typeof value !== 'number') {
    return 1.0;
  }
  const num = Number(value);
  return Number.isFinite(num) ? THREE.MathUtils.clamp(num, 0, 2.5) : 1.0;
}

function isPointInsideObstacleFootprint(wx, wz, fp, margin = 0.04) {
  if (!fp) return false;
  const dx = wx - fp.x;
  const dz = wz - fp.z;
  const rot = fp.rotY || 0;
  if (Math.abs(rot) < 1e-4) {
    return Math.abs(dx) <= fp.hx + margin && Math.abs(dz) <= fp.hz + margin;
  }
  const cos = Math.cos(rot);
  const sin = Math.sin(rot);
  const lx = dx * cos - dz * sin;
  const lz = dx * sin + dz * cos;
  return Math.abs(lx) <= fp.hx + margin && Math.abs(lz) <= fp.hz + margin;
}

function createManuscriptStack({ width, height, layers = 4, topTexture, edgeMap, paperBumpMap, roundShadowMap, seed = 1 }) {
  const group = new THREE.Group();

  const stackShadow = new THREE.Mesh(
    new THREE.PlaneGeometry(width * 1.24, height * 1.22),
    new THREE.MeshBasicMaterial({ map: roundShadowMap, transparent: true, opacity: 0.45, depthWrite: false }),
  );
  stackShadow.rotation.x = -Math.PI / 2;
  stackShadow.position.set(0.035, 0.002, 0.035);
  group.add(stackShadow);

  const edgeMat = new THREE.MeshStandardMaterial({
    map: edgeMap,
    roughness: 0.9,
    metalness: 0.02,
  });

  const blockH = 0.034;
  for (let i = 0; i < layers; i++) {
    const block = new THREE.Mesh(
      new THREE.BoxGeometry(width * (0.93 - i * 0.014), blockH, height * (0.93 - i * 0.014)),
      edgeMat,
    );
    block.position.set(
      Math.sin(seed + i * 2.1) * 0.022,
      blockH * 0.5 + i * blockH,
      Math.cos(seed + i * 1.7) * 0.022,
    );
    block.rotation.y = Math.sin(seed * 3 + i) * 0.055;
    block.castShadow = i === 0;
    block.receiveShadow = true;
    group.add(block);
  }

  const underSheetGeo = new THREE.PlaneGeometry(width * 0.96, height * 0.96);
  underSheetGeo.rotateX(-Math.PI / 2);
  const underSheet = new THREE.Mesh(
    underSheetGeo,
    new THREE.MeshStandardMaterial({
      color: '#e5cfac',
      bumpMap: paperBumpMap,
      bumpScale: 0.02,
      roughness: 0.9,
    }),
  );
  underSheet.position.set(Math.sin(seed + 4.2) * 0.018, layers * blockH + 0.001, Math.cos(seed + 3.4) * 0.018);
  underSheet.rotation.y = Math.sin(seed * 2.1) * 0.08;
  underSheet.receiveShadow = true;
  group.add(underSheet);

  const topGeo = new THREE.PlaneGeometry(width, height, 6, 8);
  topGeo.rotateX(-Math.PI / 2);
  const topPos = topGeo.attributes.position;
  for (let i = 0; i < topPos.count; i++) {
    const px = topPos.getX(i) / (width * 0.5);
    const pz = topPos.getZ(i) / (height * 0.5);
    topPos.setY(i, Math.max(0, (px * px + pz * pz - 0.5) * 0.008));
  }
  topGeo.computeVertexNormals();

  const topMat = new THREE.MeshStandardMaterial({
    map: topTexture,
    bumpMap: paperBumpMap,
    bumpScale: 0.022,
    alphaTest: 0.35,
    roughness: 0.9,
    metalness: 0.01,
    side: THREE.DoubleSide,
  });
  const topSheet = new THREE.Mesh(topGeo, topMat);
  topSheet.position.set(Math.sin(seed + layers * 2.1) * 0.02, layers * blockH + 0.004, Math.cos(seed + layers * 1.7) * 0.02);
  topSheet.rotation.y = Math.sin(seed * 3 + layers) * 0.06;
  topSheet.receiveShadow = true;
  group.add(topSheet);

  return { group, shadowMesh: stackShadow, underSheet, topSheet };
}

/**
 * 构建来自《个人网站》的手绘水彩书房器物：
 * 结合真实立体托底与轮廓接触阴影，并对主手绘贴图平面注入 UV Alpha 透明区穿透拾取。
 */
function createPaintedPropEntity({ propAsset, width, relief = 'flat', kind = 'flat' }) {
  const aspect = propAsset.aspect || 1;
  const depth = width / Math.max(0.2, aspect);
  const group = new THREE.Group();

  const sScale = propAsset.dualShadow?.shadowPlaneScale || 1.12;
  const aoGeo = new THREE.PlaneGeometry(width * sScale, depth * sScale);
  aoGeo.rotateX(-Math.PI / 2);
  const aoShadowMesh = new THREE.Mesh(
    aoGeo,
    new THREE.MeshBasicMaterial({
      map: propAsset.dualShadow?.aoMap || propAsset.contactShadowMap,
      transparent: true,
      opacity: 0.54,
      depthWrite: false,
    }),
  );
  aoShadowMesh.position.set(0, 0.002, 0);
  aoShadowMesh.renderOrder = 10;
  group.add(aoShadowMesh);

  const castGeo = new THREE.PlaneGeometry(width * sScale * 1.04, depth * sScale * 1.04);
  castGeo.rotateX(-Math.PI / 2);
  const shadowMesh = new THREE.Mesh(
    castGeo,
    new THREE.MeshBasicMaterial({
      map: propAsset.dualShadow?.castShadowMap || propAsset.contactShadowMap,
      transparent: true,
      opacity: 0.42,
      depthWrite: false,
    }),
  );
  shadowMesh.position.set(0.032, 0.001, 0.024);
  shadowMesh.renderOrder = 9;
  group.add(shadowMesh);

  let spriteY = 0.012;
  let visualHeight = 0.06;

  if (relief === 'teacup') {
    const saucer = new THREE.Mesh(
      new THREE.CylinderGeometry(width * 0.42, width * 0.34, 0.022, 24),
      new THREE.MeshStandardMaterial({ color: '#7a5233', roughness: 0.78, metalness: 0.04 }),
    );
    saucer.position.set(-0.02, 0.011, 0);
    saucer.castShadow = true;
    saucer.receiveShadow = true;
    group.add(saucer);

    const cup = new THREE.Mesh(
      new THREE.CylinderGeometry(width * 0.3, width * 0.24, 0.11, 24),
      new THREE.MeshStandardMaterial({ color: '#dfd0b8', roughness: 0.68, metalness: 0.02 }),
    );
    cup.position.set(-0.02, 0.075, 0);
    cup.castShadow = true;
    cup.receiveShadow = true;
    group.add(cup);

    const rimRing = new THREE.Mesh(
      new THREE.TorusGeometry(width * 0.285, 0.011, 8, 24),
      new THREE.MeshStandardMaterial({ color: '#eadfce', roughness: 0.52, metalness: 0.02 }),
    );
    rimRing.rotation.x = Math.PI / 2;
    rimRing.position.set(-0.02, 0.132, 0);
    group.add(rimRing);

    const teaLiquid = new THREE.Mesh(
      new THREE.CircleGeometry(width * 0.255, 22),
      new THREE.MeshStandardMaterial({ color: '#7e3314', roughness: 0.16, metalness: 0.06 }),
    );
    teaLiquid.rotation.x = -Math.PI / 2;
    teaLiquid.position.set(-0.02, 0.125, 0);
    group.add(teaLiquid);

    spriteY = 0.132;
    visualHeight = 0.16;
  } else if (relief === 'inkwell') {
    const bottle = new THREE.Mesh(
      new THREE.CylinderGeometry(width * 0.21, width * 0.24, 0.18, 8),
      new THREE.MeshStandardMaterial({ color: '#2b3949', roughness: 0.56, metalness: 0.12 }),
    );
    bottle.position.set(-width * 0.16, 0.09, -depth * 0.14);
    bottle.castShadow = true;
    bottle.receiveShadow = true;
    group.add(bottle);

    const cap = new THREE.Mesh(
      new THREE.CylinderGeometry(width * 0.12, width * 0.14, 0.055, 16),
      new THREE.MeshStandardMaterial({ color: '#5b4635', roughness: 0.64, metalness: 0.12 }),
    );
    cap.position.set(-width * 0.16, 0.205, -depth * 0.14);
    cap.castShadow = true;
    group.add(cap);

    spriteY = 0.236;
    visualHeight = 0.26;
  } else if (relief === 'watercolorKit') {
    const dish = new THREE.Mesh(
      new THREE.CylinderGeometry(width * 0.32, width * 0.29, 0.022, 22),
      new THREE.MeshStandardMaterial({ color: '#e6dcc8', roughness: 0.78, metalness: 0.02 }),
    );
    dish.position.set(-width * 0.11, 0.011, 0.01);
    dish.castShadow = true;
    dish.receiveShadow = true;
    group.add(dish);
    spriteY = 0.024;
    visualHeight = 0.068;
  } else if (relief === 'pocketWatch') {
    const watchBody = new THREE.Mesh(
      new THREE.CylinderGeometry(width * 0.34, width * 0.33, 0.024, 24),
      new THREE.MeshStandardMaterial({ color: '#9c7b46', roughness: 0.52, metalness: 0.38 }),
    );
    watchBody.position.set(-0.015, 0.012, 0.02);
    watchBody.castShadow = true;
    group.add(watchBody);

    const bezel = new THREE.Mesh(
      new THREE.TorusGeometry(width * 0.34, 0.014, 8, 26),
      new THREE.MeshStandardMaterial({ color: '#b48d4e', roughness: 0.48, metalness: 0.48 }),
    );
    bezel.rotation.x = Math.PI / 2;
    bezel.position.set(-0.015, 0.024, 0.02);
    group.add(bezel);

    spriteY = 0.026;
    visualHeight = 0.072;
  }

  const peakHeight =
    relief === 'watercolorKit' || relief === 'pocketWatch'
      ? 0.042
      : relief === 'teacup' || relief === 'inkwell'
        ? 0.036
        : kind === 'waxLetter'
          ? 0.036
          : 0.028;

  const spriteGeo = new THREE.PlaneGeometry(width, depth, 20, 20);
  spriteGeo.rotateX(-Math.PI / 2);
  const pos = spriteGeo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const px = pos.getX(i);
    const pz = pos.getZ(i);
    const u = px / Math.max(0.01, width) + 0.5;
    const v = 0.5 - pz / Math.max(0.01, depth);
    const rh = sampleReliefHeight(propAsset.relief, u, v);
    const nx = px / (width * 0.5);
    const nz = pz / (depth * 0.5);
    const flatCurl = relief === 'flat' ? Math.max(0, (nx * nx + nz * nz) * 0.01) * Math.min(1, rh * 1.8) : 0;
    pos.setY(i, rh * peakHeight + flatCurl);
  }
  spriteGeo.computeVertexNormals();

  if (relief === 'flat') {
    visualHeight = Math.max(visualHeight, spriteY + peakHeight);
  }

  const isSculptedMaterial =
    relief !== 'flat' || kind === 'waxLetter' || kind === 'ginkgoKey';
  const ns = kind === 'waxLetter' ? 1.45 : isSculptedMaterial ? 1.35 : 0.95;

  const spriteMat = new THREE.MeshStandardMaterial({
    map: propAsset.texture,
    normalMap: propAsset.relief?.normalMap || null,
    normalScale: new THREE.Vector2(ns, ns),
    transparent: true,
    alphaTest: 0.08,
    roughness: isSculptedMaterial ? 0.84 : 0.88,
    metalness: kind === 'ginkgoKey' || relief === 'pocketWatch' ? 0.1 : 0.02,
    side: THREE.DoubleSide,
  });

  const spriteMesh = new THREE.Mesh(spriteGeo, spriteMat);
  spriteMesh.position.y = spriteY;
  spriteMesh.castShadow = relief === 'flat';
  spriteMesh.receiveShadow = true;
  spriteMesh.raycast = function alphaAwareRaycast(raycaster, intersects) {
    const hits = [];
    THREE.Mesh.prototype.raycast.call(this, raycaster, hits);
    for (let i = 0; i < hits.length; i++) {
      const h = hits[i];
      if (!h.uv || sampleTrimmedAlpha(propAsset, h.uv.x, h.uv.y) >= 38) {
        intersects.push(h);
      }
    }
  };
  group.add(spriteMesh);

  return {
    group,
    shadowMesh,
    aoShadowMesh,
    spriteMesh,
    halfWidth: width * 0.48,
    halfHeight: depth * 0.48,
    visualHeight,
  };
}

class DraggablePropItem {
  constructor({
    id,
    kind,
    group,
    shadowMesh = null,
    aoShadowMesh = null,
    parts = {},
    halfWidth,
    halfHeight,
    visualHeight = 0.14,
    initialX,
    initialZ,
    initialRotationY = 0,
    dragLiftMax = 0.56,
    posLerpSpeed = 20,
    isSolidForSheetOcclusion = true,
  }) {
    this.id = id;
    this.kind = kind;
    this.isPropEntity = true;
    this.group = group;
    this.shadowMesh = shadowMesh;
    this.aoShadowMesh = aoShadowMesh;
    this.parts = parts;
    this.halfWidth = halfWidth;
    this.halfHeight = halfHeight;
    this.visualHeight = visualHeight;
    this.dragLiftMax = dragLiftMax;
    this.posLerpSpeed = posLerpSpeed;
    this.isSolidForSheetOcclusion = isSolidForSheetOcclusion;
    this.stackedOn = null;
    this.sunShadowOffset = new THREE.Vector2(0.032, 0.024);

    this.homePos = new THREE.Vector2(initialX, initialZ);
    this.homeRotationY = initialRotationY;
    this.currentPos = new THREE.Vector2(initialX, initialZ);
    this.targetPos = new THREE.Vector2(initialX, initialZ);
    this.targetRotationY = initialRotationY;

    this.supportY = 0.014;
    this.restingOnTableId = null;
    this.offsetY = 0;
    this.liftHeight = 0;
    this.targetLiftHeight = 0;
    this.clickBounceY = 0;
    this.clickSpinDelta = 0;
    this.isDragging = false;
    this.isCarriedInStack = false;
    this.isHovered = false;
    this.userHidden = false;
    this.passLayer = 2;
    this.onSettledToLayer2 = null;

    this.group.name = `prop-item-${id}`;
    this.group.traverse((obj) => {
      if (obj.isMesh && obj !== this.shadowMesh && obj !== this.aoShadowMesh) {
        obj.userData.interactiveProp = this;
      }
    });

    setObjectLayerPass(this.group, 2);
    this.syncTransforms();
  }

  setUserVisible(visible) {
    this.userHidden = !visible;
    this.group.visible = Boolean(visible);
    if (this.userHidden) {
      this.isHovered = false;
      this.isDragging = false;
    }
  }

  setSunShadowVector(dx, dz, immediate = false) {
    if (immediate) {
      this.sunShadowOffset.set(dx, dz);
      return;
    }
    gsap.killTweensOf(this.sunShadowOffset);
    gsap.to(this.sunShadowOffset, { x: dx, y: dz, duration: 0.65, ease: 'power2.inOut' });
  }

  setRenderPass(passLayer) {
    if (this.passLayer === passLayer) return;
    this.passLayer = passLayer;
    setObjectLayerPass(this.group, passLayer);
  }

  getHalfExtents() {
    return { hx: this.halfWidth, hz: this.halfHeight };
  }

  getVisualTopHeight() {
    return this.supportY + this.offsetY + this.visualHeight + this.liftHeight;
  }

  containsWorldPoint(wx, wz, margin = 0.04) {
    const dx = wx - this.currentPos.x;
    const dz = wz - this.currentPos.y;
    const cos = Math.cos(this.group.rotation.y);
    const sin = Math.sin(this.group.rotation.y);
    const lx = dx * cos - dz * sin;
    const lz = dx * sin + dz * cos;
    return Math.abs(lx) <= this.halfWidth + margin && Math.abs(lz) <= this.halfHeight + margin;
  }

  setHovered(hovered) {
    this.isHovered = hovered;
  }

  beginDrag(preserveLift = false) {
    const visualLift = this.offsetY + this.liftHeight;
    this.isDragging = true;
    this.setRenderPass(4);
    gsap.killTweensOf(this.targetPos);
    if (preserveLift) {
      this.liftHeight = visualLift;
      this.targetLiftHeight = Math.max(this.dragLiftMax, visualLift + 0.08);
    } else {
      this.targetLiftHeight = this.dragLiftMax;
    }
  }

  moveTo(x, z) {
    this.targetPos.set(x, z);
  }

  glideAndDrop(finalX, finalZ, finalOffsetY = 0) {
    this.isDragging = false;
    this.targetPos.set(finalX, finalZ);
    this.offsetY = finalOffsetY;
    this.targetLiftHeight = 0;
  }

  triggerClickFeedback() {
    gsap.killTweensOf(this, 'clickBounceY');
    this.clickBounceY = 0;
    gsap.to(this, {
      clickBounceY: 0.05,
      duration: 0.16,
      ease: 'power2.out',
      onComplete: () => {
        gsap.to(this, { clickBounceY: 0, duration: 0.28, ease: 'bounce.out' });
      },
    });

    if (this.kind === 'stack' && this.parts.topSheet && this.parts.underSheet) {
      const top = this.parts.topSheet;
      const under = this.parts.underSheet;
      const origRotT = top.rotation.y;
      const origRotU = under.rotation.y;
      gsap.killTweensOf(top.rotation);
      gsap.killTweensOf(under.rotation);
      gsap.to(top.rotation, {
        y: origRotT + 0.18,
        duration: 0.18,
        ease: 'power2.out',
        onComplete: () => gsap.to(top.rotation, { y: origRotT, duration: 0.32, ease: 'power3.out' }),
      });
      gsap.to(under.rotation, {
        y: origRotU - 0.14,
        duration: 0.2,
        ease: 'power2.out',
        onComplete: () => gsap.to(under.rotation, { y: origRotU, duration: 0.34, ease: 'power3.out' }),
      });
    } else if (this.parts.spriteMesh) {
      gsap.killTweensOf(this, 'clickSpinDelta');
      this.clickSpinDelta = 0;
      gsap.to(this, {
        clickSpinDelta: this.kind === 'pocketWatch' ? 0.32 : 0.12,
        duration: 0.18,
        ease: 'power2.out',
        onComplete: () => {
          gsap.to(this, { clickSpinDelta: 0, duration: 0.38, ease: 'elastic.out(1, 0.5)' });
        },
      });
    }
  }

  resetToHome(delay = 0, destPos = null) {
    gsap.killTweensOf(this.targetPos);
    this.isDragging = false;
    this.targetLiftHeight = 0;
    this.setRenderPass(4);
    const destX = Number.isFinite(destPos?.x) ? destPos.x : this.homePos.x;
    const destZ = Number.isFinite(destPos?.z) ? destPos.z : this.homePos.y;
    gsap.to(this.targetPos, {
      x: destX,
      y: destZ,
      duration: 0.85,
      delay,
      ease: 'power3.inOut',
    });

    const curRot = this.targetRotationY;
    const rotDiff = Math.atan2(Math.sin(this.homeRotationY - curRot), Math.cos(this.homeRotationY - curRot));
    const nearestHomeRot = curRot + rotDiff;

    gsap.to(this, {
      targetRotationY: nearestHomeRot,
      duration: 0.85,
      delay,
      ease: 'power3.inOut',
      onComplete: () => {
        this.targetRotationY = this.homeRotationY;
        this.group.rotation.y = this.homeRotationY;
      },
    });
  }

  update(delta) {
    const dt = Math.min(delta, 0.05);
    const posRate = 1 - Math.exp(-(this.isDragging ? this.posLerpSpeed + 6 : 11) * dt);
    this.currentPos.x = THREE.MathUtils.lerp(this.currentPos.x, this.targetPos.x, posRate);
    this.currentPos.y = THREE.MathUtils.lerp(this.currentPos.y, this.targetPos.y, posRate);

    const rotRate = 1 - Math.exp(-(this.isDragging ? 22 : 14) * dt);
    this.group.rotation.y = THREE.MathUtils.lerp(this.group.rotation.y, this.targetRotationY + this.clickSpinDelta, rotRate);

    const liftRate = 1 - Math.exp(-14 * dt);
    this.liftHeight = THREE.MathUtils.lerp(this.liftHeight, this.targetLiftHeight, liftRate);

    if (!this.isDragging && this.passLayer === 4) {
      const dist = Math.hypot(this.targetPos.x - this.currentPos.x, this.targetPos.y - this.currentPos.y);
      if (this.liftHeight < 0.012 && dist < 0.03) {
        this.setRenderPass(2);
        this.onSettledToLayer2?.(this);
      }
    }

    this.syncTransforms();
  }

  syncTransforms() {
    const hoverLift = this.isHovered && !this.isDragging ? 0.012 : 0;
    const totalLift = this.liftHeight + this.clickBounceY + hoverLift;
    this.group.position.set(this.currentPos.x, this.supportY + this.offsetY + totalLift, this.currentPos.y);

    // 伪3D抬升透视放大：近镜头物品水平放大，同步反向补偿阴影缩放保持贴地阴影稳定
    const pScale = 1 + totalLift * 0.045;
    this.group.scale.set(pScale, 1, pScale);

    if (this.aoShadowMesh && this.shadowMesh && this.kind !== 'stack') {
      const cos = Math.cos(this.group.rotation.y);
      const sin = Math.sin(this.group.rotation.y);
      const scaleH = 1 + THREE.MathUtils.clamp(totalLift / Math.max(0.01, this.dragLiftMax), 0, 1.4) * 1.55;
      const lx = this.sunShadowOffset.x * cos - this.sunShadowOffset.y * sin;
      const lz = this.sunShadowOffset.x * sin + this.sunShadowOffset.y * cos;
      const dropY = -totalLift;
      this.aoShadowMesh.position.set(0, 0.002 + dropY, 0);
      this.aoShadowMesh.scale.set(1 / pScale, 1, 1 / pScale);
      const shadowGrow = (1 + (scaleH - 1) * 0.08) / pScale;
      this.shadowMesh.position.set((lx * scaleH) / pScale, 0.001 + dropY, (lz * scaleH) / pScale);
      this.shadowMesh.scale.set(shadowGrow, 1, shadowGrow);
    } else if (this.shadowMesh && this.kind === 'stack') {
      this.shadowMesh.position.y = 0.002 - totalLift;
      this.shadowMesh.scale.set(1 / pScale, 1, 1 / pScale);
    }
  }

  dispose() {
    this.group.traverse((obj) => {
      if (obj.isMesh) {
        obj.geometry?.dispose();
        if (Array.isArray(obj.material)) obj.material.forEach((m) => m.dispose());
        else obj.material?.dispose();
      }
    });
  }
}

export class TableProps {
  constructor(scene, textures, initialTimePreset, ocCenterpiece = null, bookshelves = null, storeData = null, fantasyFlora = null) {
    this.group = new THREE.Group();
    this.group.name = 'table-props';
    this.group.layers.enableAll();
    this.textures = textures;
    this._currentTimePreset = initialTimePreset;
    this._storeData = storeData;
    this._lastSunPos = initialTimePreset?.lighting?.sunPos || null;
    this._propSettledCallback = null;
    this.ocCenterpiece = ocCenterpiece;
    this.fantasyFlora = fantasyFlora;
    this.libraryLadder = null;
    this.libraryTables = [];
    this.bookshelves = Array.isArray(bookshelves) ? bookshelves : bookshelves ? [bookshelves] : [];
    this.bookshelf = this.bookshelves[0] || null;
    this.books = [];
    this.propItems = [];
    this.allProps = [];
    this._initialFloorBookSpecs = new Map();
    this._pendingShelfCommits = new Set();
    this.dustPoints = null;
    this.dustMat = null;
    this.dustBasePositions = null;
    this.dustPhases = null;
    this.sunbeamMesh = null;
    this.sunbeamMat = null;
    this.centerAuraMesh = null;
    this.centerAuraMat = null;
    this._sunbeamPose = { x: -0.6, z: -0.35, rotY: 0, baseOpacity: 0.13 };
    this._auraParams = { x: OC_SANCTUARY.x, z: OC_SANCTUARY.z, baseOpacity: 0.055 };
    this._dustParams = { opacity: 0.48, twinkleSpeed: 1.05, driftSpeed: 0.95 };
    this._atmoTuning = { sunbeamScale: 1.0, dustScale: 1.0 };
    this._tyndallActive = true;
    this._dustDriftTime = 0;
    this._dustTwinkleTime = 0;
    this._lastAtmosphereElapsed = null;

    this._buildBooksAndProps(initialTimePreset, storeData);
    this._buildSunbeamAndDust(initialTimePreset);
    scene.add(this.group);
  }

  setOcCenterpiece(ocCenterpiece) {
    this.ocCenterpiece = ocCenterpiece;
  }

  setBookshelf(bookshelves) {
    this.bookshelves = Array.isArray(bookshelves) ? bookshelves : bookshelves ? [bookshelves] : [];
    this.bookshelf = this.bookshelves[0] || null;
  }

  /**
   * 解除所有地面藏书对已销毁/待重建书架槽位的悬空引用，防止复位或再入架访问已释放节点
   */
  detachShelfReferences(shelf) {
    if (!shelf) return;
    for (const commitRec of Array.from(this._pendingShelfCommits)) {
      if (commitRec.entry?.shelf === shelf) {
        this._pendingShelfCommits.delete(commitRec);
        commitRec.book?._killShelfDockTweens?.();
      }
    }
    for (let i = 0; i < this.books.length; i++) {
      const b = this.books[i];
      if (b.sourceShelfBook?.shelf === shelf) {
        b.sourceShelfBook = null;
        b.isExtractedFromShelf = false;
      }
    }
  }

  /**
   * 将书架上含用户写作内容或原本来自地面的藏书安全迁移落位到地面（非拖拽态，绝不丢稿）
   */
  spawnEvacuatedShelfBook(bookMeta, fallbackWorldPos = null) {
    if (!bookMeta?.id) return null;
    if (this.books.some((b) => b.id === bookMeta.id)) return null;

    const originSpec = bookMeta.originFloorSpec || null;
    const rawX = originSpec?.initialX ?? fallbackWorldPos?.x ?? 0;
    const rawZ = originSpec?.initialZ ?? fallbackWorldPos?.z ?? 2.2;
    const w = originSpec?.width ?? bookMeta.width ?? bookMeta.dimD ?? 0.86;
    const h = originSpec?.height ?? bookMeta.height ?? bookMeta.dimH ?? 1.1;
    const t = originSpec?.thickness ?? bookMeta.thickness ?? bookMeta.dimW ?? 0.22;

    const savedMeta = this._storeData?.booksContent?.[bookMeta.id];
    const paletteKey = savedMeta?.paletteKey || bookMeta.paletteKey || 'emerald';
    const variantId = savedMeta?.variantId || bookMeta.variantId || originSpec?.variantId || 'classic_ribbed';
    const ribbonColor = savedMeta?.ribbonColor || bookMeta.ribbonColor || '#7d282b';
    const coverTint = bookMeta.coverTint || originSpec?.coverTint || '#ffffff';

    const book = this._createBookEntity({
      id: bookMeta.id,
      paletteKey,
      variantId,
      coverTint,
      width: w,
      height: h,
      thickness: t,
      spreadSeed: originSpec?.spreadSeed ?? bookMeta.spreadSeed ?? 0,
      ribbonColor,
      hasContent: Boolean(bookMeta.hasContent),
      initiallyOpen: false,
      initialX: THREE.MathUtils.clamp(rawX, -WORLD_INTERACT_BOUND, WORLD_INTERACT_BOUND),
      initialZ: THREE.MathUtils.clamp(rawZ, -WORLD_INTERACT_BOUND, WORLD_INTERACT_BOUND),
      initialRotationY: originSpec?.initialRotationY ?? ((this.books.length % 7) - 3) * 0.16,
    });

    const safe = this.resolvePropLandingPosition(book, book.targetPos.x, book.targetPos.y, book.getHalfExtents());
    book.homePos.set(safe.x, safe.z);
    book.currentPos.set(safe.x, safe.z);
    book.targetPos.set(safe.x, safe.z);
    book.isExtractedFromShelf = false;
    book.sourceShelfBook = null;
    book.isEvacuatedShelfBook = true;

    if (this._sheetsRef) {
      const sup = this._computeSurfaceSupportAt(safe.x, safe.z, book.getHalfExtents(), book.targetRotationY, this._sheetsRef);
      book.supportY = sup.supportY;
      book.restingOnTableId = sup.tableId;
    } else {
      const sup = this._computeSurfaceSupportAt(safe.x, safe.z, book.getHalfExtents(), book.targetRotationY, null);
      if (sup.onTable) {
        book.supportY = sup.supportY;
        book.restingOnTableId = sup.tableId;
      }
    }
    if (this._lastSunPos) {
      const dirX = THREE.MathUtils.clamp(-this._lastSunPos[0] / Math.max(4, this._lastSunPos[1]), -0.85, 0.85);
      const dirZ = THREE.MathUtils.clamp(-this._lastSunPos[2] / Math.max(4, this._lastSunPos[1]), -0.85, 0.85);
      book.setSunShadowVector(dirX * 0.085, dirZ * 0.085, true);
    }
    book.syncTransform?.(true);
    this._recordInitialFloorBookSpec(book, book.spreadIndex ?? 0);
    return book;
  }

  evacuateImportantBooksFromShelf(shelf, hasBookContentFn = null) {
    if (!shelf?.shelfBooks) return 0;
    let evacuated = 0;
    const fwdX = Math.sin(shelf.rotationY || 0);
    const fwdZ = Math.cos(shelf.rotationY || 0);
    for (let i = 0; i < shelf.shelfBooks.length; i++) {
      const sb = shelf.shelfBooks[i];
      if (sb.isExtracted || sb.isDeleted) continue;
      const isImportant = Boolean(hasBookContentFn?.(sb.id)) || Boolean(sb.originFloorSpec);
      if (!isImportant) continue;
      const wp = sb.getWorldPosition(new THREE.Vector3());
      const spawned = this.spawnEvacuatedShelfBook(
        {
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
          hasContent: Boolean(sb.hasContent || hasBookContentFn?.(sb.id)),
          originFloorSpec: sb.originFloorSpec,
        },
        { x: wp.x + fwdX * 1.05, z: wp.z + fwdZ * 1.05 },
      );
      if (spawned) {
        sb.markExtracted(spawned, true);
        evacuated++;
      }
    }
    this.detachShelfReferences(shelf);
    return evacuated;
  }

  setLibraryLadder(libraryLadder) {
    this.libraryLadder = libraryLadder || null;
  }

  setLibraryTables(libraryTables) {
    this.libraryTables = Array.isArray(libraryTables) ? libraryTables : libraryTables ? [libraryTables] : [];
  }

  _getTallObstacleFootprints() {
    const list = [];
    for (let sIdx = 0; sIdx < this.bookshelves.length; sIdx++) {
      const shelfFp = this.bookshelves[sIdx]?.getCollisionFootprint?.();
      if (shelfFp) list.push(shelfFp);
    }
    const ladderFp = this.libraryLadder?.getCollisionFootprint?.();
    if (ladderFp) list.push(ladderFp);
    list.push(...(this.fantasyFlora?.getCollisionFootprints?.() || []));
    return list;
  }

  _getStaticObstacleFootprints() {
    const list = this._getTallObstacleFootprints();
    for (let tIdx = 0; tIdx < this.libraryTables.length; tIdx++) {
      const tblFp = this.libraryTables[tIdx]?.getCollisionFootprint?.();
      if (tblFp) {
        list.push({ ...tblFp, kind: 'libraryTable', tableId: tblFp.id });
      }
    }
    return list;
  }

  _evaluateTabletopAt(wx, wz, halfExtents = { hx: 0.3, hz: 0.3 }, rotY = 0) {
    for (let i = 0; i < this.libraryTables.length; i++) {
      const tbl = this.libraryTables[i];
      if (!tbl || tbl.userHidden) continue;
      const res = tbl.evaluateTabletopSupport?.(wx, wz, halfExtents, rotY);
      if (res?.onTable) return res;
    }
    return { onTable: false };
  }

  _computeSurfaceSupportAt(wx, wz, halfExtents = { hx: 0.3, hz: 0.3 }, rotY = 0, sheets = this._sheetsRef) {
    const tblRes = this._evaluateTabletopAt(wx, wz, halfExtents, rotY);
    if (tblRes.onTable) {
      return {
        onTable: true,
        tableId: tblRes.tableId,
        supportY: tblRes.supportY,
        x: tblRes.x,
        z: tblRes.z,
      };
    }
    return {
      onTable: false,
      tableId: null,
      supportY: sheets ? this._computeGroundSupportYAt(wx, wz, sheets) : 0.019,
      x: wx,
      z: wz,
    };
  }

  /**
   * 桌体在工坊中被拖动或旋转时，带动当前稳立于该桌面上的所有书籍与桌面小物随刚体变换。
   */
  transformItemsOnTable(tableId, prevPose, nextPose) {
    if (!tableId || !prevPose || !nextPose) return;
    const prevCos = Math.cos(prevPose.rotY || 0);
    const prevSin = Math.sin(prevPose.rotY || 0);
    const nextCos = Math.cos(nextPose.rotY || 0);
    const nextSin = Math.sin(nextPose.rotY || 0);
    const dRot = (nextPose.rotY || 0) - (prevPose.rotY || 0);
    const tableObj = this.libraryTables.find((t) => t && t.id === tableId) || null;
    const nextTopY = tableObj ? tableObj.topY + 0.005 : null;

    const moveItem = (item) => {
      const dx = item.targetPos.x - prevPose.x;
      const dz = item.targetPos.y - prevPose.z;
      const lx = dx * prevCos - dz * prevSin;
      const lz = dx * prevSin + dz * prevCos;
      const wx = nextPose.x + lx * nextCos + lz * nextSin;
      const wz = nextPose.z - lx * nextSin + lz * nextCos;

      item.currentPos.set(wx, wz);
      item.targetPos.set(wx, wz);
      if (Number.isFinite(dRot)) {
        item.targetRotationY = (item.targetRotationY ?? 0) + dRot;
        if ('currentRotationY' in item) item.currentRotationY = item.targetRotationY;
        if (item.group) item.group.rotation.y = item.targetRotationY;
      }
      if (nextTopY !== null) {
        item.supportY = nextTopY;
      }
      item.syncTransforms?.(true);
    };

    for (let i = 0; i < this.books.length; i++) {
      const b = this.books[i];
      if (!b || b.userHidden || b.isDragging || b.isCarriedInStack || b.isCommittingToShelf || b.stackedOn) continue;
      if (b.restingOnTableId !== tableId) continue;
      moveItem(b);
      const carried = this.getStackDescendants(b);
      for (let j = 0; j < carried.length; j++) {
        carried[j].restingOnTableId = tableId;
        moveItem(carried[j]);
      }
      this.recomputeStackOffsetsForChain(b, true);
    }

    for (let i = 0; i < this.propItems.length; i++) {
      const p = this.propItems[i];
      if (!p || p.userHidden || p.isDragging || p.isCarriedInStack) continue;
      if (p.restingOnTableId !== tableId) continue;
      moveItem(p);
    }
  }

  _projectOutsideFlora(x, z, hx, hz, rotY, boundX = WORLD_INTERACT_BOUND, boundZ = WORLD_INTERACT_BOUND) {
    let point = { x, z };
    for (const fp of this.fantasyFlora?.getCollisionFootprints?.() || []) {
      const cos = Math.cos(fp.rotY), sin = Math.sin(fp.rotY);
      const dx = point.x - fp.x, dz = point.z - fp.z;
      const lx = dx * cos - dz * sin, lz = dx * sin + dz * cos;
      const angle = rotY - fp.rotY;
      const limX = fp.hx + Math.abs(Math.cos(angle)) * hx + Math.abs(Math.sin(angle)) * hz + 0.04;
      const limZ = fp.hz + Math.abs(Math.sin(angle)) * hx + Math.abs(Math.cos(angle)) * hz + 0.04;
      if (Math.abs(lx) >= limX || Math.abs(lz) >= limZ) continue;
      const candidates = [[-limX, lz], [limX, lz], [lx, -limZ], [lx, limZ]]
        .map(([px, pz]) => ({ x: fp.x + px * cos + pz * sin, z: fp.z - px * sin + pz * cos }))
        .filter(p => Math.abs(p.x) <= boundX && Math.abs(p.z) <= boundZ);
      candidates.sort((a, b) => Math.hypot(a.x - point.x, a.z - point.z) - Math.hypot(b.x - point.x, b.z - point.z));
      if (candidates.length) point = candidates[0];
    }
    return point;
  }

  updateSunDirection(sunPos, immediate = false) {
    if (!sunPos) return;
    this._lastSunPos = sunPos;
    const dirX = THREE.MathUtils.clamp(-sunPos[0] / Math.max(4, sunPos[1]), -0.85, 0.85);
    const dirZ = THREE.MathUtils.clamp(-sunPos[2] / Math.max(4, sunPos[1]), -0.85, 0.85);
    for (let i = 0; i < this.books.length; i++) {
      this.books[i].setSunShadowVector(dirX * 0.085, dirZ * 0.085, immediate);
    }
    for (let i = 0; i < this.propItems.length; i++) {
      if (this.propItems[i].kind !== 'stack') {
        this.propItems[i].setSunShadowVector(dirX * 0.075, dirZ * 0.075, immediate);
      }
    }

    const nextBeam = computeSunbeamPoseFromSunPos(sunPos);
    const curRot = this._sunbeamPose.rotY;
    const rotDiff = Math.atan2(Math.sin(nextBeam.rotY - curRot), Math.cos(nextBeam.rotY - curRot));
    const goalRot = curRot + rotDiff;
    gsap.killTweensOf(this._sunbeamPose, 'x,z,rotY');
    if (immediate) {
      this._sunbeamPose.x = nextBeam.x;
      this._sunbeamPose.z = nextBeam.z;
      this._sunbeamPose.rotY = goalRot;
      this._syncAtmosphereTransforms();
      return;
    }
    gsap.to(this._sunbeamPose, {
      x: nextBeam.x,
      z: nextBeam.z,
      rotY: goalRot,
      duration: 0.65,
      ease: 'power2.inOut',
      onUpdate: () => this._syncAtmosphereTransforms(),
    });
  }

  _getOcCollisionBounds() {
    if (this.ocCenterpiece) {
      return this.ocCenterpiece.getCollisionBounds?.() || null;
    }
    return {
      x: OC_SANCTUARY.x,
      z: OC_SANCTUARY.z,
      rx: OC_SANCTUARY.collisionRadiusX,
      rz: OC_SANCTUARY.collisionRadiusZ,
    };
  }

  _createBookEntity(cfg, timePreset = this._currentTimePreset) {
    const {
      leatherBumpMap,
      paperBumpMap,
      pageEdgeMap,
      bookSpreads,
      roundShadowMap,
    } = this.textures;

    const paletteKey = cfg.paletteKey || 'emerald';
    const covers = this.textures.timeAssets[timePreset?.id]?.covers || this.textures.timeAssets.afternoon.covers;
    const spreadCount = Math.max(1, bookSpreads.length);
    const normalizeSeed = (val) => {
      const n = Number.isFinite(Number(val)) ? Math.floor(Number(val)) : 0;
      return ((n % spreadCount) + spreadCount) % spreadCount;
    };
    const seedStart = normalizeSeed(cfg.spreadSeed ?? 0);
    const pickSpreads = (start) => {
      const base = normalizeSeed(start);
      return [
        bookSpreads[base],
        bookSpreads[(base + 2) % spreadCount],
        bookSpreads[(base + 4) % spreadCount],
      ];
    };

    const book = new InteractiveBook({
      ...cfg,
      spreadSeed: seedStart,
      paletteKey,
      variantId: cfg.variantId || 'classic_ribbed',
      coverAsset: covers[paletteKey] || covers.emerald,
      leatherBumpMap,
      paperBumpMap,
      edgeMap: pageEdgeMap,
      roundShadowMap,
      spreads: cfg.spreads || pickSpreads(seedStart),
      hasContent: Boolean(cfg.hasContent),
      vfxRippleMap: this.textures.vfxRippleMap || null,
      vfxStarlightMap: this.textures.vfxStarlightMap || null,
    });
    if (this._propSettledCallback) {
      book.onSettledToLayer2 = this._propSettledCallback;
    }
    this.books.push(book);
    this.allProps.push(book);
    this.group.add(book.group);
    return book;
  }

  _buildBooksAndProps(initialTimePreset, storeData = null) {
    const {
      leatherBumpMap,
      paperBumpMap,
      pageEdgeMap,
      bookSpreads,
      pages,
      propsAssets,
      roundShadowMap,
    } = this.textures;

    const deletedSet = new Set(Array.isArray(storeData?.deletedBookIds) ? storeData.deletedBookIds : []);
    const pickSpreads = (start) => {
      const len = Math.max(1, bookSpreads.length);
      const n = Number.isFinite(Number(start)) ? Math.floor(Number(start)) : 0;
      const base = ((n % len) + len) % len;
      return [
        bookSpreads[base],
        bookSpreads[(base + 2) % len],
        bookSpreads[(base + 4) % len],
      ];
    };

    const builtInBooks = {};
    const addBook = (cfg) => {
      if (deletedSet.has(cfg.id)) return null;
      const saved = storeData?.booksContent?.[cfg.id];
      const b = this._createBookEntity(
        {
          ...cfg,
          paletteKey: saved?.paletteKey || cfg.paletteKey,
          ribbonColor: saved?.ribbonColor || cfg.ribbonColor,
          variantId: saved?.variantId || cfg.variantId || 'classic_ribbed',
          spreads: pickSpreads(cfg.spreadSeed || 0),
        },
        initialTimePreset,
      );
      builtInBooks[cfg.id] = b;
      return b;
    };

    // 15 本默认可开合/弧形翻页/叠放的 3D 哑光手绘精装古籍（贴合真实人体比例，并向四周宽阔书页海延展）
    addBook({
      id: 'open_tl',
      paletteKey: 'emerald',
      variantId: 'classic_ribbed',
      width: 0.78,
      height: 1.04,
      thickness: 0.2,
      spreadSeed: 0,
      ribbonColor: '#7d282b',
      initiallyOpen: true,
      initialX: -4.48,
      initialZ: -1.56,
      initialRotationY: -0.28,
    });

    addBook({
      id: 'open_br',
      paletteKey: 'burgundy',
      variantId: 'grimoire_medallion',
      width: 0.8,
      height: 1.06,
      thickness: 0.23,
      spreadSeed: 1,
      ribbonColor: '#8d6c3c',
      initiallyOpen: true,
      initialX: 4.38,
      initialZ: 2.08,
      initialRotationY: 0.24,
    });

    const leftBottom = addBook({
      id: 'left_bottom',
      paletteKey: 'prussian',
      variantId: 'archival_label',
      width: 0.85,
      height: 1.12,
      thickness: 0.24,
      spreadSeed: 2,
      ribbonColor: '#8d6c3c',
      initiallyOpen: false,
      initialX: -5.12,
      initialZ: 0.86,
      initialRotationY: -0.34,
    });

    const leftTop = addBook({
      id: 'left_top',
      paletteKey: 'plum',
      variantId: 'slim_chapbook',
      width: 0.74,
      height: 0.98,
      thickness: 0.15,
      spreadSeed: 3,
      ribbonColor: '#9a7b4c',
      initiallyOpen: false,
      initialX: -5.06,
      initialZ: 0.83,
      initialRotationY: -0.2,
      initialOffsetY: leftBottom ? leftBottom.thickness + 0.004 : 0,
    });
    if (leftBottom && leftTop) {
      leftTop.stackedOn = leftBottom;
      leftTop.homeStackedOn = leftBottom;
      this.recomputeStackOffsetsForChain(leftBottom, true);
    }

    addBook({
      id: 'right_emerald',
      paletteKey: 'celadon',
      variantId: 'quarter_bound',
      width: 0.82,
      height: 1.08,
      thickness: 0.22,
      spreadSeed: 4,
      ribbonColor: '#8f473e',
      initiallyOpen: false,
      initialX: 4.58,
      initialZ: -0.24,
      initialRotationY: 0.26,
    });

    addBook({
      id: 'bl_bronze',
      paletteKey: 'bronze',
      variantId: 'grimoire_medallion',
      width: 0.88,
      height: 1.14,
      thickness: 0.25,
      spreadSeed: 5,
      ribbonColor: '#6d2326',
      initiallyOpen: false,
      initialX: -5.05,
      initialZ: 2.58,
      initialRotationY: 0.52,
    });

    const trBottom = addBook({
      id: 'tr_bottom',
      paletteKey: 'vellum',
      variantId: 'archival_label',
      width: 0.86,
      height: 1.12,
      thickness: 0.23,
      spreadSeed: 0,
      ribbonColor: '#863733',
      initiallyOpen: false,
      initialX: 5.32,
      initialZ: -1.82,
      initialRotationY: -0.42,
    });

    const trTop = addBook({
      id: 'tr_top',
      paletteKey: 'burgundy',
      variantId: 'slim_chapbook',
      width: 0.74,
      height: 0.96,
      thickness: 0.15,
      spreadSeed: 1,
      ribbonColor: '#8d6c3c',
      initiallyOpen: false,
      initialX: 5.27,
      initialZ: -1.86,
      initialRotationY: -0.56,
      initialOffsetY: trBottom ? trBottom.thickness + 0.004 : 0,
    });
    if (trBottom && trTop) {
      trTop.stackedOn = trBottom;
      trTop.homeStackedOn = trBottom;
      this.recomputeStackOffsetsForChain(trBottom, true);
    }

    // 外圈扩展藏书：环绕更宽阔的书页海与四周边缘，避让双书架与右侧植物花槽
    addBook({
      id: 'outer_nw_open',
      paletteKey: 'vellum',
      variantId: 'quarter_bound',
      width: 0.76,
      height: 1.02,
      thickness: 0.19,
      spreadSeed: 2,
      ribbonColor: '#7d282b',
      initiallyOpen: true,
      initialX: -7.36,
      initialZ: -1.78,
      initialRotationY: 0.36,
    });

    const outerWestBottom = addBook({
      id: 'outer_w_bottom',
      paletteKey: 'burgundy',
      variantId: 'classic_ribbed',
      width: 0.84,
      height: 1.1,
      thickness: 0.23,
      spreadSeed: 3,
      ribbonColor: '#9a7b4c',
      initiallyOpen: false,
      initialX: -7.18,
      initialZ: 0.36,
      initialRotationY: 0.18,
    });

    const outerWestTop = addBook({
      id: 'outer_w_top',
      paletteKey: 'celadon',
      variantId: 'slim_chapbook',
      width: 0.72,
      height: 0.94,
      thickness: 0.14,
      spreadSeed: 4,
      ribbonColor: '#863733',
      initiallyOpen: false,
      initialX: -7.13,
      initialZ: 0.32,
      initialRotationY: 0.34,
      initialOffsetY: outerWestBottom ? outerWestBottom.thickness + 0.004 : 0,
    });
    if (outerWestBottom && outerWestTop) {
      outerWestTop.stackedOn = outerWestBottom;
      outerWestTop.homeStackedOn = outerWestBottom;
      this.recomputeStackOffsetsForChain(outerWestBottom, true);
    }

    addBook({
      id: 'outer_sw_folio',
      paletteKey: 'emerald',
      variantId: 'grimoire_medallion',
      width: 0.86,
      height: 1.14,
      thickness: 0.24,
      spreadSeed: 5,
      ribbonColor: '#8d6c3c',
      initiallyOpen: false,
      initialX: -6.98,
      initialZ: 2.86,
      initialRotationY: -0.48,
    });

    addBook({
      id: 'outer_s_left',
      paletteKey: 'plum',
      variantId: 'archival_label',
      width: 0.82,
      height: 1.08,
      thickness: 0.22,
      spreadSeed: 1,
      ribbonColor: '#8f473e',
      initiallyOpen: false,
      initialX: -3.26,
      initialZ: 3.92,
      initialRotationY: -0.22,
    });

    addBook({
      id: 'outer_s_open',
      paletteKey: 'bronze',
      variantId: 'classic_ribbed',
      width: 0.76,
      height: 1.0,
      thickness: 0.2,
      spreadSeed: 3,
      ribbonColor: '#6d2326',
      initiallyOpen: true,
      initialX: 1.56,
      initialZ: 4.18,
      initialRotationY: 0.14,
    });

    addBook({
      id: 'outer_se_closed',
      paletteKey: 'prussian',
      variantId: 'quarter_bound',
      width: 0.82,
      height: 1.08,
      thickness: 0.22,
      spreadSeed: 4,
      ribbonColor: '#9a7b4c',
      initiallyOpen: false,
      initialX: 5.32,
      initialZ: 4.02,
      initialRotationY: -0.36,
    });

    // 还原用户通过后台新增的自定义 3D 藏书
    const customBooks = Array.isArray(storeData?.customBooks) ? storeData.customBooks : [];
    const customStackLinks = [];
    for (let i = 0; i < customBooks.length; i++) {
      const cb = customBooks[i];
      if (!cb?.id || deletedSet.has(cb.id)) continue;
      const addedBook = this.addBookDynamic(cb, true);
      if (addedBook && typeof cb.stackedOnId === 'string' && cb.stackedOnId && cb.stackedOnId !== addedBook.id) {
        customStackLinks.push({ book: addedBook, baseId: cb.stackedOnId });
      }
    }

    for (let i = 0; i < customStackLinks.length; i++) {
      const { book, baseId } = customStackLinks[i];
      const baseBook = this.books.find((cand) => cand.id === baseId && !cand.isOpen && !cand.isAnimating);
      if (!baseBook) continue;
      // 防止形成叠放环路
      let cursor = baseBook;
      let hasCycle = false;
      let guard = 0;
      while (cursor && guard < MAX_BOOK_STACK_COUNT + 4) {
        if (cursor === book) {
          hasCycle = true;
          break;
        }
        cursor = cursor.stackedOn;
        guard++;
      }
      if (hasCycle) continue;
      book.stackedOn = baseBook;
      book.homeStackedOn = baseBook;
      const root = this.getStackRoot(baseBook);
      this.recomputeStackOffsetsForChain(root, true);
      book.homeOffsetY = book.offsetY;
    }

    // 记录全部地面内置与自定义藏书初始规格，用于塞入书架后再抽出/重置时完整复原
    for (let i = 0; i < this.books.length; i++) {
      const b = this.books[i];
      this._recordInitialFloorBookSpec(b, b.spreadIndex ?? i);
    }

    const addProp = (item) => {
      this.propItems.push(item);
      this.allProps.push(item);
      this.group.add(item.group);
      return item;
    };

    // 3 摞立体错层厚手稿纸叠
    const stackDefs = [
      { id: 'stack_tl', x: -2.48, z: -2.36, rot: 0.3, tex: pages[0].texture, layers: 4, seed: 1.1 },
      { id: 'stack_tr', x: 2.44, z: -2.34, rot: -0.26, tex: pages[1].texture, layers: 4, seed: 2.3 },
      { id: 'stack_br', x: 2.86, z: 2.84, rot: 0.34, tex: pages[3 % pages.length].texture, layers: 4, seed: 4.5 },
    ];
    stackDefs.forEach((sp) => {
      const mStack = createManuscriptStack({
        width: 0.64,
        height: 0.84,
        layers: sp.layers,
        topTexture: sp.tex,
        edgeMap: pageEdgeMap,
        paperBumpMap,
        roundShadowMap,
        seed: sp.seed,
      });
      addProp(
        new DraggablePropItem({
          id: sp.id,
          kind: 'stack',
          group: mStack.group,
          shadowMesh: mStack.shadowMesh,
          parts: { topSheet: mStack.topSheet, underSheet: mStack.underSheet },
          halfWidth: 0.34,
          halfHeight: 0.44,
          visualHeight: 0.14,
          initialX: sp.x,
          initialZ: sp.z,
          initialRotationY: sp.rot,
          dragLiftMax: 0.56,
          posLerpSpeed: 20,
          isSolidForSheetOcclusion: false,
        }),
      );
    });

    // 8 件来自《个人网站》的手绘水彩个人书房器物（错落分布在开阔处，远离双书架、右侧花槽与摊开古籍）
    const paintedPropSpecs = [
      { key: 'teacup', kind: 'teacup', width: 0.62, relief: 'teacup', x: 3.96, z: 3.58, rot: -0.24, solid: true },
      { key: 'inkQuill', kind: 'inkwell', width: 0.78, relief: 'inkwell', x: -5.24, z: -0.18, rot: 0.38, solid: true },
      { key: 'watercolorKit', kind: 'watercolorKit', width: 0.74, relief: 'watercolorKit', x: -5.92, z: -2.44, rot: 0.28, solid: false },
      { key: 'pocketWatch', kind: 'pocketWatch', width: 0.56, relief: 'pocketWatch', x: 5.44, z: 0.82, rot: 0.72, solid: false },
      { key: 'spectacles', kind: 'spectacles', width: 0.6, relief: 'flat', x: -3.68, z: 2.66, rot: -0.32, solid: false },
      { key: 'botanicals', kind: 'botanicals', width: 0.8, relief: 'flat', x: 3.92, z: -2.28, rot: 0.44, solid: false },
      { key: 'waxLetter', kind: 'waxLetter', width: 0.66, relief: 'flat', x: -1.68, z: 4.08, rot: -0.18, solid: false },
      { key: 'ginkgoKey', kind: 'ginkgoKey', width: 0.66, relief: 'flat', x: -5.88, z: 1.48, rot: -0.46, solid: false },
    ];

    for (const spec of paintedPropSpecs) {
      const asset = propsAssets[spec.key];
      if (!asset) continue;
      const built = createPaintedPropEntity({
        propAsset: asset,
        width: spec.width,
        relief: spec.relief,
        kind: spec.kind,
      });
      addProp(
        new DraggablePropItem({
          id: spec.key,
          kind: spec.kind,
          group: built.group,
          shadowMesh: built.shadowMesh,
          aoShadowMesh: built.aoShadowMesh,
          parts: { spriteMesh: built.spriteMesh },
          halfWidth: built.halfWidth,
          halfHeight: built.halfHeight,
          visualHeight: built.visualHeight,
          initialX: spec.x,
          initialZ: spec.z,
          initialRotationY: spec.rot,
          dragLiftMax: 0.56,
          posLerpSpeed: 22,
          isSolidForSheetOcclusion: spec.solid,
        }),
      );
    }
  }

  _syncAtmosphereTransforms() {
    if (this.sunbeamMesh) {
      this.sunbeamMesh.position.set(this._sunbeamPose.x, 1.55, this._sunbeamPose.z);
      this.sunbeamMesh.rotation.y = this._sunbeamPose.rotY;
    }
    if (this.centerAuraMesh) {
      this.centerAuraMesh.position.set(this._auraParams.x, 0.36, this._auraParams.z);
    }
  }

  _syncSunbeamOpacity(breathFactor = 1) {
    if (this.sunbeamMat) {
      const legacyScale = this._tyndallActive ? 0.16 : 1.0;
      this.sunbeamMat.opacity = Math.min(
        0.85,
        this._sunbeamPose.baseOpacity * breathFactor * this._atmoTuning.sunbeamScale * legacyScale,
      );
    }
  }

  _syncAuraOpacity(breathFactor = 1) {
    if (this.centerAuraMat?.uniforms?.uOpacity) {
      this.centerAuraMat.uniforms.uOpacity.value = Math.min(
        0.65,
        this._auraParams.baseOpacity * breathFactor * this._atmoTuning.sunbeamScale,
      );
    }
  }

  _syncDustTuning() {
    if (this.dustMat?.uniforms?.uOpacity) {
      this.dustMat.uniforms.uOpacity.value = Math.min(1.0, this._dustParams.opacity * this._atmoTuning.dustScale);
    }
    if (this.dustMat?.uniforms?.uSizeScale) {
      this.dustMat.uniforms.uSizeScale.value = 0.72 + 0.28 * this._atmoTuning.dustScale;
    }
  }

  _syncAtmosphereTuning() {
    this._syncSunbeamOpacity();
    this._syncAuraOpacity();
    this._syncDustTuning();
  }

  _buildSunbeamAndDust(initialScheme) {
    const lightCfg = initialScheme?.lighting || {};

    // 1. 中央书巢柔光光晕（随四时光色与聚光方位柔滑呼吸）
    const spotPos = lightCfg.spotPos || [0, 4.5, 0];
    this._auraParams.x = OC_SANCTUARY.x + (spotPos[0] || 0) * 0.55;
    this._auraParams.z = OC_SANCTUARY.z + (spotPos[2] || 0) * 0.55;
    this._auraParams.baseOpacity = lightCfg.centerAuraOpacity ?? 0.055;

    const auraGeo = new THREE.PlaneGeometry(11.8, 10.6);
    auraGeo.rotateX(-Math.PI / 2);
    this.centerAuraMat = new THREE.ShaderMaterial({
      uniforms: {
        uColor: { value: new THREE.Color(lightCfg.centerAuraColor || lightCfg.spotColor || '#ffe6b8') },
        uOpacity: { value: this._auraParams.baseOpacity },
      },
      vertexShader: /* glsl */ `
        varying vec2 vUv;

        void main() {
          vUv = uv;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: /* glsl */ `
        uniform vec3 uColor;
        uniform float uOpacity;
        varying vec2 vUv;

        void main() {
          vec2 p = (vUv - 0.5) * 2.0;
          float r = length(p);
          if (r >= 1.0) discard;
          float glow = exp(-r * r * 2.6) * smoothstep(1.0, 0.14, r);
          gl_FragColor = vec4(uColor * glow, glow * uOpacity);
        }
      `,
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      depthTest: false,
    });
    this.centerAuraMesh = new THREE.Mesh(auraGeo, this.centerAuraMat);
    this.centerAuraMesh.name = 'center-sanctuary-aura';
    this.centerAuraMesh.position.set(this._auraParams.x, 0.36, this._auraParams.z);
    this.centerAuraMesh.renderOrder = 4420;
    setObjectLayerPass(this.centerAuraMesh, 4);
    this.group.add(this.centerAuraMesh);

    // 2. 随主光源方位动态对齐的丁达尔斜阳光束层（正方形几何确保任意旋转角不裁切边角）
    const beamPose = computeSunbeamPoseFromSunPos(lightCfg.sunPos);
    this._sunbeamPose.x = beamPose.x;
    this._sunbeamPose.z = beamPose.z;
    this._sunbeamPose.rotY = beamPose.rotY;
    this._sunbeamPose.baseOpacity = lightCfg.sunbeamOpacity ?? 0.13;

    const beamGeo = new THREE.PlaneGeometry(23.5, 23.5);
    beamGeo.rotateX(-Math.PI / 2);
    this.sunbeamMat = new THREE.MeshBasicMaterial({
      map: this.textures.sunbeamMap,
      color: lightCfg.sunbeamColor || '#ffe0a8',
      transparent: true,
      opacity: this._sunbeamPose.baseOpacity,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      depthTest: false,
    });
    this.sunbeamMesh = new THREE.Mesh(beamGeo, this.sunbeamMat);
    this.sunbeamMesh.name = 'tyndall-sunbeam-wash';
    this.sunbeamMesh.position.set(this._sunbeamPose.x, 1.55, this._sunbeamPose.z);
    this.sunbeamMesh.rotation.y = this._sunbeamPose.rotY;
    this.sunbeamMesh.renderOrder = 4450;
    setObjectLayerPass(this.sunbeamMesh, 4);
    this.group.add(this.sunbeamMesh);

    // 3. 双色异步呼吸闪烁流萤微尘粒子
    const count = 68;
    const positions = new Float32Array(count * 3);
    const scales = new Float32Array(count);
    const colorMix = new Float32Array(count);
    this.dustBasePositions = new Float32Array(count * 3);
    this.dustPhases = new Float32Array(count);

    let seed = 20261202;
    const rand = () => {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      return seed / 4294967296;
    };

    for (let i = 0; i < count; i++) {
      const angle = rand() * Math.PI * 2;
      const rad = Math.pow(rand(), 0.72) * 5.3;
      const x = Math.cos(angle) * rad * 1.24;
      const y = 0.58 + rand() * 2.14;
      const z = Math.sin(angle) * rad * 0.88;
      positions[i * 3] = x;
      positions[i * 3 + 1] = y;
      positions[i * 3 + 2] = z;

      this.dustBasePositions[i * 3] = x;
      this.dustBasePositions[i * 3 + 1] = y;
      this.dustBasePositions[i * 3 + 2] = z;
      this.dustPhases[i] = rand() * Math.PI * 2;
      scales[i] = 0.58 + rand() * 0.88;
      colorMix[i] = rand();
    }

    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geometry.setAttribute('aScale', new THREE.BufferAttribute(scales, 1));
    geometry.setAttribute('aColorMix', new THREE.BufferAttribute(colorMix, 1));
    geometry.setAttribute('aPhase', new THREE.BufferAttribute(this.dustPhases, 1));

    this._dustParams.opacity = lightCfg.dustOpacity ?? 0.48;
    this._dustParams.twinkleSpeed = lightCfg.dustTwinkleSpeed ?? 1.05;
    this._dustParams.driftSpeed = lightCfg.dustDriftSpeed ?? 0.95;

    this.dustMat = new THREE.ShaderMaterial({
      uniforms: {
        uPrimaryColor: { value: new THREE.Color(lightCfg.dustTint || '#ffe4ad') },
        uSecondaryColor: { value: new THREE.Color(lightCfg.dustSecondaryTint || lightCfg.dustTint || '#ffc6a8') },
        uOpacity: { value: this._dustParams.opacity },
        uSizeScale: { value: 0.72 + 0.28 * this._atmoTuning.dustScale },
        uTwinkleTime: { value: 0 },
        uPixelRatio: { value: typeof window !== 'undefined' ? Math.min(window.devicePixelRatio || 1, 2) : 1 },
        uViewportScale: { value: typeof window !== 'undefined' ? Math.max(360, window.innerHeight || 900) / 900 : 1 },
      },
      vertexShader: /* glsl */ `
        attribute float aScale;
        attribute float aColorMix;
        attribute float aPhase;
        uniform float uSizeScale;
        uniform float uTwinkleTime;
        uniform float uPixelRatio;
        uniform float uViewportScale;
        varying float vColorMix;
        varying float vTwinkle;

        void main() {
          vColorMix = aColorMix;
          float waveA = sin(uTwinkleTime * 1.45 + aPhase);
          float waveB = cos(uTwinkleTime * 0.82 + aPhase * 1.67);
          vTwinkle = 0.56 + 0.44 * (0.65 * waveA + 0.35 * waveB);

          vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
          float dist = max(1.0, -mvPosition.z);
          float sizePulse = 0.88 + 0.18 * vTwinkle;
          gl_PointSize = clamp((195.0 * aScale * sizePulse * uSizeScale * uPixelRatio * uViewportScale) / dist, 1.5, 48.0);
          gl_Position = projectionMatrix * mvPosition;
        }
      `,
      fragmentShader: /* glsl */ `
        uniform vec3 uPrimaryColor;
        uniform vec3 uSecondaryColor;
        uniform float uOpacity;
        varying float vColorMix;
        varying float vTwinkle;

        void main() {
          vec2 pt = gl_PointCoord - vec2(0.5);
          float r = length(pt);
          if (r > 0.5) discard;
          float core = exp(-r * r * 34.0);
          float halo = exp(-r * r * 9.5) * smoothstep(0.5, 0.12, r);
          float shape = clamp(core * 0.62 + halo * 0.58, 0.0, 1.0);
          vec3 baseTint = mix(uPrimaryColor, uSecondaryColor, vColorMix);
          vec3 finalCol = mix(baseTint, vec3(1.0), core * 0.36);
          float alpha = shape * vTwinkle * uOpacity;
          gl_FragColor = vec4(finalCol, alpha);
        }
      `,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });

    this.dustPoints = new THREE.Points(geometry, this.dustMat);
    this.dustPoints.name = 'floating-sun-dust';
    this.dustPoints.renderOrder = 4500;
    setObjectLayerPass(this.dustPoints, 4);
    this.group.add(this.dustPoints);
  }

  applyTimePreset(timePreset, immediate = false) {
    this._currentTimePreset = timePreset;
    const timeCovers = this.textures.timeAssets[timePreset.id]?.covers;
    if (timeCovers) {
      for (let i = 0; i < this.books.length; i++) {
        const b = this.books[i];
        b.setCoverAsset(timeCovers[b.paletteKey]);
      }
    }

    const cfg = timePreset?.lighting || {};
    const targetBeam = new THREE.Color(cfg.sunbeamColor || '#ffe0a8');
    const targetAura = new THREE.Color(cfg.centerAuraColor || cfg.spotColor || '#ffe6b8');
    const targetDustPrimary = new THREE.Color(cfg.dustTint || '#ffe4ad');
    const targetDustSecondary = new THREE.Color(cfg.dustSecondaryTint || cfg.dustTint || '#ffc6a8');

    const beamOpacity = cfg.sunbeamOpacity ?? 0.13;
    const auraOpacity = cfg.centerAuraOpacity ?? 0.055;
    const auraX = OC_SANCTUARY.x + (cfg.spotPos?.[0] || 0) * 0.55;
    const auraZ = OC_SANCTUARY.z + (cfg.spotPos?.[2] || 0) * 0.55;
    const dustOpacity = cfg.dustOpacity ?? 0.48;
    const twinkleSpeed = cfg.dustTwinkleSpeed ?? 1.0;
    const driftSpeed = cfg.dustDriftSpeed ?? 0.9;

    if (this.sunbeamMat) gsap.killTweensOf(this.sunbeamMat.color);
    gsap.killTweensOf(this._sunbeamPose, 'baseOpacity');
    if (this.centerAuraMat?.uniforms?.uColor?.value) {
      gsap.killTweensOf(this.centerAuraMat.uniforms.uColor.value);
    }
    gsap.killTweensOf(this._auraParams);
    if (this.dustMat?.uniforms?.uPrimaryColor?.value) {
      gsap.killTweensOf(this.dustMat.uniforms.uPrimaryColor.value);
    }
    if (this.dustMat?.uniforms?.uSecondaryColor?.value) {
      gsap.killTweensOf(this.dustMat.uniforms.uSecondaryColor.value);
    }
    gsap.killTweensOf(this._dustParams);

    if (immediate) {
      this._sunbeamPose.baseOpacity = beamOpacity;
      if (this.sunbeamMat) {
        this.sunbeamMat.color.copy(targetBeam);
      }
      this._auraParams.x = auraX;
      this._auraParams.z = auraZ;
      this._auraParams.baseOpacity = auraOpacity;
      if (this.centerAuraMat) {
        this.centerAuraMat.uniforms.uColor.value.copy(targetAura);
      }
      this._dustParams.opacity = dustOpacity;
      this._dustParams.twinkleSpeed = twinkleSpeed;
      this._dustParams.driftSpeed = driftSpeed;
      if (this.dustMat) {
        this.dustMat.uniforms.uPrimaryColor.value.copy(targetDustPrimary);
        this.dustMat.uniforms.uSecondaryColor.value.copy(targetDustSecondary);
      }
      this._syncAtmosphereTransforms();
      this._syncAtmosphereTuning();
      return;
    }

    const dur = 0.65;
    const ease = 'power2.inOut';
    if (this.sunbeamMat) {
      gsap.to(this.sunbeamMat.color, { r: targetBeam.r, g: targetBeam.g, b: targetBeam.b, duration: dur, ease });
    }
    gsap.to(this._sunbeamPose, {
      baseOpacity: beamOpacity,
      duration: dur,
      ease,
      onUpdate: () => this._syncSunbeamOpacity(),
    });

    if (this.centerAuraMat?.uniforms?.uColor?.value) {
      gsap.to(this.centerAuraMat.uniforms.uColor.value, {
        r: targetAura.r,
        g: targetAura.g,
        b: targetAura.b,
        duration: dur,
        ease,
      });
    }
    gsap.to(this._auraParams, {
      x: auraX,
      z: auraZ,
      baseOpacity: auraOpacity,
      duration: dur,
      ease,
      onUpdate: () => {
        this._syncAuraOpacity();
        this._syncAtmosphereTransforms();
      },
    });

    if (this.dustMat?.uniforms?.uPrimaryColor?.value) {
      gsap.to(this.dustMat.uniforms.uPrimaryColor.value, {
        r: targetDustPrimary.r,
        g: targetDustPrimary.g,
        b: targetDustPrimary.b,
        duration: dur,
        ease,
      });
    }
    if (this.dustMat?.uniforms?.uSecondaryColor?.value) {
      gsap.to(this.dustMat.uniforms.uSecondaryColor.value, {
        r: targetDustSecondary.r,
        g: targetDustSecondary.g,
        b: targetDustSecondary.b,
        duration: dur,
        ease,
      });
    }
    gsap.to(this._dustParams, {
      opacity: dustOpacity,
      twinkleSpeed,
      driftSpeed,
      duration: dur,
      ease,
      onUpdate: () => this._syncDustTuning(),
    });
  }

  getInteractiveMeshes() {
    const meshes = [];
    for (let i = 0; i < this.allProps.length; i++) {
      this.allProps[i].group.traverse((obj) => {
        if (obj.isMesh && obj.userData.interactiveProp) {
          meshes.push(obj);
        }
      });
    }
    return meshes;
  }

  setPropSettledCallback(cb) {
    this._propSettledCallback = cb;
    for (let i = 0; i < this.allProps.length; i++) {
      this.allProps[i].onSettledToLayer2 = cb;
    }
  }

  addBookDynamic(spec, isInitialLoad = false) {
    const idx = this.books.length;
    const anchors = [
      { x: -3.6, z: 3.1, rot: 0.24 },
      { x: 3.6, z: 1.05, rot: -0.28 },
      { x: -3.2, z: -2.5, rot: 0.16 },
      { x: 2.8, z: 3.6, rot: -0.18 },
      { x: 5.3, z: 0.9, rot: 0.34 },
      { x: -6.4, z: 1.5, rot: -0.22 },
      { x: -6.2, z: -1.1, rot: 0.28 },
      { x: -0.4, z: 4.15, rot: -0.14 },
    ];
    const variantId = spec.variantId || BOOK_VARIANT_IDS[idx % BOOK_VARIANT_IDS.length];
    const vProf = getBookVariantProfile(variantId);
    const seedSpot = anchors[idx % anchors.length];
    const book = this._createBookEntity({
      id: spec.id,
      paletteKey: spec.paletteKey || 'emerald',
      variantId,
      width: spec.width || Number((0.82 * vProf.scaleW).toFixed(2)),
      height: spec.height || Number((1.06 * vProf.scaleH).toFixed(2)),
      thickness: spec.thickness || Number((0.21 * vProf.scaleT).toFixed(2)),
      spreadSeed: spec.spreadSeed ?? idx,
      ribbonColor: spec.ribbonColor || '#7d282b',
      initiallyOpen: Boolean(spec.initiallyOpen),
      initialX: spec.x ?? seedSpot.x,
      initialZ: spec.z ?? seedSpot.z,
      initialRotationY: spec.rot ?? seedSpot.rot,
    });

    const skipLandingResolve = isInitialLoad && Boolean(spec.stackedOnId);
    const spot = skipLandingResolve
      ? { x: book.currentPos.x, z: book.currentPos.y }
      : this.resolvePropLandingPosition(
          book,
          book.currentPos.x,
          book.currentPos.y,
          book.getHalfExtents(),
        );
    book.homePos.set(spot.x, spot.z);
    book.currentPos.set(spot.x, spot.z);
    book.targetPos.set(spot.x, spot.z);
    const sup = this._computeSurfaceSupportAt(spot.x, spot.z, book.getHalfExtents(), book.targetRotationY, this._sheetsRef);
    book.supportY = sup.supportY;
    book.restingOnTableId = sup.tableId;
    if (!isInitialLoad) {
      book.liftHeight = 0.32;
      book.targetLiftHeight = 0;
    }
    book.syncTransforms();
    this._recordInitialFloorBookSpec(book, spec.spreadSeed ?? idx);
    return book;
  }

  /**
   * 在指定世界坐标处生成一本合上的空白书本（支持与已有合上地面书本自然堆叠，否则平稳落于安全地面）
   */
  spawnBlankBookAtWorld(spec) {
    const idx = this.books.length;
    const variantId = spec.variantId || BOOK_VARIANT_IDS[idx % BOOK_VARIANT_IDS.length];
    const vProf = getBookVariantProfile(variantId);
    const rawX = Number.isFinite(Number(spec.x)) ? Number(spec.x) : 0;
    const rawZ = Number.isFinite(Number(spec.z)) ? Number(spec.z) : 2.2;
    const rot = Number.isFinite(Number(spec.rot)) ? Number(spec.rot) : 0;

    const book = this._createBookEntity({
      id: spec.id,
      paletteKey: spec.paletteKey || 'emerald',
      variantId,
      width: spec.width || Number((0.82 * vProf.scaleW).toFixed(2)),
      height: spec.height || Number((1.06 * vProf.scaleH).toFixed(2)),
      thickness: spec.thickness || Number((0.21 * vProf.scaleT).toFixed(2)),
      spreadSeed: spec.spreadSeed ?? idx % 6,
      ribbonColor: spec.ribbonColor || '#7d282b',
      hasContent: false,
      initiallyOpen: false,
      initialX: THREE.MathUtils.clamp(rawX, -WORLD_INTERACT_BOUND, WORLD_INTERACT_BOUND),
      initialZ: THREE.MathUtils.clamp(rawZ, -WORLD_INTERACT_BOUND, WORLD_INTERACT_BOUND),
      initialRotationY: rot,
    });

    const placement = this.resolveBookDropPlacement(book, book.targetPos.x, book.targetPos.y, [], {
      skipHudZone: true,
    });

    if (placement.stackedOn) {
      const baseRoot = this.getStackRoot(placement.stackedOn);
      book.stackedOn = placement.stackedOn;
      book.homeStackedOn = placement.stackedOn;
      book.supportY = baseRoot ? baseRoot.supportY : 0.02;
      book.restingOnTableId = baseRoot ? baseRoot.restingOnTableId || null : null;
      book.offsetY = placement.offsetY;
      book.targetOffsetY = placement.offsetY;
      book.homeOffsetY = placement.offsetY;
    } else {
      book.stackedOn = null;
      book.homeStackedOn = null;
      book.offsetY = 0;
      book.targetOffsetY = 0;
      book.homeOffsetY = 0;
      const sup = this._computeSurfaceSupportAt(
        placement.x,
        placement.z,
        book.getHalfExtents(),
        book.targetRotationY,
        this._sheetsRef,
      );
      book.supportY = sup.supportY;
      book.restingOnTableId = sup.tableId;
    }

    book.homePos.set(placement.x, placement.z);
    book.currentPos.set(placement.x, placement.z);
    book.targetPos.set(placement.x, placement.z);
    book.homeRotationY = book.targetRotationY;
    book.currentRotationY = book.targetRotationY;

    if (this._lastSunPos) {
      const dirX = THREE.MathUtils.clamp(-this._lastSunPos[0] / Math.max(4, this._lastSunPos[1]), -0.85, 0.85);
      const dirZ = THREE.MathUtils.clamp(-this._lastSunPos[2] / Math.max(4, this._lastSunPos[1]), -0.85, 0.85);
      book.setSunShadowVector(dirX * 0.085, dirZ * 0.085, true);
    }

    if (book.stackedOn) {
      this.recomputeStackOffsetsForChain(this.getStackRoot(book.stackedOn), false);
    }

    book.setRenderPass(4);
    book.liftHeight = 0.38;
    book.targetLiftHeight = 0;
    book.syncTransforms();
    this._recordInitialFloorBookSpec(book, spec.spreadSeed ?? idx);
    return book;
  }

  _recordInitialFloorBookSpec(book, spreadSeed = 0) {
    if (!book || book.isExtractedFromShelf) return;
    this._initialFloorBookSpecs.set(book.id, {
      id: book.id,
      paletteKey: book.paletteKey,
      variantId: book.variantId || 'classic_ribbed',
      coverTint: book.coverTint || '#ffffff',
      width: book.width,
      height: book.height,
      thickness: book.thickness,
      spreadSeed: book.spreadSeed ?? spreadSeed,
      ribbonColor: book.ribbonColor || '#7d282b',
      initiallyOpen: Boolean(book.initiallyOpen),
      initialX: book.homePos.x,
      initialZ: book.homePos.y,
      initialRotationY: book.homeRotationY,
      initialOffsetY: book.homeOffsetY || 0,
      homeStackedOnId: book.homeStackedOn ? book.homeStackedOn.id : null,
    });
  }

  removeBookDynamic(bookId, { keepFloorSpec = false } = {}) {
    if (!keepFloorSpec) {
      this._initialFloorBookSpecs.delete(bookId);
    }
    const idx = this.books.findIndex((b) => b.id === bookId);
    if (idx < 0) return false;
    const book = this.books[idx];

    for (const commitRec of this._pendingShelfCommits) {
      if (commitRec.book === book) {
        this._pendingShelfCommits.delete(commitRec);
        if (!keepFloorSpec) {
          commitRec.entry?.markExtracted?.(null);
        }
      }
    }

    // 若上层堆叠了其它书籍，先安全释放落位
    this.detackUpperBooksOn(book);
    const prevBase = book.stackedOn;
    book.stackedOn = null;
    if (prevBase) {
      this.recomputeStackOffsetsForChain(this.getStackRoot(prevBase), false);
    }

    this.books.splice(idx, 1);
    const allIdx = this.allProps.indexOf(book);
    if (allIdx >= 0) this.allProps.splice(allIdx, 1);
    this.group.remove(book.group);
    book.dispose();
    return true;
  }

  clearAllBookshelfPreviews() {
    for (let i = 0; i < this.bookshelves.length; i++) {
      const shelf = this.bookshelves[i];
      if (typeof shelf.clearPreviewSlot === 'function') shelf.clearPreviewSlot();
      else shelf.setPreviewSlot?.(null);
    }
  }

  findBestBookshelfDropTarget(raycaster, draggedBook = null, lockedPosture = null, prevTarget = null) {
    if (!raycaster || this.bookshelves.length === 0) return null;
    let bestTarget = null;
    let bestShelfIdx = -1;
    for (let i = 0; i < this.bookshelves.length; i++) {
      const shelf = this.bookshelves[i];
      const cand =
        typeof shelf.evaluateRayDropTarget === 'function'
          ? shelf.evaluateRayDropTarget(raycaster, draggedBook, lockedPosture, prevTarget)
          : shelf.findNearestAvailableSlotForRay?.(raycaster, draggedBook)?.slot || null;
      if (cand && (!bestTarget || cand.score < bestTarget.score)) {
        bestTarget = cand;
        bestShelfIdx = i;
      }
    }
    for (let i = 0; i < this.bookshelves.length; i++) {
      if (i !== bestShelfIdx || !bestTarget) {
        const shelf = this.bookshelves[i];
        if (typeof shelf.clearPreviewSlot === 'function') shelf.clearPreviewSlot();
        else shelf.setPreviewSlot?.(null);
      }
    }
    return bestTarget;
  }

  _buildBookShelfMeta(book) {
    const originFloorSpec = !book.isExtractedFromShelf
      ? this._initialFloorBookSpecs.get(book.id) || {
          id: book.id,
          paletteKey: book.paletteKey,
          variantId: book.variantId || 'classic_ribbed',
          coverTint: book.coverTint || '#ffffff',
          width: book.width,
          height: book.height,
          thickness: book.thickness,
          spreadSeed: 0,
          ribbonColor: book.ribbonColor || '#7d282b',
          initiallyOpen: Boolean(book.initiallyOpen),
          initialX: book.homePos.x,
          initialZ: book.homePos.y,
          initialRotationY: book.homeRotationY,
          initialOffsetY: book.homeOffsetY || 0,
          homeStackedOnId: book.homeStackedOn ? book.homeStackedOn.id : null,
        }
      : null;
    const originShelfSlot = book.isExtractedFromShelf ? book.sourceShelfBook || null : null;
    const saved = this._storeData?.booksContent?.[book.id];
    const rawSeed = book.spreadSeed ?? originFloorSpec?.spreadSeed ?? originShelfSlot?.spreadSeed ?? 0;
    const resolvedSpreadSeed = Number.isFinite(Number(rawSeed)) ? ((Math.floor(Number(rawSeed)) % 6) + 6) % 6 : 0;
    const resolvedTitle =
      saved?.title ||
      book.defaultTitle ||
      originShelfSlot?.initialSnapshot?.title ||
      originShelfSlot?.title ||
      '';
    return {
      id: book.id,
      title: resolvedTitle,
      paletteKey: saved?.paletteKey || book.paletteKey || 'emerald',
      variantId: saved?.variantId || book.variantId || 'classic_ribbed',
      coverTint: book.coverTint || '#ffffff',
      ribbonColor: saved?.ribbonColor || book.ribbonColor || '#7d282b',
      spreadSeed: resolvedSpreadSeed,
      width: book.width,
      height: book.height,
      thickness: book.thickness,
      hasContent: Boolean(book.hasContent),
      originFloorSpec,
      originShelfSlot,
    };
  }

  shelveBookIntoTargetAnimated(book, target, onFinished = null) {
    if (!book || book.kind !== 'book' || !target || !target.shelf) return false;
    const bookMeta = this._buildBookShelfMeta(book);
    this.detackUpperBooksOn(book);

    const entry = target.shelf.commitBookIntoCompartment(target, bookMeta, {
      immediateFlush: false,
      startCommitting: true,
    });
    if (!entry) return false;

    const commitRec = { book, entry };
    this._pendingShelfCommits.add(commitRec);

    book.animateCommitToShelf(target, () => {
      if (!this._pendingShelfCommits.has(commitRec)) return;
      this._pendingShelfCommits.delete(commitRec);
      entry.isCommitting = false;
      entry.hoverPull = 0;
      entry.targetHoverPull = 0;
      entry.group.position.set(entry.restPos.x, entry.restPos.y, entry.restPos.z);
      entry.group.rotation.z = entry.restRotZ;
      entry.syncVisibility();
      entry.shelf._syncAllShelfBookWorldPositions();
      this.removeBookDynamic(book.id, { keepFloorSpec: true });
      onFinished?.(entry);
    });
    return true;
  }

  extractShelfBook(shelfBook, grabWorldX = null, grabWorldZ = null) {
    if (!shelfBook || shelfBook.isExtracted || shelfBook.isDeleted || shelfBook.isCommitting) return null;

    const wp = shelfBook.getWorldPosition(new THREE.Vector3());
    const startWorldQuat =
      typeof shelfBook.shelf.computeWorldBookQuaternion === 'function'
        ? shelfBook.shelf.computeWorldBookQuaternion(shelfBook.group.rotation.z, new THREE.Quaternion())
        : new THREE.Quaternion();
    const startDims = {
      dimW: shelfBook.dimW,
      dimH: shelfBook.dimH,
      dimD: shelfBook.dimD,
    };
    const extractedPosture = shelfBook.posture || 'upright';

    const fwdX = Math.sin(shelfBook.shelf.rotationY);
    const fwdZ = Math.cos(shelfBook.shelf.rotationY);
    const rawX = Number.isFinite(grabWorldX) ? grabWorldX : wp.x + fwdX * 0.65;
    const rawZ = Number.isFinite(grabWorldZ) ? grabWorldZ : wp.z + fwdZ * 0.65;

    const originSpec = shelfBook.originFloorSpec || null;
    const originShelfSlot = shelfBook.originShelfSlot || null;
    const spec = originSpec || shelfBook.floorSpec || { width: 0.82, height: 1.08, thickness: 0.21 };

    const safeSpot = this.clampPointOutsideBookshelf(
      rawX,
      rawZ,
      Math.max(spec.width, spec.height) * 0.55 + 0.12,
    );
    const spawnX = THREE.MathUtils.clamp(safeSpot.x, -WORLD_INTERACT_BOUND, WORLD_INTERACT_BOUND);
    const spawnZ = THREE.MathUtils.clamp(safeSpot.z, -WORLD_INTERACT_BOUND, WORLD_INTERACT_BOUND);

    const savedMeta = this._storeData?.booksContent?.[shelfBook.id];
    const paletteKey = savedMeta?.paletteKey || shelfBook.paletteKey || 'emerald';
    const variantId = savedMeta?.variantId || shelfBook.variantId || originSpec?.variantId || 'classic_ribbed';
    const ribbonColor = savedMeta?.ribbonColor || shelfBook.ribbonColor || '#7d282b';
    const coverTint = shelfBook.coverTint || originSpec?.coverTint || '#ffffff';

    const rawSeed = originSpec?.spreadSeed ?? shelfBook.spreadSeed ?? 0;
    const safeSpreadSeed = Number.isFinite(Number(rawSeed)) ? ((Math.floor(Number(rawSeed)) % 6) + 6) % 6 : 0;
    const book = this._createBookEntity({
      id: shelfBook.id,
      paletteKey,
      variantId,
      coverTint,
      width: spec.width,
      height: spec.height,
      thickness: spec.thickness,
      spreadSeed: safeSpreadSeed,
      ribbonColor,
      hasContent: Boolean(shelfBook.hasContent),
      initiallyOpen: false,
      initialX: spawnX,
      initialZ: spawnZ,
      initialRotationY: shelfBook.shelf.rotationY + (shelfBook.restRotZ || 0) * 0.35,
    });
    book.defaultTitle = shelfBook.title || shelfBook.initialSnapshot?.title || '';
    book.lastShelfPosture = extractedPosture;

    if (originSpec) {
      book.isExtractedFromShelf = false;
      book.sourceShelfBook = null;
      book.homePos.set(originSpec.initialX, originSpec.initialZ);
      book.homeRotationY = originSpec.initialRotationY;
      book.homeOffsetY = originSpec.initialOffsetY || 0;
      book.initiallyOpen = Boolean(originSpec.initiallyOpen);
      if (originSpec.homeStackedOnId) {
        book.homeStackedOn = this.books.find((cand) => cand.id === originSpec.homeStackedOnId) || null;
      }
      shelfBook.markExtracted(book);
    } else if (originShelfSlot) {
      book.sourceShelfBook = originShelfSlot;
      book.isExtractedFromShelf = true;
      shelfBook.markExtracted(book);
    } else {
      book.sourceShelfBook = shelfBook;
      book.isExtractedFromShelf = true;
      shelfBook.markExtracted(book);
    }

    const sup = this._computeSurfaceSupportAt(spawnX, spawnZ, book.getHalfExtents(), book.targetRotationY, this._sheetsRef);
    book.supportY = sup.supportY;
    book.restingOnTableId = sup.tableId;
    if (this._lastSunPos) {
      const dirX = THREE.MathUtils.clamp(-this._lastSunPos[0] / Math.max(4, this._lastSunPos[1]), -0.85, 0.85);
      const dirZ = THREE.MathUtils.clamp(-this._lastSunPos[2] / Math.max(4, this._lastSunPos[1]), -0.85, 0.85);
      book.setSunShadowVector(dirX * 0.085, dirZ * 0.085, true);
    }

    this.beginPropOrBookDrag(book);
    book.liftHeight = book.dragLiftMax;
    book.targetLiftHeight = book.dragLiftMax;
    book.initExtractedFromShelfPose?.(wp, startWorldQuat, startDims);
    return book;
  }

  _computeGroundSupportYAt(wx, wz, sheets) {
    let maxY = 0.015;
    for (let j = 0; j < sheets.length; j++) {
      const s = sheets[j];
      if (s.isSpecialEntry || s.passLayer !== 1) continue;
      if (Math.hypot(s.currentPos.x - wx, s.currentPos.y - wz) < 0.9) {
        maxY = Math.max(maxY, s.getRestY());
      }
    }
    return maxY + 0.004;
  }

  snapToPaperSurface(sheets) {
    this._sheetsRef = sheets;
    for (let i = 0; i < this.allProps.length; i++) {
      const prop = this.allProps[i];
      if (prop.kind === 'book' && prop.stackedOn) continue;
      const ext = typeof prop.getHalfExtents === 'function' ? prop.getHalfExtents() : { hx: 0.3, hz: 0.3 };
      const rot = prop.targetRotationY ?? prop.group?.rotation?.y ?? 0;
      const sup = this._computeSurfaceSupportAt(prop.currentPos.x, prop.currentPos.y, ext, rot, sheets);
      prop.supportY = sup.supportY;
      prop.restingOnTableId = sup.tableId;
      if (sup.onTable) {
        prop.currentPos.set(sup.x, sup.z);
        prop.targetPos.set(sup.x, sup.z);
        prop.homePos.set(sup.x, sup.z);
      }
    }
    for (let i = 0; i < this.books.length; i++) {
      const book = this.books[i];
      if (!book.stackedOn) {
        this.recomputeStackOffsetsForChain(book, true);
      }
    }
    for (let i = 0; i < this.allProps.length; i++) {
      this.allProps[i].syncTransforms();
    }
  }

  getStackRoot(book) {
    let curr = book;
    let guard = 0;
    while (curr?.stackedOn && guard < MAX_BOOK_STACK_COUNT + 4) {
      curr = curr.stackedOn;
      guard++;
    }
    return curr;
  }

  getStackDepth(book) {
    return typeof book?.getStackDepth === 'function' ? book.getStackDepth() : 0;
  }

  getTopmostBookOfStack(book) {
    let curr = book;
    let guard = 0;
    while (guard < MAX_BOOK_STACK_COUNT + 4) {
      const above = this.books.find((b) => b.stackedOn === curr && !b.isDragging);
      if (!above) break;
      curr = above;
      guard++;
    }
    return curr;
  }

  getStackDescendants(book) {
    const result = [];
    let frontier = book;
    let guard = 0;
    while (frontier && guard < MAX_BOOK_STACK_COUNT + 4) {
      const next = this.books.find((b) => b.stackedOn === frontier && !b.isDragging);
      if (!next) break;
      result.push(next);
      frontier = next;
      guard++;
    }
    return result;
  }

  _getWholeStackSet(book) {
    const root = this.getStackRoot(book);
    return new Set([root, ...this.getStackDescendants(root)]);
  }

  recomputeStackOffsetsForChain(rootBook, immediate = false) {
    const chain = this.getStackDescendants(rootBook);
    let totalThick = 0;
    for (let i = 0; i < chain.length; i++) {
      const child = chain[i];
      const base = child.stackedOn;
      if (!base) continue;
      child.supportY = rootBook.supportY;
      child.restingOnTableId = rootBook.restingOnTableId || null;
      child.targetOffsetY = base.targetOffsetY + base.thickness + 0.004;
      if (immediate) {
        child.offsetY = child.targetOffsetY;
      }
      totalThick = Math.max(totalThick, child.targetOffsetY + child.thickness);
    }
    rootBook.stackTowerHeight = totalThick;
  }

  _buildCarriedCombinedExtents(rootBook, carriedBooks) {
    if (!carriedBooks || carriedBooks.length === 0) {
      return rootBook.getHalfExtents();
    }
    const baseExt = rootBook.getHalfExtents();
    let hx = baseExt.hx;
    let hz = baseExt.hz;
    for (let i = 0; i < carriedBooks.length; i++) {
      const c = carriedBooks[i];
      const cExt = c.getHalfExtents();
      hx = Math.max(hx, cExt.hx + Math.abs(c._carryRelOffset.x) * 0.5);
      hz = Math.max(hz, cExt.hz + Math.abs(c._carryRelOffset.y) * 0.5);
    }
    return { hx, hz };
  }

  beginPropOrBookDrag(prop) {
    const prevWorldBaseY = (prop.supportY || 0) + (prop.offsetY || 0) + (prop.liftHeight || 0);
    prop.restingOnTableId = null;

    if (prop.kind !== 'book') {
      const groundY = this._sheetsRef
        ? this._computeGroundSupportYAt(prop.targetPos.x, prop.targetPos.y, this._sheetsRef)
        : 0.019;
      prop.supportY = groundY;
      const liftedAboveGround = prevWorldBaseY - groundY;
      if (liftedAboveGround > 0.03) {
        prop.beginDrag(false);
        prop.liftHeight = liftedAboveGround;
        prop.targetLiftHeight = Math.max(prop.dragLiftMax, liftedAboveGround + 0.14);
      } else {
        prop.beginDrag(false);
      }
      return;
    }

    const carried = this.getStackDescendants(prop);
    const originX = prop.targetPos.x;
    const originZ = prop.targetPos.y;
    for (let i = 0; i < carried.length; i++) {
      const c = carried[i];
      c._carryRelOffset.set(c.targetPos.x - originX, c.targetPos.y - originZ);
    }

    const prevStacked = prop.stackedOn;
    prop.stackedOn = null;
    if (prevStacked) {
      this.recomputeStackOffsetsForChain(this.getStackRoot(prevStacked), false);
    }
    const groundY = this._sheetsRef ? this._computeGroundSupportYAt(originX, originZ, this._sheetsRef) : 0.019;
    const liftedAboveGround = prevWorldBaseY - groundY;
    prop.supportY = groundY;
    prop.offsetY = 0;
    prop.targetOffsetY = 0;
    prop.beginDrag(true);
    if (liftedAboveGround > 0.03) {
      prop.liftHeight = liftedAboveGround;
      prop.targetLiftHeight = Math.max(prop.dragLiftMax, liftedAboveGround + 0.12);
    }

    let accum = prop.thickness + 0.004;
    for (let i = 0; i < carried.length; i++) {
      const c = carried[i];
      c.supportY = prop.supportY;
      c.restingOnTableId = null;
      c.offsetY = accum;
      c.targetOffsetY = accum;
      c.beginStackCarry(c._carryRelOffset.x, c._carryRelOffset.y, prop.targetLiftHeight);
      accum += c.thickness + 0.004;
    }
    prop.stackTowerHeight = carried.length > 0 ? accum : 0;
  }

  moveDraggedProp(prop, nextX, nextZ) {
    prop.moveTo(nextX, nextZ);
    if (prop.kind !== 'book') return;
    const carried = this.getStackDescendants(prop);
    for (let i = 0; i < carried.length; i++) {
      const c = carried[i];
      c.moveTo(
        THREE.MathUtils.clamp(nextX + c._carryRelOffset.x, -WORLD_INTERACT_BOUND, WORLD_INTERACT_BOUND),
        THREE.MathUtils.clamp(nextZ + c._carryRelOffset.y, -WORLD_INTERACT_BOUND, WORLD_INTERACT_BOUND),
      );
    }
  }

  rotateDraggedProp(prop, deltaAngle) {
    if (!prop || !Number.isFinite(deltaAngle)) return;
    prop.targetRotationY += deltaAngle;
    if (prop.kind !== 'book') return;

    const carried = this.getStackDescendants(prop);
    const cos = Math.cos(deltaAngle);
    const sin = Math.sin(deltaAngle);
    for (let i = 0; i < carried.length; i++) {
      const c = carried[i];
      c.targetRotationY += deltaAngle;
      const rx = c._carryRelOffset.x;
      const rz = c._carryRelOffset.y;
      const nx = rx * cos + rz * sin;
      const nz = -rx * sin + rz * cos;
      c._carryRelOffset.set(nx, nz);
      c.moveTo(
        THREE.MathUtils.clamp(prop.targetPos.x + nx, -WORLD_INTERACT_BOUND, WORLD_INTERACT_BOUND),
        THREE.MathUtils.clamp(prop.targetPos.y + nz, -WORLD_INTERACT_BOUND, WORLD_INTERACT_BOUND),
      );
    }
  }

  finishPropOrBookDrag(prop) {
    const preDropWorldY = (prop.supportY || 0) + (prop.offsetY || 0) + (prop.liftHeight || 0);

    if (prop.kind !== 'book') {
      const landed = this.resolvePropLandingPosition(prop, prop.targetPos.x, prop.targetPos.y);
      const sup = this._computeSurfaceSupportAt(
        landed.x,
        landed.z,
        prop.getHalfExtents(),
        prop.targetRotationY ?? prop.group?.rotation?.y ?? 0,
        this._sheetsRef,
      );
      const dropX = sup.onTable ? sup.x : landed.x;
      const dropZ = sup.onTable ? sup.z : landed.z;
      prop.supportY = sup.supportY;
      prop.restingOnTableId = sup.tableId;
      prop.liftHeight = Math.max(0.02, preDropWorldY - prop.supportY);
      prop.glideAndDrop(dropX, dropZ, 0);
      return;
    }

    const carried = this.getStackDescendants(prop);
    const placement = this.resolveBookDropPlacement(prop, prop.targetPos.x, prop.targetPos.y, carried);

    const deltaX = placement.x - prop.targetPos.x;
    const deltaZ = placement.z - prop.targetPos.y;
    prop.stackedOn = placement.stackedOn || null;
    if (prop.stackedOn) {
      const stackRoot = this.getStackRoot(prop.stackedOn);
      prop.supportY = stackRoot.supportY;
      prop.restingOnTableId = stackRoot.restingOnTableId || null;
    } else {
      const sup = this._computeSurfaceSupportAt(
        placement.x,
        placement.z,
        prop.getHalfExtents(),
        prop.targetRotationY ?? prop.group?.rotation?.y ?? 0,
        this._sheetsRef,
      );
      prop.supportY = sup.supportY;
      prop.restingOnTableId = sup.tableId;
    }
    prop.liftHeight = Math.max(0.02, preDropWorldY - prop.supportY - (placement.offsetY || 0));
    prop.glideAndDrop(placement.x, placement.z, placement.offsetY);

    let accumOffset = placement.offsetY + prop.thickness + 0.004;
    for (let i = 0; i < carried.length; i++) {
      const c = carried[i];
      const cPreY = (c.supportY || 0) + (c.offsetY || 0) + (c.liftHeight || 0);
      c.supportY = prop.supportY;
      c.restingOnTableId = prop.restingOnTableId;
      c.liftHeight = Math.max(0.02, cPreY - c.supportY - accumOffset);
      c.glideAndDrop(
        THREE.MathUtils.clamp(c.targetPos.x + deltaX, -WORLD_INTERACT_BOUND, WORLD_INTERACT_BOUND),
        THREE.MathUtils.clamp(c.targetPos.y + deltaZ, -WORLD_INTERACT_BOUND, WORLD_INTERACT_BOUND),
        accumOffset,
      );
      accumOffset += c.thickness + 0.004;
    }
    if (prop.stackedOn) {
      this.recomputeStackOffsetsForChain(this.getStackRoot(prop.stackedOn), false);
    } else {
      prop.stackTowerHeight = carried.length > 0 ? accumOffset : 0;
    }
  }

  _hasExternalOBBConflict(cx, cz, rotY, halfExtents, excludeSet, minY = 0, maxY = 1) {
    const ocBounds = this._getOcCollisionBounds();
    const rx = ocBounds.rx + Math.hypot(halfExtents.hx, halfExtents.hz) * 0.62;
    const rz = ocBounds.rz + Math.hypot(halfExtents.hx, halfExtents.hz) * 0.62;
    if (Math.hypot((cx - ocBounds.x) / rx, (cz - ocBounds.z) / rz) < 0.98) {
      return true;
    }

    const tableHit = this._evaluateTabletopAt(cx, cz, halfExtents, rotY);
    if (tableHit.onTable && Math.hypot(tableHit.x - cx, tableHit.z - cz) > 0.035) {
      return true;
    }

    const staticObstacles = this._getStaticObstacleFootprints();
    for (let sIdx = 0; sIdx < staticObstacles.length; sIdx++) {
      const obsFp = staticObstacles[sIdx];
      if (tableHit.onTable && obsFp.kind === 'libraryTable' && obsFp.tableId === tableHit.tableId) {
        continue;
      }
      const obsSat = getOBBOverlapSAT(
        cx,
        cz,
        rotY,
        halfExtents.hx,
        halfExtents.hz,
        obsFp.x,
        obsFp.z,
        obsFp.rotY || 0,
        obsFp.hx,
        obsFp.hz,
        0.02,
      );
      if (obsSat) return true;
    }

    for (let i = 0; i < this.allProps.length; i++) {
      const other = this.allProps[i];
      if (excludeSet.has(other) || other.userHidden || other.isDragging || other.isCarriedInStack) continue;

      const otherMinY = other.supportY + other.offsetY;
      const otherMaxY = other.getVisualTopHeight();
      if (minY >= otherMaxY - 0.02 || otherMinY >= maxY - 0.02) continue;

      const oExt = other.getHalfExtents();
      const oRot = other.targetRotationY ?? other.group.rotation.y;
      const sat = getOBBOverlapSAT(
        cx,
        cz,
        rotY,
        halfExtents.hx,
        halfExtents.hz,
        other.targetPos.x,
        other.targetPos.y,
        oRot,
        oExt.hx,
        oExt.hz,
        0.025,
      );
      if (sat) return true;
    }
    return false;
  }

  resolveBookDropPlacement(book, dropX, dropZ, carriedBooks = [], options = {}) {
    const movingSet = new Set([book, ...carriedBooks]);
    const combinedExt = this._buildCarriedCombinedExtents(book, carriedBooks);

    if (!book.isOpen && !book.isAnimating) {
      const evaluatedTops = new Set();
      const candidates = [];

      for (let i = 0; i < this.books.length; i++) {
        const cand = this.books[i];
        if (movingSet.has(cand) || cand.userHidden || cand.isDragging || cand.isCarriedInStack) continue;
        const topBook = this.getTopmostBookOfStack(cand);
        if (!topBook || evaluatedTops.has(topBook) || movingSet.has(topBook)) continue;
        evaluatedTops.add(topBook);
        if (topBook.isOpen || topBook.isAnimating) continue;

        const baseRot = topBook.targetRotationY ?? topBook.group.rotation.y;
        const cos = Math.cos(baseRot);
        const sin = Math.sin(baseRot);
        const dx = dropX - topBook.targetPos.x;
        const dz = dropZ - topBook.targetPos.y;
        const lx = dx * cos - dz * sin;
        const lz = dx * sin + dz * cos;

        if (Math.abs(lx) <= topBook.width * 0.54 && Math.abs(lz) <= topBook.height * 0.54) {
          candidates.push({ topBook, lx, lz, cos, sin, dist: Math.hypot(dx, dz) });
        }
      }

      candidates.sort((a, b) => a.dist - b.dist);

      for (let i = 0; i < candidates.length; i++) {
        const { topBook, lx, lz, cos, sin } = candidates[i];
        const stackDepth = this.getStackDepth(topBook);
        const totalAfter = stackDepth + 2 + carriedBooks.length;
        if (totalAfter > MAX_BOOK_STACK_COUNT) continue;

        const spreadRatio = stackDepth >= 6 ? 0.045 : stackDepth >= 3 ? 0.07 : stackDepth >= 1 ? 0.11 : 0.16;
        const clampedLx = THREE.MathUtils.clamp(lx, -topBook.width * spreadRatio, topBook.width * spreadRatio);
        const clampedLz = THREE.MathUtils.clamp(lz, -topBook.height * (spreadRatio * 0.84), topBook.height * (spreadRatio * 0.84));
        const snapX = THREE.MathUtils.clamp(
          topBook.targetPos.x + clampedLx * cos + clampedLz * sin,
          -WORLD_INTERACT_BOUND,
          WORLD_INTERACT_BOUND,
        );
        const snapZ = THREE.MathUtils.clamp(
          topBook.targetPos.y - clampedLx * sin + clampedLz * cos,
          -WORLD_INTERACT_BOUND,
          WORLD_INTERACT_BOUND,
        );

        const nextOffsetY = topBook.targetOffsetY + topBook.thickness + 0.004;
        const baseRootY = this.getStackRoot(topBook).supportY;
        const stackNewMinY = baseRootY + nextOffsetY;
        let stackTotalThick = book.thickness;
        for (let cIdx = 0; cIdx < carriedBooks.length; cIdx++) {
          stackTotalThick += carriedBooks[cIdx].thickness + 0.004;
        }
        const stackNewMaxY = stackNewMinY + stackTotalThick;

        const stackGroupSet = this._getWholeStackSet(topBook);
        const excludeSet = new Set([...movingSet, ...stackGroupSet]);
        if (
          this._hasExternalOBBConflict(
            snapX,
            snapZ,
            book.targetRotationY,
            combinedExt,
            excludeSet,
            stackNewMinY,
            stackNewMaxY,
          )
        ) {
          continue;
        }

        const baseRot = topBook.targetRotationY ?? topBook.group.rotation.y;
        const angleDiff = Math.atan2(
          Math.sin(book.targetRotationY - baseRot),
          Math.cos(book.targetRotationY - baseRot),
        );
        if (Math.abs(angleDiff) < 0.045) {
          const nudgeAngle = 0.08 * (this.books.indexOf(book) % 2 === 0 ? 1 : -1);
          book.targetRotationY += nudgeAngle;
          for (let j = 0; j < carriedBooks.length; j++) {
            carriedBooks[j].targetRotationY += nudgeAngle;
          }
        }

        return { x: snapX, z: snapZ, stackedOn: topBook, offsetY: nextOffsetY };
      }
    }

    const landed = this.resolvePropLandingPosition(book, dropX, dropZ, combinedExt, null, movingSet, options);
    return { x: landed.x, z: landed.z, stackedOn: null, offsetY: 0 };
  }

  detackUpperBooksOn(lowerProp, futureHalfExtents = null) {
    const directUpper = this.books.find((b) => b.stackedOn === lowerProp && !b.isDragging);
    if (!directUpper) return;

    const carriedOnUpper = this.getStackDescendants(directUpper);
    const movingSet = new Set([directUpper, ...carriedOnUpper]);
    const origX = directUpper.targetPos.x;
    const origZ = directUpper.targetPos.y;
    for (let i = 0; i < carriedOnUpper.length; i++) {
      const c = carriedOnUpper[i];
      c._carryRelOffset.set(c.targetPos.x - origX, c.targetPos.y - origZ);
    }

    directUpper.stackedOn = null;
    directUpper.setRenderPass(4);
    directUpper.liftHeight = Math.max(directUpper.liftHeight, 0.22);

    const combinedExt = this._buildCarriedCombinedExtents(directUpper, carriedOnUpper);
    const escape = this.resolvePropLandingPosition(
      directUpper,
      lowerProp.targetPos.x + (lowerProp.targetPos.x < 0 ? -0.95 : 0.95),
      lowerProp.targetPos.y + (lowerProp.targetPos.y < 0 ? 1.1 : -1.1),
      combinedExt,
      { entity: lowerProp, extents: futureHalfExtents || lowerProp.getHalfExtents() },
      movingSet,
    );

    const prevUpperWorldY = (directUpper.supportY || 0) + (directUpper.offsetY || 0) + (directUpper.liftHeight || 0);
    const sup = this._computeSurfaceSupportAt(
      escape.x,
      escape.z,
      directUpper.getHalfExtents(),
      directUpper.targetRotationY,
      this._sheetsRef,
    );
    directUpper.supportY = sup.supportY;
    directUpper.restingOnTableId = sup.tableId;
    directUpper.liftHeight = Math.max(0.22, prevUpperWorldY - directUpper.supportY);
    directUpper.glideAndDrop(escape.x, escape.z, 0);

    const dx = escape.x - origX;
    const dz = escape.z - origZ;
    let accum = directUpper.thickness + 0.004;
    for (let i = 0; i < carriedOnUpper.length; i++) {
      const c = carriedOnUpper[i];
      const prevCWorldY = (c.supportY || 0) + (c.offsetY || 0) + (c.liftHeight || 0);
      c.setRenderPass(4);
      c.supportY = directUpper.supportY;
      c.restingOnTableId = directUpper.restingOnTableId;
      c.liftHeight = Math.max(0.22, prevCWorldY - c.supportY - accum);
      c.glideAndDrop(
        THREE.MathUtils.clamp(c.targetPos.x + dx, -WORLD_INTERACT_BOUND, WORLD_INTERACT_BOUND),
        THREE.MathUtils.clamp(c.targetPos.y + dz, -WORLD_INTERACT_BOUND, WORLD_INTERACT_BOUND),
        accum,
      );
      accum += c.thickness + 0.004;
    }
  }

  _computeWorldAABBHalfExtents(ext, rotY) {
    const absCos = Math.abs(Math.cos(rotY));
    const absSin = Math.abs(Math.sin(rotY));
    return {
      wx: ext.hx * absCos + ext.hz * absSin,
      wz: ext.hx * absSin + ext.hz * absCos,
    };
  }

  prepareBookOpening(book) {
    const expandedExt = book.getHalfExtents(1.0);
    this.detackUpperBooksOn(book, expandedExt);

    if (book.stackedOn) {
      const baseBook = book.stackedOn;
      book.stackedOn = null;

      const baseX = baseBook.targetPos.x;
      const baseZ = baseBook.targetPos.y;
      const stepX = baseBook.width * 0.62 + expandedExt.hx + 0.24;
      const stepZ = baseBook.height * 0.62 + expandedExt.hz + 0.24;
      const candidateOffsets = [
        [0, stepZ],
        [-stepX, 0],
        [stepX, 0],
        [0, -stepZ],
        [-stepX * 0.82, stepZ * 0.85],
        [stepX * 0.82, stepZ * 0.85],
        [-stepX * 0.82, -stepZ * 0.85],
        [stepX * 0.82, -stepZ * 0.85],
      ];

      let bestSpot = null;
      let bestScore = Infinity;
      const excl = new Set([book]);
      const worldBox = this._computeWorldAABBHalfExtents(expandedExt, book.targetRotationY);
      for (let i = 0; i < candidateOffsets.length; i++) {
        const candX = baseX + candidateOffsets[i][0];
        const candZ = baseZ + candidateOffsets[i][1];
        const resolved = this.resolvePropLandingPosition(book, candX, candZ, expandedExt);
        const candSup = this._computeSurfaceSupportAt(
          resolved.x,
          resolved.z,
          expandedExt,
          book.targetRotationY,
          this._sheetsRef,
        );
        const distFromBase = Math.hypot(resolved.x - baseX, resolved.z - baseZ);
        const conflictPenalty = this._hasExternalOBBConflict(
          resolved.x,
          resolved.z,
          book.targetRotationY,
          expandedExt,
          excl,
          candSup.supportY,
          candSup.supportY + book.thickness,
        )
          ? 24.0
          : 0;
        const hudPenalty = resolved.x + worldBox.wx > 6.0 && resolved.z - worldBox.wz < -3.1 ? 8.0 : 0;
        const score = distFromBase + conflictPenalty + hudPenalty;
        if (score < bestScore) {
          bestScore = score;
          bestSpot = { x: resolved.x, z: resolved.z, sup: candSup };
        }
      }

      if (bestSpot) {
        const prevWorldY = (book.supportY || 0) + (book.offsetY || 0) + (book.liftHeight || 0);
        book.targetOffsetY = 0;
        book.supportY = bestSpot.sup.supportY;
        book.restingOnTableId = bestSpot.sup.tableId;
        if (prevWorldY > book.supportY + 0.03) {
          book.liftHeight = Math.max(book.liftHeight || 0, prevWorldY - book.supportY);
        }
        book.moveTo(bestSpot.x, bestSpot.z);
      }
      return;
    }

    const safeSpot = this.resolvePropLandingPosition(book, book.targetPos.x, book.targetPos.y, expandedExt);
    const sup = this._computeSurfaceSupportAt(
      safeSpot.x,
      safeSpot.z,
      expandedExt,
      book.targetRotationY,
      this._sheetsRef,
    );
    const prevWorldY = (book.supportY || 0) + (book.offsetY || 0) + (book.liftHeight || 0);
    if (book.restingOnTableId !== sup.tableId || Math.abs(book.supportY - sup.supportY) > 0.02) {
      book.supportY = sup.supportY;
      book.restingOnTableId = sup.tableId;
      if (prevWorldY > book.supportY + 0.03) {
        book.liftHeight = Math.max(book.liftHeight || 0, prevWorldY - book.supportY);
      }
    }
    if (Math.hypot(safeSpot.x - book.targetPos.x, safeSpot.z - book.targetPos.y) > 0.015) {
      book.moveTo(safeSpot.x, safeSpot.z);
    }
  }

  _runPropSeparationPasses(
    prop,
    startX,
    startZ,
    selfExt,
    selfRot,
    worldBox,
    maxBoundX,
    maxBoundZ,
    extraOverride,
    skipSet,
    options = {},
  ) {
    let outX = THREE.MathUtils.clamp(startX, -maxBoundX, maxBoundX);
    let outZ = THREE.MathUtils.clamp(startZ, -maxBoundZ, maxBoundZ);
    const selfR = Math.hypot(selfExt.hx, selfExt.hz) * 0.78;
    const ocBounds = this._getOcCollisionBounds();
    const skipHudZone = Boolean(options?.skipHudZone);
    const initialTableHit = options?.forceFloor ? null : this._evaluateTabletopAt(outX, outZ, selfExt, selfRot);
    const targetTable = initialTableHit?.onTable ? initialTableHit.table : null;
    const selfSupY = targetTable ? targetTable.topY + 0.005 : 0.02;
    let hadOverlap = false;

    for (let iter = 0; iter < 10; iter++) {
      hadOverlap = false;

      if (ocBounds && !targetTable) {
        const rx = ocBounds.rx + selfR * 0.78;
        const rz = ocBounds.rz + selfR * 0.78;
        const nx = (outX - ocBounds.x) / rx;
        const nz = (outZ - ocBounds.z) / rz;
        const ellipDist = Math.hypot(nx, nz);
        if (ellipDist < 1.0) {
          hadOverlap = true;
          const sd = ellipDist > 0.001 ? ellipDist : 1;
          outX = ocBounds.x + (nx / sd) * rx;
          outZ = ocBounds.z + (nz / sd) * rz;
        }
      }

      if (!skipHudZone && !targetTable && outX + worldBox.wx > 6.0 && outX < 10.5 && outZ - worldBox.wz < -3.1 && outZ > -6.5) {
        hadOverlap = true;
        outZ = Math.max(outZ, -3.1 + worldBox.wz + 0.08);
      }

      const staticObstacles = this._getStaticObstacleFootprints();
      for (let sIdx = 0; sIdx < staticObstacles.length; sIdx++) {
        const obsFp = staticObstacles[sIdx];
        if (targetTable && obsFp.kind === 'libraryTable' && obsFp.tableId === targetTable.id) {
          continue;
        }
        const obsSat = getOBBOverlapSAT(
          outX,
          outZ,
          selfRot,
          selfExt.hx + 0.08,
          selfExt.hz + 0.08,
          obsFp.x,
          obsFp.z,
          obsFp.rotY || 0,
          obsFp.hx,
          obsFp.hz,
          0.002,
        );
        if (obsSat) {
          hadOverlap = true;
          outX -= obsSat.sepAxisX * (obsSat.penetration + 0.03);
          outZ -= obsSat.sepAxisZ * (obsSat.penetration + 0.03);
        }
      }

      for (let i = 0; i < this.allProps.length; i++) {
        const other = this.allProps[i];
        if (other === prop || other.userHidden || other.isDragging || other.isCarriedInStack) continue;
        if (skipSet && skipSet.has(other)) continue;
        if (!skipSet && (other.stackedOn === prop || prop.stackedOn === other)) continue;
        const otherSupY = other.supportY || 0;
        if (Math.abs(selfSupY - otherSupY) > 0.35) continue;

        const oExt = extraOverride && extraOverride.entity === other ? extraOverride.extents : other.getHalfExtents();
        const oRot = other.targetRotationY ?? other.group.rotation.y;

        const sat = getOBBOverlapSAT(
          outX,
          outZ,
          selfRot,
          selfExt.hx + 0.05,
          selfExt.hz + 0.05,
          other.targetPos.x,
          other.targetPos.y,
          oRot,
          oExt.hx + 0.05,
          oExt.hz + 0.05,
          0.002,
        );
        if (sat) {
          hadOverlap = true;
          outX -= sat.sepAxisX * (sat.penetration + 0.02);
          outZ -= sat.sepAxisZ * (sat.penetration + 0.02);
        }
      }

      outX = THREE.MathUtils.clamp(outX, -maxBoundX, maxBoundX);
      outZ = THREE.MathUtils.clamp(outZ, -maxBoundZ, maxBoundZ);
      if (targetTable) {
        const clamped = targetTable.evaluateTabletopSupport(outX, outZ, selfExt, selfRot);
        if (clamped.onTable) {
          if (Math.hypot(clamped.x - outX, clamped.z - outZ) > 0.001) {
            outX = clamped.x;
            outZ = clamped.z;
          }
        } else {
          hadOverlap = true;
        }
      } else {
        const floraSafe = this._projectOutsideFlora(outX, outZ, selfExt.hx + 0.08, selfExt.hz + 0.08, selfRot, maxBoundX, maxBoundZ);
        if (Math.hypot(floraSafe.x - outX, floraSafe.z - outZ) > 0.001) hadOverlap = true;
        outX = floraSafe.x;
        outZ = floraSafe.z;
      }
    }

    return { x: outX, z: outZ, hadOverlap };
  }

  resolvePropLandingPosition(prop, x, z, overrideExtents = null, extraOverride = null, skipSet = null, options = {}) {
    const selfExt = overrideExtents || prop.getHalfExtents();
    const selfRot = prop.targetRotationY ?? prop.group.rotation.y;
    const worldBox = this._computeWorldAABBHalfExtents(selfExt, selfRot);
    const maxBoundX = WORLD_INTERACT_BOUND;
    const maxBoundZ = WORLD_INTERACT_BOUND;

    const primary = this._runPropSeparationPasses(
      prop,
      x,
      z,
      selfExt,
      selfRot,
      worldBox,
      maxBoundX,
      maxBoundZ,
      extraOverride,
      skipSet,
      options,
    );
    if (!primary.hadOverlap) return { x: primary.x, z: primary.z };

    let best = primary;
    let bestDist = Infinity;
    const radii = [0.75, 1.35, 1.95, 2.55];
    for (let rIdx = 0; rIdx < radii.length; rIdx++) {
      const r = radii[rIdx];
      for (let aIdx = 0; aIdx < 8; aIdx++) {
        const ang = (aIdx / 8) * Math.PI * 2;
        const cand = this._runPropSeparationPasses(
          prop,
          x + Math.cos(ang) * r,
          z + Math.sin(ang) * r,
          selfExt,
          selfRot,
          worldBox,
          maxBoundX,
          maxBoundZ,
          extraOverride,
          skipSet,
          options,
        );
        if (!cand.hadOverlap) {
          const d = Math.hypot(cand.x - x, cand.z - z);
          if (d < bestDist) {
            bestDist = d;
            best = cand;
          }
        }
      }
      if (bestDist < Infinity) break;
    }

    return { x: best.x, z: best.z };
  }

  clampPointOutsideBookshelf(x, z, radius = 0.5) {
    let outX = THREE.MathUtils.clamp(x, -WORLD_INTERACT_BOUND, WORLD_INTERACT_BOUND);
    let outZ = THREE.MathUtils.clamp(z, -WORLD_INTERACT_BOUND, WORLD_INTERACT_BOUND);
    const tallObstacles = this._getTallObstacleFootprints();
    for (let sIdx = 0; sIdx < tallObstacles.length; sIdx++) {
      const obsFp = tallObstacles[sIdx];
      const rot = obsFp.rotY || 0;
      const dx = outX - obsFp.x;
      const dz = outZ - obsFp.z;
      const cos = Math.cos(rot);
      const sin = Math.sin(rot);
      let lx = dx * cos - dz * sin;
      let lz = dx * sin + dz * cos;

      const limX = obsFp.hx + radius;
      const limZ = obsFp.hz + radius;
      if (Math.abs(lx) < limX && Math.abs(lz) < limZ) {
        const penX = limX - Math.abs(lx);
        const penZ = limZ - Math.abs(lz);
        if (penX < penZ) {
          lx = (lx >= 0 ? 1 : -1) * limX;
        } else {
          lz = (lz >= 0 ? 1 : -1) * limZ;
        }
        outX = THREE.MathUtils.clamp(obsFp.x + lx * cos + lz * sin, -WORLD_INTERACT_BOUND, WORLD_INTERACT_BOUND);
        outZ = THREE.MathUtils.clamp(obsFp.z - lx * sin + lz * cos, -WORLD_INTERACT_BOUND, WORLD_INTERACT_BOUND);
      }
    }
    return this._projectOutsideFlora(outX, outZ, radius, radius, 0);
  }

  clampSheetOutsideObstacles(x, z, radius = 0.5) {
    let outX = THREE.MathUtils.clamp(x, -WORLD_INTERACT_BOUND, WORLD_INTERACT_BOUND);
    let outZ = THREE.MathUtils.clamp(z, -WORLD_INTERACT_BOUND, WORLD_INTERACT_BOUND);
    const staticObstacles = this._getStaticObstacleFootprints();
    for (let sIdx = 0; sIdx < staticObstacles.length; sIdx++) {
      const obsFp = staticObstacles[sIdx];
      const rot = obsFp.rotY || 0;
      const dx = outX - obsFp.x;
      const dz = outZ - obsFp.z;
      const cos = Math.cos(rot);
      const sin = Math.sin(rot);
      let lx = dx * cos - dz * sin;
      let lz = dx * sin + dz * cos;

      const limX = obsFp.hx + radius;
      const limZ = obsFp.hz + radius;
      if (Math.abs(lx) < limX && Math.abs(lz) < limZ) {
        const penX = limX - Math.abs(lx);
        const penZ = limZ - Math.abs(lz);
        if (penX < penZ) {
          lx = (lx >= 0 ? 1 : -1) * limX;
        } else {
          lz = (lz >= 0 ? 1 : -1) * limZ;
        }
        outX = THREE.MathUtils.clamp(obsFp.x + lx * cos + lz * sin, -WORLD_INTERACT_BOUND, WORLD_INTERACT_BOUND);
        outZ = THREE.MathUtils.clamp(obsFp.z - lx * sin + lz * cos, -WORLD_INTERACT_BOUND, WORLD_INTERACT_BOUND);
      }
    }
    return this._projectOutsideFlora(outX, outZ, radius, radius, 0);
  }

  resolveSheetLandingPosition(sheet, x, z) {
    let outX = THREE.MathUtils.clamp(x, -WORLD_INTERACT_BOUND, WORLD_INTERACT_BOUND);
    let outZ = THREE.MathUtils.clamp(z, -WORLD_INTERACT_BOUND, WORLD_INTERACT_BOUND);
    const sheetHx = sheet.width * 0.5;
    const sheetHz = sheet.height * 0.5;
    const sheetRot = sheet.targetRotationY ?? sheet.mesh.rotation.y;
    const sheetR = Math.hypot(sheetHx, sheetHz);
    const ocBounds = this._getOcCollisionBounds();
    const staticObstacles = this._getStaticObstacleFootprints();

    for (let iter = 0; iter < 8; iter++) {
      if (ocBounds) {
        const rx = ocBounds.rx + sheetR * 0.72;
        const rz = ocBounds.rz + sheetR * 0.72;
        const nx = (outX - ocBounds.x) / rx;
        const nz = (outZ - ocBounds.z) / rz;
        const ellipDist = Math.hypot(nx, nz);
        if (ellipDist < 1.0) {
          const sd = ellipDist > 0.001 ? ellipDist : 1;
          outX = ocBounds.x + (nx / sd) * rx;
          outZ = ocBounds.z + (nz / sd) * rz;
        }
      }

      for (let sIdx = 0; sIdx < staticObstacles.length; sIdx++) {
        const obsFp = staticObstacles[sIdx];
        const obsSat = getOBBOverlapSAT(
          outX,
          outZ,
          sheetRot,
          sheetHx + 0.14,
          sheetHz + 0.14,
          obsFp.x,
          obsFp.z,
          obsFp.rotY || 0,
          obsFp.hx,
          obsFp.hz,
          0.002,
        );
        if (obsSat) {
          outX -= obsSat.sepAxisX * (obsSat.penetration + 0.04);
          outZ -= obsSat.sepAxisZ * (obsSat.penetration + 0.04);
        }
      }

      for (let i = 0; i < this.allProps.length; i++) {
        const prop = this.allProps[i];
        if (prop.userHidden || prop.isDragging || prop.isCarriedInStack || prop.passLayer === 4) continue;
        if (prop.kind !== 'book' && prop.isSolidForSheetOcclusion === false) continue;

        const ext = prop.getHalfExtents();
        const pRot = prop.targetRotationY ?? prop.group.rotation.y;
        const sat = getOBBOverlapSAT(
          outX,
          outZ,
          sheetRot,
          sheetHx + 0.035,
          sheetHz + 0.035,
          prop.currentPos.x,
          prop.currentPos.y,
          pRot,
          ext.hx + 0.035,
          ext.hz + 0.035,
          0.002,
        );
        if (sat) {
          outX -= sat.sepAxisX * (sat.penetration + 0.015);
          outZ -= sat.sepAxisZ * (sat.penetration + 0.015);
        }
      }

      outX = THREE.MathUtils.clamp(outX, -WORLD_INTERACT_BOUND, WORLD_INTERACT_BOUND);
      outZ = THREE.MathUtils.clamp(outZ, -WORLD_INTERACT_BOUND, WORLD_INTERACT_BOUND);
      const floraSafe = this._projectOutsideFlora(outX, outZ, sheetHx + 0.14, sheetHz + 0.14, sheetRot);
      outX = floraSafe.x;
      outZ = floraSafe.z;
    }

    return { x: outX, z: outZ };
  }

  computeSheetLowPropSupportY(sheet, wx, wz) {
    const sheetHx = sheet.width * 0.5;
    const sheetHz = sheet.height * 0.5;
    const sheetRot = sheet.targetRotationY ?? sheet.mesh.rotation.y;
    let maxTop = 0;

    for (let i = 0; i < this.propItems.length; i++) {
      const prop = this.propItems[i];
      if (prop.userHidden || prop.isDragging || prop.passLayer === 4 || prop.isSolidForSheetOcclusion !== false) continue;
      const ext = prop.getHalfExtents();
      const sat = getOBBOverlapSAT(
        wx,
        wz,
        sheetRot,
        sheetHx,
        sheetHz,
        prop.currentPos.x,
        prop.currentPos.y,
        prop.group.rotation.y,
        ext.hx,
        ext.hz,
        0.005,
      );
      if (sat) {
        maxTop = Math.max(maxTop, prop.getVisualTopHeight() + 0.028);
      }
    }
    return maxTop;
  }

  computeMaxObstacleTopAt(movingSet, x, z, halfExtents) {
    let maxTop = 0;
    for (let tIdx = 0; tIdx < this.libraryTables.length; tIdx++) {
      const tbl = this.libraryTables[tIdx];
      if (!tbl || tbl.userHidden) continue;
      maxTop = Math.max(maxTop, tbl.getDragClearanceHeightAt?.(x, z) || 0);
    }
    const hx = (halfExtents?.hx || 0.45) + 0.08;
    const hz = (halfExtents?.hz || 0.45) + 0.08;
    for (let i = 0; i < this.allProps.length; i++) {
      const other = this.allProps[i];
      if (movingSet?.has(other) || other.userHidden || other.isDragging || other.isCarriedInStack) continue;
      const oExt = other.getHalfExtents();
      const sat = getOBBOverlapSAT(
        x,
        z,
        0,
        hx,
        hz,
        other.currentPos.x,
        other.currentPos.y,
        other.currentRotationY ?? other.targetRotationY ?? other.group.rotation.y,
        oExt.hx,
        oExt.hz,
        0.001,
      );
      if (sat) {
        maxTop = Math.max(maxTop, other.getVisualTopHeight());
      }
    }
    return maxTop;
  }

  _isSheetCoveredByProps(sheet, ocCenterpiece = null, includeNonSolid = false) {
    const cos = Math.cos(-sheet.mesh.rotation.y);
    const sin = Math.sin(-sheet.mesh.rotation.y);
    const hx = sheet.width * 0.45;
    const hz = sheet.height * 0.45;
    const samples = [
      [0, 0],
      [-hx, -hz],
      [hx, -hz],
      [hx, hz],
      [-hx, hz],
    ];

    for (let s = 0; s < samples.length; s++) {
      const wx = sheet.currentPos.x + samples[s][0] * cos - samples[s][1] * sin;
      const wz = sheet.currentPos.y + samples[s][0] * sin + samples[s][1] * cos;

      if (ocCenterpiece && ocCenterpiece.isOpaqueAtWorld(wx, wz)) {
        return true;
      }

      const staticObstacles = this._getStaticObstacleFootprints();
      for (let sIdx = 0; sIdx < staticObstacles.length; sIdx++) {
        if (isPointInsideObstacleFootprint(wx, wz, staticObstacles[sIdx], 0.04)) {
          return true;
        }
      }

      for (let i = 0; i < this.allProps.length; i++) {
        const prop = this.allProps[i];
        if (prop.userHidden || prop.isDragging || prop.isCarriedInStack || prop.passLayer === 4) continue;
        if (!includeNonSolid && prop.kind !== 'book' && prop.isSolidForSheetOcclusion === false) continue;
        if (prop.containsWorldPoint(wx, wz, 0.04)) {
          return true;
        }
      }
    }
    return false;
  }

  isSheetCoveredBySolidObstacle(sheet, ocCenterpiece = null) {
    return this._isSheetCoveredByProps(sheet, ocCenterpiece, false);
  }

  isSheetCoveredByAnyPropOrOc(sheet, ocCenterpiece = null) {
    return this._isSheetCoveredByProps(sheet, ocCenterpiece, true);
  }

  demoteLayer3SheetsUnderProp(prop, allSheets) {
    if (!prop || !allSheets) return;
    const pExt = prop.getHalfExtents();
    const pRot = prop.currentRotationY ?? prop.targetRotationY ?? prop.group.rotation.y;
    const queue = [];
    const seen = new Set();

    for (let i = 0; i < allSheets.length; i++) {
      const s = allSheets[i];
      if (s.passLayer !== 3) continue;
      const sat = getOBBOverlapSAT(
        prop.currentPos.x,
        prop.currentPos.y,
        pRot,
        pExt.hx + 0.03,
        pExt.hz + 0.03,
        s.currentPos.x,
        s.currentPos.y,
        s.mesh.rotation.y,
        s.width * 0.5,
        s.height * 0.5,
        0.005,
      );
      if (sat) {
        queue.push(s);
        seen.add(s);
      }
    }

    let head = 0;
    while (head < queue.length) {
      const curr = queue[head++];
      curr.landingPass = 1;
      curr.propSupportBoostY = 0;
      curr.setRenderPass(1);
      curr.syncTransforms(false);

      for (let i = 0; i < allSheets.length; i++) {
        const other = allSheets[i];
        if (seen.has(other) || other.passLayer !== 3 || other.stackIndex >= curr.stackIndex) continue;
        if (getSheetOverlapInfo(other, curr, 0.01)) {
          seen.add(other);
          queue.push(other);
        }
      }
    }
  }

  resetAllProps(hasBookContentFn = null) {
    this.clearAllBookshelfPreviews();
    for (const commitRec of this._pendingShelfCommits) {
      commitRec.book?._killShelfDockTweens?.();
      if (commitRec.entry) commitRec.entry.isCommitting = false;
    }
    this._pendingShelfCommits.clear();
    const deletedSet = new Set(Array.isArray(this._storeData?.deletedBookIds) ? this._storeData.deletedBookIds : []);
    const hasContentCheck = (id, fallbackFlag = false) =>
      Boolean(hasBookContentFn ? hasBookContentFn(id) : fallbackFlag);

    // 记录无初始槽位快照的重要动态槽藏书（例如缩层/换架后被保留下来的含内容藏书），防止重置时被隐藏清空
    const preservedDynamicBooks = [];
    const seenPreservedIds = new Set();

    const extracted = this.books.filter((b) => b.isExtractedFromShelf);
    for (let i = 0; i < extracted.length; i++) {
      const b = extracted[i];
      if (!deletedSet.has(b.id) && hasContentCheck(b.id, b.hasContent) && !seenPreservedIds.has(b.id)) {
        seenPreservedIds.add(b.id);
        preservedDynamicBooks.push({
          id: b.id,
          title: '',
          paletteKey: b.paletteKey,
          variantId: b.variantId,
          coverTint: b.coverTint,
          ribbonColor: b.ribbonColor,
          width: b.width,
          height: b.height,
          thickness: b.thickness,
          spreadSeed: b.spreadIndex ?? 0,
          hasContent: true,
          shelf: b.sourceShelfBook?.shelf || null,
          tier: b.sourceShelfBook?.tier ?? 0,
          compartment: b.sourceShelfBook?.compartment ?? 0,
          posture: b.lastShelfPosture || 'upright',
          flatMode: 'plank',
          preferredX: 0,
          worldPos: { x: b.currentPos.x, z: b.currentPos.y },
        });
      }
      this.removeBookDynamic(b.id, { keepFloorSpec: true });
    }

    // 遍历前先记录被塞入书架前的槽位世界位置，以及动态槽内无 initialSnapshot 的重要写作藏书
    const restoredSpawnMap = new Map();
    for (let i = 0; i < this.bookshelves.length; i++) {
      const shelf = this.bookshelves[i];
      const fwdX = Math.sin(shelf.rotationY || 0);
      const fwdZ = Math.cos(shelf.rotationY || 0);
      for (let j = 0; j < shelf.shelfBooks.length; j++) {
        const sb = shelf.shelfBooks[j];
        if (sb.isExtracted || sb.isDeleted) continue;
        if (sb.originFloorSpec) {
          const wp = sb.getWorldPosition(new THREE.Vector3());
          const ext = sb.originFloorSpec;
          const clearance =
            Math.max((ext.width || 0.96) * (ext.initiallyOpen ? 1.06 : 0.6), (ext.height || 1.28) * 0.6) + 0.16;
          const safe = this.clampPointOutsideBookshelf(wp.x, wp.z, clearance);
          restoredSpawnMap.set(sb.id, { x: safe.x, z: safe.z, y: wp.y });
        } else if (!sb.initialSnapshot && !deletedSet.has(sb.id) && hasContentCheck(sb.id, sb.hasContent)) {
          if (!seenPreservedIds.has(sb.id)) {
            seenPreservedIds.add(sb.id);
            const wp = sb.getWorldPosition(new THREE.Vector3());
            preservedDynamicBooks.push({
              id: sb.id,
              title: sb.title,
              paletteKey: sb.paletteKey,
              variantId: sb.variantId,
              coverTint: sb.coverTint,
              ribbonColor: sb.ribbonColor,
              width: sb.floorSpec?.width ?? sb.dimD,
              height: sb.floorSpec?.height ?? sb.dimH,
              thickness: sb.floorSpec?.thickness ?? sb.dimW,
              spreadSeed: sb.spreadSeed ?? 0,
              hasContent: true,
              shelf,
              tier: sb.tier,
              compartment: sb.compartment,
              posture: sb.posture || 'upright',
              flatMode: sb.flatMode || 'plank',
              preferredX: sb.preferredX || 0,
              worldPos: { x: wp.x + fwdX * 1.05, z: wp.z + fwdZ * 1.05 },
            });
          }
        }
      }
      shelf.resetAllSlotsToInitial(deletedSet);
    }

    // 复原曾被塞上书架的原地面常驻/自定义/撤离藏书
    for (const spec of this._initialFloorBookSpecs.values()) {
      if (deletedSet.has(spec.id)) continue;
      if (this.books.some((b) => b.id === spec.id)) continue;
      const saved = this._storeData?.booksContent?.[spec.id];
      const originSpot = restoredSpawnMap.get(spec.id);
      const book = this._createBookEntity({
        id: spec.id,
        paletteKey: saved?.paletteKey || spec.paletteKey,
        variantId: saved?.variantId || spec.variantId || 'classic_ribbed',
        coverTint: spec.coverTint || '#ffffff',
        width: spec.width,
        height: spec.height,
        thickness: spec.thickness,
        spreadSeed: spec.spreadSeed,
        ribbonColor: saved?.ribbonColor || spec.ribbonColor,
        initiallyOpen: spec.initiallyOpen,
        initialX: spec.initialX,
        initialZ: spec.initialZ,
        initialRotationY: spec.initialRotationY,
        initialOffsetY: spec.initialOffsetY,
      });
      if (originSpot) {
        book.currentPos.set(originSpot.x, originSpot.z);
        book.targetPos.set(originSpot.x, originSpot.z);
        book.liftHeight = THREE.MathUtils.clamp(originSpot.y * 0.45, 0.3, 1.4);
      }
      if (this._sheetsRef) {
        book.supportY = this._computeGroundSupportYAt(spec.initialX, spec.initialZ, this._sheetsRef);
      }
      if (this._lastSunPos) {
        const dirX = THREE.MathUtils.clamp(-this._lastSunPos[0] / Math.max(4, this._lastSunPos[1]), -0.85, 0.85);
        const dirZ = THREE.MathUtils.clamp(-this._lastSunPos[2] / Math.max(4, this._lastSunPos[1]), -0.85, 0.85);
        book.setSunShadowVector(dirX * 0.085, dirZ * 0.085, true);
      }
    }

    // 全局去重 + 恢复无初始槽位的重要动态藏书（优先放回原架，放不下则安全落至地面）
    const floorBookMap = new Map(this.books.map((b) => [b.id, b]));
    const liveIds = new Set(floorBookMap.keys());
    for (let i = 0; i < this.bookshelves.length; i++) {
      const shelf = this.bookshelves[i];
      for (let j = 0; j < shelf.shelfBooks.length; j++) {
        const sb = shelf.shelfBooks[j];
        if (sb.isExtracted || sb.isDeleted) continue;
        if (liveIds.has(sb.id)) {
          sb.markExtracted(floorBookMap.get(sb.id) || null, false);
        } else {
          liveIds.add(sb.id);
        }
      }
    }

    for (let i = 0; i < preservedDynamicBooks.length; i++) {
      const meta = preservedDynamicBooks[i];
      if (deletedSet.has(meta.id) || liveIds.has(meta.id)) continue;
      let restoredOnShelf = false;
      const targetShelf =
        meta.shelf && this.bookshelves.includes(meta.shelf) && meta.shelf.bookDensity !== 'empty'
          ? meta.shelf
          : null;
      if (targetShelf && targetShelf.compartmentsGrid?.length) {
        const tiers = targetShelf.compartmentsGrid.length;
        const prefTier = Math.min(Math.max(0, meta.tier ?? 0), tiers - 1);
        const prefSide = Math.min(
          Math.max(0, meta.compartment ?? 0),
          (targetShelf.compartmentsGrid[prefTier]?.length || 1) - 1,
        );
        const candidates = [[prefTier, prefSide]];
        for (let t = 0; t < tiers; t++) {
          for (let s = 0; s < targetShelf.compartmentsGrid[t].length; s++) {
            if (t === prefTier && s === prefSide) continue;
            candidates.push([t, s]);
          }
        }
        for (let c = 0; c < candidates.length; c++) {
          const [t, s] = candidates[c];
          const items = targetShelf._getCompartmentItems(t, s);
          const solved = targetShelf._solveCompartmentLayout(t, s, {
            insertIndex: items.length,
            posture: meta.posture || 'upright',
            flatMode: meta.flatMode || 'plank',
            dimW: meta.thickness || 0.22,
            dimH: meta.height || 1.1,
            dimD: meta.width || 0.86,
            preferredX: meta.preferredX || 0,
          });
          if (solved?.valid) {
            const committed = targetShelf.commitBookIntoCompartment(
              {
                shelf: targetShelf,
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
            if (committed) {
              restoredOnShelf = true;
              break;
            }
          }
        }
      }
      if (!restoredOnShelf) {
        this.spawnEvacuatedShelfBook(meta, meta.worldPos);
      }
      liveIds.add(meta.id);
    }

    // 统一重新绑定叠层基座引用并复位全部地面藏书
    for (const spec of this._initialFloorBookSpecs.values()) {
      if (!spec.homeStackedOnId) continue;
      const b = this.books.find((x) => x.id === spec.id);
      const base = this.books.find((x) => x.id === spec.homeStackedOnId);
      if (b) b.homeStackedOn = base || null;
    }

    this.books.forEach((b) => {
      b.stackedOn = b.homeStackedOn || null;
      b.stackTowerHeight = 0;
    });

    // 在保留各自当前起点用于平滑复位动画的同时，预先按当前障碍（含非默认/自定义植物花槽）解算零重叠归位落点
    const prevState = new Map();
    for (let i = 0; i < this.allProps.length; i++) {
      const item = this.allProps[i];
      prevState.set(item, {
        x: item.targetPos.x,
        z: item.targetPos.y,
        rot: item.targetRotationY,
        isDragging: item.isDragging,
        isCarriedInStack: item.isCarriedInStack,
        openProgress: item.kind === 'book' ? item.openProgress : undefined,
      });
      item.isDragging = false;
      item.isCarriedInStack = false;
      item.targetPos.set(item.homePos.x, item.homePos.y);
      item.targetRotationY = item.homeRotationY;
      if (item.kind === 'book') {
        item.openProgress = item.initiallyOpen ? 1.0 : 0.0;
      }
    }

    const resolvedDest = new Map();
    for (let i = 0; i < this.books.length; i++) {
      const b = this.books[i];
      if (b.userHidden || b.stackedOn) continue;
      const carried = this.getStackDescendants(b);
      const prevX = b.homePos.x;
      const prevZ = b.homePos.y;
      for (let j = 0; j < carried.length; j++) {
        carried[j]._carryRelOffset.set(carried[j].homePos.x - prevX, carried[j].homePos.y - prevZ);
      }
      const movingSet = new Set([b, ...carried]);
      const baseExt = b.getHalfExtents(b.initiallyOpen ? 1.0 : 0.0);
      let hx = baseExt.hx;
      let hz = baseExt.hz;
      for (let j = 0; j < carried.length; j++) {
        const cExt = carried[j].getHalfExtents(carried[j].initiallyOpen ? 1.0 : 0.0);
        hx = Math.max(hx, cExt.hx + Math.abs(carried[j]._carryRelOffset.x) * 0.5);
        hz = Math.max(hz, cExt.hz + Math.abs(carried[j]._carryRelOffset.y) * 0.5);
      }
      const safe = this.resolvePropLandingPosition(b, prevX, prevZ, { hx, hz }, null, movingSet);
      b.targetPos.set(safe.x, safe.z);
      resolvedDest.set(b, { x: safe.x, z: safe.z });
      const dx = safe.x - prevX;
      const dz = safe.z - prevZ;
      for (let j = 0; j < carried.length; j++) {
        const c = carried[j];
        const cx = THREE.MathUtils.clamp(c.homePos.x + dx, -WORLD_INTERACT_BOUND, WORLD_INTERACT_BOUND);
        const cz = THREE.MathUtils.clamp(c.homePos.y + dz, -WORLD_INTERACT_BOUND, WORLD_INTERACT_BOUND);
        c.targetPos.set(cx, cz);
        resolvedDest.set(c, { x: cx, z: cz });
      }
    }
    for (let i = 0; i < this.propItems.length; i++) {
      const p = this.propItems[i];
      if (p.userHidden) continue;
      const safe = this.resolvePropLandingPosition(p, p.homePos.x, p.homePos.y, p.getHalfExtents());
      p.targetPos.set(safe.x, safe.z);
      resolvedDest.set(p, { x: safe.x, z: safe.z });
    }

    for (const [item, snap] of prevState.entries()) {
      item.targetPos.set(snap.x, snap.z);
      item.targetRotationY = snap.rot;
      item.isDragging = snap.isDragging;
      item.isCarriedInStack = snap.isCarriedInStack;
      if (item.kind === 'book' && snap.openProgress !== undefined) {
        item.openProgress = snap.openProgress;
      }
    }

    this.books.forEach((b, idx) => {
      const dest = resolvedDest.get(b) || null;
      if (!b.stackedOn) {
        const destX = dest ? dest.x : b.homePos.x;
        const destZ = dest ? dest.z : b.homePos.y;
        const sup = this._computeSurfaceSupportAt(destX, destZ, b.getHalfExtents(), b.homeRotationY, this._sheetsRef);
        const prevWorldY = (b.supportY || 0) + (b.offsetY || 0) + (b.liftHeight || 0);
        b.supportY = sup.supportY;
        b.restingOnTableId = sup.tableId;
        if (prevWorldY > b.supportY + 0.04) {
          b.liftHeight = Math.max(b.liftHeight || 0, prevWorldY - b.supportY);
        }
      }
      b.resetToHome(idx * 0.025, dest);
    });
    const recomputed = new Set();
    this.books.forEach((b) => {
      const root = this.getStackRoot(b);
      if (!recomputed.has(root)) {
        recomputed.add(root);
        this.recomputeStackOffsetsForChain(root, false);
      }
    });
    this.propItems.forEach((p, idx) => {
      const dest = resolvedDest.get(p) || null;
      const destX = dest ? dest.x : p.homePos.x;
      const destZ = dest ? dest.z : p.homePos.y;
      const sup = this._computeSurfaceSupportAt(destX, destZ, p.getHalfExtents(), p.homeRotationY, this._sheetsRef);
      const prevWorldY = (p.supportY || 0) + (p.offsetY || 0) + (p.liftHeight || 0);
      p.supportY = sup.supportY;
      p.restingOnTableId = sup.tableId;
      if (prevWorldY > p.supportY + 0.04) {
        p.liftHeight = Math.max(p.liftHeight || 0, prevWorldY - p.supportY);
      }
      p.resetToHome(0.06 + idx * 0.02, dest);
    });
  }

  flushPendingShelfCommits() {
    this.clearAllBookshelfPreviews();
    for (const commitRec of Array.from(this._pendingShelfCommits)) {
      this._pendingShelfCommits.delete(commitRec);
      const { book, entry } = commitRec;
      if (book) book._killShelfDockTweens?.();
      if (entry) {
        entry.isCommitting = false;
        entry.hoverPull = 0;
        entry.targetHoverPull = 0;
        entry.group.position.set(entry.restPos.x, entry.restPos.y, entry.restPos.z);
        entry.group.rotation.z = entry.restRotZ;
        entry.syncVisibility();
        entry.shelf?._syncAllShelfBookWorldPositions?.();
      }
      if (book) this.removeBookDynamic(book.id, { keepFloorSpec: true });
    }
  }

  setFloorBooksVisible(visible) {
    if (!visible) this.flushPendingShelfCommits();
    for (let i = 0; i < this.books.length; i++) {
      this.books[i].setUserVisible(visible);
    }
  }

  setDeskPropsVisible(visible) {
    for (let i = 0; i < this.propItems.length; i++) {
      this.propItems[i].setUserVisible(visible);
    }
  }

  setAtmosphereVfxVisible(visible) {
    const show = Boolean(visible);
    if (this.centerAuraMesh) this.centerAuraMesh.visible = show;
    if (this.sunbeamMesh) this.sunbeamMesh.visible = show;
    if (this.dustPoints) this.dustPoints.visible = show;
  }

  setTyndallActive(active) {
    this._tyndallActive = Boolean(active);
    this._syncSunbeamOpacity();
  }

  /**
   * 设置光束与微尘粒子倍率并立即同步到当前材质状态。
   */
  setAtmosphereTuning(tuning = {}) {
    const { sunbeamScale, dustScale } = tuning && typeof tuning === 'object' ? tuning : {};
    if (sunbeamScale !== undefined) {
      this._atmoTuning.sunbeamScale = normalizeAtmosphereScale(sunbeamScale);
    }
    if (dustScale !== undefined) {
      this._atmoTuning.dustScale = normalizeAtmosphereScale(dustScale);
    }
    this._syncAtmosphereTuning();
  }

  /**
   * 获取当前保留三位小数的氛围光束与微尘倍率配置。
   */
  getAtmosphereTuning() {
    return {
      sunbeamScale: Number(this._atmoTuning.sunbeamScale.toFixed(3)),
      dustScale: Number(this._atmoTuning.dustScale.toFixed(3)),
    };
  }

  reconcileObstaclesAfterShow({ immediate = false } = {}) {
    for (let i = 0; i < this.books.length; i++) {
      const b = this.books[i];
      if (b.userHidden || b.isDragging || b.isCarriedInStack || b.isCommittingToShelf || b.stackedOn) continue;
      const carried = this.getStackDescendants(b);
      const prevX = b.targetPos.x;
      const prevZ = b.targetPos.y;
      for (let j = 0; j < carried.length; j++) {
        carried[j]._carryRelOffset.set(carried[j].targetPos.x - prevX, carried[j].targetPos.y - prevZ);
      }
      const movingSet = new Set([b, ...carried]);
      const combinedExt = this._buildCarriedCombinedExtents(b, carried);
      const safe = this.resolvePropLandingPosition(b, prevX, prevZ, combinedExt, null, movingSet);
      const sup = this._computeSurfaceSupportAt(safe.x, safe.z, b.getHalfExtents(), b.targetRotationY, this._sheetsRef);
      const movedHoriz = Math.hypot(safe.x - prevX, safe.z - prevZ) > 0.015;
      const changedSupport =
        b.restingOnTableId !== sup.tableId || Math.abs((b.supportY || 0) - sup.supportY) > 0.02;

      if (movedHoriz || changedSupport) {
        const dx = safe.x - prevX;
        const dz = safe.z - prevZ;
        const prevWorldY = (b.supportY || 0) + (b.offsetY || 0) + (b.liftHeight || 0);
        b.supportY = sup.supportY;
        b.restingOnTableId = sup.tableId;
        if (!immediate && prevWorldY > b.supportY + 0.03) {
          b.setRenderPass(4);
          b.liftHeight = Math.max(b.liftHeight || 0, prevWorldY - b.supportY);
          b.targetLiftHeight = 0;
        }
        if (movedHoriz) {
          if (immediate) {
            b.currentPos.set(safe.x, safe.z);
            b.targetPos.set(safe.x, safe.z);
          } else {
            b.moveTo(safe.x, safe.z);
          }
          for (let j = 0; j < carried.length; j++) {
            const c = carried[j];
            const cx = THREE.MathUtils.clamp(c.targetPos.x + dx, -WORLD_INTERACT_BOUND, WORLD_INTERACT_BOUND);
            const cz = THREE.MathUtils.clamp(c.targetPos.y + dz, -WORLD_INTERACT_BOUND, WORLD_INTERACT_BOUND);
            if (immediate) {
              c.currentPos.set(cx, cz);
              c.targetPos.set(cx, cz);
            } else {
              c.moveTo(cx, cz);
            }
          }
        }
        if (!immediate && changedSupport && prevWorldY > b.supportY + 0.03) {
          for (let j = 0; j < carried.length; j++) {
            const c = carried[j];
            c.setRenderPass(4);
            c.liftHeight = b.liftHeight;
            c.targetLiftHeight = 0;
          }
        }
        this.recomputeStackOffsetsForChain(b, immediate);
        if (immediate) {
          b.syncTransforms();
          for (let j = 0; j < carried.length; j++) {
            carried[j].syncTransforms();
          }
        }
      }
    }
    for (let i = 0; i < this.propItems.length; i++) {
      const p = this.propItems[i];
      if (p.userHidden || p.isDragging || p.isCarriedInStack) continue;
      const safe = this.resolvePropLandingPosition(p, p.targetPos.x, p.targetPos.y, p.getHalfExtents());
      const sup = this._computeSurfaceSupportAt(
        safe.x,
        safe.z,
        p.getHalfExtents(),
        p.targetRotationY ?? p.group?.rotation?.y ?? 0,
        this._sheetsRef,
      );
      const movedHoriz = Math.hypot(safe.x - p.targetPos.x, safe.z - p.targetPos.y) > 0.015;
      const changedSupport =
        p.restingOnTableId !== sup.tableId || Math.abs((p.supportY || 0) - sup.supportY) > 0.02;

      if (movedHoriz || changedSupport) {
        const prevWorldY = (p.supportY || 0) + (p.offsetY || 0) + (p.liftHeight || 0);
        p.supportY = sup.supportY;
        p.restingOnTableId = sup.tableId;
        if (!immediate && prevWorldY > p.supportY + 0.03) {
          p.setRenderPass(4);
          p.liftHeight = Math.max(p.liftHeight || 0, prevWorldY - p.supportY);
          p.targetLiftHeight = 0;
        }
        if (immediate) {
          p.currentPos.set(safe.x, safe.z);
          p.targetPos.set(safe.x, safe.z);
          p.syncTransforms();
        } else if (movedHoriz) {
          p.moveTo(safe.x, safe.z);
        }
      }
    }
  }

  update(elapsed, delta) {
    for (let i = 0; i < this.books.length; i++) {
      this.books[i].update(delta, elapsed);
    }
    for (let i = 0; i < this.propItems.length; i++) {
      this.propItems[i].update(delta);
    }

    const safeElapsed = Number.isFinite(elapsed) ? elapsed : 0;
    const dt = Number.isFinite(delta)
      ? Math.max(0, Math.min(delta, 0.05))
      : this._lastAtmosphereElapsed !== null
        ? Math.max(0, Math.min(safeElapsed - this._lastAtmosphereElapsed, 0.05))
        : 0;
    this._lastAtmosphereElapsed = safeElapsed;
    this._dustDriftTime += dt * this._dustParams.driftSpeed;
    this._dustTwinkleTime += dt * this._dustParams.twinkleSpeed;

    this._syncSunbeamOpacity(0.94 + 0.06 * Math.sin(safeElapsed * 0.55));
    this._syncAuraOpacity(0.9 + 0.1 * Math.sin(safeElapsed * 0.72 + 0.8));
    this._syncAtmosphereTransforms();
    this._syncDustTuning();

    if (!this.dustPoints || !this.dustBasePositions || !this.dustPhases) return;
    if (this.dustMat?.uniforms) {
      this.dustMat.uniforms.uTwinkleTime.value = this._dustTwinkleTime;
      if (typeof window !== 'undefined') {
        this.dustMat.uniforms.uPixelRatio.value = Math.min(window.devicePixelRatio || 1, 2);
        this.dustMat.uniforms.uViewportScale.value = Math.max(360, window.innerHeight || 900) / 900;
      }
    }

    const pos = this.dustPoints.geometry.attributes.position;
    const count = this.dustPhases.length;

    for (let i = 0; i < count; i++) {
      const ph = this.dustPhases[i];
      const bx = this.dustBasePositions[i * 3];
      const by = this.dustBasePositions[i * 3 + 1];
      const bz = this.dustBasePositions[i * 3 + 2];

      pos.setXYZ(
        i,
        bx + Math.sin(this._dustDriftTime * 0.36 + ph) * 0.22,
        by + Math.cos(this._dustDriftTime * 0.48 + ph * 1.3) * 0.11,
        bz + Math.cos(this._dustDriftTime * 0.29 + ph * 0.7) * 0.18,
      );
    }
    pos.needsUpdate = true;
  }

  dispose() {
    gsap.killTweensOf(
      [
        this._sunbeamPose,
        this._auraParams,
        this._dustParams,
        this.sunbeamMat,
        this.sunbeamMat?.color,
        this.centerAuraMat?.uniforms?.uColor?.value,
        this.dustMat?.uniforms?.uPrimaryColor?.value,
        this.dustMat?.uniforms?.uSecondaryColor?.value,
      ].filter(Boolean),
    );
    this.books.forEach((b) => b.dispose());
    this.propItems.forEach((p) => p.dispose());
    if (this.centerAuraMesh) {
      this.centerAuraMesh.geometry.dispose();
      this.centerAuraMat.dispose();
    }
    if (this.sunbeamMesh) {
      this.sunbeamMesh.geometry.dispose();
      this.sunbeamMat.dispose();
    }
    if (this.dustPoints) {
      this.dustPoints.geometry.dispose();
      this.dustMat.dispose();
    }
  }
}
