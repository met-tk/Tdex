import * as THREE from 'three';

/**
 * 羽毛拟真气流被动动力学系统：
 * - 大部分时候静置在纸海表面（受静摩擦锁定，无持续自动漂浮与摆动）
 * - 仅当被拖动、滑行或落地的书页/书本从周围掠过时，受尾流卷吸、前缘侧推、下落气浪与涡旋升力驱动
 * - 离地后以轻羽各向异性空气阻力呈现落叶式滑翔、摇曳自旋与弹性羽轴弯折，最终轻盈落回纸面并归于静止
 */

export const FEATHER_SPECS = Object.freeze([
  {
    id: 'feather-ivory',
    homeX: -1.42,
    homeZ: 0.48,
    homeYaw: 0.62,
    scale: 0.78,
    color: '#fff7e6',
    emissive: '#d4bad5',
    mass: 0.16,
    restArch: 0.095,
  },
  {
    id: 'feather-lilac',
    homeX: 1.56,
    homeZ: 1.48,
    homeYaw: -0.94,
    scale: 0.64,
    color: '#e4dcf0',
    emissive: '#cfc0e4',
    mass: 0.13,
    restArch: 0.085,
  },
]);

export const FEATHER_BOUNDS = Object.freeze({
  minX: -5.1,
  maxX: 4.55,
  minZ: -2.95,
  maxZ: 3.45,
  maxY: 2.55,
});

const GRAVITY = 1.62;
const STATIC_FRICTION_ACCEL = 0.72;
const LIFT_TAKEOFF_THRESHOLD = 0.55;
const REST_SPEED_EPS = 0.012;
const REST_ANG_EPS = 0.018;
const REST_FLEX_EPS = 0.0025;
const REST_SURFACE_CLEARANCE = 0.048;
// 羽毛实像素几何半宽/半长基准（对应 wing-feather.png 裁剪区域在 0.66 x 1.65 网格中的实际羽片包络）
const FEATHER_OPAQUE_HALF_WIDTH = 0.2;
const FEATHER_OPAQUE_HALF_LENGTH = 0.8;
const FEATHER_FOOTPRINT_OFFSETS = Object.freeze([
  [0, 0],
  [0, -1],
  [0, 1],
  [0, -0.5],
  [0, 0.5],
  [-1, 0],
  [1, 0],
  [-0.8, -0.5],
  [0.8, -0.5],
  [-0.8, 0.5],
  [0.8, 0.5],
]);

/**
 * 沿羽毛当前偏航朝向与尺寸在其有效覆盖足迹上多点包络采样下方最高支撑面，
 * 避免仅按中心单点采样时，羽梢或侧缘搭到人物轮廓却仍发生局部穿模。
 */
export function sampleFeatherFootprintY(sampleRestY, x, z, yaw = 0, scale = 0.78) {
  if (typeof sampleRestY !== 'function') return 0.02;
  const safeScale = Number.isFinite(scale) && scale > 0 ? scale : 0.78;
  const halfW = FEATHER_OPAQUE_HALF_WIDTH * safeScale;
  const halfL = FEATHER_OPAQUE_HALF_LENGTH * safeScale;
  const cos = Math.cos(yaw || 0);
  const sin = Math.sin(yaw || 0);
  let maxY = -Infinity;
  for (let i = 0; i < FEATHER_FOOTPRINT_OFFSETS.length; i++) {
    const lx = FEATHER_FOOTPRINT_OFFSETS[i][0] * halfW;
    const lz = FEATHER_FOOTPRINT_OFFSETS[i][1] * halfL;
    const wx = x + lx * cos + lz * sin;
    const wz = z - lx * sin + lz * cos;
    const h = sampleRestY(wx, wz);
    if (Number.isFinite(h) && h > maxY) {
      maxY = h;
    }
  }
  return maxY > -Infinity ? maxY : 0.02;
}

/**
 * 计算羽毛在当前俯仰/侧倾角下，最低羽梢或翼缘相对中心的向下垂落量，防止倾斜着陆瞬间羽梢刺入人物表面。
 */
export function computeFeatherTiltClearance(pitch = 0, roll = 0, scale = 0.78) {
  const safeScale = Number.isFinite(scale) && scale > 0 ? scale : 0.78;
  const halfW = FEATHER_OPAQUE_HALF_WIDTH * safeScale;
  const halfL = FEATHER_OPAQUE_HALF_LENGTH * safeScale;
  return Math.abs(Math.sin(pitch || 0)) * halfL + Math.abs(Math.sin(roll || 0) * Math.cos(pitch || 0)) * halfW;
}

const _airflowOut = {
  vx: 0,
  vy: 0,
  vz: 0,
  lift: 0,
  swirlYaw: 0,
  swirlRoll: 0,
  gustEnergy: 0,
};

/**
 * 根据周围移动中的书页/书本列表，评估作用于单根羽毛处的瞬时三维流场与涡旋力矩。
 * source: { x, y, z, vx, vy, vz, radius, strength, kind }
 */
export function evaluateAirflowField(fx, fy, fz, sources, out = _airflowOut, sensitivity = 1.0) {
  out.vx = 0;
  out.vy = 0;
  out.vz = 0;
  out.lift = 0;
  out.swirlYaw = 0;
  out.swirlRoll = 0;
  out.gustEnergy = 0;

  if (!Array.isArray(sources) || sources.length === 0) return out;
  const gain = THREE.MathUtils.clamp(Number.isFinite(sensitivity) ? sensitivity : 1.0, 0.15, 2.5);

  for (let i = 0; i < sources.length; i++) {
    const src = sources[i];
    if (!src) continue;
    const svx = Number(src.vx) || 0;
    const svy = Number(src.vy) || 0;
    const svz = Number(src.vz) || 0;
    const speedXZ = Math.hypot(svx, svz);
    const downSpeed = Math.max(0, -svy);
    const totalSpeed = Math.hypot(speedXZ, svy);
    if (totalSpeed < 0.16) continue;

    const radius = Math.max(0.45, Number(src.radius) || 0.72);
    const strength = Math.max(0.3, Number(src.strength) || 1.0) * gain;
    // 书本/书页掠过形成的有效气场半径随速度适度扩张
    const influenceR = radius * 2.55 + Math.min(1.15, totalSpeed * 0.12);

    const dx = fx - src.x;
    const dz = fz - src.z;
    const dy = fy - src.y;
    const distXZ = Math.hypot(dx, dz);
    if (distXZ > influenceR * 1.45 || Math.abs(dy) > 2.35) continue;

    // 高度耦合衰减：羽毛位于掠过物体下方或近同层时受力最强
    const verticalDecay = Math.exp(-dy * dy * 0.78);

    // 1. 水平掠过尾流（后方尾流狭长卷吸 + 前缘推气排开 + 翼尖/边缘涡旋升力）
    if (speedXZ > 0.14) {
      const dirX = svx / speedXZ;
      const dirZ = svz / speedXZ;
      const along = dx * dirX + dz * dirZ;
      const cross = dx * -dirZ + dz * dirX;

      // 尾流在物体后方延伸更长（along < 0），前方压缩（along > 0）
      const alongScale = along < 0 ? influenceR * 1.38 : influenceR * 0.78;
      const crossScale = influenceR * 0.92;
      const normDistSq = (along / alongScale) ** 2 + (cross / crossScale) ** 2;

      if (normDistSq < 1.35) {
        const kernel = Math.exp(-normDistSq * 2.15) * verticalDecay;
        const speedDrive = Math.min(11.5, speedXZ);
        const effDrive = speedDrive * strength * kernel;

        // 尾流卷吸：顺着书页/书本运动方向牵引空气
        const wakeBias = along < 0 ? 1.15 : 0.72;
        out.vx += dirX * effDrive * 0.95 * wakeBias;
        out.vz += dirZ * effDrive * 0.95 * wakeBias;

        // 前缘推开与后缘回卷（侧向速度分量）
        const perpX = -dirZ;
        const perpZ = dirX;
        const lateralPushSign = cross >= 0 ? 1 : -1;
        const lateralProfile =
          along > 0
            ? 0.42 * lateralPushSign * Math.min(1, Math.abs(cross) / Math.max(0.25, radius))
            : -0.22 * lateralPushSign * Math.min(1, Math.abs(cross) / Math.max(0.25, radius));
        out.vx += perpX * effDrive * lateralProfile;
        out.vz += perpZ * effDrive * lateralProfile;

        // 伯努利负压与后缘脱涡升力（速度越快、掠过越近，抬升越明显）
        const proximity = Math.exp(-(distXZ * distXZ) / Math.max(0.25, radius * radius * 2.2));
        const liftImpulse = Math.pow(speedDrive, 1.32) * 0.46 * strength * kernel * (0.45 + 0.75 * proximity);
        out.lift += liftImpulse;
        out.vy += liftImpulse * 0.38;

        // 偏心掠过激发的偏航旋涡与侧滚翻卷力矩
        const leverArm = THREE.MathUtils.clamp(cross / Math.max(0.35, radius), -1.35, 1.35);
        out.swirlYaw += -leverArm * effDrive * 1.25;
        out.swirlRoll += leverArm * effDrive * 0.72;
        out.gustEnergy += effDrive;
      }
    }

    // 2. 书页/书本落地或急降激发的向下挤压气浪（近地时转为径向贴面吹散气流）
    if (downSpeed > 0.25 && src.y < 1.35) {
      const groundProximity = THREE.MathUtils.clamp(1.25 - src.y, 0.15, 1.0);
      const puffKernel = Math.exp(-(distXZ * distXZ) / Math.max(0.35, influenceR * influenceR * 0.65)) * verticalDecay;
      const puffDrive = Math.min(6.5, downSpeed) * strength * groundProximity * puffKernel;
      if (puffDrive > 0.02) {
        const invD = distXZ > 0.05 ? 1 / distXZ : 0;
        const radX = invD ? dx * invD : 1;
        const radZ = invD ? dz * invD : 0;
        out.vx += radX * puffDrive * 1.05;
        out.vz += radZ * puffDrive * 1.05;
        out.lift += puffDrive * 0.42;
        out.vy += puffDrive * 0.18;
        out.swirlYaw += (radX * 0.4 - radZ * 0.4) * puffDrive * 0.7;
        out.gustEnergy += puffDrive * 0.85;
      }
    }
  }

  return out;
}

export class FeatherAerodynamicsSystem {
  constructor(specs = FEATHER_SPECS) {
    this.specs = specs;
    this.states = specs.map((spec, idx) => this._createRestState(spec, idx));
    this._airflow = { ..._airflowOut };
  }

  _createRestState(spec, idx) {
    return {
      id: spec.id,
      index: idx,
      x: spec.homeX,
      y: REST_SURFACE_CLEARANCE,
      z: spec.homeZ,
      groundY: 0,
      restY: REST_SURFACE_CLEARANCE,
      vx: 0,
      vy: 0,
      vz: 0,
      pitch: 0,
      yaw: spec.homeYaw,
      roll: 0,
      omegaPitch: 0,
      omegaYaw: 0,
      omegaRoll: 0,
      // 羽轴弹性弯曲与羽尖高频气动颤动状态
      rachisBend: 0,
      rachisBendVel: 0,
      flutterAmp: 0,
      flutterPhase: idx * 2.1,
      grounded: true,
      atRest: true,
      dirtyDeform: true,
      gustMemory: 0,
      lastAirSpeed: 0,
    };
  }

  reset(sampleRestY = null) {
    for (let i = 0; i < this.specs.length; i++) {
      const spec = this.specs[i];
      const next = this._createRestState(spec, i);
      const groundY = sampleFeatherFootprintY(sampleRestY, next.x, next.z, next.yaw, spec.scale);
      next.groundY = groundY;
      next.restY = groundY + REST_SURFACE_CLEARANCE;
      next.y = next.restY;
      this.states[i] = next;
    }
  }

  syncGroundHeights(sampleRestY) {
    if (typeof sampleRestY !== 'function') return;
    for (let i = 0; i < this.states.length; i++) {
      const st = this.states[i];
      const spec = this.specs[i];
      const groundY = sampleFeatherFootprintY(sampleRestY, st.x, st.z, st.yaw, spec?.scale);
      const tiltClearance = st.grounded ? computeFeatherTiltClearance(st.pitch, st.roll, spec?.scale) : 0;
      st.groundY = groundY;
      st.restY = groundY + REST_SURFACE_CLEARANCE + tiltClearance;
      if (st.grounded) {
        st.y = st.restY;
      }
    }
  }

  /**
   * 推进所有羽毛的拟真气流被动动力学一步。
   * 无气流且已静止时直接早退，保持绝对静止与零网格重算开销。
   */
  step(delta, elapsed, sources = [], sampleRestY = null, airflowSensitivity = 1.0) {
    const dt = Math.min(Math.max(0, Number(delta) || 0), 0.04);
    if (dt <= 0) return;
    const safeElapsed = Number.isFinite(elapsed) ? elapsed : 0;

    const hasSources = Array.isArray(sources) && sources.length > 0;

    for (let i = 0; i < this.states.length; i++) {
      const st = this.states[i];
      const spec = this.specs[i];

      // 静止态且当前完全没有移动中的书页/书本气流源时，跳过地面全表采样，保持零开销绝对静止
      if (st.atRest && st.grounded && !hasSources) {
        st.lastAirSpeed = 0;
        st.dirtyDeform = false;
        continue;
      }

      const groundBase = sampleFeatherFootprintY(sampleRestY, st.x, st.z, st.yaw, spec.scale);
      const curTiltClearance = computeFeatherTiltClearance(st.pitch, st.roll, spec.scale);
      st.groundY = groundBase;
      st.restY = groundBase + REST_SURFACE_CLEARANCE + curTiltClearance;

      const air = hasSources
        ? evaluateAirflowField(st.x, st.y, st.z, sources, this._airflow, airflowSensitivity)
        : (this._airflow.vx =
            this._airflow.vy =
            this._airflow.vz =
            this._airflow.lift =
            this._airflow.swirlYaw =
            this._airflow.swirlRoll =
            this._airflow.gustEnergy =
              0,
          this._airflow);

      const airSpeedXZ = Math.hypot(air.vx, air.vz);
      st.lastAirSpeed = Math.hypot(airSpeedXZ, air.vy);

      // 静止态门禁：停在纸面且周围无足以打破静摩擦的气流时，保持绝对静止
      if (st.atRest && st.grounded) {
        const wakeDrive = airSpeedXZ * 1.15 + air.lift * 1.25 + Math.abs(air.swirlYaw) * 0.4;
        if (wakeDrive < STATIC_FRICTION_ACCEL) {
          st.y = st.restY;
          st.dirtyDeform = false;
          continue;
        }
        st.atRest = false;
      }

      st.gustMemory = Math.max(air.gustEnergy, st.gustMemory * Math.exp(-3.4 * dt));

      // 羽毛自身平面朝向的近似法向量（由 pitch/roll 决定）
      const sinRoll = Math.sin(st.roll);
      const cosRoll = Math.cos(st.roll);
      const sinPitch = Math.sin(st.pitch);
      const cosPitch = Math.cos(st.pitch);
      const sinYaw = Math.sin(st.yaw);
      const cosYaw = Math.cos(st.yaw);

      // 羽毛局部前向（沿羽轴 Z）与翼展侧向（X）
      const axisX = sinYaw * cosPitch;
      const axisZ = cosYaw * cosPitch;
      const sideX = cosYaw;
      const sideZ = -sinYaw;

      const relVx = air.vx - st.vx;
      const relVy = air.vy - st.vy;
      const relVz = air.vz - st.vz;
      const relSpeed = Math.hypot(relVx, relVy, relVz);

      // 气动阻力加速度（轻羽对气流高度敏感，且低速平滑衰减）
      const safeMass = Math.max(0.05, Number(spec.mass) || 0.15);
      const aeroGain = (0.85 / safeMass) * 0.42;
      let ax = relVx * aeroGain;
      let az = relVz * aeroGain;
      let ay = 0;

      if (st.grounded) {
        const horizAccel = Math.hypot(ax, az);
        // 纸面静摩擦与动摩擦：微风吹拂时只在纸面柔和滑移偏转，足够强的近距涡流才会将其卷起腾空
        if (horizAccel > STATIC_FRICTION_ACCEL * 0.55) {
          const frictionScale = Math.max(0, 1 - (STATIC_FRICTION_ACCEL * 0.48) / Math.max(0.001, horizAccel));
          ax *= frictionScale;
          az *= frictionScale;
        } else {
          ax *= 0.18;
          az *= 0.18;
        }

        // 仅当涡旋升力超过起飞阈值时才脱离纸面
        if (air.lift > LIFT_TAKEOFF_THRESHOLD) {
          const excessLift = air.lift - LIFT_TAKEOFF_THRESHOLD;
          st.vy = Math.min(2.4, st.vy + excessLift * 0.92 * dt * 6.0);
          st.grounded = false;
          // 腾空瞬间带出轻微自然仰角与倾角，激发落叶滑翔
          st.omegaPitch += THREE.MathUtils.clamp(-excessLift * 0.45, -1.8, 1.8) * dt * 4.0;
          st.omegaRoll += (air.swirlRoll * 0.45 + (i % 2 === 0 ? 0.55 : -0.55) * excessLift * 0.25) * dt * 3.5;
        }

        // 地面摩擦阻尼与贴面姿态回平
        const groundDrag = Math.exp(-5.4 * dt);
        st.vx = (st.vx + ax * dt) * groundDrag;
        st.vz = (st.vz + az * dt) * groundDrag;
        st.vy = Math.max(0, st.vy);

        st.omegaYaw = (st.omegaYaw + air.swirlYaw * 2.1 * dt) * Math.exp(-4.8 * dt);
        st.omegaPitch = (st.omegaPitch - st.pitch * 18.0 * dt) * Math.exp(-8.0 * dt);
        st.omegaRoll = (st.omegaRoll - st.roll * 18.0 * dt) * Math.exp(-8.0 * dt);
      } else {
        // 腾空态：轻羽各向异性气动滑翔模型（法向高阻力 + 落叶摇曳耦合）
        const bladeFlatness = Math.abs(cosPitch * cosRoll);
        // 越平展，下落空气阻力越大（真实羽毛低终端速度与缓降感）
        const verticalDrag = 2.6 + bladeFlatness * 4.4;
        ay = -GRAVITY + air.lift * 1.45 + relVy * verticalDrag * 0.55;

        // 落叶式侧倾-滑翔耦合：倾斜的羽面将下落势能转化为侧向柔滑漂移
        const fallSpeed = Math.max(0, -st.vy);
        const glideSide = -sinRoll * (0.65 + fallSpeed * 2.45);
        const glideFore = sinPitch * (0.45 + fallSpeed * 1.65);
        ax += (sideX * glideSide + axisX * glideFore) * 1.35;
        az += (sideZ * glideSide + axisZ * glideFore) * 1.35;

        const airDragXZ = Math.exp(-(1.35 + (1 - bladeFlatness) * 0.9) * dt);
        st.vx = (st.vx + ax * dt) * airDragXZ;
        st.vz = (st.vz + az * dt) * airDragXZ;
        st.vy = THREE.MathUtils.clamp((st.vy + ay * dt) * Math.exp(-verticalDrag * 0.38 * dt), -1.35, 2.85);

        // 气动回复力矩 + 落叶摆振（水平滑移速度反推侧倾角形成自然左右摇摆）
        const vSide = st.vx * sideX + st.vz * sideZ;
        const vFore = st.vx * axisX + st.vz * axisZ;
        const rollAeroTorque = -st.roll * 6.8 + vSide * 2.25 + air.swirlRoll * 1.35;
        const pitchAeroTorque = -st.pitch * 7.4 - vFore * 1.75 + Math.sin(safeElapsed * 2.1 + st.index) * fallSpeed * 0.32;
        const yawAeroTorque = air.swirlYaw * 1.65 - vSide * 0.45;

        st.omegaRoll = (st.omegaRoll + rollAeroTorque * dt) * Math.exp(-2.15 * dt);
        st.omegaPitch = (st.omegaPitch + pitchAeroTorque * dt) * Math.exp(-2.4 * dt);
        st.omegaYaw = (st.omegaYaw + yawAeroTorque * dt) * Math.exp(-1.9 * dt);
      }

      // 位置与姿态积分
      st.x += st.vx * dt;
      st.y += st.vy * dt;
      st.z += st.vz * dt;
      st.yaw += st.omegaYaw * dt;
      st.pitch = THREE.MathUtils.clamp(st.pitch + st.omegaPitch * dt, -0.78, 0.78);
      st.roll = THREE.MathUtils.clamp(st.roll + st.omegaRoll * dt, -0.92, 0.92);

      // 软空间边界：防止强气流把羽毛吹出主视野或撞入边缘书架/花槽
      if (st.x < FEATHER_BOUNDS.minX) {
        st.x = FEATHER_BOUNDS.minX;
        st.vx = Math.abs(st.vx) * 0.28;
      } else if (st.x > FEATHER_BOUNDS.maxX) {
        st.x = FEATHER_BOUNDS.maxX;
        st.vx = -Math.abs(st.vx) * 0.28;
      }
      if (st.z < FEATHER_BOUNDS.minZ) {
        st.z = FEATHER_BOUNDS.minZ;
        st.vz = Math.abs(st.vz) * 0.28;
      } else if (st.z > FEATHER_BOUNDS.maxZ) {
        st.z = FEATHER_BOUNDS.maxZ;
        st.vz = -Math.abs(st.vz) * 0.28;
      }
      if (st.y > FEATHER_BOUNDS.maxY) {
        st.y = FEATHER_BOUNDS.maxY;
        st.vy = Math.min(0, st.vy * 0.2);
      }

      // 重新按当前落点与朝向足迹采样最高支撑面高度并检测柔和着陆
      const nextGround = sampleFeatherFootprintY(sampleRestY, st.x, st.z, st.yaw, spec.scale);
      const nextTiltClearance = computeFeatherTiltClearance(st.pitch, st.roll, spec.scale);
      st.groundY = nextGround;
      st.restY = nextGround + REST_SURFACE_CLEARANCE + nextTiltClearance;
      if (st.y <= st.restY) {
        st.y = st.restY;
        if (st.vy < 0) st.vy = 0;
        st.grounded = true;
        // 落地瞬间的纸面轻摩擦缓冲
        st.vx *= 0.88;
        st.vz *= 0.88;
      } else if (st.grounded) {
        const surfaceGap = st.y - (nextGround + REST_SURFACE_CLEARANCE);
        if (surfaceGap > nextTiltClearance + 0.025) {
          // 从人物/凸起表面滑出时，平滑转为腾空滑落至低处纸面
          st.grounded = false;
        } else {
          // 贴面姿态回平时同步降回中心高度
          st.y = st.restY;
        }
      }

      // 羽轴弹性弯曲与羽尖颤动（完全由气流与自身相对空速激发，静止时平滑归零）
      const speedMag = Math.hypot(st.vx, st.vy, st.vz);
      const targetBend = THREE.MathUtils.clamp(
        air.lift * 0.075 + relSpeed * 0.032 + Math.abs(st.vy) * 0.09,
        0,
        0.28,
      );
      const bendAccel = (targetBend - st.rachisBend) * 42.0 - st.rachisBendVel * 7.8;
      st.rachisBendVel += bendAccel * dt;
      st.rachisBend = THREE.MathUtils.clamp(st.rachisBend + st.rachisBendVel * dt, -0.06, 0.32);

      const targetFlutter = THREE.MathUtils.clamp((relSpeed * 0.045 + speedMag * 0.035) * (st.grounded ? 0.55 : 1.0), 0, 0.14);
      st.flutterAmp = THREE.MathUtils.lerp(st.flutterAmp, targetFlutter, 1 - Math.exp(-9.0 * dt));
      st.flutterPhase += dt * (4.5 + Math.min(10, relSpeed * 2.2 + speedMag * 2.0));

      st.dirtyDeform = true;

      // 归静收敛判定：着陆后线速度、角速度、姿态倾角与弹性形变都低于阈值时，彻底锁回完全静止态
      const angMag = Math.hypot(st.omegaPitch, st.omegaYaw, st.omegaRoll);
      const tiltMag = Math.hypot(st.pitch, st.roll);
      const flexMag = Math.abs(st.rachisBend) + Math.abs(st.rachisBendVel) * 0.15 + st.flutterAmp;
      if (
        st.grounded &&
        speedMag < REST_SPEED_EPS &&
        angMag < REST_ANG_EPS &&
        tiltMag < 0.015 &&
        flexMag < REST_FLEX_EPS &&
        air.gustEnergy < 0.08 &&
        air.lift < LIFT_TAKEOFF_THRESHOLD * 0.5
      ) {
        st.vx = 0;
        st.vy = 0;
        st.vz = 0;
        st.pitch = 0;
        st.roll = 0;
        st.omegaPitch = 0;
        st.omegaYaw = 0;
        st.omegaRoll = 0;
        st.rachisBend = 0;
        st.rachisBendVel = 0;
        st.flutterAmp = 0;
        st.restY = nextGround + REST_SURFACE_CLEARANCE;
        st.y = st.restY;
        st.atRest = true;
      }
    }
  }
}
