import * as THREE from 'three';
import gsap from 'gsap';
import { OC_SANCTUARY } from '../config/theme.js';
import { setObjectLayerPass } from '../scene/SceneManager.js';
import { sampleReliefHeight } from '../textures/alphaTrimTexture.js';

const CHAR_GRID_SEG_X = 44;
const CHAR_GRID_SEG_Z = 60;
const TOUCH_PULSE_HEIGHT = 0.026;

/**
 * 在人物局部坐标系 (lx, lz) 处采样软枕精确曲面高度，保证与软枕 3D 网格数学严格同源
 */
function evalCushionHeightAtLocal(lx, lz, cushionSpec) {
  if (!cushionSpec) return 0;
  const { cw, cd, ox, oz, rotY = 0, relief: cushionRelief = null } = cushionSpec;
  const dx = lx - ox;
  const dz = lz - oz;
  const cos = Math.cos(rotY);
  const sin = Math.sin(rotY);
  const cx = dx * cos - dz * sin;
  const cz = dx * sin + dz * cos;

  const halfW = cw * 0.5;
  const halfD = cd * 0.5;
  if (Math.abs(cx) > halfW || Math.abs(cz) > halfD) return 0;

  const u = cx / Math.max(0.01, cw) + 0.5;
  const v = 0.5 - cz / Math.max(0.01, cd);
  const relief = sampleReliefHeight(cushionRelief, u, v);
  if (cushionRelief && relief <= 0.001) return 0;

  const nx = cx / Math.max(0.01, halfW);
  const nz = cz / Math.max(0.01, halfD);
  const edgeAnchor = cushionRelief ? Math.min(1, relief * 2.1) : 1;
  const r2 = nx * nx + nz * nz;
  const cradle = Math.max(0, 1 - r2 * 0.72) * 0.088 - Math.exp(-r2 * 3.8) * 0.034;
  return Math.max(0.004, cradle * edgeAnchor + relief * 0.036);
}

function createDeformedCharGeometry(width, height, reliefData = null, standaloneCushionSpec = null) {
  const geo = new THREE.PlaneGeometry(width, height, CHAR_GRID_SEG_X, CHAR_GRID_SEG_Z);
  geo.rotateX(-Math.PI / 2);

  const pos = geo.attributes.position;
  const baseHeights = new Float32Array(pos.count);
  const chestWeights = new Float32Array(pos.count);
  const cushionOffsets = [
    [0, 0],
    [-0.045, 0],
    [0.045, 0],
    [0, -0.045],
    [0, 0.045],
  ];

  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const z = pos.getZ(i);
    const nx = x / Math.max(0.01, width * 0.5);
    const nz = z / Math.max(0.01, height * 0.5);

    const u = x / Math.max(0.01, width) + 0.5;
    const v = 0.5 - z / Math.max(0.01, height);
    const relief = sampleReliefHeight(reliefData, u, v);
    const edgeAnchor = reliefData ? Math.min(1, relief * 2.2) : 1;

    let totalH;
    if (standaloneCushionSpec) {
      let cY = 0;
      for (let s = 0; s < cushionOffsets.length; s++) {
        const sy = evalCushionHeightAtLocal(x + cushionOffsets[s][0], z + cushionOffsets[s][1], standaloneCushionSpec);
        if (sy > cY) cY = sy;
      }
      const headDist = Math.hypot(nx * 1.65, (nz + 0.76) * 2.8);
      const headBulge = Math.max(0, 1 - headDist * headDist) * 0.036;
      const bodyDist = Math.hypot(nx * 1.75, (nz - 0.05) * 1.15);
      const bodyBulge = Math.max(0, 1 - bodyDist * bodyDist) * 0.058;

      if (cY > 0.001) {
        totalH = cY + 0.018 + (headBulge + bodyBulge) * edgeAnchor + relief * 0.036;
      } else {
        totalH = (0.01 + headBulge + bodyBulge) * edgeAnchor + relief * 0.042;
      }
    } else {
      const pillowDist = Math.hypot(nx * 1.08, (nz + 0.58) * 2.2);
      const pillowBulge = Math.max(0, 1 - pillowDist * pillowDist) * 0.125;

      const bodyDist = Math.hypot(nx * 1.8, (nz + 0.02) * 1.12);
      const bodyBulge = Math.max(0, 1 - bodyDist * bodyDist) * 0.068;

      totalH = (0.008 + pillowBulge + bodyBulge) * edgeAnchor + relief * 0.055;
    }

    pos.setY(i, totalH);
    baseHeights[i] = totalH;

    const chestDist = Math.hypot(nx * 2.8, (nz + 0.2) * 3.1);
    chestWeights[i] = Math.exp(-chestDist * chestDist * 1.35) * Math.max(0.35, edgeAnchor);
  }
  geo.computeVertexNormals();
  return {
    geo,
    baseHeights,
    chestWeights,
    segX: CHAR_GRID_SEG_X,
    segZ: CHAR_GRID_SEG_Z,
  };
}

function createCushionGeometry(width, depth, reliefData = null) {
  const geo = new THREE.PlaneGeometry(width, depth, 32, 24);
  geo.rotateX(-Math.PI / 2);
  const pos = geo.attributes.position;
  const spec = { cw: width, cd: depth, ox: 0, oz: 0, rotY: 0, relief: reliefData };
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const z = pos.getZ(i);
    pos.setY(i, evalCushionHeightAtLocal(x, z, spec));
  }
  geo.computeVertexNormals();
  return geo;
}

/**
 * 中央沉睡 Origin Character (OC) 立体雕塑实体：
 * 归属第二渲染通道（Layer 2），具备轮廓 SDF 浮雕法线贴图、轮廓高密拱起、
 * 紧贴底层 Contact AO + 随四时太阳方向偏移的双层接触阴影。
 */
export class OriginCharacterCenterpiece {
  constructor(scene, initialCharPreset, initialOcAssets, initialTimePreset) {
    this.group = new THREE.Group();
    this.group.name = 'oc-centerpiece';
    this.userHidden = false;
    this.baseY = 0.024;
    this.touchPulse = 0;

    this.charWidth = 3.5;
    this.charHeight = 5.85;
    this._gridSegX = CHAR_GRID_SEG_X;
    this._gridSegZ = CHAR_GRID_SEG_Z;
    this._standaloneCushionSpec = null;
    this.charPreset = initialCharPreset;
    this.centerOffsetZ = initialCharPreset.centerOffsetZ ?? 0;
    this.ocAlphaMask = initialOcAssets.alphaMask;
    this.currentRotationY = initialCharPreset.rotationY ?? OC_SANCTUARY.rotationY;
    this.cushionBaseOffset = initialCharPreset.cushionOffset || [-0.18, -1.25];
    this.worldSunOffset = new THREE.Vector2(0.05, 0.035);
    this.collisionBounds = {
      x: OC_SANCTUARY.x,
      z: OC_SANCTUARY.z + this.centerOffsetZ,
      rx: initialCharPreset.collisionRadiusX ?? OC_SANCTUARY.collisionRadiusX,
      rz: initialCharPreset.collisionRadiusZ ?? OC_SANCTUARY.collisionRadiusZ,
    };
    this.cushionFootprint = null;

    const initialTint = initialTimePreset?.ocTint || '#fbf4e8';

    // 底层窄贴地 Contact AO（几何体自带单次平铺旋转，Mesh 不设 rotation.x）
    this.aoMaterial = new THREE.MeshBasicMaterial({
      map: initialOcAssets.dualShadow?.aoMap || initialOcAssets.contactShadowMap,
      transparent: true,
      opacity: 0.56,
      depthWrite: false,
    });
    this.aoShadowMesh = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), this.aoMaterial);
    this.aoShadowMesh.position.set(0, -0.003, 0);
    this.aoShadowMesh.renderOrder = 10;
    this.group.add(this.aoShadowMesh);

    // 随太阳方向联动的柔和投射阴影
    this.shadowMaterial = new THREE.MeshBasicMaterial({
      map: initialOcAssets.dualShadow?.castShadowMap || initialOcAssets.contactShadowMap,
      transparent: true,
      opacity: 0.44,
      depthWrite: false,
    });
    this.shadowMesh = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), this.shadowMaterial);
    this.shadowMesh.position.set(0.05, -0.005, 0.035);
    this.shadowMesh.renderOrder = 9;
    this.group.add(this.shadowMesh);

    // 独立软枕双层阴影（仅当角色开启 cushionEnabled 时显示）
    this.cushionAoMat = new THREE.MeshBasicMaterial({
      transparent: true,
      opacity: 0.52,
      depthWrite: false,
    });
    this.cushionAoMesh = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), this.cushionAoMat);
    this.cushionAoMesh.renderOrder = 9;
    this.cushionAoMesh.visible = false;
    this.group.add(this.cushionAoMesh);

    this.cushionShadowMat = new THREE.MeshBasicMaterial({
      transparent: true,
      opacity: 0.42,
      depthWrite: false,
    });
    this.cushionShadowMesh = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), this.cushionShadowMat);
    this.cushionShadowMesh.renderOrder = 8;
    this.cushionShadowMesh.visible = false;
    this.group.add(this.cushionShadowMesh);

    this.cushionMat = new THREE.MeshStandardMaterial({
      color: initialTint,
      normalScale: new THREE.Vector2(0.88, 0.88),
      transparent: true,
      alphaTest: 0.22,
      roughness: 0.92,
      metalness: 0.0,
      side: THREE.DoubleSide,
    });
    this.cushionMesh = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), this.cushionMat);
    this.cushionMesh.castShadow = false;
    this.cushionMesh.receiveShadow = true;
    this.cushionMesh.renderOrder = 18;
    this.cushionMesh.visible = false;
    this.group.add(this.cushionMesh);

    // 人物主呼吸浮雕立体网格
    this.material = new THREE.MeshStandardMaterial({
      map: initialOcAssets.texture,
      normalMap: initialOcAssets.relief?.normalMap || null,
      normalScale: new THREE.Vector2(0.42, 0.42),
      color: initialTint,
      transparent: true,
      alphaTest: 0.025,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
      roughness: 0.88,
      metalness: 0.01,
      side: THREE.DoubleSide,
    });
    this.mesh = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), this.material);
    this.mesh.castShadow = false;
    this.mesh.receiveShadow = true;
    this.mesh.renderOrder = 22;
    this.mesh.userData.isOcMesh = true;
    this.group.add(this.mesh);

    this.applyCharacterPreset(initialCharPreset, initialOcAssets);
    if (initialTimePreset?.lighting?.sunPos) {
      this.updateSunDirection(initialTimePreset.lighting.sunPos, true);
    }
    setObjectLayerPass(this.group, 2);
    scene.add(this.group);
  }

  _syncShadowOffsets() {
    const cos = Math.cos(this.currentRotationY);
    const sin = Math.sin(this.currentRotationY);
    const lx = this.worldSunOffset.x * cos - this.worldSunOffset.y * sin;
    const lz = this.worldSunOffset.x * sin + this.worldSunOffset.y * cos;
    this.shadowMesh.position.set(lx, -0.005, lz);
    if (this.cushionShadowMesh.visible) {
      const [ox, oz] = this.cushionBaseOffset;
      this.cushionShadowMesh.position.set(ox + lx * 0.95, -0.005, oz + lz * 0.95);
    }
  }

  updateSunDirection(sunPos, immediate = false) {
    if (!sunPos) return;
    const dirX = THREE.MathUtils.clamp(-sunPos[0] / Math.max(4, sunPos[1]), -0.85, 0.85) * 0.095;
    const dirZ = THREE.MathUtils.clamp(-sunPos[2] / Math.max(4, sunPos[1]), -0.85, 0.85) * 0.095;
    if (immediate) {
      this.worldSunOffset.set(dirX, dirZ);
      this._syncShadowOffsets();
      return;
    }
    gsap.killTweensOf(this.worldSunOffset);
    gsap.to(this.worldSunOffset, {
      x: dirX,
      y: dirZ,
      duration: 0.65,
      ease: 'power2.inOut',
      onUpdate: () => this._syncShadowOffsets(),
    });
  }

  applyCharacterPreset(charPreset, ocAssets) {
    this.charPreset = charPreset;
    this.centerOffsetZ = charPreset.centerOffsetZ ?? 0;
    this.currentRotationY = charPreset.rotationY ?? OC_SANCTUARY.rotationY;
    this.group.rotation.y = this.currentRotationY;
    this.group.position.set(OC_SANCTUARY.x, this.baseY, OC_SANCTUARY.z + this.centerOffsetZ);

    this.collisionBounds = {
      x: OC_SANCTUARY.x,
      z: OC_SANCTUARY.z + this.centerOffsetZ,
      rx: charPreset.collisionRadiusX ?? OC_SANCTUARY.collisionRadiusX,
      rz: charPreset.collisionRadiusZ ?? OC_SANCTUARY.collisionRadiusZ,
    };

    const worldLength = charPreset.worldLength || 5.85;
    const aspect = ocAssets.aspect || 0.72;
    this.charHeight = worldLength;
    this.charWidth = worldLength * aspect;
    this.ocAlphaMask = ocAssets.alphaMask;

    let standaloneCushionSpec = null;
    const hasStandaloneCushion = Boolean(ocAssets.isStandaloneCushion && ocAssets.cushionAsset);
    const cushionRotY = -0.03;
    if (hasStandaloneCushion) {
      const cw = charPreset.cushionWidth || 2.16;
      const cd = cw / Math.max(0.3, ocAssets.cushionAsset.aspect);
      const [ox, oz] = charPreset.cushionOffset || [-0.18, -1.25];
      this.cushionBaseOffset = [ox, oz];
      standaloneCushionSpec = {
        cw,
        cd,
        ox,
        oz,
        rotY: cushionRotY,
        relief: ocAssets.cushionAsset.relief || null,
      };
    }

    // 重建匹配实际宽高比、SDF 高度场及独立软枕曲面的立体网格
    const { geo, baseHeights, chestWeights, segX, segZ } = createDeformedCharGeometry(
      this.charWidth,
      this.charHeight,
      ocAssets.relief || null,
      standaloneCushionSpec,
    );
    this.mesh.geometry.dispose();
    this.mesh.geometry = geo;
    this.baseHeights = baseHeights;
    this.chestWeights = chestWeights;
    this._gridSegX = segX;
    this._gridSegZ = segZ;
    this._standaloneCushionSpec = standaloneCushionSpec;
    this.mesh.position.y = 0.0;

    this.material.map = ocAssets.texture;
    this.material.normalMap = ocAssets.relief?.normalMap || null;
    this.material.needsUpdate = true;

    const pScale = ocAssets.dualShadow?.shadowPlaneScale || 1.19;
    const aoGeo = new THREE.PlaneGeometry(this.charWidth * pScale, this.charHeight * pScale);
    aoGeo.rotateX(-Math.PI / 2);
    this.aoShadowMesh.geometry.dispose();
    this.aoShadowMesh.geometry = aoGeo;
    this.aoMaterial.map = ocAssets.dualShadow?.aoMap || ocAssets.contactShadowMap;
    this.aoMaterial.needsUpdate = true;

    const shadowGeo = new THREE.PlaneGeometry(this.charWidth * pScale * 1.04, this.charHeight * pScale * 1.04);
    shadowGeo.rotateX(-Math.PI / 2);
    this.shadowMesh.geometry.dispose();
    this.shadowMesh.geometry = shadowGeo;
    this.shadowMaterial.map = ocAssets.dualShadow?.castShadowMap || ocAssets.contactShadowMap;
    this.shadowMaterial.needsUpdate = true;

    if (hasStandaloneCushion && standaloneCushionSpec) {
      const { cw, cd, ox, oz } = standaloneCushionSpec;
      const cosR = Math.cos(this.currentRotationY);
      const sinR = Math.sin(this.currentRotationY);
      this.cushionFootprint = {
        id: 'oc-cushion-keepout',
        x: OC_SANCTUARY.x + ox * cosR + oz * sinR,
        z: OC_SANCTUARY.z + this.centerOffsetZ - ox * sinR + oz * cosR,
        rotY: this.currentRotationY + cushionRotY,
        hx: cw * 0.5,
        hz: cd * 0.5,
      };

      this.cushionMesh.geometry.dispose();
      this.cushionMesh.geometry = createCushionGeometry(cw, cd, ocAssets.cushionAsset.relief || null);
      this.cushionMesh.position.set(ox, 0.0, oz);
      this.cushionMesh.rotation.y = cushionRotY;
      this.cushionMat.map = ocAssets.cushionAsset.texture;
      this.cushionMat.normalMap = ocAssets.cushionAsset.relief?.normalMap || null;
      this.cushionMat.needsUpdate = true;
      this.cushionMesh.visible = true;

      const cScale = ocAssets.cushionAsset.dualShadow?.shadowPlaneScale || 1.19;
      const caGeo = new THREE.PlaneGeometry(cw * cScale, cd * cScale);
      caGeo.rotateX(-Math.PI / 2);
      this.cushionAoMesh.geometry.dispose();
      this.cushionAoMesh.geometry = caGeo;
      this.cushionAoMesh.position.set(ox, -0.002, oz);
      this.cushionAoMesh.rotation.y = cushionRotY;
      this.cushionAoMat.map = ocAssets.cushionAsset.dualShadow?.aoMap || ocAssets.cushionAsset.contactShadowMap;
      this.cushionAoMat.needsUpdate = true;
      this.cushionAoMesh.visible = true;

      const csGeo = new THREE.PlaneGeometry(cw * cScale * 1.04, cd * cScale * 1.04);
      csGeo.rotateX(-Math.PI / 2);
      this.cushionShadowMesh.geometry.dispose();
      this.cushionShadowMesh.geometry = csGeo;
      this.cushionShadowMesh.rotation.y = cushionRotY;
      this.cushionShadowMat.map = ocAssets.cushionAsset.dualShadow?.castShadowMap || ocAssets.cushionAsset.contactShadowMap;
      this.cushionShadowMat.needsUpdate = true;
      this.cushionShadowMesh.visible = true;
    } else {
      this.cushionFootprint = null;
      this.cushionMesh.visible = false;
      this.cushionAoMesh.visible = false;
      this.cushionShadowMesh.visible = false;
    }

    this._syncShadowOffsets();
  }

  setUserVisible(visible) {
    this.userHidden = !visible;
    this.group.visible = Boolean(visible);
  }

  getCollisionBounds() {
    if (this.userHidden) return null;
    return this.collisionBounds;
  }

  getCushionFootprint() {
    if (this.userHidden) return null;
    return this.cushionFootprint;
  }

  setLightingTint(hexColor, immediate = false) {
    const target = new THREE.Color(hexColor);
    if (immediate) {
      this.material.color.copy(target);
      this.cushionMat.color.copy(target);
      return;
    }
    gsap.killTweensOf([this.material.color, this.cushionMat.color]);
    gsap.to(this.material.color, {
      r: target.r,
      g: target.g,
      b: target.b,
      duration: 0.55,
      ease: 'power2.out',
    });
    gsap.to(this.cushionMat.color, {
      r: target.r,
      g: target.g,
      b: target.b,
      duration: 0.55,
      ease: 'power2.out',
    });
  }

  isOpaqueAtUv(uv) {
    if (!uv || !this.ocAlphaMask) return false;
    const { width, height, data } = this.ocAlphaMask;
    const px = Math.max(0, Math.min(width - 1, Math.floor(uv.x * width)));
    const py = Math.max(0, Math.min(height - 1, Math.floor((1 - uv.y) * height)));
    return data[py * width + px] === 1;
  }

  _worldToLocalAndUv(wx, wz) {
    const dx = wx - OC_SANCTUARY.x;
    const dz = wz - (OC_SANCTUARY.z + this.centerOffsetZ);
    const cos = Math.cos(this.currentRotationY);
    const sin = Math.sin(this.currentRotationY);
    const lx = dx * cos - dz * sin;
    const lz = dx * sin + dz * cos;
    const u = lx / Math.max(0.1, this.charWidth) + 0.5;
    const v = 0.5 - lz / Math.max(0.1, this.charHeight);
    return { lx, lz, u, v };
  }

  isOpaqueAtWorld(wx, wz) {
    if (this.userHidden) return false;
    const { u, v } = this._worldToLocalAndUv(wx, wz);
    if (u < 0 || u > 1 || v < 0 || v > 1) return false;
    return this.isOpaqueAtUv({ x: u, y: v });
  }

  /**
   * 采样世界坐标 (wx, wz) 处人物立绘及独立软枕的 3D 表面世界 Y 高度（包含呼吸起伏安全包络）。
   * 若该点不在可见人物/软枕实体轮廓内，返回 null。
   */
  sampleSurfaceYAtWorld(wx, wz) {
    if (this.userHidden || !Number.isFinite(wx) || !Number.isFinite(wz)) return null;
    const { lx, lz, u, v } = this._worldToLocalAndUv(wx, wz);

    let localMax = -Infinity;
    if (
      u >= 0 &&
      u <= 1 &&
      v >= 0 &&
      v <= 1 &&
      this.baseHeights &&
      this.chestWeights &&
      (!this.ocAlphaMask || this.isOpaqueAtUv({ x: u, y: v }))
    ) {
      const segX = Math.max(1, this._gridSegX || CHAR_GRID_SEG_X);
      const segZ = Math.max(1, this._gridSegZ || CHAR_GRID_SEG_Z);
      const gx = THREE.MathUtils.clamp(u, 0, 1) * segX;
      const gz = THREE.MathUtils.clamp(1 - v, 0, 1) * segZ;
      const ix0 = Math.min(segX - 1, Math.floor(gx));
      const ix1 = ix0 + 1;
      const tx = gx - ix0;
      const iz0 = Math.min(segZ - 1, Math.floor(gz));
      const iz1 = iz0 + 1;
      const tz = gz - iz0;
      const stride = segX + 1;
      const i00 = iz0 * stride + ix0;
      const i10 = iz0 * stride + ix1;
      const i01 = iz1 * stride + ix0;
      const i11 = iz1 * stride + ix1;

      const baseH =
        (this.baseHeights[i00] * (1 - tx) + this.baseHeights[i10] * tx) * (1 - tz) +
        (this.baseHeights[i01] * (1 - tx) + this.baseHeights[i11] * tx) * tz;
      const chestW =
        (this.chestWeights[i00] * (1 - tx) + this.chestWeights[i10] * tx) * (1 - tz) +
        (this.chestWeights[i01] * (1 - tx) + this.chestWeights[i11] * tx) * tz;
      const breathSafe = OC_SANCTUARY.breathingAmplitude + Math.max(0, this.touchPulse || 0) * TOUCH_PULSE_HEIGHT;
      localMax = Math.max(localMax, baseH + breathSafe * chestW);
    }

    if (this.cushionMesh?.visible && this._standaloneCushionSpec) {
      const cushionH = evalCushionHeightAtLocal(lx, lz, this._standaloneCushionSpec);
      if (cushionH > 0) {
        localMax = Math.max(localMax, cushionH);
      }
    }

    return localMax > -Infinity ? this.baseY + localMax : null;
  }

  triggerGentleTouch() {
    gsap.killTweensOf(this, 'touchPulse');
    this.touchPulse = 0;
    gsap.to(this, {
      touchPulse: 1,
      duration: 0.36,
      ease: 'power2.out',
      onComplete: () => {
        gsap.to(this, {
          touchPulse: 0,
          duration: 1.15,
          ease: 'power2.inOut',
        });
      },
    });
  }

  snapToSupportSurface(sheets) {
    let maxSupport = 0.018;
    for (let i = 0; i < sheets.length; i++) {
      const s = sheets[i];
      if (s.isSpecialEntry) continue;
      if (Math.hypot(s.homePosition.x - OC_SANCTUARY.x, s.homePosition.z - OC_SANCTUARY.z) < 2.2) {
        maxSupport = Math.max(maxSupport, s.getRestY());
      }
    }
    this.baseY = maxSupport + 0.008;
    this.group.position.y = this.baseY;
  }

  update(elapsed) {
    const baseBreath = (0.5 + 0.5 * Math.sin(elapsed * 1.35)) * OC_SANCTUARY.breathingAmplitude;
    const extraBreath = this.touchPulse * TOUCH_PULSE_HEIGHT;
    const pos = this.mesh.geometry.attributes.position;
    if (pos && this.chestWeights && this.baseHeights) {
      for (let i = 0; i < pos.count; i++) {
        const w = this.chestWeights[i];
        if (w > 0.01) {
          pos.setY(i, this.baseHeights[i] + (baseBreath + extraBreath) * w);
        }
      }
      pos.needsUpdate = true;
    }
    this.material.emissive.set('#6e4c1d');
    this.material.emissiveIntensity = this.touchPulse * 0.14;
  }

  dispose() {
    this.group.traverse((obj) => {
      if (obj.isMesh) {
        obj.geometry?.dispose();
        obj.material?.dispose();
      }
    });
  }
}
