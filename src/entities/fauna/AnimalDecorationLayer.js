import * as THREE from 'three';
import { resolvePublicUrl } from '../../config/publicUrl.js';
import { DEFAULT_FAUNA_PREFS, sanitizeFaunaPrefs } from '../../config/faunaPrefsContract.js';
import { BUTTERFLY_SPECS, SCHOOL, butterflyPoseAt, schoolPose } from './faunaMotion.js';
import { FEATHER_SPECS, FeatherAerodynamicsSystem } from './featherAerodynamics.js';
import { RoseKoi } from './RoseKoi.js';
import { GlowMotes } from './GlowMotes.js';
import { WaterCausticsOverlay } from './WaterCausticsOverlay.js';

const FAUNA_ASSET_URLS = Object.freeze({
  fishSkin: '/assets/fauna/fish-skin-v4.png',
  fishFin: '/assets/fauna/fish-fin-v2.png',
  wingFeatherAtlas: '/assets/fauna/wing-feather.png',
});

/**
 * 随四时光照（清晨 / 下午 / 黄昏 / 夜晚）动态演化的泛光与深海水波配色方案
 */
const FAUNA_TIME_MOODS = Object.freeze({
  morning: {
    fishGlowMult: 0.92,
    butterflyGlowMult: 0.96,
    featherEmissive: 0.14,
    rimTint: '#e8f8ff',
    fishCausticsColor: '#b8f6ff',
    floorCausticsA: '#24d6c8',
    floorCausticsB: '#48b4ff',
    floorCausticsOpacity: 0.38,
    moteOpacity: 0.48,
    moteTint: '#dff4ff',
    shadowColor: '#26202b',
    shadowMult: 0.88,
  },
  afternoon: {
    fishGlowMult: 1.08,
    butterflyGlowMult: 1.12,
    featherEmissive: 0.16,
    rimTint: '#fff2e4',
    fishCausticsColor: '#a8f0ff',
    floorCausticsA: '#1ec8e8',
    floorCausticsB: '#ffaa3b',
    floorCausticsOpacity: 0.42,
    moteOpacity: 0.58,
    moteTint: '#ffd6ea',
    shadowColor: '#241b1e',
    shadowMult: 1.0,
  },
  dusk: {
    fishGlowMult: 1.38,
    butterflyGlowMult: 1.48,
    featherEmissive: 0.24,
    rimTint: '#ffd2ae',
    fishCausticsColor: '#ffd4a2',
    floorCausticsA: '#ffb838',
    floorCausticsB: '#ff7034',
    floorCausticsOpacity: 0.38,
    moteOpacity: 0.72,
    moteTint: '#ffc898',
    shadowColor: '#1f131b',
    shadowMult: 0.92,
  },
  night: {
    fishGlowMult: 1.72,
    butterflyGlowMult: 1.92,
    featherEmissive: 0.3,
    rimTint: '#b4deff',
    fishCausticsColor: '#76dcff',
    floorCausticsA: '#52d2ff',
    floorCausticsB: '#409cff',
    floorCausticsOpacity: 0.44,
    moteOpacity: 0.88,
    moteTint: '#9ed8ff',
    shadowColor: '#0e0d1a',
    shadowMult: 0.72,
  },
});

export function getSceneWaterCausticsMood(timePreset) {
  const id = (typeof timePreset === 'string' ? timePreset : timePreset?.id) || 'afternoon';
  const mood = FAUNA_TIME_MOODS[id] || FAUNA_TIME_MOODS.afternoon;
  return {
    colorA: mood.floorCausticsA,
    colorB: mood.floorCausticsB,
    opacity: mood.floorCausticsOpacity,
  };
}

function createSurface(n, m, sample) {
  const positions = [];
  const uvs = [];
  const indices = [];
  for (let i = 0; i <= n; i++) {
    for (let j = 0; j <= m; j++) {
      positions.push(...sample(i / n, j / m));
      uvs.push(i / n, j / m);
    }
  }
  for (let i = 0; i < n; i++) {
    for (let j = 0; j < m; j++) {
      const a = i * (m + 1) + j;
      const b = a + m + 1;
      indices.push(a, b, a + 1, b, b + 1, a + 1);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  g.setIndex(indices);
  g.computeVertexNormals();
  g.userData.rest = Float32Array.from(positions);
  return g;
}

function createAtlasSurface(rect, width, length, wingSide = 0, segU = 20, segV = 14, shapeFn = null) {
  const g = createSurface(segU, segV, (u, v) => {
    let x = wingSide ? u * width * wingSide : (u - 0.5) * width;
    let z = (v - 0.5) * length;
    if (shapeFn) {
      const res = shapeFn(u, v, x, z, wingSide);
      x = res[0];
      z = res[1];
    }
    return [x, 0, z];
  });
  const uv = g.attributes.uv;
  for (let i = 0; i < uv.count; i++) {
    const u = uv.getX(i);
    const v = uv.getY(i);
    uv.setXY(i, rect[0] + u * rect[2], 1 - rect[1] - v * rect[3]);
  }
  return g;
}

/**
 * 为不同品种的蝴蝶构造差异化翼面轮廓（宽展蓝闪蝶 / 燕尾凤蝶 / 柔弧丝蛾蝶 / 轻盈透翼蝶）
 */
function createButterflyWingGeometry(species, wingSide) {
  const rect = wingSide < 0 ? [0.75, 0.17, -0.25, 0.65] : [0.75, 0.17, 0.25, 0.65];
  if (species === 'swallowtail') {
    return createAtlasSurface(rect, 0.74, 1.38, wingSide, 12, 10, (u, v, x, z, s) => {
      // 后翅末端拉出精致燕尾纤弧，前翅外缘微微上扬
      const foreLift = Math.max(0, 0.45 - v) * u * 0.16;
      const tailSpur = Math.pow(Math.max(0, (v - 0.66) / 0.34), 1.7) * Math.sin(Math.min(1, u) * Math.PI) * 0.34;
      const narrowWaist = 1 - 0.16 * Math.exp(-Math.pow((v - 0.56) * 5.2, 2));
      return [x * narrowWaist + s * foreLift * 0.45, z - foreLift + tailSpur];
    });
  }
  if (species === 'morpho') {
    return createAtlasSurface(rect, 0.84, 1.24, wingSide, 12, 10, (u, v, x, z) => {
      // 宽阔圆润闪蝶双翼，带微柔波浪外缘
      const fan = 1 + 0.14 * Math.sin(v * Math.PI);
      const scallop = 1 + 0.035 * Math.sin(v * Math.PI * 5) * u;
      return [x * fan * scallop, z * (0.94 + 0.08 * u)];
    });
  }
  if (species === 'silkMoth') {
    return createAtlasSurface(rect, 0.8, 1.12, wingSide, 12, 10, (u, v, x, z) => {
      // 上宽下圆的柔粉/珊瑚丝翼蝶形态
      const upperBroad = 1 + 0.18 * (1 - v) * u;
      return [x * upperBroad, z * 0.92 - 0.06 * u * (1 - v)];
    });
  }
  if (species === 'glasswing') {
    return createAtlasSurface(rect, 0.68, 1.06, wingSide, 12, 10, (u, v, x, z) => {
      // 纤巧修长玻璃透翼
      const sleek = 0.88 + 0.16 * Math.sin(v * Math.PI * 0.9);
      return [x * sleek, z * (0.96 - 0.08 * u)];
    });
  }
  return createAtlasSurface(rect, 0.72, 1.24, wingSide, 12, 10);
}

/**
 * 构造柔和虚化高斯投影材质（无硬边缘轮廓，高度越高投影越宽越淡）
 * shapeMode: 0 = 游鱼水滴软影, 1 = 蝴蝶柔雾软影, 2 = 羽毛细长轻影
 */
function createSoftShadowMaterial(shapeMode = 0) {
  return new THREE.ShaderMaterial({
    uniforms: {
      uColor: { value: new THREE.Color('#241b1e') },
      uOpacity: { value: 0.22 },
      uShapeMode: { value: shapeMode },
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
      uniform float uShapeMode;
      varying vec2 vUv;
      void main() {
        if (uOpacity <= 0.002) discard;
        vec2 p = vUv * 2.0 - 1.0;
        float alpha = 0.0;
        if (uShapeMode < 0.5) {
          // 游鱼柔和流线云影：头部略饱满、尾部舒展淡出，彻底无硬轮廓
          float taper = mix(0.68, 1.12, smoothstep(-0.85, 0.55, p.x));
          vec2 q = vec2(p.x * 1.05, p.y / max(0.35, taper));
          float r2 = dot(q, q);
          float bodyCloud = exp(-r2 * 3.15);
          // 尾部极柔和虚化拖影
          vec2 tailQ = vec2((p.x + 0.42) * 1.35, p.y * 1.15);
          float tailCloud = exp(-dot(tailQ, tailQ) * 3.8) * 0.55;
          alpha = max(bodyCloud, tailCloud) * (1.0 - smoothstep(0.45, 1.0, length(p)));
        } else if (uShapeMode < 1.5) {
          // 蝴蝶朦胧双翼虚影
          float leftLobe = exp(-dot(p - vec2(-0.24, 0.0), p - vec2(-0.24, 0.0)) * 4.4);
          float rightLobe = exp(-dot(p - vec2(0.24, 0.0), p - vec2(0.24, 0.0)) * 4.4);
          alpha = clamp((leftLobe + rightLobe) * 0.68, 0.0, 1.0) * (1.0 - smoothstep(0.42, 1.0, length(p)));
        } else {
          // 羽毛柔和贴纸轻影
          vec2 q = vec2(p.x * 1.45, p.y * 0.96);
          alpha = exp(-dot(q, q) * 3.8) * (1.0 - smoothstep(0.45, 1.0, length(p)));
        }
        float outA = alpha * uOpacity;
        if (outA < 0.002) discard;
        gl_FragColor = vec4(uColor, outA);
      }
    `,
    transparent: true,
    depthWrite: false,
    depthTest: false,
  });
}

function deformGeometryY(geometry, computeY) {
  const p = geometry.attributes.position;
  const rest = geometry.userData.rest;
  for (let i = 0; i < p.count; i++) {
    const k = i * 3;
    const x = rest[k];
    const z = rest[k + 2];
    p.setXYZ(i, x, computeY(x, z), z);
  }
  p.needsUpdate = true;
  geometry.computeVertexNormals();
  geometry.computeBoundingSphere();
}

function addMesh(geometry, material, parent) {
  const obj = new THREE.Mesh(geometry, material);
  obj.castShadow = false;
  obj.receiveShadow = true;
  parent.add(obj);
  return obj;
}

async function loadFaunaTexture(loader, relativeUrl, maxAniso) {
  const tex = await loader.loadAsync(resolvePublicUrl(relativeUrl));
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = Math.min(8, Math.max(1, maxAniso || 1));
  return tex;
}

/**
 * 正式主场景动物装饰层与深海水波幻想系统：
 * - 10 席形态配色各异的锦鲤（大鱼领游、小鱼紧凑尾随，左高右低潜入右侧叶底，带随高度增强的水波焦散）
 * - 14 席多品种精致小蝴蝶（不同翅型、配色与随昼夜变化的柔光）
 * - 2 根常态静置、受书页/书本掠过气流驱动的空气动力学羽毛
 * - 地面深海水波焦散层 + 柔和虚化高斯地面投影（无锐利剪影硬边）
 */
export class AnimalDecorationLayer {
  constructor(scene, options = {}) {
    this.scene = scene;
    this.sampleRestY = typeof options.sampleRestY === 'function' ? options.sampleRestY : null;
    this.root = new THREE.Group();
    this.root.name = 'animal-decoration-layer';
    this.root.visible = true;

    this.school = [];
    this.fishShadows = [];
    this.butterflies = [];
    this.butterflyShadows = [];
    this.feathers = [];
    this.featherMeshes = [];
    this.featherShadows = [];
    this.featherAero = new FeatherAerodynamicsSystem(FEATHER_SPECS);
    this.motes = null;
    this.causticsOverlay = null;

    this.textures = [];
    this.materials = [];
    this.featherMaterials = [];
    this._shadowGeo = null;

    this.prefs = sanitizeFaunaPrefs(DEFAULT_FAUNA_PREFS);
    this._floraLayout = 'right';
    this._sunPos = new THREE.Vector3(-5.2, 10.4, -2.8);
    this._loaded = false;
    this._loadPromise = null;
    this._disposed = false;
    this._atmosphereGlowEnabled = true;
    this._useExternalSceneCaustics = Boolean(options.useExternalSceneCaustics);
    this._mood = FAUNA_TIME_MOODS.afternoon;
    this._swimTime = 0;
    this._reducedMotion =
      typeof window !== 'undefined' &&
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  }

  isVisible() {
    return (
      this._loaded &&
      !this._disposed &&
      (this.prefs.showFish || this.prefs.showButterflies || this.prefs.showFeathers || this.prefs.showCaustics)
    );
  }

  hasVisibleFeathers() {
    return this._loaded && !this._disposed && this.prefs.showFeathers;
  }

  async load(renderer, initialTimePreset = null, initialPrefs = null) {
    if (this._disposed) return false;
    if (this._loaded) return true;
    if (this._loadPromise) return this._loadPromise;

    const maxAniso = renderer?.capabilities?.getMaxAnisotropy?.() || 8;
    const loader = new THREE.TextureLoader();

    const runLoad = async () => {
      const settled = await Promise.allSettled([
        loadFaunaTexture(loader, FAUNA_ASSET_URLS.fishSkin, maxAniso),
        loadFaunaTexture(loader, FAUNA_ASSET_URLS.fishFin, maxAniso),
        loadFaunaTexture(loader, FAUNA_ASSET_URLS.wingFeatherAtlas, maxAniso),
      ]);

      const rejected = settled.find((item) => item.status === 'rejected');
      if (this._disposed || rejected) {
        for (let i = 0; i < settled.length; i++) {
          if (settled[i].status === 'fulfilled') {
            settled[i].value?.dispose?.();
          }
        }
        if (this._disposed) return false;
        throw rejected.reason || new Error('Failed to load fauna textures');
      }

      const [skinTex, finTex, atlasTex] = settled.map((item) => item.value);
      this.textures.push(skinTex, finTex, atlasTex);
      this._buildEntities(skinTex, finTex, atlasTex);
      this.motes?.setPixelRatio?.(renderer?.getPixelRatio?.() || 1);
      this.scene.add(this.root);
      this._loaded = true;

      this.featherAero.reset(this.sampleRestY);
      if (initialPrefs) {
        this.setPreferences(initialPrefs);
      }
      if (initialTimePreset) {
        this.applyTimePreset(initialTimePreset);
      } else {
        this._syncAppearance();
      }
      this.update(0, 0, []);
      return true;
    };

    this._loadPromise = runLoad().finally(() => {
      this._loadPromise = null;
    });
    return this._loadPromise;
  }

  _createSoftShadowPlane(shapeMode, renderOrder = 14, options = {}) {
    const { layerPass = 1, depthTest = false } = options;
    const mat = createSoftShadowMaterial(shapeMode);
    mat.depthTest = Boolean(depthTest);
    this.materials.push(mat);
    const plane = new THREE.Mesh(this._shadowGeo, mat);
    plane.renderOrder = renderOrder;
    plane.layers.set(layerPass);
    plane.frustumCulled = false;
    this.root.add(plane);
    return plane;
  }

  _buildEntities(skinTex, finTex, atlasTex) {
    const own = (mat) => {
      this.materials.push(mat);
      return mat;
    };

    this._shadowGeo = new THREE.PlaneGeometry(1, 1);
    this._shadowGeo.rotateX(-Math.PI / 2);

    // 1. 地面深海水波焦散层（Layer 1 末端，位于地板与底层纸海之上、Layer 2 人物与古籍之下）
    this.causticsOverlay = new WaterCausticsOverlay();
    this.root.add(this.causticsOverlay);

    // 2. 领游—尾随多形态配色锦鲤群（10 席，随 fishCount 开关显隐）
    this.school = SCHOOL.map((lane) => {
      const fish = new RoseKoi(skinTex, finTex, lane.detail, lane);
      fish.scale.setScalar(lane.scale);
      fish.traverse((o) => {
        o.layers.set(0);
        o.layers.enable(4);
      });
      this.materials.push(...fish.materials);
      return fish;
    });
    this.root.add(...this.school);
    this.fishShadows = this.school.map(() => this._createSoftShadowPlane(0, 4001));

    // 3. 14 席多品种小巧荧光蝴蝶（共享基础几何，按品种构造不同翅型与着色器荧光）
    const sharedBodyGeo = new THREE.CapsuleGeometry(0.032, 0.28, 4, 8);
    sharedBodyGeo.rotateX(Math.PI / 2);
    const sharedHeadGeo = new THREE.SphereGeometry(0.044, 10, 8);
    sharedHeadGeo.translate(0, 0, -0.19);
    const antennaGeos = [-1, 1].map((s) => {
      const curve = new THREE.QuadraticBezierCurve3(
        new THREE.Vector3(s * 0.018, 0.018, -0.19),
        new THREE.Vector3(s * 0.11, 0.1, -0.31),
        new THREE.Vector3(s * 0.1, 0.07, -0.41),
      );
      return new THREE.TubeGeometry(curve, 8, 0.0055, 4, false);
    });
    const darkBodyMat = own(new THREE.MeshStandardMaterial({ color: '#2f2128', roughness: 0.72 }));

    const wingGeoCache = new Map();
    const getWingGeo = (species, side) => {
      const key = `${species}:${side}`;
      if (!wingGeoCache.has(key)) {
        wingGeoCache.set(key, createButterflyWingGeometry(species, side));
      }
      return wingGeoCache.get(key);
    };

    this.butterflies = BUTTERFLY_SPECS.map((sp) => {
      const group = new THREE.Group();
      group.name = sp.id;
      group.rotation.order = 'YXZ';
      const uniforms = {
        uWingPhase: { value: 0 },
        uBfGlow: { value: 1.0 },
        uAccentColor: { value: new THREE.Color(sp.accentTint) },
        uGlowColor: { value: new THREE.Color(sp.emissive) },
        uMoodRimTint: { value: new THREE.Color('#ffffff') },
      };

      const isGlass = sp.species === 'glasswing';
      const wingMat = own(
        new THREE.MeshStandardMaterial({
          map: atlasTex,
          side: THREE.DoubleSide,
          alphaTest: isGlass ? 0.34 : 0.44,
          transparent: isGlass,
          opacity: isGlass ? 0.84 : 1.0,
          roughness: 0.9,
          metalness: 0.04,
          color: sp.wingTint,
          emissiveMap: atlasTex,
          emissive: sp.emissive,
          emissiveIntensity: 0.48,
        }),
      );
      wingMat.onBeforeCompile = (shader) => {
        Object.assign(shader.uniforms, uniforms);
        shader.vertexShader = shader.vertexShader
          .replace(
            '#include <common>',
            `#include <common>
            uniform float uWingPhase;
            varying vec2 vWingLocal;`,
          )
          .replace(
            '#include <begin_vertex>',
            `#include <begin_vertex>
            vWingLocal = position.xz;
            float wingSpan = abs(position.x);
            transformed.y += 0.10 * wingSpan * wingSpan + sin(uWingPhase - wingSpan * 2.2) * 0.068 * wingSpan * wingSpan;`,
          );

        shader.fragmentShader = shader.fragmentShader
          .replace(
            '#include <common>',
            `#include <common>
            uniform float uBfGlow;
            uniform vec3 uAccentColor;
            uniform vec3 uGlowColor;
            uniform vec3 uMoodRimTint;
            varying vec2 vWingLocal;`,
          )
          .replace(
            '#include <color_fragment>',
            `#include <color_fragment>
            float spanNorm = clamp(abs(vWingLocal.x) / 0.78, 0.0, 1.0);
            float radialEdge = smoothstep(0.32, 0.96, spanNorm);
            diffuseColor.rgb = mix(diffuseColor.rgb, uAccentColor, radialEdge * 0.48);
            // 精致微光眼斑
            float spotD = length(vec2(abs(vWingLocal.x) - 0.44, vWingLocal.y + 0.14));
            float spot = exp(-spotD * spotD * 42.0);
            diffuseColor.rgb = mix(diffuseColor.rgb, vec3(1.0, 0.98, 0.92), spot * 0.42);`,
          )
          .replace(
            '#include <opaque_fragment>',
            `
            float spanRim = pow(clamp(abs(vWingLocal.x) / 0.78, 0.0, 1.0), 1.65);
            float spotGlowD = length(vec2(abs(vWingLocal.x) - 0.44, vWingLocal.y + 0.14));
            float spotGlow = exp(-spotGlowD * spotGlowD * 36.0);
            vec3 wingGlowCol = uGlowColor * uMoodRimTint;
            outgoingLight += uBfGlow * wingGlowCol * (0.24 + spanRim * 0.92 + spotGlow * 0.75);
            #include <opaque_fragment>
          `,
          );
      };
      wingMat.customProgramCacheKey = () => `fauna-butterfly-wing-${sp.species}-v2`;

      const wings = [-1, 1].map((side) => addMesh(getWingGeo(sp.species, side), wingMat, group));
      addMesh(sharedBodyGeo, darkBodyMat, group);
      addMesh(sharedHeadGeo, darkBodyMat, group);
      antennaGeos.forEach((ag) => addMesh(ag, darkBodyMat, group));

      group.traverse((o) => {
        o.layers.set(0);
        o.layers.enable(4);
      });
      this.root.add(group);
      return { spec: sp, group, wings, wingMat, uniforms };
    });
    this.butterflyShadows = this.butterflies.map(() => this._createSoftShadowPlane(1, 4002));

    // 4. 静置与气流被动运动羽毛
    this.featherMaterials = [];
    this.feathers = [];
    this.featherMeshes = [];
    for (let i = 0; i < FEATHER_SPECS.length; i++) {
      const spec = FEATHER_SPECS[i];
      const featherRoot = new THREE.Group();
      featherRoot.name = spec.id;
      featherRoot.rotation.order = 'YXZ';
      featherRoot.scale.setScalar(spec.scale);

      const mat = own(
        new THREE.MeshStandardMaterial({
          map: atlasTex,
          alphaTest: 0.4,
          side: THREE.DoubleSide,
          roughness: 1,
          metalness: 0,
          color: spec.color,
          emissiveMap: atlasTex,
          emissive: spec.emissive,
          emissiveIntensity: this._mood.featherEmissive,
        }),
      );
      this.featherMaterials.push(mat);

      const featherMesh = addMesh(createAtlasSurface([0.08, 0.015, 0.34, 0.97], 0.66, 1.65), mat, featherRoot);
      featherRoot.traverse((o) => {
        o.layers.set(0);
        o.layers.enable(4);
      });
      this.feathers.push(featherRoot);
      this.featherMeshes.push(featherMesh);
      this.root.add(featherRoot);
    }
    // 羽毛投影位于 Layer 4 且开启深度测试（renderOrder=-10 保证在鱼鳍/透明蝶翼/羽毛之前绘制），
    // 使羽毛停靠或掠过 Layer 2 人物与 Layer 3 上层书页时，阴影可自然投射在人物表面而不穿透更高物体
    this.featherShadows = this.feathers.map(() =>
      this._createSoftShadowPlane(2, -10, { layerPass: 4, depthTest: true }),
    );

    // 5. 柔光微尘（仅渲染于 Pass 4）
    this.motes = new GlowMotes();
    this.materials.push(this.motes.material);
    this.motes.layers.set(4);
    this.root.add(this.motes);
  }

  _applyFeatherDeform(index, state) {
    const spec = FEATHER_SPECS[index];
    const geom = this.featherMeshes[index]?.geometry;
    if (!geom) return;
    const arch = spec.restArch;
    const bend = state.rachisBend;
    const flutter = state.flutterAmp;
    const phase = state.flutterPhase;

    deformGeometryY(geom, (x, z) => {
      const restCurve = arch * (0.28 * z * z + 0.14 * Math.abs(x));
      const activeLift = bend * (0.55 * z * z + 0.25 * (z + 0.82)) + flutter * Math.sin(phase + z * 2.8) * (z + 0.85);
      return restCurve + activeLift;
    });
  }

  setPreferences(partial = {}) {
    if (partial && typeof partial.floraLayout === 'string') {
      this._floraLayout = partial.floraLayout;
    }
    this.prefs = sanitizeFaunaPrefs({ ...this.prefs, ...partial });
    this._syncAppearance();
  }

  setVisible(visible) {
    const on = Boolean(visible);
    this.setPreferences({ showFish: on, showButterflies: on, showFeathers: on, showCaustics: on });
  }

  setAtmosphereGlow(enabled) {
    this._atmosphereGlowEnabled = Boolean(enabled);
    this._syncAppearance();
  }

  setUseExternalSceneCaustics(enabled) {
    const next = Boolean(enabled);
    if (this._useExternalSceneCaustics === next) return;
    this._useExternalSceneCaustics = next;
    this._syncAppearance();
  }

  setPixelRatio(pixelRatio) {
    this.motes?.setPixelRatio?.(pixelRatio);
  }

  applyTimePreset(timePreset) {
    const id = (typeof timePreset === 'string' ? timePreset : timePreset?.id) || 'afternoon';
    this._mood = FAUNA_TIME_MOODS[id] || FAUNA_TIME_MOODS.afternoon;
    const sunPos = timePreset?.lighting?.sunPos;
    if (Array.isArray(sunPos) && sunPos.length >= 3 && sunPos.every(Number.isFinite)) {
      this._sunPos.set(sunPos[0], Math.max(3.2, sunPos[1]), sunPos[2]);
    }
    this._syncAppearance();
  }

  _syncAppearance() {
    if (!this._loaded || this._disposed) return;
    const m = this._mood;
    const p = this.prefs;
    const fishGlowActive = this._atmosphereGlowEnabled && p.fishGlow > 0.001;
    const bfGlowActive = this._atmosphereGlowEnabled && p.butterflyGlow > 0.001;
    const featherGlowActive = this._atmosphereGlowEnabled && p.featherGlow > 0.001;
    const effFishGlow = fishGlowActive ? p.fishGlow * m.fishGlowMult : 0;
    const effBfGlow = bfGlowActive ? p.butterflyGlow * m.butterflyGlowMult : 0;
    const effFeatherGlow = featherGlowActive
      ? p.featherGlow + Math.max(0, p.featherGlow - 1.15) * 1.45
      : 0;
    const effCaustics = p.showCaustics ? p.causticsIntensity : 0;

    for (let i = 0; i < this.school.length; i++) {
      const vis = p.showFish && i < p.fishCount;
      this.school[i].visible = vis;
      this.fishShadows[i].visible = vis;
      this.school[i].setGlow(fishGlowActive, effFishGlow, m.rimTint);
      this.school[i].setCaustics(effCaustics, m.fishCausticsColor);
      this.fishShadows[i].material.uniforms.uColor.value.set(m.shadowColor);
    }

    for (let i = 0; i < this.butterflies.length; i++) {
      const bf = this.butterflies[i];
      const vis = p.showButterflies && i < p.butterflyCount;
      bf.group.visible = vis;
      this.butterflyShadows[i].visible = vis;
      bf.group.scale.setScalar(bf.spec.scale * p.butterflyScale);
      bf.uniforms.uBfGlow.value = effBfGlow;
      bf.uniforms.uMoodRimTint.value.set(m.rimTint);
      bf.wingMat.emissiveIntensity = bfGlowActive ? 0.42 * effBfGlow : 0.04;
      this.butterflyShadows[i].material.uniforms.uColor.value.set(m.shadowColor);
    }

    for (let i = 0; i < this.feathers.length; i++) {
      this.feathers[i].visible = p.showFeathers;
      this.featherShadows[i].visible = p.showFeathers;
      this.featherMaterials[i].emissiveIntensity = featherGlowActive
        ? Math.min(1.6, m.featherEmissive * effFeatherGlow)
        : 0.02;
      this.featherShadows[i].material.uniforms.uColor.value.set(m.shadowColor);
    }

    if (this.motes) {
      this.motes.visible = p.showFish && fishGlowActive;
      this.motes.setAppearance(m.moteOpacity * Math.min(2.0, p.fishGlow), m.moteTint);
    }

    if (this.causticsOverlay) {
      // 当 WebGL2 后期全场景 3D 水波投影通道启用时关闭底层回退平面，避免地板重复叠绘
      this.causticsOverlay.visible = !this._useExternalSceneCaustics && p.showCaustics && effCaustics > 0.001;
      this.causticsOverlay.setMood(m.floorCausticsA, m.floorCausticsB, m.floorCausticsOpacity);
      this.causticsOverlay.setIntensity(effCaustics);
    }
  }

  _updateProjectedSoftShadow(shadowMesh, wx, wy, wz, yaw, baseLength, baseWidth, baseOpacity, groundY = 0.009) {
    const sunY = Math.max(3.2, this._sunPos.y);
    const dy = Math.max(0, wy - groundY);
    const projX = wx - (this._sunPos.x / sunY) * dy * 0.42;
    const projZ = wz - (this._sunPos.z / sunY) * dy * 0.42;
    // 离地越高，投影半影扩散越大、越朦胧虚化
    const penumbra = 1 + dy * 0.24;
    const opacity = THREE.MathUtils.clamp(
      (baseOpacity * this._mood.shadowMult) / (1 + dy * 0.36),
      0.035,
      baseOpacity,
    );
    shadowMesh.position.set(projX, groundY, projZ);
    shadowMesh.rotation.set(0, yaw, 0);
    shadowMesh.scale.set(baseLength * penumbra, 1, baseWidth * penumbra);
    shadowMesh.material.uniforms.uOpacity.value = opacity;
  }

  _getFeatherShadowGroundY(st) {
    const baseGround = Number.isFinite(st.groundY) ? st.groundY : st.restY - 0.048;
    return Math.max(0.009, baseGround + 0.022);
  }

  syncFeatherGroundHeights() {
    this.featherAero.syncGroundHeights(this.sampleRestY);
    if (!this._loaded || this._disposed) return;
    for (let i = 0; i < this.feathers.length; i++) {
      const st = this.featherAero.states[i];
      this.feathers[i].position.set(st.x, st.y, st.z);
      this.feathers[i].rotation.set(st.pitch, st.yaw, st.roll);
      const spec = FEATHER_SPECS[i];
      this._updateProjectedSoftShadow(
        this.featherShadows[i],
        st.x,
        st.y,
        st.z,
        st.yaw,
        0.95 * spec.scale,
        1.85 * spec.scale,
        0.22,
        this._getFeatherShadowGroundY(st),
      );
    }
  }

  resetFeathers() {
    this.featherAero.reset(this.sampleRestY);
    if (!this._loaded) return;
    for (let i = 0; i < this.feathers.length; i++) {
      const st = this.featherAero.states[i];
      this.feathers[i].position.set(st.x, st.y, st.z);
      this.feathers[i].rotation.set(st.pitch, st.yaw, st.roll);
      this._applyFeatherDeform(i, st);
      st.dirtyDeform = false;
      const spec = FEATHER_SPECS[i];
      this._updateProjectedSoftShadow(
        this.featherShadows[i],
        st.x,
        st.y,
        st.z,
        st.yaw,
        0.95 * spec.scale,
        1.85 * spec.scale,
        0.24,
        this._getFeatherShadowGroundY(st),
      );
    }
  }

  update(elapsed, delta = 0.016, airflowSources = []) {
    if (this._disposed || !this._loaded || !this.isVisible()) return;
    const safeElapsed = Number.isFinite(elapsed) ? elapsed : 0;
    const safeDelta = Math.min(Math.max(0, Number(delta) || 0), 0.05);
    const motionScale = this._reducedMotion ? 0.22 : 1.0;
    const p = this.prefs;

    // 积分游动相位：拖动鱼速滑块时平滑变速，绝不跳变位置
    this._swimTime += safeDelta * p.fishSpeed * motionScale;
    const causticTime = safeElapsed * motionScale;

    // 1. 地面深海水波焦散更新
    if (this.causticsOverlay?.visible) {
      this.causticsOverlay.update(causticTime);
    }

    // 2. 大鱼领游 + 小鱼紧密尾随鱼群 & 柔和投影更新
    if (p.showFish) {
      for (let i = 0; i < this.school.length; i++) {
        const fish = this.school[i];
        if (!fish.visible) continue;
        const lane = SCHOOL[i];
        const pose = schoolPose(this._swimTime, i, p.fishSpread);
        fish.position.set(pose.x, pose.y, pose.z);
        fish.rotation.set(pose.roll, pose.yaw, pose.pitch, 'YZX');
        fish.setAltitudeEffect(pose.y);
        fish.update(this._swimTime * lane.speed + lane.phase, causticTime, pose.turnBend, pose.pitchBend);

        const bodyLen = 3.4 * lane.scale * (lane.morph?.bodyLengthScale || 1) * (0.85 + 0.15 * (lane.morph?.tailLengthScale || 1));
        const bodyWid = 1.35 * lane.scale * (lane.morph?.finSpreadScale || 1);
        this._updateProjectedSoftShadow(
          this.fishShadows[i],
          pose.x,
          pose.y,
          pose.z,
          pose.yaw,
          bodyLen,
          bodyWid,
          0.3,
          0.009,
        );
      }

      if (this.motes?.visible) {
        this.motes.update(this._swimTime, causticTime);
      }
    }

    // 3. 多品种精致小蝴蝶振翅、漫游与柔雾投影更新（翼面弯曲全在 GPU 顶点着色器完成）
    if (p.showButterflies) {
      for (let i = 0; i < this.butterflies.length; i++) {
        const bf = this.butterflies[i];
        if (!bf.group.visible) continue;
        const sp = bf.spec;
        const bp = butterflyPoseAt(causticTime, i, this._floraLayout);
        bf.group.position.set(bp.x, bp.y, bp.z);
        bf.group.rotation.set(bp.pitch, bp.yaw, bp.roll);

        const wingPhase = causticTime * sp.flapSpeed + sp.phase * 2.1;
        bf.uniforms.uWingPhase.value = wingPhase;
        const glide = THREE.MathUtils.smoothstep(Math.sin(causticTime * 0.58 + sp.phase), 0.72, 1.0);
        const flapAngle = 0.2 + Math.sin(wingPhase) * 0.74 * (1 - glide * 0.86);
        bf.wings[0].rotation.z = -flapAngle;
        bf.wings[1].rotation.z = flapAngle;

        const wingSpan = 1.65 * sp.scale * p.butterflyScale;
        this._updateProjectedSoftShadow(
          this.butterflyShadows[i],
          bp.x,
          bp.y,
          bp.z,
          bp.yaw,
          wingSpan,
          wingSpan * 0.9,
          0.18,
          0.01,
        );
      }
    }

    // 4. 羽毛常态静置 + 书页/书本掠过气流被动运动与柔和投影更新
    if (p.showFeathers) {
      this.featherAero.step(safeDelta, safeElapsed, airflowSources, this.sampleRestY, p.featherAirflow);
      for (let i = 0; i < this.feathers.length; i++) {
        const st = this.featherAero.states[i];
        const root = this.feathers[i];
        root.position.set(st.x, st.y, st.z);
        root.rotation.set(st.pitch, st.yaw, st.roll);
        if (st.dirtyDeform) {
          this._applyFeatherDeform(i, st);
          st.dirtyDeform = false;
        }
        const spec = FEATHER_SPECS[i];
        this._updateProjectedSoftShadow(
          this.featherShadows[i],
          st.x,
          st.y,
          st.z,
          st.yaw,
          0.95 * spec.scale,
          1.85 * spec.scale,
          0.22,
          this._getFeatherShadowGroundY(st),
        );
      }
    }
  }

  getDiagnostics() {
    const activeFish = this.school.filter((f) => f.visible);
    const activeButterflies = this.butterflies.filter((b) => b.group.visible);
    return {
      loaded: this._loaded,
      visible: this.isVisible(),
      prefs: { ...this.prefs },
      fishCount: activeFish.length,
      butterflyCount: activeButterflies.length,
      causticsVisible: Boolean(
        this._useExternalSceneCaustics
          ? this.prefs.showCaustics && this.prefs.causticsIntensity > 0.001
          : this.causticsOverlay?.visible,
      ),
      fishPositions: activeFish.map((f) => ({
        name: f.name,
        scale: Number(f.scale.x.toFixed(2)),
        x: Number(f.position.x.toFixed(2)),
        y: Number(f.position.y.toFixed(2)),
        z: Number(f.position.z.toFixed(2)),
      })),
      feathers: this.featherAero.states.map((st) => ({
        id: st.id,
        x: Number(st.x.toFixed(2)),
        y: Number(st.y.toFixed(2)),
        z: Number(st.z.toFixed(2)),
        grounded: st.grounded,
        atRest: st.atRest,
        speed: Number(Math.hypot(st.vx, st.vy, st.vz).toFixed(3)),
      })),
    };
  }

  dispose() {
    if (this._disposed) return;
    this._disposed = true;
    const geometries = new Set();
    const materials = new Set(this.materials);
    this.root.traverse((o) => {
      if (o.geometry) geometries.add(o.geometry);
      if (o.material) {
        if (Array.isArray(o.material)) o.material.forEach((m) => materials.add(m));
        else materials.add(o.material);
      }
    });
    if (this._shadowGeo) geometries.add(this._shadowGeo);
    if (this.motes?.geometry) geometries.add(this.motes.geometry);
    if (this.motes?.material) materials.add(this.motes.material);
    if (this.causticsOverlay?.geometry) geometries.add(this.causticsOverlay.geometry);
    if (this.causticsOverlay?.material) materials.add(this.causticsOverlay.material);

    geometries.forEach((g) => g.dispose());
    materials.forEach((m) => m.dispose());
    for (let i = 0; i < this.textures.length; i++) {
      this.textures[i].dispose();
    }
    this.materials.length = 0;
    this.textures.length = 0;
    this.school.length = 0;
    this.fishShadows.length = 0;
    this.butterflies.length = 0;
    this.butterflyShadows.length = 0;
    this.feathers.length = 0;
    this.featherMeshes.length = 0;
    this.featherMaterials.length = 0;
    this.featherShadows.length = 0;
    this._shadowGeo = null;
    this.motes = null;
    this.causticsOverlay = null;
    this.root.clear();
    this.root.removeFromParent();
  }
}
