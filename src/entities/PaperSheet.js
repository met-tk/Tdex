import * as THREE from 'three';
import gsap from 'gsap';
import { SCENE_CONFIG } from '../config/theme.js';
import { setObjectLayerPass } from '../scene/SceneManager.js';

/**
 * 书页物理变形 + 逐顶点精确 OBB 防穿模遮罩 + 地形海拔明暗染色 + 克制水彩暖光入口涟漪着色器
 */
function attachPaperDeformShader(material, uniforms) {
  material.customProgramCacheKey = () => 'index-library-paper-tactile-v8';
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = uniforms.uTime;
    shader.uniforms.uHover = uniforms.uHover;
    shader.uniforms.uDrag = uniforms.uDrag;
    shader.uniforms.uBend = uniforms.uBend;
    shader.uniforms.uPhase = uniforms.uPhase;
    shader.uniforms.uHalfSize = uniforms.uHalfSize;
    shader.uniforms.uSheetPose = uniforms.uSheetPose;
    shader.uniforms.uHoverLocal = uniforms.uHoverLocal;
    shader.uniforms.uBlockerPose = uniforms.uBlockerPose;
    shader.uniforms.uBlockerSize = uniforms.uBlockerSize;
    shader.uniforms.uGrabLocal = uniforms.uGrabLocal;
    shader.uniforms.uRustleWorld = uniforms.uRustleWorld;
    shader.uniforms.uOccluded = uniforms.uOccluded;
    shader.uniforms.uRustle = uniforms.uRustle;
    shader.uniforms.uPulseGlow = uniforms.uPulseGlow;
    shader.uniforms.uHasContent = uniforms.uHasContent;
    shader.uniforms.uElevationTint = uniforms.uElevationTint;

    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
        uniform float uTime;
        uniform float uHover;
        uniform float uDrag;
        uniform vec2 uBend;
        uniform float uPhase;
        uniform vec2 uHalfSize;
        uniform vec4 uSheetPose;
        uniform vec2 uHoverLocal;
        uniform vec4 uBlockerPose[4];
        uniform vec3 uBlockerSize[4];
        uniform vec2 uGrabLocal;
        uniform vec3 uRustleWorld;
        uniform float uOccluded;
        uniform float uRustle;
        varying vec2 vNormPos;
        varying float vCurlGlow;
        `,
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        vec2 normPos = transformed.xz / max(uHalfSize, vec2(0.001));
        vNormPos = normPos;
        float edgeDist = dot(normPos, normPos);

        vec2 worldXZ = vec2(
          uSheetPose.x + transformed.x * uSheetPose.z + transformed.z * uSheetPose.w,
          uSheetPose.y - transformed.x * uSheetPose.w + transformed.z * uSheetPose.z
        );

        float localFreedom = 1.0;
        if (uOccluded > 0.5) {
          for (int i = 0; i < 4; i++) {
            if (uBlockerSize[i].z > 0.5) {
              vec2 rel = worldXZ - uBlockerPose[i].xy;
              float cb = uBlockerPose[i].z;
              float sb = uBlockerPose[i].w;
              vec2 bLocal = vec2(rel.x * cb - rel.y * sb, rel.x * sb + rel.y * cb);
              vec2 outside = abs(bLocal) - uBlockerSize[i].xy;
              float signedDist = max(outside.x, outside.y);
              localFreedom = min(localFreedom, smoothstep(0.035, 0.19, signedDist));
            }
          }
        }

        float curlWave = 0.5 + 0.5 * sin(normPos.x * 1.8 + uPhase) * cos(normPos.y * 1.6 - uPhase * 0.5);
        float staticCurl = curlWave * 0.00038 + smoothstep(0.55, 1.45, edgeDist) * 0.00048;

        float ptrDist = length(normPos - uHoverLocal);
        float ptrWeight = smoothstep(1.42, 0.02, ptrDist);
        float maxHoverLift = mix(0.092, 0.085, uOccluded);
        float hoverCurl = uHover * localFreedom * (
          maxHoverLift * pow(ptrWeight, 1.12) +
          0.007 * smoothstep(0.45, 1.4, edgeDist)
        );

        float worldRustleDist = length(worldXZ - uRustleWorld.xy);
        float rustleNear = smoothstep(1.38, 0.08, worldRustleDist);
        float rustleArch = uRustle * (
          0.034 * rustleNear +
          0.009 * smoothstep(0.45, 1.4, edgeDist) +
          uRustleWorld.z * rustleNear
        );

        float grabDist = length(normPos - uGrabLocal);
        float dragMask = mix(1.0, localFreedom, uOccluded);
        float dragPinch = uDrag * dragMask * (
          0.022 * exp(-grabDist * grabDist * 2.2) -
          0.009 * smoothstep(0.55, 1.65, grabDist)
        );
        float dragTrail = uDrag * dragMask * ((normPos.x * uBend.x + normPos.y * uBend.y) * 0.044);

        vCurlGlow = clamp((hoverCurl + rustleArch * 0.45) / 0.058, 0.0, 1.0);
        transformed.y += staticCurl + hoverCurl + rustleArch + max(-0.007 * uDrag, dragPinch + dragTrail);
        `,
      );

    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        uniform float uTime;
        uniform float uHover;
        uniform float uPhase;
        uniform float uPulseGlow;
        uniform float uHasContent;
        uniform vec3 uElevationTint;
        varying vec2 vNormPos;
        varying float vCurlGlow;
        `,
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        // 地形海拔明暗梯度染色（随当前视觉方案同步切换）
        diffuseColor.rgb *= uElevationTint;

        float edgeMax = max(abs(vNormPos.x), abs(vNormPos.y));
        float bevelBand = smoothstep(0.92, 0.985, edgeMax);
        float outerRim = smoothstep(0.972, 1.0, edgeMax);
        diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * 1.1 + vec3(0.03, 0.02, 0.01), bevelBand * 0.45);
        diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * 0.78, outerRim * 0.56);

        // 悬停掀起折角处的暖阳受光提亮
        diffuseColor.rgb += vec3(0.11, 0.085, 0.042) * vCurlGlow;

        // 所有有内容的非空白书页：克制温润的暖琥珀呼吸微光，鼠标悬停时显著点亮
        if (uHasContent > 0.5) {
          float breathe = 0.5 + 0.5 * sin(uTime * 1.65 + uPhase);
          float borderGlow = smoothstep(0.58, 0.96, edgeMax);
          float hoverWash = uHover * (borderGlow * 0.34 + 0.14);
          float baseAura = borderGlow * (0.048 + 0.032 * breathe) + hoverWash;
          diffuseColor.rgb += vec3(0.98, 0.77, 0.38) * baseAura;
        }

        // 全场寻迹脉冲高光：点亮任意有内容的非空白书页（含 4 张信物页与所有已写散页）
        if (uPulseGlow > 0.001) {
          float pulseBorder = smoothstep(0.42, 0.96, edgeMax);
          float pulseWave = exp(-pow((vNormPos.x + vNormPos.y) * 1.45 - sin(uTime * 2.4 + uPulseGlow * 3.14) * 1.55, 2.0) * 3.0);
          float pulseAmp = uPulseGlow * (pulseBorder * 0.52 + pulseWave * 0.34 + 0.24);
          diffuseColor.rgb += vec3(1.0, 0.82, 0.42) * pulseAmp;
        }
        `,
      )
      .replace(
        '#include <emissivemap_fragment>',
        `#include <emissivemap_fragment>
        if (uHasContent > 0.5 && uHover > 0.001) {
          float hEdgeMax = max(abs(vNormPos.x), abs(vNormPos.y));
          float hBorder = smoothstep(0.52, 0.96, hEdgeMax);
          totalEmissiveRadiance += vec3(0.98, 0.78, 0.38) * uHover * (hBorder * 0.44 + 0.16);
        }
        if (uPulseGlow > 0.001) {
          float emEdgeMax = max(abs(vNormPos.x), abs(vNormPos.y));
          float emBorder = smoothstep(0.44, 0.96, emEdgeMax);
          float emWave = exp(-pow((vNormPos.x + vNormPos.y) * 1.45 - sin(uTime * 2.4 + uPulseGlow * 3.14) * 1.55, 2.0) * 3.0);
          totalEmissiveRadiance += vec3(1.0, 0.79, 0.38) * uPulseGlow * (emBorder * 0.76 + emWave * 0.44 + 0.28);
        }
        `,
      );
  };
}

export class PaperSheet {
  constructor({
    id,
    sheetKey = null,
    skinId = '',
    skinLabel = '',
    width,
    height,
    texture,
    bumpMap,
    shadowTexture,
    vfxRippleMap = null,
    vfxStarlightMap = null,
    initialX,
    initialZ,
    initialRotationY,
    stackIndex,
    seedPhase,
    moundBaseY = 0,
    elevationTint = new THREE.Color('#ffffff'),
    isSpecialEntry = false,
    hasContent = false,
    entryMeta = null,
  }) {
    this.id = id;
    this.sheetKey = sheetKey || (isSpecialEntry ? `portal-${entryMeta?.id}` : `sheet-${String(id).padStart(3, '0')}`);
    this.skinId = skinId;
    this.skinLabel = skinLabel;
    this.width = width;
    this.height = height;
    this.stackIndex = stackIndex;
    this.isSpecialEntry = isSpecialEntry;
    this.hasContent = Boolean(hasContent || isSpecialEntry);
    this._vfxRippleMap = vfxRippleMap;
    this._vfxStarlightMap = vfxStarlightMap;
    this.entryMeta = entryMeta;

    this.homePosition = new THREE.Vector3(initialX, 0, initialZ);
    this.homeRotationY = initialRotationY;
    this.homeStackIndex = stackIndex;

    this.currentPos = new THREE.Vector2(initialX, initialZ);
    this.targetPos = new THREE.Vector2(initialX, initialZ);
    this.targetRotationY = initialRotationY;
    this.velocity = new THREE.Vector2(0, 0);

    this.moundBaseY = moundBaseY;
    this.localRestY = SCENE_CONFIG.sheets.baseY + moundBaseY;
    this.localSupportY = 0.005 + moundBaseY;
    this.propSupportBoostY = 0;
    this.obstacleClearance = 0;

    this.nudgeOffset = new THREE.Vector2(0, 0);
    this.rustleAmount = 0;
    this.rustleTilt = new THREE.Vector2(0, 0);
    this._disturbedThisFrame = false;

    this.isHovered = false;
    this.isDragging = false;
    this.isExtracting = false;
    this.isOccluded = false;
    this.passLayer = 1;
    this.landingPass = 1;
    this.onLandedFromAir = null;

    this.hoverAmount = 0;
    this.dragAmount = 0;
    this.liftHeight = 0;
    this.targetLiftHeight = 0;
    this.targetDragAmount = 0;
    this.pulseGlowAmount = 0;
    this._subpageFade = 1;

    this.uniforms = {
      uTime: { value: 0 },
      uHover: { value: 0 },
      uDrag: { value: 0 },
      uBend: { value: new THREE.Vector2(0, 0) },
      uPhase: { value: seedPhase },
      uHalfSize: { value: new THREE.Vector2(width * 0.5, height * 0.5) },
      uSheetPose: { value: new THREE.Vector4(initialX, initialZ, Math.cos(initialRotationY), Math.sin(initialRotationY)) },
      uHoverLocal: { value: new THREE.Vector2(0.5, 0.5) },
      uBlockerPose: {
        value: [new THREE.Vector4(), new THREE.Vector4(), new THREE.Vector4(), new THREE.Vector4()],
      },
      uBlockerSize: {
        value: [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()],
      },
      uCornerFree: { value: new THREE.Vector4(1, 1, 1, 1) },
      uEdgeFree: { value: new THREE.Vector4(1, 1, 1, 1) },
      uCenterFree: { value: 1.0 },
      uGrabLocal: { value: new THREE.Vector2(0, 0) },
      uRustleWorld: { value: new THREE.Vector3(initialX, initialZ, 0) },
      uOccluded: { value: 0 },
      uRustle: { value: 0 },
      uPulseGlow: { value: 0 },
      uHasContent: { value: this.hasContent ? 1.0 : 0.0 },
      uElevationTint: { value: elevationTint.clone() },
    };

    const geometry = new THREE.PlaneGeometry(width, height, 16, 20);
    geometry.rotateX(-Math.PI / 2);

    this.material = new THREE.MeshStandardMaterial({
      map: texture,
      bumpMap,
      bumpScale: isSpecialEntry ? 0.03 : 0.024,
      transparent: true,
      alphaTest: 0.08,
      depthWrite: false,
      depthTest: false,
      roughness: isSpecialEntry ? 0.84 : 0.91,
      metalness: 0.01,
      side: THREE.DoubleSide,
    });
    attachPaperDeformShader(this.material, this.uniforms);

    this.mesh = new THREE.Mesh(geometry, this.material);
    this.mesh.receiveShadow = true;
    this.mesh.castShadow = false;
    this.mesh.rotation.y = initialRotationY;
    this.mesh.userData.sheet = this;
    this.mesh.name = isSpecialEntry ? `portal-sheet-${entryMeta?.id}` : `paper-sheet-${id}`;

    const shadowGeo = new THREE.PlaneGeometry(width * 1.12, height * 1.1);
    shadowGeo.rotateX(-Math.PI / 2);
    this.shadowMaterial = new THREE.MeshBasicMaterial({
      map: shadowTexture,
      transparent: true,
      opacity: isSpecialEntry ? 0.54 : 0.44,
      depthWrite: false,
      depthTest: false,
    });
    this.shadowMesh = new THREE.Mesh(shadowGeo, this.shadowMaterial);
    this.shadowMesh.rotation.y = initialRotationY;
    this.shadowMesh.name = `paper-shadow-${id}`;

    // 所有有内容非空白书页的水彩涟漪光晕与细微星尘（按需懒创建，避免空页占用渲染开销）
    this.rippleMesh = null;
    this.rippleMat = null;
    this.starlightMesh = null;
    this.starlightMat = null;
    if (this.hasContent) {
      this._ensureContentVfxMeshes();
    }

    setObjectLayerPass(this.shadowMesh, 1);
    setObjectLayerPass(this.mesh, 1);
    this.syncTransforms(true);
  }

  _ensureContentVfxMeshes(parentGroup = null) {
    const targetParent = parentGroup || this.mesh.parent;
    const enableDepthTest = this.passLayer >= 3;
    if (!this.rippleMesh && this._vfxRippleMap) {
      const rGeo = new THREE.PlaneGeometry(this.width * 1.32, this.height * 1.32);
      rGeo.rotateX(-Math.PI / 2);
      this.rippleMat = new THREE.MeshBasicMaterial({
        map: this._vfxRippleMap,
        color: '#cfa05a',
        transparent: true,
        opacity: 0.16,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        depthTest: enableDepthTest,
      });
      this.rippleMesh = new THREE.Mesh(rGeo, this.rippleMat);
      this.rippleMesh.rotation.y = this.mesh.rotation.y;
      setObjectLayerPass(this.rippleMesh, this.passLayer);
      if (targetParent) targetParent.add(this.rippleMesh);
    }

    if (!this.starlightMesh && this._vfxStarlightMap) {
      const sGeo = new THREE.PlaneGeometry(this.width * 1.12, this.height * 1.12);
      sGeo.rotateX(-Math.PI / 2);
      this.starlightMat = new THREE.MeshBasicMaterial({
        map: this._vfxStarlightMap,
        color: '#f2d08c',
        transparent: true,
        opacity: 0.12,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        depthTest: enableDepthTest,
      });
      this.starlightMesh = new THREE.Mesh(sGeo, this.starlightMat);
      this.starlightMesh.rotation.y = this.mesh.rotation.y;
      setObjectLayerPass(this.starlightMesh, this.passLayer);
      if (targetParent) targetParent.add(this.starlightMesh);
    }

    if (this.rippleMesh && targetParent && !this.rippleMesh.parent) targetParent.add(this.rippleMesh);
    if (this.starlightMesh && targetParent && !this.starlightMesh.parent) targetParent.add(this.starlightMesh);
    if (this.passLayer === 4) {
      if (this.rippleMesh) this.rippleMesh.renderOrder = 4201;
      if (this.starlightMesh) this.starlightMesh.renderOrder = 4203;
    } else {
      this.setStackIndex(this.stackIndex);
    }
  }

  setHasContent(hasContent, parentGroup = null) {
    const next = Boolean(hasContent);
    this.hasContent = next;
    this.uniforms.uHasContent.value = next ? 1.0 : 0.0;
    if (next) {
      this._ensureContentVfxMeshes(parentGroup);
    }
    const showVfx = next && this.mesh.visible;
    if (this.rippleMesh) this.rippleMesh.visible = showVfx;
    if (this.starlightMesh) this.starlightMesh.visible = showVfx;
    if (next) this.syncTransforms(false);
  }

  setElevationTint(color, immediate = false) {
    if (immediate) {
      this.uniforms.uElevationTint.value.copy(color);
      return;
    }
    gsap.killTweensOf(this.uniforms.uElevationTint.value);
    gsap.to(this.uniforms.uElevationTint.value, {
      r: color.r,
      g: color.g,
      b: color.b,
      duration: 0.55,
      ease: 'power2.inOut',
    });
  }

  getRestY() {
    return this.localRestY;
  }

  setStackIndex(newIndex) {
    this.stackIndex = newIndex;
    if (this.passLayer === 1 || this.passLayer === 3) {
      const baseOrder = this.passLayer === 3 ? 2100 : 100;
      const slot = baseOrder + newIndex * 3;
      this.shadowMesh.renderOrder = slot;
      if (this.rippleMesh) this.rippleMesh.renderOrder = slot + 1;
      this.mesh.renderOrder = slot + 2;
      if (this.starlightMesh) this.starlightMesh.renderOrder = slot + 3;
    }
  }

  setRenderPass(passLayer) {
    if (this.passLayer === passLayer) return;
    this.passLayer = passLayer;
    setObjectLayerPass(this.shadowMesh, passLayer);
    setObjectLayerPass(this.mesh, passLayer);
    if (this.rippleMesh) setObjectLayerPass(this.rippleMesh, passLayer);
    if (this.starlightMesh) setObjectLayerPass(this.starlightMesh, passLayer);

    const enableDepthTest = passLayer >= 3;
    this.material.depthTest = enableDepthTest;
    this.material.polygonOffset = enableDepthTest;
    this.material.polygonOffsetFactor = enableDepthTest ? -1 : 0;
    this.material.polygonOffsetUnits = enableDepthTest ? -1 : 0;
    this.material.needsUpdate = true;
    this.shadowMaterial.depthTest = enableDepthTest;
    this.shadowMaterial.needsUpdate = true;
    if (this.rippleMat) {
      this.rippleMat.depthTest = enableDepthTest;
      this.rippleMat.needsUpdate = true;
    }
    if (this.starlightMat) {
      this.starlightMat.depthTest = enableDepthTest;
      this.starlightMat.needsUpdate = true;
    }

    if (passLayer === 4) {
      this.shadowMesh.renderOrder = 4200;
      if (this.rippleMesh) this.rippleMesh.renderOrder = 4201;
      this.mesh.renderOrder = 4202;
      if (this.starlightMesh) this.starlightMesh.renderOrder = 4203;
    } else if (passLayer === 3) {
      const slot = 2100 + this.stackIndex * 3;
      this.shadowMesh.renderOrder = slot;
      if (this.rippleMesh) this.rippleMesh.renderOrder = slot + 1;
      this.mesh.renderOrder = slot + 2;
      if (this.starlightMesh) this.starlightMesh.renderOrder = slot + 3;
    } else {
      const slot = 100 + this.stackIndex * 3;
      this.shadowMesh.renderOrder = slot;
      if (this.rippleMesh) this.rippleMesh.renderOrder = slot + 1;
      this.mesh.renderOrder = slot + 2;
      if (this.starlightMesh) this.starlightMesh.renderOrder = slot + 3;
    }
  }

  updateFreedomMask(freedom = null, isOccluded = false, coveringList = null) {
    this.isOccluded = isOccluded;
    this.uniforms.uOccluded.value = isOccluded ? 1.0 : 0.0;
    const poses = this.uniforms.uBlockerPose.value;
    const sizes = this.uniforms.uBlockerSize.value;

    if (isOccluded && coveringList && coveringList.length > 0) {
      const sorted = [...coveringList].sort((a, b) => (a.info.penetration < b.info.penetration ? 1 : -1));
      for (let i = 0; i < 4; i++) {
        if (i < sorted.length) {
          const upper = sorted[i].sheet;
          const rot = upper.mesh.rotation.y;
          poses[i].set(upper.currentPos.x, upper.currentPos.y, Math.cos(rot), Math.sin(rot));
          sizes[i].set(upper.width * 0.5, upper.height * 0.5, 1.0);
        } else {
          sizes[i].set(0, 0, 0);
        }
      }
    } else {
      for (let i = 0; i < 4; i++) {
        sizes[i].set(0, 0, 0);
      }
    }

    if (freedom) {
      this.uniforms.uCornerFree.value.set(...freedom.cornerFree);
      this.uniforms.uEdgeFree.value.set(...freedom.edgeFree);
      this.uniforms.uCenterFree.value = freedom.centerFree;
    } else {
      this.uniforms.uCornerFree.value.set(1, 1, 1, 1);
      this.uniforms.uEdgeFree.value.set(1, 1, 1, 1);
      this.uniforms.uCenterFree.value = 1.0;
    }
  }

  setOccludedHover(hovered, hoverLocal = null, freedom = null, isOccluded = false, coveringList = null) {
    if (hoverLocal) {
      this.uniforms.uHoverLocal.value.set(hoverLocal.nx, hoverLocal.nz);
    }
    if (hovered) {
      this.updateFreedomMask(freedom, isOccluded, coveringList);
    } else if (!this.isExtracting) {
      this.updateFreedomMask(null, false, null);
    }

    if (this.isHovered === hovered) return;
    this.isHovered = hovered;
    gsap.to(this, {
      hoverAmount: hovered ? 1 : 0,
      duration: hovered ? 0.2 : 0.32,
      ease: 'power2.out',
    });
  }

  applyCoveringDisturbance(rustleTarget, pushX = 0, pushZ = 0, tiltX = 0, tiltZ = 0, rustleWorld = null, stackBoost = 0) {
    this._disturbedThisFrame = true;
    this.rustleAmount = THREE.MathUtils.lerp(this.rustleAmount, Math.min(1.0, rustleTarget), 0.28);
    this.nudgeOffset.x = THREE.MathUtils.lerp(this.nudgeOffset.x, pushX, 0.24);
    this.nudgeOffset.y = THREE.MathUtils.lerp(this.nudgeOffset.y, pushZ, 0.24);
    this.rustleTilt.x = THREE.MathUtils.lerp(this.rustleTilt.x, tiltX, 0.26);
    this.rustleTilt.y = THREE.MathUtils.lerp(this.rustleTilt.y, tiltZ, 0.26);
    if (rustleWorld) {
      this.uniforms.uRustleWorld.value.set(rustleWorld.x, rustleWorld.z, stackBoost);
    }
  }

  beginSmoothDrag(grabLocal, initialOcclusionFactor, freedom = null, coveringList = null) {
    this.isDragging = true;
    this.isExtracting = initialOcclusionFactor > 0.005;
    this.uniforms.uGrabLocal.value.set(grabLocal.nx, grabLocal.nz);
    this.uniforms.uHoverLocal.value.set(grabLocal.nx, grabLocal.nz);
    gsap.killTweensOf(this, 'hoverAmount');
    this.updateExtractionLift(initialOcclusionFactor, freedom, coveringList);
    gsap.to(this, {
      hoverAmount: 1,
      duration: 0.18,
      ease: 'power2.out',
    });
  }

  updateExtractionLift(occlusionFactor, freedom = null, coveringList = null) {
    if (occlusionFactor > 0.005) {
      this.isExtracting = true;
      this.updateFreedomMask(freedom, true, coveringList);
      this.targetLiftHeight = 0;
      this.targetDragAmount = 0.24 + 0.36 * (1 - occlusionFactor);
    } else {
      this.isExtracting = false;
      this.updateFreedomMask(null, false, null);
      this.targetLiftHeight = SCENE_CONFIG.sheets.dragLiftY;
      this.targetDragAmount = 1.0;
    }
  }

  endDrag(preserveOcclusion = false) {
    this.isDragging = false;
    this.isExtracting = false;
    this.targetLiftHeight = 0;
    this.targetDragAmount = 0;
    this.obstacleClearance = 0;
    if (!preserveOcclusion) {
      this.updateFreedomMask(null, false);
    }
    gsap.killTweensOf(this, 'hoverAmount');
    gsap.to(this, {
      hoverAmount: this.isHovered ? 1 : 0,
      duration: 0.34,
      ease: 'power3.out',
    });
  }

  triggerPortalPulse() {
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

  getProjectedScreenPose(sceneManager) {
    if (!sceneManager) return null;
    this.mesh.updateMatrixWorld(true);
    const c = this.mesh.localToWorld(new THREE.Vector3(0, 0, 0));
    const r = this.mesh.localToWorld(new THREE.Vector3(this.width * 0.5, 0, 0));
    const b = this.mesh.localToWorld(new THREE.Vector3(0, 0, this.height * 0.5));

    const sc = sceneManager.projectWorldToScreen(c.x, c.y, c.z);
    const sr = sceneManager.projectWorldToScreen(r.x, r.y, r.z);
    const sb = sceneManager.projectWorldToScreen(b.x, b.y, b.z);

    const widthPx = Math.max(44, Math.hypot(sr.x - sc.x, sr.y - sc.y) * 2);
    const heightPx = Math.max(58, Math.hypot(sb.x - sc.x, sb.y - sc.y) * 2);
    const angleDeg = (Math.atan2(sr.y - sc.y, sr.x - sc.x) * 180) / Math.PI;
    return { x: sc.x, y: sc.y, widthPx, heightPx, angleDeg };
  }

  animateSubpagePickup() {
    gsap.killTweensOf(this, '_subpageFade');
    this.mesh.visible = true;
    this.shadowMesh.visible = true;
    this.landingPass = 3;
    this.setRenderPass(4);
    this.targetLiftHeight = 0.34;
    this.material.alphaTest = 0.004;
    gsap.to(this, {
      _subpageFade: 0,
      duration: 0.22,
      delay: 0.04,
      ease: 'power2.inOut',
      onComplete: () => {
        this.mesh.visible = false;
        this.shadowMesh.visible = false;
        if (this.rippleMesh) this.rippleMesh.visible = false;
        if (this.starlightMesh) this.starlightMesh.visible = false;
      },
    });
  }

  animateSubpageReturn() {
    gsap.killTweensOf(this, '_subpageFade');
    this.mesh.visible = true;
    this.shadowMesh.visible = true;
    if (this.rippleMesh) this.rippleMesh.visible = this.hasContent;
    if (this.starlightMesh) this.starlightMesh.visible = this.hasContent;
    this.landingPass = 3;
    this.setRenderPass(4);
    this.liftHeight = Math.max(this.liftHeight, 0.28);
    this.targetLiftHeight = 0;
    gsap.to(this, {
      _subpageFade: 1,
      duration: 0.22,
      ease: 'power2.out',
      onComplete: () => {
        this.material.alphaTest = 0.08;
      },
    });
  }

  moveTo(x, z) {
    this.targetPos.set(x, z);
  }

  setSkinAsset(skinInfo) {
    if (!skinInfo?.texture) return;
    this.skinId = skinInfo.skinId || this.skinId;
    this.skinLabel = skinInfo.skinLabel || this.skinLabel;
    this.material.map = skinInfo.texture;
    this.material.needsUpdate = true;
  }

  rotateBy(deltaAngle) {
    this.targetRotationY += deltaAngle;
  }

  returnHome(delay = 0) {
    this.isDragging = false;
    this.isExtracting = false;
    this.isHovered = false;
    this.isOccluded = false;
    this.landingPass = 1;
    this.propSupportBoostY = 0;
    this.targetLiftHeight = 0;
    this.targetDragAmount = 0;
    this.obstacleClearance = 0;
    this.updateFreedomMask(null, false);
    gsap.killTweensOf(this, 'hoverAmount,rustleAmount,targetRotationY');
    gsap.killTweensOf(this.targetPos);

    const dist = Math.hypot(this.homePosition.x - this.currentPos.x, this.homePosition.z - this.currentPos.y);
    if (dist > 0.15) {
      this.setRenderPass(4);
      this.liftHeight = Math.max(this.liftHeight, 0.2);
    } else {
      this.setRenderPass(1);
    }

    gsap.to(this.targetPos, {
      x: this.homePosition.x,
      y: this.homePosition.z,
      duration: 0.88,
      delay,
      ease: 'power3.inOut',
    });

    const curRot = this.targetRotationY;
    const rotDiff = Math.atan2(Math.sin(this.homeRotationY - curRot), Math.cos(this.homeRotationY - curRot));
    const nearestHomeRot = curRot + rotDiff;

    gsap.to(this, {
      hoverAmount: 0,
      rustleAmount: 0,
      targetRotationY: nearestHomeRot,
      duration: 0.88,
      delay,
      ease: 'power3.inOut',
      onComplete: () => {
        this.targetRotationY = this.homeRotationY;
        this.mesh.rotation.y = this.homeRotationY;
        this.shadowMesh.rotation.y = this.homeRotationY;
      },
    });
  }

  update(elapsed, delta) {
    const dt = Math.min(delta, 0.05);
    const prevX = this.currentPos.x;
    const prevZ = this.currentPos.y;

    const posRate = 1 - Math.exp(-(this.isDragging ? 34 : 13) * dt);
    this.currentPos.x = THREE.MathUtils.lerp(this.currentPos.x, this.targetPos.x, posRate);
    this.currentPos.y = THREE.MathUtils.lerp(this.currentPos.y, this.targetPos.y, posRate);

    const rotRate = 1 - Math.exp(-(this.isDragging ? 34 : 16) * dt);
    this.mesh.rotation.y = THREE.MathUtils.lerp(this.mesh.rotation.y, this.targetRotationY, rotRate);
    this.shadowMesh.rotation.y = this.mesh.rotation.y;

    const liftRate = 1 - Math.exp(-(this.isDragging ? 15 : 10) * dt);
    this.liftHeight = THREE.MathUtils.lerp(this.liftHeight, this.targetLiftHeight, liftRate);
    this.dragAmount = THREE.MathUtils.lerp(this.dragAmount, this.targetDragAmount, liftRate);

    if (!this.isDragging && !this.isExtracting && this.passLayer === 4) {
      const remDist = Math.hypot(this.targetPos.x - this.currentPos.x, this.targetPos.y - this.currentPos.y);
      if (this.liftHeight < 0.015 && remDist < 0.035) {
        this.setRenderPass(this.landingPass);
        this.onLandedFromAir?.(this);
      }
    }

    if (!this._disturbedThisFrame) {
      const decay = Math.exp(-8.0 * dt);
      this.rustleAmount *= decay;
      this.nudgeOffset.multiplyScalar(decay);
      this.rustleTilt.multiplyScalar(decay);
    }
    this._disturbedThisFrame = false;

    const vx = dt > 0.0001 ? (this.currentPos.x - prevX) / dt : 0;
    const vz = dt > 0.0001 ? (this.currentPos.y - prevZ) / dt : 0;
    this.velocity.lerp(new THREE.Vector2(vx, vz), 1 - Math.exp(-14 * dt));

    this.uniforms.uTime.value = elapsed;
    this.uniforms.uHover.value = this.hoverAmount;
    this.uniforms.uDrag.value = this.dragAmount;
    this.uniforms.uRustle.value = this.rustleAmount;
    this.uniforms.uPulseGlow.value = this.pulseGlowAmount;

    const cosR = Math.cos(-this.mesh.rotation.y);
    const sinR = Math.sin(-this.mesh.rotation.y);
    const localVx = this.velocity.x * cosR - this.velocity.y * sinR;
    const localVz = this.velocity.x * sinR + this.velocity.y * cosR;
    this.uniforms.uBend.value.set(
      THREE.MathUtils.clamp(-localVx * 0.032, -0.5, 0.5),
      THREE.MathUtils.clamp(-localVz * 0.032, -0.5, 0.5),
    );

    const airFactor = THREE.MathUtils.clamp((this.liftHeight - 0.05) / 0.19, 0, 1);
    const targetTiltX = THREE.MathUtils.clamp(localVz * 0.014, -0.09, 0.09) * this.dragAmount * airFactor + this.rustleTilt.x * 0.55;
    const targetTiltZ = THREE.MathUtils.clamp(-localVx * 0.014, -0.09, 0.09) * this.dragAmount * airFactor + this.rustleTilt.y * 0.55;
    this.mesh.rotation.x = THREE.MathUtils.lerp(this.mesh.rotation.x, targetTiltX, 0.26);
    this.mesh.rotation.z = THREE.MathUtils.lerp(this.mesh.rotation.z, targetTiltZ, 0.26);

    if (
      !this.isDragging &&
      !this.isExtracting &&
      !this.isHovered &&
      this.isOccluded &&
      this.hoverAmount < 0.01 &&
      this.dragAmount < 0.01
    ) {
      this.updateFreedomMask(null, false, null);
    }

    if (this.hasContent) {
      const pulse = 0.5 + 0.5 * Math.sin(elapsed * 1.45 + this.uniforms.uPhase.value);
      if (this.rippleMesh && this.rippleMat) {
        this.rippleMat.opacity = (0.14 + pulse * 0.1 + this.hoverAmount * 0.24 + this.pulseGlowAmount * 0.28) * this._subpageFade;
        const sc = 1 + pulse * 0.05 + this.hoverAmount * 0.1 + this.pulseGlowAmount * 0.12;
        this.rippleMesh.scale.set(sc, 1, sc);
        this.rippleMesh.rotation.y = elapsed * 0.1 + this.uniforms.uPhase.value;
      }
      if (this.starlightMesh && this.starlightMat) {
        this.starlightMat.opacity = (0.09 + pulse * 0.07 + this.hoverAmount * 0.22 + this.pulseGlowAmount * 0.26) * this._subpageFade;
        this.starlightMesh.rotation.y = -elapsed * 0.15 + this.uniforms.uPhase.value;
      }
    }

    this.syncTransforms(false);
  }

  syncTransforms(initial) {
    const restY = Math.max(this.getRestY(), this.propSupportBoostY);
    const safeHoverLift = this.isOccluded ? 0 : this.hoverAmount * SCENE_CONFIG.sheets.hoverLiftY * (1 - this.dragAmount);
    const totalLift = this.liftHeight + this.obstacleClearance + safeHoverLift + this.rustleAmount * 0.014;

    const drawX = this.currentPos.x + this.nudgeOffset.x;
    const drawZ = this.currentPos.y + this.nudgeOffset.y;

    this.mesh.position.set(drawX, restY + totalLift, drawZ);
    // 伪3D近大远小透视强化：书页抬起靠近镜头时产生自然的水平放大感
    const liftScale = 1 + totalLift * 0.052;
    this.mesh.scale.set(liftScale, 1, liftScale);

    const rot = this.mesh.rotation.y;
    this.uniforms.uSheetPose.value.set(drawX, drawZ, Math.cos(rot), Math.sin(rot));

    const liftRatio = THREE.MathUtils.clamp(totalLift / Math.max(0.01, SCENE_CONFIG.sheets.dragLiftY), 0, 2.2);
    const clampedLift = Math.min(liftRatio, 1);
    const hoverSpread = this.hoverAmount * (this.isOccluded ? 0.016 : 0.028);
    const shadowOffsetX = 0.022 + liftRatio * 0.16 + hoverSpread;
    const shadowOffsetZ = 0.018 + liftRatio * 0.13 + hoverSpread;
    const shadowY = Math.max(0.005, restY + SCENE_CONFIG.sheets.shadowOffsetY);

    this.shadowMesh.position.set(drawX + shadowOffsetX, shadowY, drawZ + shadowOffsetZ);
    const shadowScale = 1.0 + liftRatio * 0.1 + hoverSpread * 1.1;
    this.shadowMesh.scale.set(shadowScale, 1, shadowScale);
    this.material.opacity = this._subpageFade;
    this.shadowMaterial.opacity =
      Math.max(0.16, (this.isSpecialEntry ? 0.54 : 0.44) + hoverSpread * 1.4 - clampedLift * 0.2) * this._subpageFade;

    if (this.rippleMesh) {
      this.rippleMesh.position.set(drawX, restY + totalLift - 0.001, drawZ);
    }
    if (this.starlightMesh) {
      this.starlightMesh.position.set(drawX, restY + totalLift + 0.022, drawZ);
    }

    if (initial) {
      this.setStackIndex(this.stackIndex);
    }
  }

  dispose() {
    gsap.killTweensOf(this);
    gsap.killTweensOf(this.targetPos);
    gsap.killTweensOf(this.uniforms.uElevationTint.value);
    this.mesh.geometry.dispose();
    this.material.dispose();
    this.shadowMesh.geometry.dispose();
    this.shadowMaterial.dispose();
    if (this.rippleMesh) {
      this.rippleMesh.geometry.dispose();
      this.rippleMat.dispose();
    }
    if (this.starlightMesh) {
      this.starlightMesh.geometry.dispose();
      this.starlightMat.dispose();
    }
  }
}
