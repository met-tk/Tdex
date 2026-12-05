import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import {
  BUTTERFLY_SPECS,
  CRUISE_SECONDS,
  SCHOOL,
  altitudeForX,
  butterflyPoseAt,
  cruisePoint,
  fishSpine,
  schoolPose,
  schoolPosition,
} from './faunaMotion.js';
import {
  FEATHER_BOUNDS,
  FEATHER_SPECS,
  FeatherAerodynamicsSystem,
  computeFeatherTiltClearance,
  evaluateAirflowField,
  sampleFeatherFootprintY,
} from './featherAerodynamics.js';
import { OriginCharacterCenterpiece } from '../OriginCharacterCenterpiece.js';
import { OC_SANCTUARY } from '../../config/theme.js';
import { CHARACTER_PRESETS } from '../../config/visualSchemes.js';
import { RoseKoi, koiRadius } from './RoseKoi.js';
import { OverheadWaterCausticsProjector, WaterCausticsOverlay } from './WaterCausticsOverlay.js';
import { AnimalDecorationLayer, getSceneWaterCausticsMood } from './AnimalDecorationLayer.js';
import { DEFAULT_FAUNA_PREFS, sanitizeFaunaPrefs } from '../../config/faunaPrefsContract.js';

test('figure-8 cruise path is closed, continuous, and forms asymmetric left/right lobes', () => {
  const samples = [];
  const N = 400;
  for (let i = 0; i < N; i++) {
    samples.push(cruisePoint(i / N));
  }

  let minX = Infinity;
  let maxX = -Infinity;
  let minZLeft = Infinity;
  let maxZLeft = -Infinity;
  let minZRight = Infinity;
  let maxZRight = -Infinity;

  for (const p of samples) {
    assert.ok(Number.isFinite(p.x) && Number.isFinite(p.y) && Number.isFinite(p.z));
    minX = Math.min(minX, p.x);
    maxX = Math.max(maxX, p.x);
    if (p.x < 1.5) {
      minZLeft = Math.min(minZLeft, p.z);
      maxZLeft = Math.max(maxZLeft, p.z);
    } else if (p.x > 2.2) {
      minZRight = Math.min(minZRight, p.z);
      maxZRight = Math.max(maxZRight, p.z);
    }
  }

  // 左侧大环贴近镜头抬升（透视校准后世界 x 达 -1.5 仍占据左视域）、右侧小环紧凑伸入树叶下方
  assert.ok(minX < -1.35, `expected left reach < -1.35, got ${minX}`);
  assert.ok(maxX > 4.8 && maxX < 5.6, `expected right reach inside foliage canopy (4.8..5.6), got ${maxX}`);
  const maxY = Math.max(...samples.map((p) => p.y));
  const minY = Math.min(...samples.map((p) => p.y));
  assert.ok(maxY > 7.8 && maxY < 9.0, `left apex should graze near camera (7.8..9.0), got ${maxY}`);
  assert.ok(minY >= 1.1 && minY <= 1.5, `right trough should dive under leaves (1.1..1.5), got ${minY}`);

  let closestCrossDist = Infinity;
  let crossYDiff = 0;
  for (let i = 0; i < N; i++) {
    for (let j = i + 45; j < N - 45; j++) {
      const a = samples[i];
      const b = samples[j];
      const dXZ = Math.hypot(a.x - b.x, a.z - b.z);
      if (dXZ < closestCrossDist) {
        closestCrossDist = dXZ;
        crossYDiff = Math.abs(a.y - b.y);
      }
    }
  }
  assert.ok(closestCrossDist < 0.25, `figure-8 branches should cross in XZ, closest=${closestCrossDist}`);
  assert.ok(crossYDiff > 0.15, `crossing branches should separate slightly in Y, got ${crossYDiff}`);
});

test('altitude monotonically rises toward left camera-grazing apex and drops under right foliage canopy', () => {
  const xs = [-1.6, -1.0, -0.3, 0.4, 1.2, 2.0, 2.8, 3.6, 4.5, 5.4];
  for (let i = 1; i < xs.length; i++) {
    assert.ok(
      altitudeForX(xs[i]) < altitudeForX(xs[i - 1]),
      `altitude must strictly decrease rightward: x=${xs[i - 1]} -> ${xs[i]}`,
    );
  }

  let leftCount = 0;
  let leftSumY = 0;
  let maxOverallY = -Infinity;
  let rightCount = 0;
  let rightMaxY = -Infinity;
  let rightMinY = Infinity;

  for (let i = 0; i < SCHOOL.length; i++) {
    for (let t = 0; t < CRUISE_SECONDS; t += 0.35) {
      const p = schoolPosition(t, i, new THREE.Vector3(), DEFAULT_FAUNA_PREFS.fishSpread);
      assert.ok(p.x <= 5.65, `fish must stay clear of right stone planter, got x=${p.x}`);
      assert.ok(p.y >= 1.0 && p.y <= 9.0, `fish must stay between floor and safe camera clearance, got y=${p.y}`);
      maxOverallY = Math.max(maxOverallY, p.y);
      if (p.x < -0.6) {
        leftCount++;
        leftSumY += p.y;
      }
      if (p.x > 3.2) {
        rightCount++;
        rightMaxY = Math.max(rightMaxY, p.y);
        rightMinY = Math.min(rightMinY, p.y);
      }
    }
  }

  assert.ok(leftCount > 0 && rightCount > 0);
  const meanLeftY = leftSumY / leftCount;
  assert.ok(meanLeftY > 7.0, `left-side fish should soar close to camera (> 7.0), got ${meanLeftY.toFixed(2)}`);
  assert.ok(maxOverallY > 8.0 && maxOverallY <= 8.95, `peak height should graze near lens (8.0..8.95), got ${maxOverallY.toFixed(2)}`);
  assert.ok(rightMaxY <= 2.35, `right-side fish should stay under foliage canopy (<= 2.35), got ${rightMaxY.toFixed(2)}`);
  assert.ok(rightMinY >= 1.05, `right-side fish should stay safely above floor/books, got ${rightMinY.toFixed(2)}`);
});

test('small varied fish follow leader tightly with strong size hierarchy and seamless loop', () => {
  assert.equal(SCHOOL.length, 10);
  assert.equal(DEFAULT_FAUNA_PREFS.fishCount, 4);
  assert.equal(DEFAULT_FAUNA_PREFS.fishSpread, 1.5);
  const leader = SCHOOL[0];
  const defaultSchool = SCHOOL.slice(0, DEFAULT_FAUNA_PREFS.fishCount);

  // 明显的体型差距：全群大鱼 vs 幼鱼 >= 3.5x，默认 4 条编队 >= 2.4x
  const smallestAllScale = Math.min(...SCHOOL.map((f) => f.scale));
  const smallestDefaultScale = Math.min(...defaultSchool.map((f) => f.scale));
  assert.ok(leader.scale / smallestAllScale >= 3.5, `expected dramatic leader-to-fry size ratio, got ${leader.scale / smallestAllScale}`);
  assert.ok(leader.scale / smallestDefaultScale >= 2.4, `expected clear leader-to-follower ratio in default 4 fish, got ${leader.scale / smallestDefaultScale}`);

  // 外观配色与形态差异化：无完全同色克隆
  const uniqueTints = new Set(defaultSchool.map((f) => f.palette.bodyTint));
  assert.equal(uniqueTints.size, defaultSchool.length, 'each default fish should have a distinct colorway');

  // 小鱼沿领头大鱼身后舒展跟随：默认 1.5x 间距前后更舒展（无叠压拥挤），同时保持有序尾随
  let minEscortDist = Infinity;
  let maxDistToLeader = 0;
  for (let t = 0; t < CRUISE_SECONDS; t += 1.0) {
    const leadPos = schoolPosition(t, 0, new THREE.Vector3(), DEFAULT_FAUNA_PREFS.fishSpread);
    for (let i = 1; i < defaultSchool.length; i++) {
      const fPos = schoolPosition(t, i, new THREE.Vector3(), DEFAULT_FAUNA_PREFS.fishSpread);
      const d = leadPos.distanceTo(fPos);
      if (i === 1) minEscortDist = Math.min(minEscortDist, d);
      maxDistToLeader = Math.max(maxDistToLeader, d);
    }
  }
  assert.ok(minEscortDist > 1.0, `followers should have comfortable breathing room behind leader, minDist=${minEscortDist.toFixed(2)}`);
  assert.ok(maxDistToLeader < 10.5, `default 4-fish school should stay coherently grouped behind leader, maxDist=${maxDistToLeader.toFixed(2)}`);

  // 整圈无缝衔接 + 3D 速度切线对齐 + 严格平滑无抽搐检验（覆盖默认 1.5 与极限上限 3.0 间距、全部 10 席）
  for (const spreadVal of [DEFAULT_FAUNA_PREFS.fishSpread, 3.0]) {
    for (let i = 0; i < SCHOOL.length; i++) {
      const start = schoolPose(0, i, spreadVal);
      const end = schoolPose(CRUISE_SECONDS, i, spreadVal);
      for (const key of ['x', 'y', 'z', 'yaw', 'pitch', 'roll', 'turnBend', 'pitchBend']) {
        assert.ok(Math.abs(start[key] - end[key]) < 1e-4, `seamless wrap mismatch on ${key} for fish ${i} at spread=${spreadVal}`);
      }
      let prev = start;
      const stepDt = 0.05;
      for (let t = stepDt; t <= CRUISE_SECONDS + 1e-6; t += stepDt) {
        const p = schoolPose(t, i, spreadVal);
        assert.ok(p.x <= 5.65, `fish ${i} exceeded right planter bound at spread=${spreadVal}: x=${p.x}`);
        assert.ok(p.y >= 1.0 && p.y <= 9.0, `fish ${i} out of safe Y bounds at spread=${spreadVal}: y=${p.y}`);
        let dyaw = p.yaw - prev.yaw;
        while (dyaw > Math.PI) dyaw -= Math.PI * 2;
        while (dyaw < -Math.PI) dyaw += Math.PI * 2;
        const yawDegS = (Math.abs(dyaw) / stepDt) * (180 / Math.PI);
        const pitchDegS = (Math.abs(p.pitch - prev.pitch) / stepDt) * (180 / Math.PI);
        const rollDegS = (Math.abs(p.roll - prev.roll) / stepDt) * (180 / Math.PI);
        assert.ok(yawDegS < 55, `fish ${i} yaw twitch detected at spread=${spreadVal}: ${yawDegS.toFixed(1)} deg/s at t=${t.toFixed(2)}`);
        assert.ok(pitchDegS < 55, `fish ${i} pitch twitch detected at spread=${spreadVal}: ${pitchDegS.toFixed(1)} deg/s at t=${t.toFixed(2)}`);
        assert.ok(rollDegS < 25, `fish ${i} roll twitch detected at spread=${spreadVal}: ${rollDegS.toFixed(1)} deg/s at t=${t.toFixed(2)}`);
        prev = p;
      }
      if (spreadVal === DEFAULT_FAUNA_PREFS.fishSpread) {
        for (let t = 0; t < CRUISE_SECONDS; t += 2.0) {
          const p = schoolPose(t, i, spreadVal);
          const next = schoolPosition(t + 0.08, i, new THREE.Vector3(), spreadVal);
          const prevP = schoolPosition(t - 0.08, i, new THREE.Vector3(), spreadVal);
          const dir = next.sub(prevP).normalize();
          const forward = new THREE.Vector3(1, 0, 0).applyEuler(new THREE.Euler(p.roll, p.yaw, p.pitch, 'YZX'));
          assert.ok(dir.dot(forward) > 0.99, `nose should follow 3D velocity tangent, dot=${dir.dot(forward)}`);
        }
      }
    }
  }
});

test('butterflies mostly cluster around active flora with small probability elsewhere and fly head-first', () => {
  assert.equal(BUTTERFLY_SPECS.length, 14);
  const speciesSet = new Set(BUTTERFLY_SPECS.map((b) => b.species));
  const tintSet = new Set(BUTTERFLY_SPECS.map((b) => b.wingTint));
  assert.ok(speciesSet.size >= 4, `expected >= 4 butterfly species archetypes, got ${speciesSet.size}`);
  assert.ok(tintSet.size >= 10, `expected rich diverse butterfly palettes, got ${tintSet.size}`);

  const defaultSeven = BUTTERFLY_SPECS.slice(0, DEFAULT_FAUNA_PREFS.butterflyCount);
  const nearFloraDefault = defaultSeven.filter((b) => b.nearFlora).length;
  assert.ok(nearFloraDefault >= 5 && nearFloraDefault < defaultSeven.length, `expected majority near flora + rare roamers, got ${nearFloraDefault}/${defaultSeven.length}`);

  for (let i = 0; i < BUTTERFLY_SPECS.length; i++) {
    assert.ok(BUTTERFLY_SPECS[i].scale <= 0.36, 'butterflies should be petite and refined');
    const pose = butterflyPoseAt(12.5, i, 'right');
    const next = butterflyPoseAt(12.52, i, 'right');
    assert.ok(Object.values(pose).every(Number.isFinite));
    if (BUTTERFLY_SPECS[i].nearFlora) {
      assert.ok(pose.x > 2.8, `right-flora butterfly ${i} should stay around right foliage, got x=${pose.x.toFixed(2)}`);
      const leftPose = butterflyPoseAt(12.5, i, 'left');
      assert.ok(leftPose.x < -2.8, `left-flora butterfly ${i} should migrate to left foliage, got x=${leftPose.x.toFixed(2)}`);
    }
    const velXZ = new THREE.Vector3(next.x - pose.x, 0, next.z - pose.z).normalize();
    const forwardXZ = new THREE.Vector3(0, 0, -1).applyAxisAngle(new THREE.Vector3(0, 1, 0), pose.yaw);
    assert.ok(
      velXZ.dot(forwardXZ) > 0.96,
      `butterfly ${i} head (-Z) must face horizontal velocity direction, dot=${velXZ.dot(forwardXZ)}`,
    );
  }
});

test('feathers stay completely still at rest and scale airflow response with sensitivity', () => {
  const sys = new FeatherAerodynamicsSystem(FEATHER_SPECS);
  const sampleRestY = () => 0.04;
  sys.reset(sampleRestY);

  const initial0 = { ...sys.states[0] };
  for (let step = 0; step < 300; step++) {
    sys.step(1 / 60, step / 60, [], sampleRestY, 1.0);
  }
  assert.equal(sys.states[0].atRest, true);
  assert.equal(sys.states[0].x, initial0.x);
  assert.equal(sys.states[0].y, initial0.y);

  const src = [{ kind: 'book', x: -0.5, y: 0.5, z: 0.2, vx: 5.0, vy: 0, vz: 0, radius: 1.05, strength: 1.65 }];
  const airLow = evaluateAirflowField(0, 0.1, 0, src, { vx: 0, vy: 0, vz: 0, lift: 0, swirlYaw: 0, swirlRoll: 0, gustEnergy: 0 }, 0.5);
  const airHigh = evaluateAirflowField(0, 0.1, 0, src, { vx: 0, vy: 0, vz: 0, lift: 0, swirlYaw: 0, swirlRoll: 0, gustEnergy: 0 }, 1.8);
  assert.ok(airHigh.gustEnergy > airLow.gustEnergy * 3.0, 'higher featherAirflow sensitivity should amplify wake');

  let becameAirborne = false;
  for (let step = 0; step < 32; step++) {
    const bookX = initial0.x - 1.2 + step * 0.11;
    sys.step(
      1 / 60,
      7 + step / 60,
      [{ kind: 'book', x: bookX, y: 0.65, z: initial0.z + 0.22, vx: 6.6, vy: 0, vz: 0.4, radius: 1.05, strength: 1.65 }],
      sampleRestY,
      1.0,
    );
    if (!sys.states[0].grounded) becameAirborne = true;
  }
  assert.equal(becameAirborne, true, 'close fast book pass should lift feather off the paper');

  for (let step = 0; step < 900; step++) {
    sys.step(1 / 60, 8 + step / 60, [], sampleRestY, 1.0);
  }
  const settled = sys.states[0];
  assert.equal(settled.grounded, true);
  assert.equal(settled.atRest, true);
  assert.ok(settled.x >= FEATHER_BOUNDS.minX && settled.x <= FEATHER_BOUNDS.maxX);
});

test('RoseKoi variants scale caustics with altitude, WaterCausticsOverlay & prefs contract behave safely', () => {
  assert.ok(koiRadius(0.35) > 0.28);
  assert.equal(fishSpine(1.08, 4.2), 0);

  const koi = new RoseKoi(new THREE.Texture(), new THREE.Texture(), 0.55, SCHOOL[1]);
  koi.setAltitudeEffect(1.3);
  const lowCaustics = koi.uniforms.uCausticsElevation.value;
  koi.setAltitudeEffect(8.4);
  const highCaustics = koi.uniforms.uCausticsElevation.value;
  assert.ok(highCaustics > lowCaustics * 10, `higher camera-grazing fish should get much stronger water caustics (${lowCaustics} -> ${highCaustics})`);
  assert.ok(koi.parts.every((p) => p.obj.castShadow === false), 'koi should not cast sharp ShadowMap cutouts');

  const overlay = new WaterCausticsOverlay();
  overlay.setMood('#4ac2ff', '#92acff', 0.28);
  overlay.setIntensity(1.25);
  overlay.update(4.5);
  assert.equal(overlay.material.uniforms.uIntensity.value, 1.25);
  overlay.dispose();

  // 全场景 3D 深度投影水波通道及四时高饱和配色核验
  const projector = new OverheadWaterCausticsProjector();
  for (const timeId of ['morning', 'afternoon', 'dusk', 'night']) {
    const mood = getSceneWaterCausticsMood(timeId);
    const cA = new THREE.Color(mood.colorA);
    const cB = new THREE.Color(mood.colorB);
    const hslA = {};
    const hslB = {};
    cA.getHSL(hslA);
    cB.getHSL(hslB);
    assert.ok(hslA.s >= 0.7 && hslB.s >= 0.7, `${timeId} caustics palette should have rich saturation (${hslA.s.toFixed(2)}, ${hslB.s.toFixed(2)})`);
    projector.setConfig({ enabled: true, intensity: 0.55, colorA: mood.colorA, colorB: mood.colorB, opacity: mood.opacity, sunPos: [-5.2, 10.4, -2.8] });
    assert.equal(projector.isActive(), true);
  }
  projector.setConfig({ enabled: false });
  assert.equal(projector.isActive(), false);
  projector.dispose();

  const sanitized = sanitizeFaunaPrefs({
    showFish: false,
    fishCount: 99,
    fishSpread: 9.5,
    butterflyCount: 0,
    fishGlow: 1.85,
    butterflyGlow: 0.4,
    featherGlow: 2.1,
    causticsIntensity: 'bad',
    featherAirflow: 1.5,
  });
  assert.equal(sanitized.showFish, false);
  assert.equal(sanitized.showButterflies, true);
  assert.equal(sanitized.fishCount, 10);
  assert.equal(sanitized.fishSpread, 3.0);
  assert.equal(sanitized.butterflyCount, 1);
  assert.equal(sanitized.fishGlow, 1.85);
  assert.equal(sanitized.butterflyGlow, 0.4);
  assert.equal(sanitized.featherGlow, 2.1);
  assert.equal(sanitized.causticsIntensity, DEFAULT_FAUNA_PREFS.causticsIntensity);
  assert.equal(sanitized.featherAirflow, 1.5);

  // 旧版单一 faunaGlow 存档应平滑迁移至三项独立泛光
  const migrated = sanitizeFaunaPrefs({ faunaGlow: 1.65 });
  assert.equal(migrated.fishGlow, 1.65);
  assert.equal(migrated.butterflyGlow, 1.65);
  assert.equal(migrated.featherGlow, 1.65);
  assert.equal(migrated.fishCount, 4);
  assert.equal(migrated.fishSpread, 1.5);

  // AnimalDecorationLayer 加载前提前销毁无泄漏
  const scene = new THREE.Scene();
  const layer = new AnimalDecorationLayer(scene);
  assert.equal(layer.isVisible(), false);
  layer.dispose();
  assert.equal(scene.children.length, 0);
});

test('OriginCharacterCenterpiece.sampleSurfaceYAtWorld covers sculpted body, breathing envelope, and cushion', () => {
  const scene = new THREE.Scene();
  const maskW = 16;
  const maskH = 16;
  const maskData = new Uint8Array(maskW * maskH);
  // 仅中央区域为不透明人物轮廓，四周保留透明边界
  for (let y = 3; y <= 12; y++) {
    for (let x = 4; x <= 11; x++) {
      maskData[y * maskW + x] = 1;
    }
  }
  const makeOcAssets = (withCushion) => ({
    texture: new THREE.Texture(),
    aspect: 0.72,
    alphaMask: { width: maskW, height: maskH, data: maskData },
    contactShadowMap: new THREE.Texture(),
    relief: null,
    isStandaloneCushion: withCushion,
    cushionAsset: withCushion
      ? {
          texture: new THREE.Texture(),
          aspect: 1.4,
          contactShadowMap: new THREE.Texture(),
          relief: null,
        }
      : null,
  });

  const oc = new OriginCharacterCenterpiece(scene, CHARACTER_PRESETS[0], makeOcAssets(false), null);
  oc.update(Math.PI / (2 * 1.35)); // 呼吸波峰
  oc.touchPulse = 1;
  oc.update(Math.PI / (2 * 1.35));

  // 验证人物中心最高隆起及网格顶点高度均低于 sampleSurfaceYAtWorld 返回值
  const centerY = oc.sampleSurfaceYAtWorld(OC_SANCTUARY.x, OC_SANCTUARY.z + oc.centerOffsetZ);
  assert.ok(Number.isFinite(centerY) && centerY > oc.baseY + 0.1, `expected elevated center surface, got ${centerY}`);

  const pos = oc.mesh.geometry.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const vx = pos.getX(i);
    const vy = pos.getY(i);
    const vz = pos.getZ(i);
    const cos = Math.cos(oc.currentRotationY);
    const sin = Math.sin(oc.currentRotationY);
    const wx = OC_SANCTUARY.x + vx * cos + vz * sin;
    const wz = OC_SANCTUARY.z + oc.centerOffsetZ - vx * sin + vz * cos;
    if (oc.isOpaqueAtWorld(wx, wz)) {
      const sampled = oc.sampleSurfaceYAtWorld(wx, wz);
      assert.ok(sampled !== null && sampled + 1e-6 >= oc.baseY + vy, `sampled ${sampled} should cover vertex ${oc.baseY + vy}`);
    }
  }

  // 透明外缘返回 null
  assert.equal(oc.sampleSurfaceYAtWorld(OC_SANCTUARY.x + 2.0, OC_SANCTUARY.z), null);

  // 切换到带独立软枕的 4 号角色后，软枕露出的边缘也可被正确采样
  oc.applyCharacterPreset(CHARACTER_PRESETS[3], makeOcAssets(true));
  const cushionWorldX = OC_SANCTUARY.x - 1.25;
  const cushionWorldZ = OC_SANCTUARY.z + oc.centerOffsetZ + CHARACTER_PRESETS[3].cushionOffset[1];
  const cushionY = oc.sampleSurfaceYAtWorld(cushionWorldX, cushionWorldZ);
  assert.ok(Number.isFinite(cushionY) && cushionY > oc.baseY, `expected cushion height > baseY, got ${cushionY}`);

  // 隐藏角色后返回 null
  oc.setUserVisible(false);
  assert.equal(oc.sampleSurfaceYAtWorld(OC_SANCTUARY.x, OC_SANCTUARY.z + oc.centerOffsetZ), null);

  oc.dispose();
});

test('feathers sample oriented footprint over character plateau, clear tilt on landing, and slide off ledges cleanly', () => {
  // 模拟中间有隆起人物区域（y=0.26）、周围低处书页（y=0.04）的高度场
  const plateauAt = (wx, wz) => (Math.abs(wx) <= 0.8 && Math.abs(wz) <= 1.2 ? 0.26 : 0.04);

  // 羽毛中心位于人物外侧 (-1.05, 0)，但羽轴沿 yaw=PI/2 指向人物区，羽梢搭上高处人物
  const sampled = sampleFeatherFootprintY(plateauAt, -1.05, 0, Math.PI / 2, 0.78);
  assert.equal(sampled, 0.26);

  const customSpecs = [
    {
      ...FEATHER_SPECS[0],
      homeX: -1.05,
      homeZ: 0.0,
      homeYaw: Math.PI / 2,
    },
  ];
  const sys = new FeatherAerodynamicsSystem(customSpecs);
  sys.reset(plateauAt);
  assert.ok(sys.states[0].y >= 0.26 + 0.048 - 1e-6, 'resting feather touching character should sit above character height');
  assert.equal(sys.states[0].groundY, 0.26);

  // 倾斜降落到人物区域上方：最低羽梢/侧缘不得刺入人物表面
  const st = sys.states[0];
  st.x = 0;
  st.z = 0;
  st.y = 0.42;
  st.vy = -0.9;
  st.pitch = 0.45;
  st.roll = 0.28;
  st.grounded = false;
  st.atRest = false;
  for (let step = 0; step < 180; step++) {
    sys.step(1 / 60, step / 60, [], plateauAt, 1.0);
    const lowestEdgeY = st.y - computeFeatherTiltClearance(st.pitch, st.roll, customSpecs[0].scale);
    assert.ok(
      lowestEdgeY >= 0.26 + 0.048 - 1e-5,
      `tilted feather lowest edge (${lowestEdgeY}) should never dip below raised character surface`,
    );
  }
  assert.equal(st.grounded, true);
  assert.equal(st.atRest, true);

  // 从人物边缘水平滑出到低处书页时，应自然转为下落并停稳在低处书页上，而非悬空锁死
  st.x = 1.65;
  st.z = 0;
  st.atRest = false;
  st.vx = 0.6;
  for (let step = 0; step < 240; step++) {
    sys.step(1 / 60, 5 + step / 60, [], plateauAt, 1.0);
  }
  assert.equal(st.grounded, true);
  assert.equal(st.atRest, true);
  assert.ok(Math.abs(st.y - (0.04 + 0.048)) < 1e-4, `feather slid off plateau should settle onto lower paper, got y=${st.y}`);

  // 隐藏人物导致地面高度骤降时，syncGroundHeights 立即同步静止羽毛高度
  sys.reset(plateauAt);
  assert.ok(sys.states[0].y > 0.3);
  sys.syncGroundHeights(() => 0.04);
  assert.ok(Math.abs(sys.states[0].y - (0.04 + 0.048)) < 1e-6);
});

test('AnimalDecorationLayer places feather shadows on Layer 4 with depthTest and syncs shadow height', () => {
  const scene = new THREE.Scene();
  let surfaceH = 0.28;
  const layer = new AnimalDecorationLayer(scene, {
    sampleRestY: () => surfaceH,
  });
  layer._buildEntities(new THREE.Texture(), new THREE.Texture(), new THREE.Texture());
  layer._loaded = true;
  layer.resetFeathers();

  assert.equal(layer.featherShadows.length, FEATHER_SPECS.length);
  for (let i = 0; i < layer.featherShadows.length; i++) {
    const sh = layer.featherShadows[i];
    assert.equal(sh.layers.isEnabled(4), true, 'feather shadow should render in Layer 4');
    assert.equal(sh.layers.isEnabled(1), false, 'feather shadow should not be buried in Layer 1');
    assert.equal(sh.material.depthTest, true);
    assert.equal(sh.material.depthWrite, false);
    assert.ok(sh.renderOrder < 0, 'feather shadow should render before Layer 4 transparent elements');
    assert.ok(sh.position.y > surfaceH && sh.position.y < layer.feathers[i].position.y);
  }

  surfaceH = 0.05;
  layer.syncFeatherGroundHeights();
  assert.ok(layer.feathers[0].position.y < 0.12);
  assert.ok(layer.featherShadows[0].position.y > 0.05 && layer.featherShadows[0].position.y < layer.feathers[0].position.y);

  layer.dispose();
});
