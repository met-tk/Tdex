import * as THREE from 'three';
import gsap from 'gsap';
import { MAX_BOOK_STACK_COUNT } from '../config/theme.js';
import { setObjectLayerPass } from '../scene/SceneManager.js';
import { createBookVariantParts, getBookVariantProfile } from './bookAnatomy.js';

function createBookLeafGeometry(leafWidth, leafHeight, segX = 18, segZ = 6, archSign = 1) {
  const geo = new THREE.PlaneGeometry(leafWidth, leafHeight, segX, segZ);
  geo.rotateX(-Math.PI / 2);
  geo.translate(leafWidth * 0.5, 0, 0);

  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const px = pos.getX(i);
    const t = Math.max(0, Math.min(1, px / leafWidth));
    const arch = (Math.sin(t * Math.PI) * 0.052 + (1 - Math.exp(-t * 4.2)) * 0.02) * archSign;
    pos.setY(i, pos.getY(i) + arch);
  }
  geo.computeVertexNormals();
  return geo;
}

function createFlipLeafMaterial(frontMap, backMap, paperBumpMap) {
  const uniforms = {
    uFlipProgress: { value: 0 },
    uPageWidth: { value: 0.9 },
    uBackMap: { value: backMap },
  };

  const material = new THREE.MeshStandardMaterial({
    map: frontMap,
    bumpMap: paperBumpMap,
    bumpScale: 0.02,
    roughness: 0.9,
    metalness: 0.02,
    side: THREE.DoubleSide,
  });

  material.customProgramCacheKey = () => 'index-book-flip-v4';
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uFlipProgress = uniforms.uFlipProgress;
    shader.uniforms.uPageWidth = uniforms.uPageWidth;
    shader.uniforms.uBackMap = uniforms.uBackMap;

    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
        uniform float uFlipProgress;
        uniform float uPageWidth;
        varying vec2 vLeafUv;
        varying float vCosAngle;
        varying float vCurlShade;

        float evalFlipAngle(float posX, out float spOut, out float rOut) {
          float r = clamp(posX / max(uPageWidth, 0.001), 0.0, 1.0);
          float sp = clamp(uFlipProgress, 0.0, 1.0);
          spOut = sp;
          rOut = r;
          // 外书口 (r=1) 先于书脊 (r=0) 轻柔掀起，形成圆锥弧感，两端末态严格归零收敛
          float lead = sin(sp * 3.14159265) * pow(1.0 - r, 1.15) * 0.34;
          return clamp(sp * 3.14159265 - lead, 0.0, 3.14159265);
        }
        `,
      )
      .replace(
        '#include <beginnormal_vertex>',
        `#include <beginnormal_vertex>
        float nSp;
        float nR;
        float normAngle = evalFlipAngle(position.x, nSp, nR) - nSp * 0.025;
        float rotNx = objectNormal.x * cos(normAngle) - objectNormal.y * sin(normAngle);
        float rotNy = objectNormal.x * sin(normAngle) + objectNormal.y * cos(normAngle);
        objectNormal.x = rotNx;
        objectNormal.y = rotNy;
        `,
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        vLeafUv = uv;
        float sp;
        float r;
        float angle = evalFlipAngle(transformed.x, sp, r);
        float spineX = 0.014 + transformed.x;
        float baseArch = transformed.y;
        // 精准对齐左侧已摊开页 (-spineX, baseArch + spineX * 0.025)，消除落定帧水平/高度跳变
        float leftTiltComp = sp * (spineX * 0.025);
        float loft = sin(sp * 3.14159265) * (0.012 + 0.135 * sin(r * 3.14159265 * 0.88));
        transformed.x = spineX * cos(angle);
        transformed.y = spineX * sin(angle) + baseArch + leftTiltComp + loft;
        vCosAngle = cos(angle);
        vCurlShade = sin(sp * 3.14159265) * (0.3 + 0.7 * (1.0 - r));
        `,
      );

    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        uniform sampler2D uBackMap;
        varying vec2 vLeafUv;
        varying float vCosAngle;
        varying float vCurlShade;
        `,
      )
      .replace(
        '#include <map_fragment>',
        `#include <map_fragment>
        if (vCosAngle < 0.0) {
          vec4 backSample = texture2D(uBackMap, vec2(1.0 - vLeafUv.x, vLeafUv.y));
          diffuseColor.rgb = backSample.rgb;
        }
        diffuseColor.rgb *= (1.0 - vCurlShade * 0.16);
        `,
      );
  };

  return { material, uniforms };
}

/**
 * 3D 可 180° 立体开合、可弧形翻页、可最多 3 层堆叠的哑光手绘精装古籍
 */
export class InteractiveBook {
  constructor({
    id,
    paletteKey,
    variantId = 'classic_ribbed',
    width,
    height,
    thickness = 0.26,
    coverAsset,
    leatherBumpMap,
    paperBumpMap,
    edgeMap,
    roundShadowMap,
    spreads,
    spreadSeed = 0,
    ribbonColor = '#7d282b',
    coverTint = '#ffffff',
    initiallyOpen = false,
    initialX,
    initialZ,
    initialRotationY = 0,
    initialOffsetY = 0,
    hasContent = false,
    vfxRippleMap = null,
    vfxStarlightMap = null,
  }) {
    this.id = id;
    this.paletteKey = paletteKey;
    this.variantId = variantId || 'classic_ribbed';
    this.variantProfile = getBookVariantProfile(this.variantId);
    this.ribbonColor = ribbonColor;
    this.coverTint = coverTint || '#ffffff';
    this.hasContent = Boolean(hasContent);
    this._vfxRippleMap = vfxRippleMap;
    this._vfxStarlightMap = vfxStarlightMap;
    this._vfxPhase =
      (String(id || '')
        .split('')
        .reduce((acc, ch) => acc + ch.charCodeAt(0), 0) %
        31) *
      0.21;
    this.rippleMesh = null;
    this.rippleMat = null;
    this.starlightMesh = null;
    this.starlightMat = null;
    this.userHidden = false;
    this.kind = 'book';
    this.isPropEntity = true;
    this.width = width;
    this.height = height;
    this.thickness = thickness;
    this.boardThick = thickness * 0.13 * this.variantProfile.boardThickScale;
    this.closedPageHeight = Math.max(0.036, thickness - this.boardThick * 2);
    this.pageHalfH = Math.max(0.036, this.closedPageHeight * 0.48);

    const safeSpreads = Array.isArray(spreads) ? spreads.filter((s) => s && (s.leftPage || s.rightPage)) : [];
    const fallbackSpread = safeSpreads[0] || { leftPage: null, rightPage: null };
    this.spreads = safeSpreads.length > 0 ? safeSpreads : [fallbackSpread];
    this.spreadSeed = Number.isFinite(Number(spreadSeed)) ? Math.max(0, Math.floor(Number(spreadSeed))) : 0;
    this.initiallyOpen = initiallyOpen;
    this.isOpen = initiallyOpen;
    this.openProgress = initiallyOpen ? 1.0 : 0.0;
    this.spreadIndex = 0;
    this.isAnimating = false;
    this.stackedOn = null;

    this.homePos = new THREE.Vector2(initialX, initialZ);
    this.homeRotationY = initialRotationY;
    this.homeOffsetY = initialOffsetY;

    this.currentPos = new THREE.Vector2(initialX, initialZ);
    this.targetPos = new THREE.Vector2(initialX, initialZ);
    this.currentRotationY = initialRotationY;
    this.targetRotationY = initialRotationY;
    this.supportY = 0.016;
    this.offsetY = initialOffsetY;
    this.targetOffsetY = initialOffsetY;
    this.liftHeight = 0;
    this.targetLiftHeight = 0;
    this.dragLiftMax = 0.76;
    this.stackTowerHeight = 0;
    this.posLerpSpeed = 16;
    this.isDragging = false;
    this.isCarriedInStack = false;
    this._carryRelOffset = new THREE.Vector2(0, 0);
    this.sunShadowOffset = new THREE.Vector2(0.052, 0.036);
    this.isHovered = false;
    this.hoverGlow = 0;
    this.pulseGlowAmount = 0;
    this._hoverEmissiveColor = new THREE.Color('#3b270c');
    this._pulseEmissiveColor = new THREE.Color('#ebb04e');
    this._spreadPulseEmissiveColor = new THREE.Color('#e6aa46');
    this.passLayer = 2;
    this.onSettledToLayer2 = null;
    this.lastShelfPosture = null;

    this.dockBlend = 0;
    this.targetDockBlend = 0;
    this.isCommittingToShelf = false;
    this.dockWorldCenter = new THREE.Vector3();
    this.dockTargetWorldCenter = new THREE.Vector3();
    this.dockQuat = new THREE.Quaternion();
    this.dockTargetQuat = new THREE.Quaternion();
    this.dockScale = new THREE.Vector3(1, 1, 1);
    this.dockTargetScale = new THREE.Vector3(1, 1, 1);

    this._floorYawAxis = new THREE.Vector3(0, 1, 0);
    this._floorQuat = new THREE.Quaternion();
    this._floorPos = new THREE.Vector3();
    this._blendQuat = new THREE.Quaternion();
    this._dockLocalCenter = new THREE.Vector3();
    this._dockOriginPos = new THREE.Vector3();

    this.group = new THREE.Group();
    this.group.name = `interactive-book-${id}`;

    this.shadowMaterial = new THREE.MeshBasicMaterial({
      map: roundShadowMap,
      transparent: true,
      opacity: 0.56,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    });
    this.shadowMesh = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), this.shadowMaterial);
    this.shadowMesh.rotation.x = -Math.PI / 2;
    this.shadowMesh.position.set(0.04, 0.002, 0.04);
    this.group.add(this.shadowMesh);

    this.spineCenterGroup = new THREE.Group();
    this.group.add(this.spineCenterGroup);

    const resolvedCover = coverAsset?.variants?.[this.variantId] || coverAsset || {};
    this.coverMat = new THREE.MeshStandardMaterial({
      map: resolvedCover.map || null,
      roughnessMap: resolvedCover.roughnessMap || coverAsset?.roughnessMap || null,
      bumpMap: leatherBumpMap,
      bumpScale: 0.032,
      color: new THREE.Color(this.coverTint),
      roughness: 0.88,
      metalness: 0.04,
      emissive: new THREE.Color('#3b270c'),
      emissiveIntensity: 0,
    });
    this.edgeMat = new THREE.MeshStandardMaterial({
      map: edgeMap,
      roughness: 0.9,
      metalness: 0.01,
    });

    const variantParts = createBookVariantParts({
      width,
      height,
      thickness,
      boardThick: this.boardThick,
      variantId: this.variantId,
    });

    // 1. 变体硬壳底封皮（含角饰 / 压线浮雕）
    this.backBoard = new THREE.Mesh(variantParts.backBoardGeo, this.coverMat);
    this.backBoard.castShadow = true;
    this.backBoard.receiveShadow = true;
    this.spineCenterGroup.add(this.backBoard);

    // 2. 右半可变高度书芯砖（左缘直抵书脊轴线 x=0，与弧形书脊内芯无缝连接）
    const rBlockGeo = new THREE.BoxGeometry(variantParts.mainPageWidth, 1, variantParts.pageHeight);
    rBlockGeo.translate(variantParts.mainPageWidth * 0.5, 0.5, 0);
    this.rightPageBlock = new THREE.Mesh(rBlockGeo, this.edgeMat);
    this.rightPageBlock.position.set(0, this.boardThick, 0);
    this.rightPageBlock.castShadow = true;
    this.rightPageBlock.receiveShadow = true;
    this.spineCenterGroup.add(this.rightPageBlock);

    // 3. 右侧拱形摊开页
    const leafW = width * 0.94;
    const leafH = height * 0.92;
    this.rightSpreadMat = new THREE.MeshStandardMaterial({
      map: this.spreads[0].rightPage,
      bumpMap: paperBumpMap,
      bumpScale: 0.02,
      roughness: 0.9,
      metalness: 0.01,
      side: THREE.DoubleSide,
    });
    this.rightSpreadMesh = new THREE.Mesh(createBookLeafGeometry(leafW, leafH, 16, 6, 1), this.rightSpreadMat);
    this.rightSpreadMesh.position.set(0.014, this.boardThick + this.pageHalfH + 0.002, 0);
    this.rightSpreadMesh.receiveShadow = true;
    this.spineCenterGroup.add(this.rightSpreadMesh);

    // 4. 哑光织物书签丝带
    const ribbonGeo = new THREE.PlaneGeometry(0.044, 0.4, 2, 8);
    ribbonGeo.rotateX(-Math.PI / 2);
    const rPos = ribbonGeo.attributes.position;
    for (let i = 0; i < rPos.count; i++) {
      const pz = rPos.getZ(i);
      rPos.setX(i, rPos.getX(i) + Math.sin(pz * 6.5) * 0.02);
      rPos.setY(i, Math.max(0, 0.03 - (pz + 0.2) * 0.045));
    }
    const ribbonMat = new THREE.MeshStandardMaterial({ color: ribbonColor, roughness: 0.78, side: THREE.DoubleSide });
    this.ribbonMesh = new THREE.Mesh(ribbonGeo, ribbonMat);
    this.ribbonMesh.position.set(width * 0.62, 0.012, height * 0.5 + 0.13);
    this.ribbonMesh.rotation.y = 0.18;
    this.ribbonMesh.castShadow = true;
    this.spineCenterGroup.add(this.ribbonMesh);

    // 5. 厚实变体皮脊壳（已合一竹节脊楞 / 羊皮标签）+ 半圆内芯纸页 + 天头地脚堵头布
    this.spinePivot = new THREE.Group();
    this.spinePivot.position.set(0, thickness * 0.5, 0);
    this.spineMesh = new THREE.Mesh(variantParts.spineShellGeo, this.coverMat);
    this.spineMesh.castShadow = true;
    this.spineMesh.receiveShadow = true;
    this.spinePivot.add(this.spineMesh);

    this.spinePageCoreMesh = new THREE.Mesh(variantParts.spinePageCoreGeo, this.edgeMat);
    this.spinePageCoreMesh.receiveShadow = true;
    this.spinePivot.add(this.spinePageCoreMesh);

    this.headbandMat = new THREE.MeshStandardMaterial({
      color: '#7d372d',
      roughness: 0.86,
      metalness: 0.02,
    });
    this.headbandMesh = new THREE.Mesh(variantParts.headbandGeo, this.headbandMat);
    this.spinePivot.add(this.headbandMesh);
    this.spineCenterGroup.add(this.spinePivot);

    // 6. 上封皮铰链枢轴组
    this.frontCoverPivot = new THREE.Group();
    this.frontCoverPivot.position.set(0, thickness * 0.5, 0);
    const coverDy = (thickness - this.boardThick) * 0.5;

    const frontBoardGeo = variantParts.frontBoardGeo;
    frontBoardGeo.translate(0, -this.boardThick * 0.5, 0);
    this.frontBoard = new THREE.Mesh(frontBoardGeo, this.coverMat);
    this.frontBoard.position.set(0, coverDy, 0);
    this.frontBoard.castShadow = true;
    this.frontBoard.receiveShadow = true;
    this.frontCoverPivot.add(this.frontBoard);

    const lBlockGeo = new THREE.BoxGeometry(variantParts.mainPageWidth, this.pageHalfH, variantParts.pageHeight);
    lBlockGeo.translate(variantParts.mainPageWidth * 0.5, 0, 0);
    this.leftPageBlock = new THREE.Mesh(lBlockGeo, this.edgeMat);
    this.leftPageBlock.position.set(0, coverDy - this.boardThick * 0.5 - this.pageHalfH * 0.5, 0);
    this.leftPageBlock.castShadow = true;
    this.leftPageBlock.receiveShadow = true;
    this.frontCoverPivot.add(this.leftPageBlock);

    const leftLeafGeo = new THREE.PlaneGeometry(leafW, leafH, 16, 6);
    leftLeafGeo.rotateX(-Math.PI / 2);
    leftLeafGeo.rotateZ(Math.PI);
    leftLeafGeo.translate(leafW * 0.5, 0, 0);
    const lPos = leftLeafGeo.attributes.position;
    for (let i = 0; i < lPos.count; i++) {
      const px = lPos.getX(i);
      const t = Math.max(0, Math.min(1, px / leafW));
      const arch = -(Math.sin(t * Math.PI) * 0.052 + (1 - Math.exp(-t * 4.2)) * 0.02);
      lPos.setY(i, lPos.getY(i) + arch);
    }
    leftLeafGeo.computeVertexNormals();

    this.leftSpreadMat = new THREE.MeshStandardMaterial({
      map: this.spreads[0].leftPage,
      bumpMap: paperBumpMap,
      bumpScale: 0.02,
      roughness: 0.9,
      metalness: 0.01,
      side: THREE.DoubleSide,
    });
    this.leftSpreadMesh = new THREE.Mesh(leftLeafGeo, this.leftSpreadMat);
    this.leftSpreadMesh.position.set(0.014, coverDy - this.boardThick * 0.5 - this.pageHalfH - 0.002, 0);
    this.leftSpreadMesh.receiveShadow = true;
    this.frontCoverPivot.add(this.leftSpreadMesh);

    this.spineCenterGroup.add(this.frontCoverPivot);

    // 7. 着色器弧形翻页单页
    const { material: flipMat, uniforms: flipUniforms } = createFlipLeafMaterial(
      this.spreads[0].rightPage,
      this.spreads[0].leftPage,
      paperBumpMap,
    );
    this.flipLeafMat = flipMat;
    this.flipUniforms = flipUniforms;
    this.flipUniforms.uPageWidth.value = leafW;

    this.flipLeafMesh = new THREE.Mesh(createBookLeafGeometry(leafW, leafH, 28, 6, 1), this.flipLeafMat);
    // 锚点钉在真正的书脊中心 x=0，避免翻过 180° 后出现 2*0.014 水平错位跳变
    this.flipLeafMesh.position.set(0, this.boardThick + this.pageHalfH + 0.0022, 0);
    this.flipLeafMesh.visible = false;
    this.flipLeafMesh.castShadow = false;
    this.flipLeafMesh.receiveShadow = true;
    this.spineCenterGroup.add(this.flipLeafMesh);

    this.group.traverse((obj) => {
      if (obj.isMesh && obj !== this.shadowMesh) {
        obj.userData.interactiveProp = this;
      }
    });

    if (this.hasContent) {
      this._ensureContentVfxMeshes();
    }

    setObjectLayerPass(this.group, 2);
    this._applyOpenPose();
    this.syncTransforms();
  }

  _ensureContentVfxMeshes() {
    if (!this.rippleMesh && this._vfxRippleMap) {
      const rGeo = new THREE.PlaneGeometry(1, 1);
      rGeo.rotateX(-Math.PI / 2);
      this.rippleMat = new THREE.MeshBasicMaterial({
        map: this._vfxRippleMap,
        color: '#d4a456',
        transparent: true,
        opacity: 0.14,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        depthTest: true,
      });
      this.rippleMesh = new THREE.Mesh(rGeo, this.rippleMat);
      this.rippleMesh.raycast = () => {};
      this.rippleMesh.renderOrder = 14;
      setObjectLayerPass(this.rippleMesh, this.passLayer);
      this.group.add(this.rippleMesh);
    }
    if (!this.starlightMesh && this._vfxStarlightMap) {
      const sGeo = new THREE.PlaneGeometry(1, 1);
      sGeo.rotateX(-Math.PI / 2);
      this.starlightMat = new THREE.MeshBasicMaterial({
        map: this._vfxStarlightMap,
        color: '#f4d38e',
        transparent: true,
        opacity: 0.11,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        depthTest: true,
      });
      this.starlightMesh = new THREE.Mesh(sGeo, this.starlightMat);
      this.starlightMesh.raycast = () => {};
      this.starlightMesh.renderOrder = 22;
      setObjectLayerPass(this.starlightMesh, this.passLayer);
      this.group.add(this.starlightMesh);
    }
  }

  setHasContent(hasContent) {
    this.hasContent = Boolean(hasContent);
    if (this.hasContent) {
      this._ensureContentVfxMeshes();
    }
    if (this.rippleMesh) {
      this.rippleMesh.visible = this.hasContent && !this.userHidden && this.dockBlend < 0.35;
    }
    if (this.starlightMesh) {
      this.starlightMesh.visible = this.hasContent && !this.userHidden && this.dockBlend < 0.35;
    }
    this._applyGlowMaterials(0);
  }

  setCoverAsset(coverAsset) {
    if (!coverAsset) return;
    const resolved = coverAsset.variants?.[this.variantId] || coverAsset;
    this.coverMat.map = resolved.map;
    this.coverMat.roughnessMap = resolved.roughnessMap || coverAsset.roughnessMap;
    this.coverMat.needsUpdate = true;
  }

  setUserVisible(visible) {
    this.userHidden = !visible;
    this.group.visible = Boolean(visible);
    if (this.userHidden) {
      this.isHovered = false;
      this.isDragging = false;
      this.isCarriedInStack = false;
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

  getStackDepth() {
    let depth = 0;
    let curr = this.stackedOn;
    let guard = 0;
    while (curr && guard < MAX_BOOK_STACK_COUNT + 4) {
      depth++;
      curr = curr.stackedOn;
      guard++;
    }
    return depth;
  }

  _trySettleToLayer2() {
    if (
      this.isDragging ||
      this.isCarriedInStack ||
      this.isAnimating ||
      this.isCommittingToShelf ||
      this.dockBlend > 0.01 ||
      this.passLayer !== 4
    ) {
      return;
    }
    const dist = Math.hypot(this.targetPos.x - this.currentPos.x, this.targetPos.y - this.currentPos.y);
    const offsetDiff = Math.abs(this.targetOffsetY - this.offsetY);
    if (this.liftHeight < 0.015 && dist < 0.03 && offsetDiff < 0.008) {
      this.offsetY = this.targetOffsetY;
      this.setRenderPass(2);
      this.onSettledToLayer2?.(this);
    }
  }

  _killShelfDockTweens() {
    gsap.killTweensOf(this, 'dockBlend');
    if (this._commitProxy) {
      gsap.killTweensOf(this._commitProxy);
      this._commitProxy = null;
    }
  }

  setShelfDockTarget(target) {
    if (!target || this.isCommittingToShelf) return;
    const sx = (target.dimD || this.width) / Math.max(0.01, this.width);
    const sy = (target.dimW || this.thickness) / Math.max(0.01, this.thickness);
    const sz = (target.dimH || this.height) / Math.max(0.01, this.height);

    if (this.dockBlend < 0.01 && this.targetDockBlend < 0.01) {
      this.dockWorldCenter.copy(target.worldCenter);
      this.dockQuat.copy(target.worldQuat);
      this.dockScale.set(sx, sy, sz);
    }
    this.dockTargetWorldCenter.copy(target.worldCenter);
    this.dockTargetQuat.copy(target.worldQuat);
    this.dockTargetScale.set(sx, sy, sz);
    this.targetDockBlend = 1.0;
    this.lastShelfPosture = target.posture || this.lastShelfPosture;
  }

  clearShelfDockTarget() {
    if (this.isCommittingToShelf) return;
    this.targetDockBlend = 0.0;
  }

  initExtractedFromShelfPose(worldCenter, worldQuat, dims = null) {
    this._killShelfDockTweens();
    this.isCommittingToShelf = false;
    this.dockBlend = 0.96;
    this.targetDockBlend = 0.0;
    this.dockWorldCenter.copy(worldCenter);
    this.dockTargetWorldCenter.copy(worldCenter);
    this.dockQuat.copy(worldQuat);
    this.dockTargetQuat.copy(worldQuat);

    const sx = dims?.dimD ? dims.dimD / Math.max(0.01, this.width) : 1;
    const sy = dims?.dimW ? dims.dimW / Math.max(0.01, this.thickness) : 1;
    const sz = dims?.dimH ? dims.dimH / Math.max(0.01, this.height) : 1;
    this.dockScale.set(sx, sy, sz);
    this.dockTargetScale.set(sx, sy, sz);

    this.setRenderPass(2);
    this.syncTransforms();
  }

  animateCommitToShelf(target, onComplete = null) {
    if (!target) {
      onComplete?.();
      return;
    }
    this._killShelfDockTweens();
    gsap.killTweensOf(this.targetPos);
    gsap.killTweensOf(this, 'openProgress');

    this.isCommittingToShelf = true;
    this.isDragging = false;
    this.isCarriedInStack = false;
    this.isOpen = false;
    this.isAnimating = false;
    this.flipLeafMesh.visible = false;
    this.isHovered = false;
    this.lastShelfPosture = target.posture || this.lastShelfPosture;
    this.setRenderPass(2);

    const endScale = new THREE.Vector3(
      (target.dimD || this.width) / Math.max(0.01, this.width),
      (target.dimW || this.thickness) / Math.max(0.01, this.thickness),
      (target.dimH || this.height) / Math.max(0.01, this.height),
    );
    const startCenter =
      this.dockBlend > 0.05
        ? this.dockWorldCenter.clone()
        : new THREE.Vector3(this.currentPos.x, this.supportY + Math.max(0, this.offsetY + this.liftHeight) + this.thickness * 0.5, this.currentPos.y);
    const startQuat =
      this.dockBlend > 0.05
        ? this.dockQuat.clone()
        : new THREE.Quaternion().setFromAxisAngle(this._floorYawAxis, this.group.rotation.y);
    const startScale = this.dockBlend > 0.05 ? this.dockScale.clone() : new THREE.Vector3(1, 1, 1);
    const startBlend = this.dockBlend;
    const startOpen = this.openProgress;
    const startGlow = this.hoverGlow;

    const proxy = { t: 0 };
    this._commitProxy = proxy;
    gsap.to(proxy, {
      t: 1,
      duration: 0.25,
      ease: 'power2.out',
      onUpdate: () => {
        const k = proxy.t;
        const closeK = Math.min(1, k * 2.1);
        if (startOpen > 0.001) {
          this.openProgress = startOpen * (1 - closeK);
          this._applyOpenPose();
        }
        this.dockBlend = THREE.MathUtils.lerp(startBlend, 1.0, Math.min(1, k * 1.45));
        this.dockWorldCenter.lerpVectors(startCenter, target.restWorldCenter, k);
        this.dockQuat.slerpQuaternions(startQuat, target.worldQuat, Math.min(1, k * 1.35));
        this.dockScale.lerpVectors(startScale, endScale, k);
        this.hoverGlow = THREE.MathUtils.lerp(startGlow, 0, k);
        this.syncTransforms();
      },
      onComplete: () => {
        this._commitProxy = null;
        this.openProgress = 0;
        this._applyOpenPose();
        this.dockBlend = 1.0;
        this.dockWorldCenter.copy(target.restWorldCenter);
        this.dockQuat.copy(target.worldQuat);
        this.dockScale.copy(endScale);
        this.isCommittingToShelf = false;
        this.syncTransforms();
        onComplete?.();
      },
    });
  }

  getHalfExtents(openOverride = null) {
    const p = openOverride === null ? this.openProgress : openOverride;
    return {
      hx: THREE.MathUtils.lerp(this.width * 0.54, this.width * 1.04, p),
      hz: this.height * 0.54,
    };
  }

  getVisualTopHeight() {
    return this.supportY + this.offsetY + this.thickness + this.liftHeight;
  }

  containsWorldPoint(wx, wz, margin = 0.04) {
    const dx = wx - this.currentPos.x;
    const dz = wz - this.currentPos.y;
    const cos = Math.cos(this.currentRotationY);
    const sin = Math.sin(this.currentRotationY);
    const lx = dx * cos - dz * sin;
    const lz = dx * sin + dz * cos;
    const { hx, hz } = this.getHalfExtents();
    return Math.abs(lx) <= hx + margin && Math.abs(lz) <= hz + margin;
  }

  worldPointLocalX(wx, wz) {
    const dx = wx - this.currentPos.x;
    const dz = wz - this.currentPos.y;
    const cos = Math.cos(this.currentRotationY);
    const sin = Math.sin(this.currentRotationY);
    return dx * cos - dz * sin;
  }

  _applyOpenPose() {
    const p = this.openProgress;
    this.spineCenterGroup.position.x = THREE.MathUtils.lerp(-this.width * 0.5, 0, p);

    const rHeight = THREE.MathUtils.lerp(this.closedPageHeight, this.pageHalfH, p);
    this.rightPageBlock.scale.y = rHeight;
    this.rightSpreadMesh.position.y = this.boardThick + rHeight + 0.002;
    this.rightSpreadMesh.visible = p > 0.03;

    this.spinePivot.rotation.z = p * (Math.PI * 0.5);
    this.spinePivot.scale.set(THREE.MathUtils.lerp(1.0, 0.44, p), 1, 1);
    this.spinePivot.position.y = THREE.MathUtils.lerp(this.thickness * 0.5, this.thickness * 0.24, p);
    const coreScale = Math.max(0.01, 1 - p * 0.85);
    if (this.spinePageCoreMesh) {
      this.spinePageCoreMesh.scale.set(coreScale, coreScale, 1);
      this.spinePageCoreMesh.visible = p < 0.35;
    }
    if (this.headbandMesh) {
      this.headbandMesh.scale.set(coreScale, 1, 1);
    }

    this.frontCoverPivot.rotation.z = p * (Math.PI - 0.025);
    this.leftPageBlock.visible = p > 0.06;
    this.leftSpreadMesh.visible = p > 0.14;

    const sw = THREE.MathUtils.lerp(this.width * 1.24, this.width * 2.15, p);
    const sh = this.height * 1.18;
    this.shadowMesh.scale.set(sw, sh, 1);
  }

  _applySpreadTextures(idx) {
    const clamped = Math.max(0, Math.min(this.spreads.length - 1, idx));
    this.spreadIndex = clamped;
    this.leftSpreadMat.map = this.spreads[clamped].leftPage;
    this.leftSpreadMat.needsUpdate = true;
    this.rightSpreadMat.map = this.spreads[clamped].rightPage;
    this.rightSpreadMat.needsUpdate = true;
  }

  openBook(onFinished = null) {
    if (this.isAnimating || this.isOpen) return;
    this.isAnimating = true;
    this.isOpen = true;
    this.setRenderPass(4);
    gsap.killTweensOf(this, 'openProgress');
    gsap.to(this, {
      openProgress: 1.0,
      duration: 0.82,
      ease: 'power2.inOut',
      onUpdate: () => this._applyOpenPose(),
      onComplete: () => {
        this.isAnimating = false;
        this._trySettleToLayer2();
        onFinished?.();
      },
    });
  }

  closeBook(onFinished = null) {
    if (this.isAnimating || !this.isOpen) return;
    this.isAnimating = true;
    this.isOpen = false;
    this.flipLeafMesh.visible = false;
    this.setRenderPass(4);
    gsap.killTweensOf(this, 'openProgress');
    gsap.to(this, {
      openProgress: 0.0,
      duration: 0.78,
      ease: 'power2.inOut',
      onUpdate: () => this._applyOpenPose(),
      onComplete: () => {
        this.isAnimating = false;
        this._trySettleToLayer2();
        onFinished?.();
      },
    });
  }

  flipNextPage(onFinished = null) {
    if (this.isAnimating || !this.isOpen || this.spreads.length < 2) return;
    const nextIdx = (this.spreadIndex + 1) % this.spreads.length;
    const currSpread = this.spreads[this.spreadIndex];
    const nextSpread = this.spreads[nextIdx];

    this.isAnimating = true;
    this.setRenderPass(4);
    this.flipLeafMat.map = currSpread.rightPage;
    this.flipLeafMat.needsUpdate = true;
    this.flipUniforms.uBackMap.value = nextSpread.leftPage;
    this.flipUniforms.uFlipProgress.value = 0;
    this.flipLeafMesh.visible = true;

    this.rightSpreadMat.map = nextSpread.rightPage;
    this.rightSpreadMat.needsUpdate = true;

    gsap.killTweensOf(this.flipUniforms.uFlipProgress);
    gsap.to(this.flipUniforms.uFlipProgress, {
      value: 1,
      duration: 0.84,
      ease: 'sine.inOut',
      onComplete: () => {
        this.flipLeafMesh.visible = false;
        this._applySpreadTextures(nextIdx);
        this.isAnimating = false;
        this._trySettleToLayer2();
        onFinished?.();
      },
    });
  }

  getProjectedScreenPose(sceneManager) {
    if (!sceneManager) return null;
    this.group.updateMatrixWorld(true);
    const surfaceY = this.boardThick + this.pageHalfH;
    const halfSpreadW = this.isOpen ? this.width : this.width * 0.5;
    const centerLocal = new THREE.Vector3(this.isOpen ? 0 : this.width * 0.5, surfaceY, 0);
    const rightLocal = new THREE.Vector3(centerLocal.x + halfSpreadW, surfaceY, 0);
    const bottomLocal = new THREE.Vector3(centerLocal.x, surfaceY, this.height * 0.5);

    const wc = this.spineCenterGroup.localToWorld(centerLocal);
    const wr = this.spineCenterGroup.localToWorld(rightLocal);
    const wb = this.spineCenterGroup.localToWorld(bottomLocal);

    const sc = sceneManager.projectWorldToScreen(wc.x, wc.y, wc.z);
    const sr = sceneManager.projectWorldToScreen(wr.x, wr.y, wr.z);
    const sb = sceneManager.projectWorldToScreen(wb.x, wb.y, wb.z);

    const widthPx = Math.max(80, Math.hypot(sr.x - sc.x, sr.y - sc.y) * 2);
    const heightPx = Math.max(60, Math.hypot(sb.x - sc.x, sb.y - sc.y) * 2);
    const angleDeg = (Math.atan2(sr.y - sc.y, sr.x - sc.x) * 180) / Math.PI;
    return { x: sc.x, y: sc.y, widthPx, heightPx, angleDeg };
  }

  handleClick(worldX, worldZ, tableProps, bookCallbacks = null) {
    if (this.isAnimating) return;
    if (!this.isOpen) {
      tableProps?.prepareBookOpening?.(this);
      this.openBook();
      return;
    }

    const lx = this.worldPointLocalX(worldX, worldZ);
    if (lx < 0) {
      // 点击展开书本的左页：直接合上书本
      this.closeBook();
      return;
    }

    // 点击展开书本的右页：已有内容时进入大容量翻页阅读视图，空书则演示 3D 翻页动效
    const hasContent = bookCallbacks?.hasBookContent?.(this.id);
    if (hasContent) {
      bookCallbacks.onOpenBook?.(this, worldX, worldZ);
    } else {
      this.flipNextPage();
    }
  }

  setHovered(hovered) {
    if (this.isHovered === hovered) return;
    this.isHovered = hovered;
    gsap.to(this, { hoverGlow: hovered ? 1 : 0, duration: 0.22, ease: 'power2.out' });
  }

  triggerContentPulse() {
    gsap.killTweensOf(this, 'pulseGlowAmount');
    this.pulseGlowAmount = Math.max(this.pulseGlowAmount * 0.35, 0);
    gsap.to(this, {
      pulseGlowAmount: 1,
      duration: 0.42,
      ease: 'power2.out',
      onComplete: () => {
        gsap.to(this, {
          pulseGlowAmount: 0,
          duration: 1.85,
          ease: 'power2.inOut',
        });
      },
    });
  }

  beginDrag(preserveStackOffset = false) {
    const visualLift = this.offsetY + this.liftHeight;
    this.isDragging = true;
    this.isCarriedInStack = false;
    if (!preserveStackOffset) {
      this.stackedOn = null;
      this.offsetY = 0;
      this.targetOffsetY = 0;
      this.liftHeight = visualLift;
    }
    this.setRenderPass(4);
    gsap.killTweensOf(this.targetPos);
    this.targetLiftHeight = Math.max(this.dragLiftMax, visualLift + 0.08);
  }

  beginStackCarry(relOffsetX, relOffsetZ, baseDragLiftMax) {
    this.isDragging = false;
    this.isCarriedInStack = true;
    this._carryRelOffset.set(relOffsetX, relOffsetZ);
    this.setRenderPass(4);
    gsap.killTweensOf(this.targetPos);
    this.targetLiftHeight = baseDragLiftMax;
  }

  moveTo(x, z) {
    this.targetPos.set(x, z);
  }

  glideAndDrop(finalX, finalZ, finalOffsetY = 0) {
    this.isDragging = false;
    this.isCarriedInStack = false;
    this.targetPos.set(finalX, finalZ);
    this.targetOffsetY = finalOffsetY;
    this.targetLiftHeight = 0;
  }

  resetToHome(delay = 0, destPos = null) {
    this._killShelfDockTweens();
    gsap.killTweensOf(this.targetPos);
    gsap.killTweensOf(this, 'openProgress');
    gsap.killTweensOf(this.flipUniforms.uFlipProgress);

    this.isCommittingToShelf = false;
    this.dockBlend = 0;
    this.targetDockBlend = 0;
    this.currentRotationY = this.targetRotationY;
    this.group.rotation.set(0, this.targetRotationY, 0);
    if (this.ribbonMesh) {
      this.ribbonMesh.visible = true;
      this.ribbonMesh.scale.set(1, 1, 1);
    }
    if (this.shadowMesh) {
      this.shadowMesh.visible = true;
    }

    this.isDragging = false;
    this.isCarriedInStack = false;
    this.isAnimating = true;
    this.flipLeafMesh.visible = false;
    this.setRenderPass(4);

    this.targetOffsetY = this.homeOffsetY;
    this.targetLiftHeight = 0;
    this._applySpreadTextures(0);
    this.isOpen = this.initiallyOpen;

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
      openProgress: this.initiallyOpen ? 1.0 : 0.0,
      targetRotationY: nearestHomeRot,
      duration: 0.85,
      delay,
      ease: 'power3.inOut',
      onUpdate: () => this._applyOpenPose(),
      onComplete: () => {
        this.targetRotationY = this.homeRotationY;
        this.currentRotationY = this.homeRotationY;
        this.group.rotation.y = this.homeRotationY;
        this.isAnimating = false;
        this._trySettleToLayer2();
      },
    });
  }

  _applyGlowMaterials(elapsed = 0) {
    const pGlow = this.pulseGlowAmount || 0;
    const hGlow = this.hoverGlow || 0;
    const dragGlow = this.isDragging || this.isCarriedInStack ? 0.12 : 0;

    if (this.hasContent) {
      const breathe = 0.5 + 0.5 * Math.sin(elapsed * 1.55 + this._vfxPhase);
      const goldBlend = Math.min(1, Math.max(pGlow, hGlow * 0.92, 0.55));
      this.coverMat.emissive.copy(this._hoverEmissiveColor).lerp(this._pulseEmissiveColor, goldBlend);
      this.coverMat.emissiveIntensity = 0.04 + breathe * 0.04 + hGlow * 0.68 + dragGlow + pGlow * 0.95;

      const spreadIntensity = 0.02 + breathe * 0.024 + hGlow * 0.34 + pGlow * 0.58;
      if (this.leftSpreadMat) {
        this.leftSpreadMat.emissive.copy(this._spreadPulseEmissiveColor);
        this.leftSpreadMat.emissiveIntensity = spreadIntensity;
      }
      if (this.rightSpreadMat) {
        this.rightSpreadMat.emissive.copy(this._spreadPulseEmissiveColor);
        this.rightSpreadMat.emissiveIntensity = spreadIntensity;
      }
      if (this.edgeMat) {
        this.edgeMat.emissive.copy(this._spreadPulseEmissiveColor);
        this.edgeMat.emissiveIntensity = 0.018 + breathe * 0.018 + hGlow * 0.28 + pGlow * 0.46;
      }

      const showVfx = !this.userHidden && this.dockBlend < 0.35;
      const visW = THREE.MathUtils.lerp(this.width, this.width * 2.02, this.openProgress);
      const visH = this.height;
      const bookTopY =
        THREE.MathUtils.lerp(this.thickness, this.boardThick + this.pageHalfH + 0.058, this.openProgress) + 0.024;
      if (this.rippleMesh && this.rippleMat) {
        this.rippleMesh.visible = showVfx;
        if (showVfx) {
          this.rippleMat.opacity = 0.12 + breathe * 0.09 + hGlow * 0.24 + pGlow * 0.28;
          const sc = 1 + breathe * 0.04 + hGlow * 0.09 + pGlow * 0.12;
          this.rippleMesh.scale.set(visW * 1.3 * sc, 1, visH * 1.28 * sc);
          this.rippleMesh.position.set(0, 0.012, 0);
        }
      }
      if (this.starlightMesh && this.starlightMat) {
        this.starlightMesh.visible = showVfx;
        if (showVfx) {
          this.starlightMat.opacity = 0.09 + breathe * 0.07 + hGlow * 0.24 + pGlow * 0.28;
          const sc = 1 + hGlow * 0.05 + pGlow * 0.08;
          this.starlightMesh.scale.set(visW * 1.08 * sc, 1, visH * 1.08 * sc);
          this.starlightMesh.position.set(0, bookTopY, 0);
          this.starlightMesh.rotation.y = Math.sin(elapsed * 0.25 + this._vfxPhase) * 0.14;
        }
      }
      return;
    }

    this.coverMat.emissive.copy(this._hoverEmissiveColor).lerp(this._pulseEmissiveColor, pGlow);
    this.coverMat.emissiveIntensity = hGlow * 0.22 + dragGlow + pGlow * 0.95;
    if (this.leftSpreadMat) {
      this.leftSpreadMat.emissive.copy(this._spreadPulseEmissiveColor);
      this.leftSpreadMat.emissiveIntensity = pGlow * 0.58;
    }
    if (this.rightSpreadMat) {
      this.rightSpreadMat.emissive.copy(this._spreadPulseEmissiveColor);
      this.rightSpreadMat.emissiveIntensity = pGlow * 0.58;
    }
    if (this.edgeMat) {
      this.edgeMat.emissive.copy(this._spreadPulseEmissiveColor);
      this.edgeMat.emissiveIntensity = pGlow * 0.46;
    }
    if (this.rippleMesh) this.rippleMesh.visible = false;
    if (this.starlightMesh) this.starlightMesh.visible = false;
  }

  update(delta, elapsed = 0) {
    if (this.isCommittingToShelf) {
      this._applyGlowMaterials(elapsed);
      this.syncTransforms();
      return;
    }

    const dt = Math.min(delta, 0.05);
    const posSpeed = this.isDragging ? 24 : (this.isCarriedInStack ? 17 : 11);
    const posRate = 1 - Math.exp(-posSpeed * dt);
    this.currentPos.x = THREE.MathUtils.lerp(this.currentPos.x, this.targetPos.x, posRate);
    this.currentPos.y = THREE.MathUtils.lerp(this.currentPos.y, this.targetPos.y, posRate);

    const rotRate = 1 - Math.exp(-(this.isDragging || this.isCarriedInStack ? 22 : 14) * dt);
    this.currentRotationY = THREE.MathUtils.lerp(this.currentRotationY, this.targetRotationY, rotRate);

    const liftRate = 1 - Math.exp(-12 * dt);
    this.liftHeight = THREE.MathUtils.lerp(this.liftHeight, this.targetLiftHeight, liftRate);
    this.offsetY = THREE.MathUtils.lerp(this.offsetY, this.targetOffsetY, liftRate);

    const effTargetDock =
      this.openProgress > 0.08
        ? Math.min(this.targetDockBlend, Math.max(0, 1 - this.openProgress * 1.15))
        : this.targetDockBlend;
    const dockRate = 1 - Math.exp(-(this.isDragging ? 14 : 11) * dt);
    if (Math.abs(effTargetDock - this.dockBlend) > 0.0004) {
      this.dockBlend = THREE.MathUtils.lerp(this.dockBlend, effTargetDock, dockRate);
      if (Math.abs(effTargetDock - this.dockBlend) <= 0.0004) {
        this.dockBlend = effTargetDock;
      }
    } else {
      this.dockBlend = effTargetDock;
    }

    if (this.dockBlend > 0.0004 || this.targetDockBlend > 0.0004) {
      const dockPoseRate = 1 - Math.exp(-16 * dt);
      this.dockWorldCenter.lerp(this.dockTargetWorldCenter, dockPoseRate);
      this.dockQuat.slerp(this.dockTargetQuat, dockPoseRate);
      this.dockScale.lerp(this.dockTargetScale, dockPoseRate);
    }

    if (this.dockBlend > 0.34) {
      this.setRenderPass(2);
    } else if (this.isDragging || this.isCarriedInStack) {
      this.setRenderPass(4);
    }

    this._trySettleToLayer2();

    this._applyGlowMaterials(elapsed);
    this.syncTransforms(this.currentRotationY);
  }

  syncTransforms(yawOverride = null) {
    const yaw = yawOverride !== null ? yawOverride : this.currentRotationY;
    const elevY = Math.max(0, this.offsetY + this.liftHeight);
    this._floorPos.set(this.currentPos.x, this.supportY + elevY, this.currentPos.y);
    this._floorQuat.setFromAxisAngle(this._floorYawAxis, yaw);

    const hoverScaleBoost = this.hasContent
      ? (this.hoverGlow || 0) * 0.042 + (this.pulseGlowAmount || 0) * 0.02
      : 0;

    if (this.dockBlend <= 0.0005) {
      this.group.position.copy(this._floorPos);
      this.group.quaternion.copy(this._floorQuat);
      if (this.ribbonMesh) {
        this.ribbonMesh.visible = true;
        this.ribbonMesh.scale.set(1, 1, 1);
      }
      if (this.shadowMesh) {
        this.shadowMesh.visible = true;
      }

      if (this.spineCenterGroup) {
        const pScale = (1 + Math.min(elevY, 1.6) * 0.042) * (1 + hoverScaleBoost);
        this.spineCenterGroup.scale.set(pScale, 1 + hoverScaleBoost * 0.4, pScale);
      }

      const liftRatio = THREE.MathUtils.clamp(this.liftHeight / Math.max(0.01, this.dragLiftMax), 0, 1.8);
      const clampedLift = Math.min(liftRatio, 1);
      const cos = Math.cos(yaw);
      const sin = Math.sin(yaw);

      if (this.stackedOn && !this.isDragging && !this.isCarriedInStack && this.targetOffsetY > 0.05) {
        const base = this.stackedOn;
        const baseElev = Math.max(0, base.offsetY + base.liftHeight);
        const baseScale = 1 + Math.min(baseElev, 1.6) * 0.042;
        const topScale = 1 + Math.min(elevY, 1.6) * 0.042;

        const dx = base.currentPos.x - this.currentPos.x;
        const dz = base.currentPos.y - this.currentPos.y;
        const toBaseLx = dx * cos - dz * sin;
        const toBaseLz = dx * sin + dz * cos;

        const sw = Math.min(this.width * topScale * 0.84, base.width * baseScale * 0.84);
        const sh = Math.min(this.height * topScale * 0.84, base.height * baseScale * 0.84);
        this.shadowMesh.scale.set(sw, sh, 1);
        this.shadowMesh.position.set(toBaseLx * 0.52, 0.003 - this.liftHeight, toBaseLz * 0.52);
        this.shadowMesh.renderOrder = 20 + this.getStackDepth() * 10;
        this.shadowMaterial.opacity = Math.max(0.18, 0.44 - clampedLift * 0.22);
        return;
      }

      const towerFactor = THREE.MathUtils.clamp(this.stackTowerHeight || 0, 0, 2.2);
      const extraScale = 1 + liftRatio * 0.2 + towerFactor * 0.14;
      const sw = THREE.MathUtils.lerp(this.width * 1.24, this.width * 2.15, this.openProgress) * extraScale;
      const sh = this.height * 1.18 * extraScale;
      this.shadowMesh.scale.set(sw, sh, 1);

      const groundShadowY = this.supportY > 0.25 ? 0.003 - elevY : 0.008 - (this.supportY + elevY);
      const sunLx = this.sunShadowOffset.x * cos - this.sunShadowOffset.y * sin;
      const sunLz = this.sunShadowOffset.x * sin + this.sunShadowOffset.y * cos;
      const heightScale = 0.85 + liftRatio * 1.9 + towerFactor * 1.15;
      this.shadowMesh.position.set(sunLx * heightScale, groundShadowY, sunLz * heightScale);
      this.shadowMesh.renderOrder = 12;
      this.shadowMaterial.opacity = Math.max(0.2, 0.56 - clampedLift * 0.22 + Math.min(0.14, towerFactor * 0.06));
      return;
    }

    // 6-DOF 平滑入架 / 离架融合姿态（绕几何中心平滑转正，收起丝带，消隐地面二维投影）
    const b = THREE.MathUtils.clamp(this.dockBlend, 0, 1);
    const sb = b * b * (3 - 2 * b);
    this._blendQuat.slerpQuaternions(this._floorQuat, this.dockQuat, sb);

    const pScale = (1 + elevY * 0.042) * (1 + hoverScaleBoost);
    const scaleX = THREE.MathUtils.lerp(pScale, this.dockScale.x, sb);
    const scaleY = THREE.MathUtils.lerp(1 + hoverScaleBoost * 0.4, this.dockScale.y, sb);
    const scaleZ = THREE.MathUtils.lerp(pScale, this.dockScale.z, sb);
    if (this.spineCenterGroup) {
      this.spineCenterGroup.scale.set(scaleX, scaleY, scaleZ);
    }

    // 闭合状态下闭合精装书几何中心在 group 局部坐标系下的精确偏移
    const spineCenterShiftX = THREE.MathUtils.lerp(-this.width * 0.5, 0, this.openProgress) + scaleX * this.width * 0.5;
    this._dockLocalCenter.set(spineCenterShiftX, scaleY * this.thickness * 0.5, 0).applyQuaternion(this._blendQuat);
    this._dockOriginPos.copy(this.dockWorldCenter).sub(this._dockLocalCenter);

    this.group.position.lerpVectors(this._floorPos, this._dockOriginPos, sb);
    this.group.quaternion.copy(this._blendQuat);

    if (this.ribbonMesh) {
      const ribFade = Math.max(0, 1 - sb * 1.35);
      this.ribbonMesh.visible = ribFade > 0.04;
      if (this.ribbonMesh.visible) {
        this.ribbonMesh.scale.set(ribFade, ribFade, ribFade);
      }
    }

    if (this.shadowMesh) {
      const shadowFade = Math.pow(Math.max(0, 1 - sb), 2.4);
      this.shadowMesh.visible = shadowFade > 0.015;
      if (this.shadowMesh.visible) {
        const liftRatio = THREE.MathUtils.clamp(this.liftHeight / Math.max(0.01, this.dragLiftMax), 0, 1.8);
        const clampedLift = Math.min(liftRatio, 1);
        const extraScale = 1 + liftRatio * 0.2;
        const sw = THREE.MathUtils.lerp(this.width * 1.24, this.width * 2.15, this.openProgress) * extraScale;
        const sh = this.height * 1.18 * extraScale;
        this.shadowMesh.scale.set(sw, sh, 1);
        const groundShadowY = 0.008 - (this.supportY + elevY);
        this.shadowMesh.position.set(0, groundShadowY, 0);
        this.shadowMesh.renderOrder = 12;
        this.shadowMaterial.opacity = Math.max(0.02, (0.56 - clampedLift * 0.22) * shadowFade);
      }
    }
  }

  dispose() {
    this._killShelfDockTweens();
    gsap.killTweensOf(this);
    gsap.killTweensOf(this.targetPos);
    gsap.killTweensOf(this.sunShadowOffset);
    gsap.killTweensOf(this.flipUniforms.uFlipProgress);
    this.group.traverse((obj) => {
      if (obj.isMesh) {
        obj.geometry?.dispose();
        if (Array.isArray(obj.material)) obj.material.forEach((m) => m.dispose());
        else obj.material?.dispose();
      }
    });
  }
}
