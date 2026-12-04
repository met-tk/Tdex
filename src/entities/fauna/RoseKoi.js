import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { fishSpine, TAU } from './faunaMotion.js';
import { WATER_CAUSTICS_GLSL } from './WaterCausticsOverlay.js';

const PROFILE = [
  [0, 0],
  [0.025, 0.1],
  [0.065, 0.163],
  [0.14, 0.225],
  [0.26, 0.293],
  [0.38, 0.302],
  [0.52, 0.26],
  [0.68, 0.17],
  [0.83, 0.082],
  [0.94, 0.052],
  [0.98, 0.046],
  [1, 0],
];

// 连续平滑斜率插值，防止额头、鳃颊与尾柄形成生硬折环
export function koiRadius(t) {
  const ct = THREE.MathUtils.clamp(t, 0, 1);
  let i = 0;
  while (i < PROFILE.length - 2 && ct > PROFILE[i + 1][0]) i++;
  const [a, r] = PROFILE[i];
  const [b, s] = PROFILE[i + 1];
  const prev = PROFILE[Math.max(0, i - 1)];
  const next = PROFILE[Math.min(PROFILE.length - 1, i + 2)];
  const m0 = (s - prev[1]) / (b - prev[0]);
  const m1 = (next[1] - r) / (next[0] - a);
  const u = (ct - a) / (b - a);
  const u2 = u * u;
  const u3 = u2 * u;
  return Math.max(
    0,
    (2 * u3 - 3 * u2 + 1) * r +
      (u3 - 2 * u2 + u) * (b - a) * m0 +
      (-2 * u3 + 3 * u2) * s +
      (u3 - u2) * (b - a) * m1,
  );
}

function createPatch(n, m, sample) {
  const positions = [];
  const uv = [];
  const indices = [];
  for (let i = 0; i <= n; i++) {
    for (let j = 0; j <= m; j++) {
      positions.push(...sample(i / n, j / m));
      uv.push(i / n, j / m);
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
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(indices);
  g.computeVertexNormals();
  return g;
}

const DEFAULT_MORPH = Object.freeze({
  tailLengthScale: 1.0,
  finSpreadScale: 1.0,
  bodyWidthScale: 1.0,
  bodyLengthScale: 1.0,
});

const DEFAULT_PALETTE = Object.freeze({
  bodyTint: '#fff0fa',
  finTint: '#f3c6e8',
  emissive: '#edaccf',
  finEmissive: '#ffd1ed',
  rimColor: '#ff8cc8',
  patternType: 1,
  patternColor: '#ff709e',
  patternStrength: 0.28,
});

const _seamNorm = new THREE.Vector3();

export class RoseKoi extends THREE.Group {
  constructor(skinTexture, finTexture, detail = 1, variant = null) {
    super();
    this.name = variant?.id ? `rose-koi-${variant.id}` : 'rose-koi';
    this.parts = [];
    this.materials = [];
    this.detail = detail;

    const morph = { ...DEFAULT_MORPH, ...(variant?.morph || {}) };
    const palette = { ...DEFAULT_PALETTE, ...(variant?.palette || {}) };
    this.morph = morph;
    this.palette = palette;

    // 所有着色器共享的动态 Uniform（控制昼夜泛光、水波焦散反射与高度增强因子）
    this.uniforms = {
      uFaunaGlow: { value: 1.0 },
      uTime: { value: 0.0 },
      uCausticsIntensity: { value: 0.55 },
      uCausticsElevation: { value: 0.65 },
      uCausticsColor: { value: new THREE.Color('#a4f2ff') },
      uRimColor: { value: new THREE.Color(palette.rimColor) },
      uMoodRimTint: { value: new THREE.Color('#ffffff') },
      uPatternType: { value: Number(palette.patternType) || 0 },
      uPatternColor: { value: new THREE.Color(palette.patternColor) },
      uPatternStrength: { value: Number(palette.patternStrength) || 0 },
    };
    this.glow = this.uniforms.uFaunaGlow;

    const own = (m) => {
      this.materials.push(m);
      return m;
    };

    const bodyLen = morph.bodyLengthScale;
    const bodyWid = morph.bodyWidthScale;
    const tailLen = morph.tailLengthScale;
    const finSpr = morph.finSpreadScale;

    const skinPoint = (t, angle, lift = 0) => {
      const r = koiRadius(t) + lift;
      const c = Math.cos(angle);
      return [
        (1.13 - t * 2.28) * bodyLen,
        (c * r * (c < 0 ? 0.87 : 1) + 0.015 * Math.sin(t * Math.PI)) * (0.94 + 0.06 * bodyWid),
        Math.sin(angle) * r * 0.93 * bodyWid,
      ];
    };

    const bodyMat = own(
      new THREE.MeshStandardMaterial({
        map: skinTexture,
        color: palette.bodyTint,
        roughness: 0.94,
        metalness: 0.02,
        emissiveMap: skinTexture,
        emissive: palette.emissive,
        emissiveIntensity: 0.18,
      }),
    );
    bodyMat.onBeforeCompile = (shader) => {
      Object.assign(shader.uniforms, this.uniforms);
      shader.vertexShader = shader.vertexShader
        .replace(
          '#include <common>',
          `#include <common>
          varying vec3 vKoiWorldPos;
          varying vec3 vKoiLocalPos;`,
        )
        .replace(
          '#include <begin_vertex>',
          `#include <begin_vertex>
          vKoiLocalPos = position;
          vec4 koiWp = modelMatrix * vec4(transformed, 1.0);
          vKoiWorldPos = koiWp.xyz;`,
        );

      shader.fragmentShader = shader.fragmentShader
        .replace(
          '#include <common>',
          `#include <common>
          uniform float uFaunaGlow;
          uniform float uTime;
          uniform float uCausticsIntensity;
          uniform float uCausticsElevation;
          uniform vec3 uCausticsColor;
          uniform vec3 uRimColor;
          uniform vec3 uMoodRimTint;
          uniform float uPatternType;
          uniform vec3 uPatternColor;
          uniform float uPatternStrength;
          varying vec3 vKoiWorldPos;
          varying vec3 vKoiLocalPos;
          ${WATER_CAUSTICS_GLSL}`,
        )
        .replace(
          '#include <color_fragment>',
          `#include <color_fragment>
          if (uPatternStrength > 0.001) {
            float pMask = 0.0;
            vec2 lp = vKoiLocalPos.xz;
            float dorsalMask = smoothstep(-0.08, 0.18, vKoiLocalPos.y);
            if (uPatternType < 1.5) {
              // 1: 柔和手绘背斑（绯樱 / 暮紫鞍斑）
              float w1 = sin(lp.x * 3.1 + 0.6) * cos(lp.y * 4.4);
              pMask = smoothstep(0.18, 0.72, w1) * dorsalMask;
            } else if (uPatternType < 2.5) {
              // 2: 鎏金 / 桃露暖背渐层带纹
              float band = 0.5 + 0.5 * sin(lp.x * 2.4 - 0.5);
              pMask = smoothstep(0.25, 0.85, band) * dorsalMask;
            } else if (uPatternType < 3.5) {
              // 3: 青瓷 / 星蓝脊背虹彩晕染
              float spine = exp(-lp.y * lp.y * 14.0);
              pMask = spine * smoothstep(-0.95, 0.85, lp.x) * dorsalMask;
            } else if (uPatternType < 4.5) {
              // 4: 朱砂点墨三色花斑（红斑 + 局部墨点）
              float spot1 = exp(-dot(lp - vec2(0.32, 0.05), lp - vec2(0.32, 0.05)) * 7.5);
              float spot2 = exp(-dot(lp - vec2(-0.36, -0.06), lp - vec2(-0.36, -0.06)) * 6.5);
              float ink = smoothstep(0.62, 0.88, sin(lp.x * 8.2) * cos(lp.y * 11.5)) * dorsalMask * 0.45;
              pMask = clamp((spot1 + spot2) * dorsalMask, 0.0, 1.0);
              diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.16, 0.13, 0.17), ink);
            } else {
              // 5: 丹顶额心绯红圆印
              float crown = exp(-dot(lp - vec2(0.76, 0.0), lp - vec2(0.76, 0.0)) * 22.0);
              pMask = clamp(crown * smoothstep(0.02, 0.16, vKoiLocalPos.y), 0.0, 1.0);
            }
            diffuseColor.rgb = mix(diffuseColor.rgb, uPatternColor, clamp(pMask * uPatternStrength, 0.0, 0.85));
          }`,
        )
        .replace(
          '#include <opaque_fragment>',
          `
          float ndotv = clamp(abs(dot(normal, normalize(vViewPosition))), 0.0, 1.0);
          float pearlRim = pow(1.0 - ndotv, 2.45);
          outgoingLight += uFaunaGlow * pearlRim * (uRimColor * uMoodRimTint) * 1.48;

          // 世界空间动态水面波纹焦散 + 反射边缘非均匀「藏色」加亮发光层（仿插画在白光边缘不均匀叠刷高饱和增亮发光效果）
          if (uCausticsIntensity > 0.001 && uCausticsElevation > 0.001) {
            vec2 caustDual = evalWaterCausticsDual(vKoiWorldPos.xz * 1.12, uTime * 0.94);
            float whiteCore = caustDual.x;
            float edgeFringe = caustDual.y;

            float patchMask = 0.36 + 0.64 * evalOrganicPatchMask(vKoiWorldPos.xz * 0.62, uTime * 0.16);
            // 藏色边缘笔触的非均匀动态分布掩膜：让白光边缘的高饱和发光色呈手绘笔触般疏密起伏、缓缓游移
            float unevenBrush = smoothstep(0.18, 0.86, evalOrganicPatchMask(vKoiWorldPos.xz * 1.48 + vec2(2.7, -1.9), uTime * 0.28));
            float topLit = smoothstep(-0.02, 0.76, normal.y);
            float bodyCoverage = patchMask * (0.18 + 0.82 * topLit);
            float elevFactor = min(uCausticsElevation * uCausticsIntensity, 1.40);

            // 构造高饱和「藏色」发光色：以鱼身自身高纯度色相为主，辅以随空间与时间轻柔流转的暖绯/浅海虹彩藏色偏移
            float rimY = dot(uRimColor, vec3(0.299, 0.587, 0.114));
            vec3 vividRim = clamp(mix(vec3(rimY), uRimColor, 2.05), vec3(0.0), vec3(1.0));
            float chromaDrift = 0.5 + 0.5 * sin(vKoiWorldPos.x * 1.65 - vKoiWorldPos.z * 1.35 + uTime * 0.52);
            vec3 irisHue = mix(vec3(1.0, 0.20, 0.54), vec3(0.18, 0.82, 1.0), chromaDrift * 0.42);
            vec3 hiddenChroma = clamp(
              mix(vividRim, vividRim * 0.56 + irisHue * 0.66, 0.44) * mix(vec3(1.0), uMoodRimTint, 0.32),
              vec3(0.0),
              vec3(1.0)
            );

            // 1) 白光反射边缘：动态增强饱和度与亮度（仿 CSP 加亮颜色 Lighter Color + 发光 Add Glow 不均匀刷色）
            float edgeStrength = edgeFringe * (0.18 + 0.82 * unevenBrush) * bodyCoverage * elevFactor;
            if (edgeStrength > 0.001) {
              float litY = dot(outgoingLight, vec3(0.299, 0.587, 0.114));
              vec3 satBoosted = max(mix(vec3(litY), outgoingLight, 1.0 + clamp(edgeStrength * 1.35, 0.0, 1.55)), vec3(0.0));
              vec3 lighterTarget = hiddenChroma * (0.68 + 0.65 * clamp(edgeStrength, 0.0, 1.25));
              vec3 lighterBlend = mix(satBoosted, max(satBoosted, lighterTarget), clamp(edgeStrength * 0.86, 0.0, 0.90));
              outgoingLight = lighterBlend + hiddenChroma * edgeStrength * 0.52;
            }

            // 2) 白亮水波反射核心（范围较上版适度放宽，清澈闪耀且被藏色光边自然包裹）
            vec3 whiteTint = mix(uCausticsColor, vec3(1.0, 0.98, 0.99), 0.38);
            outgoingLight += whiteTint * whiteCore * bodyCoverage * elevFactor * 0.78;
          }
          #include <opaque_fragment>
        `,
        );
    };
    bodyMat.customProgramCacheKey = () => 'koi-pearl-caustics-v4c';
    this.bodyMaterial = bodyMat;

    const createFinMaterial = (isCaudal) => {
      const mat = own(
        new THREE.MeshStandardMaterial({
          map: finTexture,
          color: palette.finTint,
          side: THREE.DoubleSide,
          roughness: 0.78,
          metalness: 0.02,
          transparent: true,
          depthWrite: false,
          opacity: 0.96,
          emissiveMap: finTexture,
          emissive: palette.finEmissive,
          emissiveIntensity: 0.24,
        }),
      );
      mat.onBeforeCompile = (shader) => {
        Object.assign(shader.uniforms, this.uniforms, {
          uIsCaudal: { value: isCaudal ? 1.0 : 0.0 },
        });
        shader.vertexShader = shader.vertexShader
          .replace(
            '#include <common>',
            `#include <common>
            varying vec3 vFinWorldPos;
            varying vec2 vFinUv;`,
          )
          .replace(
            '#include <begin_vertex>',
            `#include <begin_vertex>
            vFinUv = uv;
            vec4 finWp = modelMatrix * vec4(transformed, 1.0);
            vFinWorldPos = finWp.xyz;`,
          );

        shader.fragmentShader = shader.fragmentShader
          .replace(
            '#include <common>',
            `#include <common>
            uniform float uFaunaGlow;
            uniform float uTime;
            uniform float uCausticsIntensity;
            uniform float uCausticsElevation;
            uniform float uIsCaudal;
            uniform vec3 uCausticsColor;
            uniform vec3 uRimColor;
            uniform vec3 uMoodRimTint;
            uniform vec3 uPatternColor;
            varying vec3 vFinWorldPos;
            varying vec2 vFinUv;
            ${WATER_CAUSTICS_GLSL}

            // 依据现实鲤科鱼类鱼鳍解剖学求值：返回 vec3(solidRootMask, boneSkeletonMask, membraneSheerness)
            // - 靠近鱼身的鳍基肌肉/尾下骨区完全不透明（厚实连肉）；
            // - 胸/腹/背/臀鳍前缘（v->0）具粗壮硬棘主骨，越往后缘与外梢鳍条越细且分叉、鳍膜越透明；
            // - 尾鳍上下外缘具对称主支骨与厚实尾下骨基部，中央尾叉与末梢鳍条间薄膜最为清澈透明。
            vec3 evalAnatomicalFin(float fu, float fv, float isCaudal) {
              float lobeOuter = abs(2.0 * fv - 1.0);
              // 1) 贴近鱼身的实体鳍基肌肉区（绝不发透）：
              //    尾鳍呈弧形尾下骨基盘；胸/背/腹鳍沿前缘主棘延伸更远、后缘自然收窄
              float rootReach = isCaudal > 0.5
                ? mix(0.24, 0.37, smoothstep(0.12, 0.88, lobeOuter))
                : mix(0.44, 0.20, pow(fv, 0.75));
              float solidRoot = 1.0 - smoothstep(rootReach * 0.62, rootReach + 0.17, fu);

              // 2) 真实主支撑硬棘（Primary Spine）：
              //    尾鳍为上下两条外缘主棘；胸/背/腹/臀鳍仅前缘（v=0）具粗壮硬棘，后缘无硬骨
              float caudalSpines = exp(-fv * 17.0) + exp(-(1.0 - fv) * 17.0);
              float leadingSpine = exp(-fv * 13.5) * mix(1.0, 0.52, smoothstep(0.48, 0.96, fu));
              float primarySpine = clamp(
                isCaudal > 0.5
                  ? caudalSpines * mix(1.0, 0.58, smoothstep(0.55, 0.98, fu))
                  : leadingSpine,
                0.0,
                1.0
              );

              // 3) 放射状软鳍条及中后段二分叉（Lepidotrichia bifurcation）：
              //    基部粗壮清晰，中段之后一分为二化作更纤细的分支鳍骨
              float rayFreq = isCaudal > 0.5 ? 18.0 : 13.0;
              float trunkSharp = mix(5.0, 11.5, fu);
              float primaryRays = pow(clamp(1.0 - abs(sin(fv * 3.14159265 * rayFreq)), 0.0, 1.0), trunkSharp);
              float branchRays = pow(clamp(1.0 - abs(sin(fv * 3.14159265 * rayFreq * 2.0 + 0.35)), 0.0, 1.0), 12.5)
                * smoothstep(0.30, 0.58, fu) * 0.62;
              // 骨骼强弱分布：非尾鳍前密后疏、尾鳍外瓣强而中央尾叉纤细
              float rayStrengthBias = isCaudal > 0.5
                ? mix(0.56, 1.0, smoothstep(0.05, 0.85, lobeOuter))
                : mix(1.0, 0.42, pow(fv, 0.85));
              float softRays = clamp((primaryRays + branchRays) * rayStrengthBias * mix(1.0, 0.46, smoothstep(0.28, 0.96, fu)), 0.0, 1.0);

              float boneMask = clamp(primarySpine * 0.95 + softRays * 0.78, 0.0, 1.0);

              // 4) 鳍条间薄膜的真实透明分布（0 = 完全不透明实体，1 = 最清透薄纱）：
              //    靠近鱼身处严格为 0；离开肉质基部后，仅在骨骼之间的后缘/尾叉/末梢薄膜展现清澈透明感
              float outerOpen = smoothstep(rootReach * 0.72, 0.74, fu);
              float anatomicalSheer = isCaudal > 0.5
                ? mix(1.0, 0.62, smoothstep(0.18, 0.92, lobeOuter))
                : mix(0.32, 1.0, smoothstep(0.06, 0.78, fv));
              float membraneSheer = clamp(outerOpen * anatomicalSheer * (1.0 - solidRoot * 0.92), 0.0, 1.0);

              return vec3(solidRoot, boneMask, membraneSheer);
            }`,
          )
          .replace(
            '#include <color_fragment>',
            `#include <color_fragment>
            float cFu = clamp(vFinUv.x, 0.0, 1.0);
            float cFv = clamp(vFinUv.y, 0.0, 1.0);
            vec3 finAnat = evalAnatomicalFin(cFu, cFv, uIsCaudal);
            float anatRoot = finAnat.x;
            float anatBone = finAnat.y;
            float anatSheer = finAnat.z;

            // 鳍基肌肉与鱼身无缝衔接（偏饱满肉感色），骨骼略深于清透鳍膜，薄透鳍膜泛轻盈水光色
            vec3 boneColor = mix(diffuseColor.rgb * 0.72, uPatternColor * 0.84 + diffuseColor.rgb * 0.28, 0.48);
            vec3 rootColor = mix(diffuseColor.rgb, boneColor, 0.26);
            diffuseColor.rgb = mix(diffuseColor.rgb, rootColor, anatRoot * 0.78);
            diffuseColor.rgb = mix(diffuseColor.rgb, boneColor, clamp(anatBone * (0.64 - 0.16 * cFu), 0.0, 0.76));
            diffuseColor.rgb = mix(diffuseColor.rgb, mix(diffuseColor.rgb, vec3(1.0, 0.97, 0.99), 0.18), anatSheer * (1.0 - anatBone) * 0.55);`,
          )
          .replace(
            '#include <alphamap_fragment>',
            `
            #include <alphamap_fragment>
            float fu = clamp(vFinUv.x, 0.0, 1.0);
            float fv = clamp(vFinUv.y, 0.0, 1.0);
            vec3 finAnatA = evalAnatomicalFin(fu, fv, uIsCaudal);
            float aRoot = finAnatA.x;
            float aBone = finAnatA.y;
            float aSheer = finAnatA.z;

            float finNdotV = clamp(abs(dot(normalize(vNormal), normalize(vViewPosition))), 0.0, 1.0);
            float foldThickness = pow(1.0 - finNdotV, 1.55) * 0.28 * aSheer;

            // 贴近鱼身的鳍基保持 0.97~1.00 实心不透明；仅在远离基部的鳍条间薄区渐变为清透薄膜（低至 0.20）
            float baseMembraneAlpha = mix(0.98, 0.20, aSheer) + foldThickness;
            // 鱼鳍骨骼与主硬棘明显比周围薄膜更实、更清晰
            float boneAlpha = aBone * mix(0.56, 0.34, fu);
            float combinedAlpha = max(aRoot * 0.98, clamp(baseMembraneAlpha + boneAlpha, 0.0, 0.98));

            // 保持修长清晰外轮廓，仅最外 5% 末梢与 1.6% 侧缘微柔抗锯齿收边
            float crispTipSoft = 1.0 - smoothstep(0.93, 1.0, fu);
            float crispSideSoft = smoothstep(0.0, 0.016, fv) * smoothstep(0.0, 0.016, 1.0 - fv);
            diffuseColor.a *= combinedAlpha * crispTipSoft * crispSideSoft;
            if (diffuseColor.a < 0.004) discard;
          `,
          )
          .replace(
            '#include <opaque_fragment>',
            `
            float finRimNdotV = clamp(abs(dot(normal, normalize(vViewPosition))), 0.0, 1.0);
            float finSheen = pow(1.0 - finRimNdotV, 1.8) * (0.28 + 0.72 * clamp(vFinUv.x, 0.0, 1.0));
            outgoingLight += uFaunaGlow * (finSheen * 0.54 + pow(clamp(vFinUv.x, 0.0, 1.0), 1.5) * 0.18) * (uRimColor * uMoodRimTint);
            if (uCausticsIntensity > 0.001 && uCausticsElevation > 0.001) {
              vec2 finDual = evalWaterCausticsDual(vFinWorldPos.xz * 1.18, uTime * 0.94);
              float finCore = finDual.x;
              float finFringe = finDual.y;
              float finPatch = 0.36 + 0.64 * evalOrganicPatchMask(vFinWorldPos.xz * 0.62, uTime * 0.16);
              float finBrush = smoothstep(0.18, 0.86, evalOrganicPatchMask(vFinWorldPos.xz * 1.48 + vec2(2.7, -1.9), uTime * 0.28));
              float elevFactor = min(uCausticsElevation * uCausticsIntensity, 1.40);

              float fRimY = dot(uRimColor, vec3(0.299, 0.587, 0.114));
              vec3 fVividRim = clamp(mix(vec3(fRimY), uRimColor, 1.95), vec3(0.0), vec3(1.0));
              float fDrift = 0.5 + 0.5 * sin(vFinWorldPos.x * 1.65 - vFinWorldPos.z * 1.35 + uTime * 0.52);
              vec3 fIris = mix(vec3(1.0, 0.22, 0.56), vec3(0.20, 0.84, 1.0), fDrift * 0.42);
              vec3 fHiddenChroma = clamp(
                mix(fVividRim, fVividRim * 0.58 + fIris * 0.64, 0.42) * mix(vec3(1.0), uMoodRimTint, 0.32),
                vec3(0.0),
                vec3(1.0)
              );

              float finEdgeStr = finFringe * (0.18 + 0.82 * finBrush) * finPatch * elevFactor;
              if (finEdgeStr > 0.001) {
                float fLitY = dot(outgoingLight, vec3(0.299, 0.587, 0.114));
                vec3 fSat = max(mix(vec3(fLitY), outgoingLight, 1.0 + clamp(finEdgeStr * 1.15, 0.0, 1.35)), vec3(0.0));
                vec3 fLighter = mix(fSat, max(fSat, fHiddenChroma * (0.62 + 0.58 * clamp(finEdgeStr, 0.0, 1.2))), clamp(finEdgeStr * 0.82, 0.0, 0.86));
                outgoingLight = fLighter + fHiddenChroma * finEdgeStr * 0.38;
              }
              vec3 finWhiteTint = mix(uCausticsColor, vec3(1.0, 0.98, 0.99), 0.36);
              outgoingLight += finWhiteTint * finCore * finPatch * elevFactor * 0.48;
            }
            #include <opaque_fragment>
          `,
          );
      };
      mat.customProgramCacheKey = () => 'koi-fin-anatomy-v8';
      return mat;
    };

    const bodyFinMat = createFinMaterial(false);
    const tailFinMat = createFinMaterial(true);
    this.finMaterial = bodyFinMat;
    this.finMaterials = [bodyFinMat, tailFinMat];

    const rayBoneColor = new THREE.Color(palette.finTint).lerp(new THREE.Color(palette.patternColor), 0.44);
    const rayMat = own(
      new THREE.MeshStandardMaterial({
        color: rayBoneColor,
        side: THREE.DoubleSide,
        roughness: 0.72,
        metalness: 0.02,
        transparent: true,
        opacity: 0.84,
        emissive: palette.rimColor,
        emissiveIntensity: 0.12,
        depthWrite: false,
      }),
    );
    rayMat.onBeforeCompile = (shader) => {
      shader.vertexShader = shader.vertexShader
        .replace(
          '#include <common>',
          `#include <common>
          varying vec2 vRayUv;`,
        )
        .replace(
          '#include <begin_vertex>',
          `#include <begin_vertex>
          vRayUv = uv;`,
        );
      shader.fragmentShader = shader.fragmentShader
        .replace(
          '#include <common>',
          `#include <common>
          varying vec2 vRayUv;`,
        )
        .replace(
          '#include <alphamap_fragment>',
          `#include <alphamap_fragment>
          // 骨骼从不透明厚实根部（u <= 0.28）延伸而出，中后段保持清晰骨骼脉络并向末梢自然收细
          float ru = clamp(vRayUv.x, 0.0, 1.0);
          float rayAlpha = mix(1.0, 0.36, smoothstep(0.22, 0.92, ru)) * (1.0 - smoothstep(0.92, 1.0, ru));
          diffuseColor.a *= rayAlpha;
          if (diffuseColor.a < 0.004) discard;`,
        );
    };
    rayMat.customProgramCacheKey = () => 'koi-ray-anatomy-v8';
    const crease = own(new THREE.MeshStandardMaterial({ color: '#9c6e84', roughness: 1 }));
    const rim = own(new THREE.MeshStandardMaterial({ color: '#c48aa0', roughness: 1 }));
    const eyeDark = own(new THREE.MeshStandardMaterial({ color: '#241827', roughness: 0.4 }));
    const eyePearl = own(new THREE.MeshStandardMaterial({ color: '#d79cac', roughness: 0.8 }));
    const glint = own(new THREE.MeshBasicMaterial({ color: '#fff9ed' }));

    const radialSegments = Math.max(18, Math.round(60 * detail));
    const axialSegments = Math.max(36, Math.round(104 * detail));
    this.body = this.addPart(
      createPatch(axialSegments, radialSegments, (t, v) => skinPoint(t, v * TAU)),
      bodyMat,
    );
    this.body.name = 'continuous-body';
    this.body.geometry.userData.seamSegments = radialSegments;

    const tail = (u, v) => {
      const a = 2 * v - 1;
      const length = (0.52 + 1.12 * Math.pow(Math.sin(Math.PI * Math.abs(a) * 0.72), 1.35)) * tailLen;
      const ribs = Math.sin(v * Math.PI * 44) * 0.009 * u * u;
      return [
        -1.08 * bodyLen - u * length,
        (a * (0.035 + 0.51 * u) + ribs) * finSpr,
        (a * (0.019 + 0.69 * u) + 0.075 * u * u * Math.sin(v * 8) - ribs) * finSpr,
      ];
    };
    this.addFin(tail, tailFinMat, rayMat, 0.13 * tailLen, 0, Math.max(10, Math.round(20 * detail)), 'forked-veil-tail', true);

    for (const side of [-1, 1]) {
      const pectoral = (u, v) => [
        (0.48 - u * (0.26 + 0.66 * v) * finSpr) * bodyLen,
        -0.035 - 0.13 * u + 0.11 * u * u * Math.sin(v * Math.PI) + 0.006 * u * Math.sin(v * Math.PI * 30),
        side * (0.235 * bodyWid + u * (0.1 + 0.54 * Math.sin(v * Math.PI)) * finSpr),
      ];
      this.addFin(pectoral, bodyFinMat, rayMat, 0.075 * finSpr, side * 0.7, Math.max(7, Math.round(13 * detail)), 'pectoral', false);

      const pelvic = (u, v) => [
        (-0.36 - u * (0.14 + 0.46 * v) * finSpr) * bodyLen,
        -0.17 - 0.13 * u,
        side * (0.13 * bodyWid + u * (0.035 + 0.23 * Math.sin(v * Math.PI)) * finSpr),
      ];
      this.addFin(pelvic, bodyFinMat, rayMat, 0.045 * finSpr, side + 1.2, Math.max(5, Math.round(8 * detail)), 'pelvic', false);

      const normal = new THREE.Vector3(0.14, 0.25, side * 0.96).normalize();
      const eyeFrame = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), normal);
      const center = new THREE.Vector3(0.9 * bodyLen, 0.065, side * 0.143 * bodyWid);
      const eyePiece = (scale, offset, mat) => {
        const p = new THREE.Vector3(...offset).applyQuaternion(eyeFrame).add(center);
        const g = new THREE.SphereGeometry(1, 14, 10);
        g.applyMatrix4(new THREE.Matrix4().compose(p, eyeFrame, new THREE.Vector3(...scale)));
        this.addPart(g, mat);
      };
      eyePiece([0.068, 0.071, 0.024], [0, 0, 0], rim);
      eyePiece([0.06, 0.063, 0.02], [0, 0, 0.018], eyePearl);
      eyePiece([0.054, 0.057, 0.02], [0.002, 0, 0.026], eyeDark);
      eyePiece([0.011, 0.014, 0.004], [0.015, 0.018, 0.045], glint);
      eyePiece([0.0035, 0.0045, 0.002], [-0.016, -0.019, 0.044], glint);

      const gillPoints = [];
      const lightPoints = [];
      for (let i = 0; i <= 24; i++) {
        const a = 0.35 + (i / 24) * 2.25;
        const t = 0.19 + 0.09 * Math.sin(a);
        gillPoints.push(new THREE.Vector3(...skinPoint(t, side * a, 0.004)));
        if (i < 16) lightPoints.push(new THREE.Vector3(...skinPoint(t - 0.008, side * a, 0.005)));
      }
      this.addStroke(gillPoints, 0.0045, crease);
      this.addStroke(lightPoints, 0.003, rim);

      const nostril = new THREE.SphereGeometry(0.008, 8, 6);
      nostril.translate(1.035 * bodyLen, 0.069, side * 0.071 * bodyWid);
      this.addPart(nostril, crease);
    }

    const dorsal = (u, v) => {
      const t = 0.25 + v * 0.55;
      const root = skinPoint(t, 0, -0.003);
      return [
        root[0] - 0.23 * u * finSpr,
        root[1] + u * Math.pow(Math.sin(v * Math.PI), 0.7) * 0.31 * finSpr,
        0.075 * u * u * Math.sin(v * Math.PI) + 0.008 * u * Math.sin(v * Math.PI * 36),
      ];
    };
    this.addFin(dorsal, bodyFinMat, rayMat, 0.045 * finSpr, 1.4, Math.max(8, Math.round(16 * detail)), 'arched-dorsal', false);

    const anal = (u, v) => [
      (-0.66 - 0.32 * v - 0.17 * u) * bodyLen,
      -0.09 - 0.19 * u * Math.sin(v * Math.PI) * finSpr,
      0.018 * u,
    ];
    this.addFin(anal, bodyFinMat, rayMat, 0.025 * finSpr, 2.1, Math.max(5, Math.round(8 * detail)), 'anal', false);

    for (const upper of [-1, 1]) {
      const points = [];
      for (let i = 0; i <= 12; i++) {
        const a = (i / 12) * Math.PI;
        points.push(
          new THREE.Vector3(
            (1.107 + 0.005 * Math.sin(a)) * bodyLen,
            -0.023 + upper * 0.017 * Math.sin(a),
            0.046 * Math.cos(a) * bodyWid,
          ),
        );
      }
      this.addStroke(points, upper > 0 ? 0.006 : 0.0045, upper > 0 ? crease : rim);
    }
  }

  addPart(geometry, material, flex = 0, phase = 0) {
    geometry.userData.rest = Float32Array.from(geometry.attributes.position.array);
    const obj = new THREE.Mesh(geometry, material);
    // 游鱼采用独立高斯虚化地面投影，关闭锐利 ShadowMap 投射
    obj.castShadow = false;
    obj.receiveShadow = true;
    this.add(obj);
    this.parts.push({ obj, flex, phase });
    return obj;
  }

  addFin(sample, material, rayMaterial, flex, phase, rayCount, name, isCaudal = false) {
    const segments = Math.max(16, Math.round(40 * this.detail));
    const fin = this.addPart(createPatch(segments, segments, sample), material, flex, phase);
    fin.name = name;
    const strips = [];
    const stripSegs = Math.max(10, Math.round(22 * this.detail));
    // 依据真实鱼鳍骨骼分布生成立体鳍条：
    // - 非尾鳍前缘（v 靠 0）置粗壮主硬棘，向后缘（v -> 1）逐根变细变短；
    // - 尾鳍上下外缘置粗壮主支骨，中央尾叉（v ≈ 0.5）纤细柔和。
    const rayVs = isCaudal ? [0.018, 0.982] : [0.018];
    for (let j = 1; j < rayCount; j++) {
      rayVs.push(j / rayCount);
    }
    for (let rIdx = 0; rIdx < rayVs.length; rIdx++) {
      const v = rayVs[rIdx];
      const isPrimary = isCaudal ? v < 0.04 || v > 0.96 : v < 0.04;
      const anatomicalWeight = isCaudal
        ? 0.55 + 0.45 * Math.abs(2 * v - 1)
        : 1.0 - 0.52 * Math.pow(v, 0.85);
      const baseBoneWidth = (isPrimary ? 0.0115 : 0.0072) * anatomicalWeight;
      const rayReach = isPrimary ? 0.985 : isCaudal ? 0.96 : 0.98 - 0.12 * v;
      const g = createPatch(stripSegs, 1, (u, w) => {
        const boneWidth = baseBoneWidth * (1 - 0.58 * u);
        const vv = THREE.MathUtils.clamp(v + (w - 0.5) * boneWidth, 0.003, 0.997);
        const p = sample(u * rayReach, vv);
        p[1] += isPrimary ? 0.0028 : 0.0022;
        return p;
      });
      const uv = g.attributes.uv;
      for (let k = 0; k < uv.count; k++) uv.setY(k, v);
      strips.push(g);
    }
    const ribs = mergeGeometries(strips);
    strips.forEach((g) => g.dispose());
    this.addPart(ribs, rayMaterial, flex, phase).name = `${name}-rays`;
  }

  addStroke(points, radius, material) {
    const curve = new THREE.CatmullRomCurve3(points);
    return this.addPart(new THREE.TubeGeometry(curve, points.length * 2, radius, 5, false), material);
  }

  setGlow(enabled, intensityScale = 1, moodRimTintHex = '#ffffff') {
    const scale = enabled ? Math.max(0, Number(intensityScale) || 0) : 0;
    this.uniforms.uFaunaGlow.value = scale;
    this.uniforms.uMoodRimTint.value.set(moodRimTintHex || '#ffffff');
    this.bodyMaterial.emissiveIntensity = enabled ? 0.16 * scale : 0.04;
    const finEmissive = enabled ? 0.22 * scale : 0.05;
    for (let i = 0; i < this.finMaterials.length; i++) {
      this.finMaterials[i].emissiveIntensity = finEmissive;
    }
  }

  setCaustics(intensity, colorHex = '#a4f2ff') {
    this.uniforms.uCausticsIntensity.value = Math.max(0, Number(intensity) || 0);
    if (colorHex) {
      this.uniforms.uCausticsColor.value.set(colorHex);
    }
  }

  setAltitudeEffect(worldY) {
    // 位置越高（从树叶下方 y≈1.25 攀升至镜头近景 y≈8.55），水面波纹焦散反光越强烈清澈
    const norm = THREE.MathUtils.smoothstep(worldY, 1.4, 8.35);
    this.uniforms.uCausticsElevation.value = 0.06 + Math.pow(norm, 1.65) * 1.28;
  }

  update(time, causticTime = time, turnBend = 0, pitchBend = 0) {
    this.uniforms.uTime.value = Number.isFinite(causticTime) ? causticTime : 0;
    const safeTurn = THREE.MathUtils.clamp(Number.isFinite(turnBend) ? turnBend : 0, -0.5, 0.5);
    const safePitchBend = THREE.MathUtils.clamp(Number.isFinite(pitchBend) ? pitchBend : 0, -0.28, 0.28);

    for (let pIdx = 0; pIdx < this.parts.length; pIdx++) {
      const { obj, flex, phase } = this.parts[pIdx];
      const g = obj.geometry;
      const p = g.attributes.position;
      const rest = g.userData.rest;
      const uv = g.attributes.uv;
      for (let i = 0; i < p.count; i++) {
        const k = i * 3;
        const x = rest[k];
        const u = flex ? uv.getX(i) : 0;
        const v = flex ? uv.getY(i) : 0;
        const bend = Math.max(0, (0.6 - x) / 2.8);
        // 真实锦鲤弯身转向：头部锚定，躯干与飘逸尾纱沿路径曲率向转弯内侧柔顺弧弯
        const spineArc = Math.max(0, (0.92 - x) / 2.25);
        const arcSq = spineArc * spineArc;
        const flutter = flex * Math.pow(u, 1.6);
        p.setXYZ(
          i,
          x,
          rest[k + 1] +
            safePitchBend * arcSq * 0.36 +
            Math.sin(time * 2.3 - x * 2.2) * 0.035 * bend +
            Math.sin(time * 2.3 - u * 3.1 + v * 1.7 + phase) * flutter,
          rest[k + 2] +
            safeTurn * arcSq * 0.82 +
            fishSpine(x, time) +
            Math.sin(time * 2.3 - u * 3.1 + phase - 0.7) * flutter * 0.35,
        );
      }
      p.needsUpdate = true;
      g.computeVertexNormals();
      const m = g.userData.seamSegments;
      if (m) {
        const normal = g.attributes.normal;
        for (let a = 0; a < p.count; a += m + 1) {
          const b = a + m;
          _seamNorm
            .set(
              normal.getX(a) + normal.getX(b),
              normal.getY(a) + normal.getY(b),
              normal.getZ(a) + normal.getZ(b),
            )
            .normalize();
          normal.setXYZ(a, _seamNorm.x, _seamNorm.y, _seamNorm.z);
          normal.setXYZ(b, _seamNorm.x, _seamNorm.y, _seamNorm.z);
        }
      }
      g.computeBoundingSphere();
    }
  }
}
