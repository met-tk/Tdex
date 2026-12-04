import * as THREE from 'three';
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js';

/**
 * 共享无除零 / 无 NaN 的水面焦散 GLSL 片段：
 * - evalWaterCaustics：最初版双层细胞边缘水面焦散（供游鱼鳞片与鱼鳍按高度动态叠映）
 * - evalLiquidRippleFloor：上一版非均匀缓慢流态细丝与斑驳水光（供图书馆地面与底层纸海投影）
 */
export const WATER_CAUSTICS_GLSL = /* glsl */ `
vec2 faunaCausticHash2(vec2 p) {
  p = vec2(dot(p, vec2(127.1, 311.7)), dot(p, vec2(269.5, 183.3)));
  return fract(sin(p) * 43758.5453123);
}

float faunaCausticCell(vec2 p, float t) {
  vec2 n = floor(p);
  vec2 f = fract(p);
  float md1 = 8.0;
  float md2 = 8.0;
  for (int j = -1; j <= 1; j++) {
    for (int i = -1; i <= 1; i++) {
      vec2 g = vec2(float(i), float(j));
      vec2 o = faunaCausticHash2(n + g);
      o = 0.5 + 0.42 * sin(t + 6.2831853 * o);
      vec2 r = g + o - f;
      float d = dot(r, r);
      if (d < md1) {
        md2 = md1;
        md1 = d;
      } else if (d < md2) {
        md2 = d;
      }
    }
  }
  float edge = sqrt(max(0.0, md2)) - sqrt(max(0.0, md1));
  return pow(clamp(1.0 - smoothstep(0.0, 0.25, edge), 0.0, 1.0), 2.55);
}

// 返回 vec2(whiteCore, wideHalo)：
// whiteCore 为清晰适中的白亮水波反射主干；wideHalo 为向外舒展的柔光边缘带，用于驱动「藏色」高饱和加亮发光描边
vec2 faunaCausticCellDual(vec2 p, float t) {
  vec2 n = floor(p);
  vec2 f = fract(p);
  float md1 = 8.0;
  float md2 = 8.0;
  for (int j = -1; j <= 1; j++) {
    for (int i = -1; i <= 1; i++) {
      vec2 g = vec2(float(i), float(j));
      vec2 o = faunaCausticHash2(n + g);
      o = 0.5 + 0.42 * sin(t + 6.2831853 * o);
      vec2 r = g + o - f;
      float d = dot(r, r);
      if (d < md1) {
        md2 = md1;
        md1 = d;
      } else if (d < md2) {
        md2 = d;
      }
    }
  }
  float edge = sqrt(max(0.0, md2)) - sqrt(max(0.0, md1));
  float whiteCore = pow(clamp(1.0 - smoothstep(0.0, 0.26, edge), 0.0, 1.0), 2.55);
  float wideHalo = pow(clamp(1.0 - smoothstep(0.0, 0.48, edge), 0.0, 1.0), 1.50);
  return vec2(whiteCore, wideHalo);
}

float evalWaterCaustics(vec2 worldXZ, float t) {
  vec2 warp = vec2(
    sin(worldXZ.y * 0.48 + t * 0.45) * 0.16,
    cos(worldXZ.x * 0.44 - t * 0.40) * 0.16
  );
  vec2 p1 = (worldXZ + warp) * 0.60 + vec2(t * 0.062, -t * 0.040);
  vec2 p2 = (worldXZ - warp * 0.72) * 0.88 + vec2(-t * 0.046, t * 0.056);
  float c1 = faunaCausticCell(p1, t * 0.62);
  float c2 = faunaCausticCell(p2 + vec2(4.7, 2.3), t * 0.74 + 1.8);
  float raw = clamp(c1 * 0.70 + c2 * 0.42 + c1 * c2 * 0.52, 0.0, 1.0);
  return smoothstep(0.08, 0.88, raw);
}

// 游鱼双层焦散：返回 vec2(whiteCore, chromaEdgeFringe)
// - whiteCore：略微扩宽后的清澈水波亮纹
// - chromaEdgeFringe：紧贴白光反射外缘的环形过渡带，用于叠刷非均匀高饱和「藏色」加亮发光层
vec2 evalWaterCausticsDual(vec2 worldXZ, float t) {
  vec2 warp = vec2(
    sin(worldXZ.y * 0.46 + t * 0.45) * 0.16,
    cos(worldXZ.x * 0.43 - t * 0.40) * 0.16
  );
  vec2 p1 = (worldXZ + warp) * 0.58 + vec2(t * 0.062, -t * 0.040);
  vec2 p2 = (worldXZ - warp * 0.72) * 0.86 + vec2(-t * 0.046, t * 0.056);
  vec2 c1 = faunaCausticCellDual(p1, t * 0.62);
  vec2 c2 = faunaCausticCellDual(p2 + vec2(4.7, 2.3), t * 0.74 + 1.8);
  float coreRaw = clamp(c1.x * 0.72 + c2.x * 0.44 + c1.x * c2.x * 0.56, 0.0, 1.15);
  float haloRaw = clamp(c1.y * 0.76 + c2.y * 0.48 + c1.y * c2.y * 0.35, 0.0, 1.15);
  float whiteCore = smoothstep(0.06, 0.90, clamp(coreRaw, 0.0, 1.0));
  float wideHalo = smoothstep(0.05, 0.92, clamp(haloRaw, 0.0, 1.0));
  float edgeFringe = clamp(wideHalo - whiteCore * 0.82, 0.0, 1.0);
  return vec2(whiteCore, edgeFringe);
}

// 非均匀多尺度有机光斑包络：在空间中形成疏密不均、缓缓飘移的受光簇与静谧留白区
float evalOrganicPatchMask(vec2 p, float slowT) {
  vec2 q = p + vec2(slowT * 0.13, -slowT * 0.10);
  float m1 = sin(q.x * 1.18 + sin(q.y * 1.04 + slowT * 0.42));
  float m2 = cos(q.y * 1.36 - cos(q.x * 1.12 - slowT * 0.36) + 1.85);
  float m3 = sin((q.x * 0.86 - q.y * 0.94) + slowT * 0.28 + 3.25);
  float cloud = 0.5 + 0.5 * (m1 * 0.45 + m2 * 0.35 + m3 * 0.20);
  return smoothstep(0.36, 0.86, cloud);
}

// 纤细流态折射波纹（用于地面细丝水光）
float evalDelicateCausticWeb(vec2 p, float slowT, float sharpness) {
  vec2 w = p;
  w += 0.54 * vec2(
    sin(p.y * 1.18 + slowT * 0.56),
    cos(p.x * 1.12 - slowT * 0.48)
  );
  w += 0.26 * vec2(
    cos(w.y * 2.05 - slowT * 0.42 + 1.42),
    sin(w.x * 1.94 + slowT * 0.46 + 0.85)
  );

  float a = sin(w.x * 2.18 + w.y * 0.96 + slowT * 0.62);
  float b = sin(-w.x * 1.24 + w.y * 2.12 - slowT * 0.54 + 1.76);
  float c = sin(w.x * 1.56 - w.y * 1.78 + slowT * 0.46 + 3.12);

  float thread1 = exp(-abs(a + b * 0.76) * sharpness);
  float thread2 = exp(-abs(b - c * 0.78) * (sharpness * 1.12));
  float nodeGlow = thread1 * thread2 * 0.65;
  return clamp(thread1 * 0.62 + thread2 * 0.50 + nodeGlow, 0.0, 1.0);
}

// 地面与纸海专用：极纤细非均匀水波丝络 + 斑驳柔和光点 + 轻柔斜向水光晕
vec2 evalLiquidRippleFloor(vec2 worldXZ, float t) {
  float slowT = t * 0.14;
  mat2 sunRot = mat2(0.809, -0.588, 0.588, 0.809);
  vec2 sp = sunRot * worldXZ;

  // 强非均匀留白池：部分地砖与散页静谧沉稳，部分区域浮现丝状折射水纹
  float poolA = evalOrganicPatchMask(sp * 0.34 + vec2(0.8, -1.2), slowT * 0.85);
  float poolB = evalOrganicPatchMask(sp * 0.66 + vec2(-3.1, 2.6), slowT * 1.15);
  float sparsePool = smoothstep(0.14, 0.90, poolA * 0.62 + poolB * 0.48);

  // 极细蛛丝状焦散细纹（双层慢速错位流淌）
  float webFine = evalDelicateCausticWeb(worldXZ * 0.78 + vec2(slowT * 0.07, -slowT * 0.05), slowT, 5.2);
  float webMid = evalDelicateCausticWeb(worldXZ * 0.44 + vec2(-slowT * 0.05, slowT * 0.06) + vec2(4.2, 1.8), slowT * 0.92 + 1.3, 4.5);
  float filaments = clamp(webFine * 0.68 + webMid * 0.46, 0.0, 1.0) * (0.04 + 0.96 * sparsePool);

  // 柔和斑驳水影光斑与极淡斜向水光带
  float spotA = 0.5 + 0.5 * sin(sp.x * 2.15 + sin(sp.y * 1.92 + slowT * 0.48));
  float spotB = 0.5 + 0.5 * cos(sp.y * 2.38 - cos(sp.x * 1.76 - slowT * 0.42) + 1.1);
  float bokehSpots = smoothstep(0.62, 0.95, spotA * spotB) * poolA;
  float gentleShaft = exp(-abs(sin(sp.x * 0.56 + 0.25 * sin(sp.y * 0.45 + slowT * 0.30) - slowT * 0.24)) * 3.0) * 0.46;
  float softDapple = clamp((bokehSpots * 0.68 + gentleShaft * (0.22 + 0.78 * poolB)), 0.0, 1.0);

  return vec2(filaments, softDapple);
}
`;

/**
 * 图书馆地面与底层纸海的非均匀慢速流态水波光影层：
 * 渲染在 Layer 1 末尾（完整覆盖地板与全部 640+ 底层散页，位于 Layer 2 人物/古籍/书架之下）。
 */
export class WaterCausticsOverlay extends THREE.Mesh {
  constructor() {
    const geometry = new THREE.PlaneGeometry(24, 18, 1, 1);
    geometry.rotateX(-Math.PI / 2);

    const material = new THREE.ShaderMaterial({
      uniforms: {
        uTime: { value: 0 },
        uIntensity: { value: 0.55 },
        uColorA: { value: new THREE.Color('#9ceaf7') },
        uColorB: { value: new THREE.Color('#ffebc2') },
        uOpacity: { value: 0.36 },
      },
      vertexShader: /* glsl */ `
        varying vec3 vWorldPos;
        varying vec2 vLocalXZ;
        void main() {
          vec4 wp = modelMatrix * vec4(position, 1.0);
          vWorldPos = wp.xyz;
          vLocalXZ = position.xz;
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
      fragmentShader: /* glsl */ `
        uniform float uTime;
        uniform float uIntensity;
        uniform vec3 uColorA;
        uniform vec3 uColorB;
        uniform float uOpacity;
        varying vec3 vWorldPos;
        varying vec2 vLocalXZ;
        ${WATER_CAUSTICS_GLSL}
        void main() {
          if (uIntensity <= 0.001 || uOpacity <= 0.001) discard;
          vec2 flMain = evalLiquidRippleFloor(vWorldPos.xz, uTime);
          vec2 flWarm = evalLiquidRippleFloor(vWorldPos.xz + vec2(0.045, -0.035), uTime + 0.12);

          vec2 edgeNorm = vLocalXZ / vec2(11.0, 8.0);
          float outerFade = 1.0 - smoothstep(0.48, 1.0, length(edgeNorm));
          float leftBias = mix(1.14, 0.78, smoothstep(-3.8, 5.2, vWorldPos.x));

          float filMain = flMain.x;
          float filWarm = flWarm.x;
          float dapple = flMain.y;

          vec3 filamentRgb = uColorA * filMain * 0.72 + uColorB * filWarm * 0.56;
          vec3 dappleRgb = mix(uColorB, uColorA, 0.35) * dapple * 0.34;
          vec3 causticRgb = filamentRgb + dappleRgb;

          float strength = outerFade * leftBias * uOpacity * uIntensity;
          float lum = (max(filMain, filWarm) * 0.85 + dapple * 0.32) * strength;
          if (lum < 0.001) discard;
          gl_FragColor = vec4(causticRgb * strength, clamp(lum, 0.0, 0.68));
        }
      `,
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthTest: false,
      depthWrite: false,
    });

    super(geometry, material);
    this.name = 'library-deep-sea-caustics';
    this.position.set(0, 0.007, 0);
    // PaperSheet 在 Layer 1 的 renderOrder 可达 100 + stackIndex * 3（640+ 页约 2032+），置为 4010 确保覆盖全纸海并仍位于 Layer 2 之下
    this.renderOrder = 4010;
    this.frustumCulled = false;
    this.layers.set(1);
  }

  setMood(colorAHex, colorBHex, baseOpacity) {
    this.material.uniforms.uColorA.value.set(colorAHex);
    this.material.uniforms.uColorB.value.set(colorBHex);
    this.material.uniforms.uOpacity.value = THREE.MathUtils.clamp(baseOpacity, 0, 0.55);
  }

  setIntensity(intensity) {
    this.material.uniforms.uIntensity.value = THREE.MathUtils.clamp(Number(intensity) || 0, 0, 2.5);
  }

  update(time) {
    this.material.uniforms.uTime.value = Number.isFinite(time) ? time : 0;
  }

  dispose() {
    this.geometry.dispose();
    this.material.dispose();
    this.removeFromParent();
  }
}

/**
 * 全场景 3D 深度重建自上而下水波投影器（WebGL2 / GLSL3）：
 * - 在 Layer 1 + Layer 2 + Layer 3 绘制完成之后、Layer 4（游鱼/蝴蝶/羽毛）之前运行；
 * - 读取 writeBuffer 颜色与硬件深度纹理，重建书架、梯子、书桌、桌面物件、3D 古籍、中央人物、植物与地板纸海的真实 3D 世界坐标与法线；
 * - 顺应当前时段光源倾角将水波自上而下投射到全部物体表面，并通过 gl_FragDepth 原样透传 Layer 2/3 硬件深度给 Layer 4（不破坏右侧树叶遮挡鱼群，且绝不重复叠加到鱼身）。
 */
export class OverheadWaterCausticsProjector {
  constructor() {
    this._enabled = true;
    this._invViewProj = new THREE.Matrix4();
    this._sunSlope = new THREE.Vector2(-0.22, -0.12);

    this.uniforms = {
      tDiffuse: { value: null },
      tDepth: { value: null },
      uInvViewProj: { value: new THREE.Matrix4() },
      uCameraPos: { value: new THREE.Vector3(0, 11.46, 0.56) },
      uTime: { value: 0 },
      uIntensity: { value: 0.55 },
      uOpacity: { value: 0.36 },
      uColorA: { value: new THREE.Color('#1ec8e8') },
      uColorB: { value: new THREE.Color('#ffaa3b') },
      uSunSlope: { value: new THREE.Vector2(-0.22, -0.12) },
    };

    this.material = new THREE.ShaderMaterial({
      name: 'OverheadWaterCausticsShader',
      glslVersion: THREE.GLSL3,
      uniforms: this.uniforms,
      vertexShader: /* glsl */ `
        out vec2 vUv;
        void main() {
          vUv = uv;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: /* glsl */ `
        uniform sampler2D tDiffuse;
        uniform sampler2D tDepth;
        uniform mat4 uInvViewProj;
        uniform vec3 uCameraPos;
        uniform float uTime;
        uniform float uIntensity;
        uniform float uOpacity;
        uniform vec3 uColorA;
        uniform vec3 uColorB;
        uniform vec2 uSunSlope;

        in vec2 vUv;
        out vec4 fragColor;

        const vec3 LUMA_W = vec3(0.2126, 0.7152, 0.0722);
        ${WATER_CAUSTICS_GLSL}

        void main() {
          vec4 texel = texture(tDiffuse, vUv);
          float rawDepth = texture(tDepth, vUv).r;
          // 必须原样写出 Layer 2/3 硬件深度，确保随后绘制的 Layer 4 鱼群仍被右侧植物精准遮挡
          gl_FragDepth = rawDepth;

          vec3 col = max(texel.rgb, vec3(0.0));
          if (uIntensity <= 0.001 || uOpacity <= 0.001) {
            fragColor = vec4(col, texel.a);
            return;
          }

          // 1. 从屏幕 UV 与逆视图投影矩阵重建当前像素射线与 3D 世界坐标
          vec4 worldNearH = uInvViewProj * vec4(vUv * 2.0 - 1.0, -1.0, 1.0);
          vec4 worldFarH = uInvViewProj * vec4(vUv * 2.0 - 1.0, 1.0, 1.0);
          vec3 worldNear = worldNearH.xyz / max(abs(worldNearH.w), 0.00001);
          vec3 worldFar = worldFarH.xyz / max(abs(worldFarH.w), 0.00001);
          vec3 rd = normalize(worldFar - worldNear);
          vec3 ro = uCameraPos;

          float tFloor = (rd.y < -0.0001) ? max(0.0, (0.015 - ro.y) / rd.y) : 120.0;
          vec3 worldPos = ro + rd * min(tFloor, 60.0);
          bool isElevatedObj = false;

          if (rawDepth < 0.99995) {
            vec4 ndcObj = vec4(vUv * 2.0 - 1.0, rawDepth * 2.0 - 1.0, 1.0);
            vec4 worldObjH = uInvViewProj * ndcObj;
            vec3 worldObj = worldObjH.xyz / max(abs(worldObjH.w), 0.00001);
            if (length(worldObj - ro) <= tFloor + 0.12) {
              worldPos = worldObj;
              isElevatedObj = true;
            }
          }

          // 2. 用屏幕空间偏导安全重建 3D 表面法线（位于一致控制流内以严格符合 GLSL ES 3.00 规范）
          vec3 rawN = cross(dFdx(worldPos), dFdy(worldPos));
          vec3 surfN = vec3(0.0, 1.0, 0.0);
          if (isElevatedObj) {
            float nLen = length(rawN);
            if (nLen > 0.00001) {
              surfN = rawN / nLen;
            }
          }
          float topFaceWeight = mix(0.48, 1.0, smoothstep(0.08, 0.65, abs(surfN.y)));

          // 3. 沿光源倾角自上而下投射水面波纹（高位书架/桌面/古籍/人物按真实 3D 高度承接）
          float safeY = clamp(worldPos.y, 0.0, 7.5);
          vec2 projXZ = worldPos.xz - safeY * uSunSlope;

          vec2 flMain = evalLiquidRippleFloor(projXZ, uTime);
          vec2 flWarm = evalLiquidRippleFloor(projXZ + vec2(0.045, -0.035), uTime + 0.12);

          vec2 edgeNorm = worldPos.xz / vec2(16.8, 13.8);
          float outerFade = 1.0 - smoothstep(0.60, 1.0, length(edgeNorm));
          float leftBias = mix(1.12, 0.84, smoothstep(-4.8, 5.8, worldPos.x));
          // 越高越贴近水面，折射波纹略微更清透灵动
          float heightClarity = 1.0 + smoothstep(0.22, 4.4, safeY) * 0.30;

          float filMain = flMain.x;
          float filWarm = flWarm.x;
          float dapple = flMain.y;

          vec3 filamentRgb = uColorA * filMain * 0.78 + uColorB * filWarm * 0.62;
          vec3 dappleRgb = mix(uColorB, uColorA, 0.42) * dapple * 0.32;
          vec3 causticRgb = filamentRgb + dappleRgb;

          float strength = outerFade * leftBias * topFaceWeight * heightClarity * uOpacity * uIntensity;
          float waveEnergy = clamp(max(filMain, filWarm) * 0.90 + dapple * 0.30, 0.0, 1.0);
          float effAmount = clamp(waveEnergy * strength, 0.0, 1.15);

          if (effAmount > 0.0008) {
            float curLuma = max(dot(col, LUMA_W), 0.0);
            float curPy = curLuma / (1.0 + curLuma);

            // 暗部与中灰面（黑砖、胡桃木书架、深色书桌、皮革封面、暗色衣褶）：鲜明高饱和透光叠加
            // 亮部高光面（羊皮纸、浅色棋盘格、人物浅色衣领与面颊）：防过曝并保留柔和染色，避免惨白冲淡色彩
            float addGuard = 1.0 - 0.56 * smoothstep(0.32, 0.78, curPy);
            vec3 dominantHue = normalize(max(causticRgb, vec3(0.0001)));
            // 在亮纸页/亮肤色上做克制的色彩浸润，让波纹在浅色物体上同样保持鲜明清透的色相而不发白
            float brightTintWeight = smoothstep(0.26, 0.72, curPy) * clamp(effAmount * 0.52, 0.0, 0.40);
            vec3 tintedCol = col * mix(vec3(1.0), dominantHue * 1.18 + vec3(0.24), brightTintWeight);
            col = max(tintedCol + causticRgb * (strength * addGuard), vec3(0.0));
          }

          col = clamp(col, vec3(0.0), vec3(32.0));
          fragColor = vec4(col, texel.a);
        }
      `,
      depthTest: true,
      depthWrite: true,
      depthFunc: THREE.AlwaysDepth,
      blending: THREE.NoBlending,
    });
    this._fsQuad = new FullScreenQuad(this.material);
  }

  isActive() {
    return (
      this._enabled &&
      this.uniforms.uIntensity.value > 0.001 &&
      this.uniforms.uOpacity.value > 0.001
    );
  }

  setConfig({ enabled, intensity, colorA, colorB, opacity, sunPos } = {}) {
    if (enabled !== undefined) {
      this._enabled = Boolean(enabled);
    }
    if (intensity !== undefined) {
      this.uniforms.uIntensity.value = THREE.MathUtils.clamp(Number(intensity) || 0, 0, 2.5);
    }
    if (colorA) {
      this.uniforms.uColorA.value.set(colorA);
    }
    if (colorB) {
      this.uniforms.uColorB.value.set(colorB);
    }
    if (opacity !== undefined) {
      this.uniforms.uOpacity.value = THREE.MathUtils.clamp(Number(opacity) || 0, 0, 0.65);
    }
    if (Array.isArray(sunPos) && sunPos.length >= 3 && sunPos.every(Number.isFinite)) {
      const sy = Math.max(3.2, sunPos[1]);
      this._sunSlope.set(
        THREE.MathUtils.clamp((sunPos[0] / sy) * 0.42, -0.45, 0.45),
        THREE.MathUtils.clamp((sunPos[2] / sy) * 0.42, -0.45, 0.45),
      );
      this.uniforms.uSunSlope.value.copy(this._sunSlope);
    }
  }

  setTime(time) {
    this.uniforms.uTime.value = Number.isFinite(time) ? time : 0;
  }

  render(renderer, sourceBuffer, targetBuffer, camera) {
    this.uniforms.tDiffuse.value = sourceBuffer.texture;
    this.uniforms.tDepth.value = sourceBuffer.depthTexture;
    if (camera) {
      camera.updateMatrixWorld();
      this._invViewProj
        .copy(camera.matrixWorld)
        .multiply(camera.projectionMatrixInverse);
      this.uniforms.uInvViewProj.value.copy(this._invViewProj);
      this.uniforms.uCameraPos.value.copy(camera.position);
    }
    renderer.setRenderTarget(targetBuffer);
    renderer.clear(true, true, false);
    this._fsQuad.render(renderer);
  }

  dispose() {
    this._fsQuad?.dispose?.();
    this.material?.dispose?.();
    this._fsQuad = null;
    this.material = null;
  }
}
