import { SCENE_CONFIG } from '../config/theme.js';

/**
 * 2D 有向包围盒（OBB）压覆物理与局部堆叠拓扑计算
 * 负责精确计算四角压覆自由度、抽页拓扑上闭包与基于真实堆叠拓扑的物理休止高度
 */

function sheetLocalToWorld(sheet, lx, lz) {
  const cos = Math.cos(-sheet.mesh.rotation.y);
  const sin = Math.sin(-sheet.mesh.rotation.y);
  return {
    wx: sheet.currentPos.x + lx * cos - lz * sin,
    wz: sheet.currentPos.y + lx * sin + lz * cos,
  };
}

function smoothPointFreedomAgainstUpper(wx, wz, upper, featherBand = 0.055) {
  const dx = wx - upper.currentPos.x;
  const dz = wz - upper.currentPos.y;
  const cos = Math.cos(upper.mesh.rotation.y);
  const sin = Math.sin(upper.mesh.rotation.y);
  const lx = dx * cos - dz * sin;
  const lz = dx * sin + dz * cos;
  const outsideDist = Math.max(Math.abs(lx) - upper.width * 0.5, Math.abs(lz) - upper.height * 0.5);
  if (outsideDist <= 0.012) return 0.0;
  if (outsideDist >= 0.012 + featherBand) return 1.0;
  const t = (outsideDist - 0.012) / featherBand;
  return t * t * (3 - 2 * t);
}

export function getOBBOverlapSAT(ax, az, aRotY, aHx, aHz, bx, bz, bRotY, bHx, bHz, minThreshold = 0.015) {
  const cosA = Math.cos(-aRotY);
  const sinA = Math.sin(-aRotY);
  const cosB = Math.cos(-bRotY);
  const sinB = Math.sin(-bRotY);

  const uxAX = cosA;
  const uxAZ = sinA;
  const uzAX = -sinA;
  const uzAZ = cosA;

  const uxBX = cosB;
  const uxBZ = sinB;
  const uzBX = -sinB;
  const uzBZ = cosB;

  const dx = bx - ax;
  const dz = bz - az;

  const maxR = Math.hypot(aHx, aHz) + Math.hypot(bHx, bHz);
  if (dx * dx + dz * dz > maxR * maxR) return null;

  const axes = [
    [uxAX, uxAZ],
    [uzAX, uzAZ],
    [uxBX, uxBZ],
    [uzBX, uzBZ],
  ];

  let minPenetration = Infinity;
  let sepAxisX = 1;
  let sepAxisZ = 0;

  for (let i = 0; i < 4; i++) {
    const axisX = axes[i][0];
    const axisZ = axes[i][1];

    const dist = Math.abs(dx * axisX + dz * axisZ);
    const projA =
      aHx * Math.abs(uxAX * axisX + uxAZ * axisZ) +
      aHz * Math.abs(uzAX * axisX + uzAZ * axisZ);
    const projB =
      bHx * Math.abs(uxBX * axisX + uxBZ * axisZ) +
      bHz * Math.abs(uzBX * axisX + uzBZ * axisZ);

    const overlap = projA + projB - dist;
    if (overlap <= minThreshold) return null;

    if (overlap < minPenetration) {
      minPenetration = overlap;
      const sign = dx * axisX + dz * axisZ >= 0 ? 1 : -1;
      sepAxisX = axisX * sign;
      sepAxisZ = axisZ * sign;
    }
  }

  const clampA = Math.min(1, Math.max(0.2, 0.5 + minPenetration * 0.25));
  return {
    penetration: minPenetration,
    overlapCenterX: ax + dx * clampA * 0.65,
    overlapCenterZ: az + dz * clampA * 0.65,
    sepAxisX,
    sepAxisZ,
  };
}

export function getSheetOverlapInfo(sheetA, sheetB, minThreshold = 0.015) {
  return getOBBOverlapSAT(
    sheetA.currentPos.x,
    sheetA.currentPos.y,
    sheetA.mesh.rotation.y,
    sheetA.width * 0.5,
    sheetA.height * 0.5,
    sheetB.currentPos.x,
    sheetB.currentPos.y,
    sheetB.mesh.rotation.y,
    sheetB.width * 0.5,
    sheetB.height * 0.5,
    minThreshold,
  );
}

export function getCoveringSheets(target, allSheets, minThreshold = 0.015) {
  const covering = [];
  for (let i = 0; i < allSheets.length; i++) {
    const other = allSheets[i];
    if (other === target || other.passLayer === 4) continue;
    const otherIsHigher =
      other.passLayer > target.passLayer ||
      (other.passLayer === target.passLayer && other.stackIndex > target.stackIndex);
    if (!otherIsHigher) continue;
    const info = getSheetOverlapInfo(target, other, minThreshold);
    if (info) {
      covering.push({ sheet: other, info });
    }
  }
  return covering;
}

export function computeSheetCornerFreedom(sheet, covering) {
  if (!covering || covering.length === 0) {
    return { cornerFree: [1, 1, 1, 1], edgeFree: [1, 1, 1, 1], centerFree: 1 };
  }

  const hx = sheet.width * 0.48;
  const hz = sheet.height * 0.48;
  const evalSample = (lx, lz) => {
    const { wx, wz } = sheetLocalToWorld(sheet, lx, lz);
    let minFree = 1.0;
    for (let i = 0; i < covering.length; i++) {
      const f = smoothPointFreedomAgainstUpper(wx, wz, covering[i].sheet);
      if (f < minFree) minFree = f;
      if (minFree <= 0.001) return 0.0;
    }
    return minFree;
  };

  return {
    cornerFree: [
      evalSample(-hx, -hz),
      evalSample(hx, -hz),
      evalSample(hx, hz),
      evalSample(-hx, hz),
    ],
    edgeFree: [evalSample(0, -hz), evalSample(hx, 0), evalSample(0, hz), evalSample(-hx, 0)],
    centerFree: evalSample(0, 0),
  };
}

export function worldToSheetNormalizedLocal(sheet, wx, wz) {
  const dx = wx - sheet.currentPos.x;
  const dz = wz - sheet.currentPos.y;
  const cos = Math.cos(sheet.mesh.rotation.y);
  const sin = Math.sin(sheet.mesh.rotation.y);
  const lx = dx * cos - dz * sin;
  const lz = dx * sin + dz * cos;
  return {
    nx: Math.max(-1, Math.min(1, lx / Math.max(0.01, sheet.width * 0.5))),
    nz: Math.max(-1, Math.min(1, lz / Math.max(0.01, sheet.height * 0.5))),
  };
}

export function computeLocalRestHeights(allSheets) {
  const { baseY, overlapStepY, tieBreakStepY } = SCENE_CONFIG.sheets;
  const ordered = [...allSheets].sort((a, b) => a.stackIndex - b.stackIndex);
  let maxLayer1Top = baseY;

  for (let i = 0; i < ordered.length; i++) {
    const s = ordered[i];
    const moundBase = s.moundBaseY || 0;
    let supportY = baseY + moundBase;
    if (s.passLayer === 3) {
      supportY = Math.max(supportY, maxLayer1Top + 0.006);
    }

    for (let j = 0; j < i; j++) {
      const lower = ordered[j];
      if (lower.passLayer === 4) continue;
      if (lower.passLayer > s.passLayer) continue;

      const dx = s.currentPos.x - lower.currentPos.x;
      const dz = s.currentPos.y - lower.currentPos.y;
      const maxD = (s.width + s.height + lower.width + lower.height) * 0.32;
      if (dx * dx + dz * dz > maxD * maxD) continue;

      if (getSheetOverlapInfo(s, lower, 0.004)) {
        if (lower.localRestY > supportY) {
          supportY = lower.localRestY;
        }
      }
    }

    s.localSupportY = supportY;
    s.localRestY = supportY + overlapStepY + (s.stackIndex % 16) * tieBreakStepY;
    if (s.passLayer === 1 && s.localRestY > maxLayer1Top) {
      maxLayer1Top = s.localRestY;
    }
  }
}
