import type {
  CarveNodeParams,
  FoliageDistributorNodeParams,
  FoliagePaletteNodeParams,
  GrafterNodeParams,
  GravityNodeParams,
  GrowerNodeParams,
  MeshBuilderNodeParams,
  OutputNodeParams,
  PresetNodeParams,
  PVEBone,
  PVEBranchSectionMesh,
  PVEFoliageInstance,
  PVEGeneratedTree,
  PVEGraph,
  PVENode,
  Quat,
  ScaleNodeParams,
  TwistNodeParams,
  Vec3,
} from '../types/pve';
import { fbm3D, SeededRNG } from './rng';

const GOLDEN_ANGLE_RAD = (137.507764 * Math.PI) / 180;

function v3(x = 0, y = 0, z = 0): Vec3 {
  return { x, y, z };
}

function add3(a: Vec3, b: Vec3): Vec3 {
  return { x: a.x + b.x, y: a.y + b.y, z: a.z + b.z };
}

function sub3(a: Vec3, b: Vec3): Vec3 {
  return { x: a.x - b.x, y: a.y - b.y, z: a.z - b.z };
}

function mul3(a: Vec3, s: number): Vec3 {
  return { x: a.x * s, y: a.y * s, z: a.z * s };
}

function len3(a: Vec3): number {
  return Math.hypot(a.x, a.y, a.z);
}

function norm3(a: Vec3): Vec3 {
  const l = len3(a);
  if (l < 1e-7) return { x: 0, y: 1, z: 0 };
  return { x: a.x / l, y: a.y / l, z: a.z / l };
}

function dot3(a: Vec3, b: Vec3): number {
  return a.x * b.x + a.y * b.y + a.z * b.z;
}

function cross3(a: Vec3, b: Vec3): Vec3 {
  return {
    x: a.y * b.z - a.z * b.y,
    y: a.z * b.x - a.x * b.z,
    z: a.x * b.y - a.y * b.x,
  };
}

function rotateAroundAxis(vec: Vec3, axis: Vec3, angleRad: number): Vec3 {
  const k = norm3(axis);
  const c = Math.cos(angleRad);
  const s = Math.sin(angleRad);
  const kv = dot3(k, vec);
  const kxv = cross3(k, vec);
  return {
    x: vec.x * c + kxv.x * s + k.x * kv * (1 - c),
    y: vec.y * c + kxv.y * s + k.y * kv * (1 - c),
    z: vec.z * c + kxv.z * s + k.z * kv * (1 - c),
  };
}

function quatFromBasis(right: Vec3, up: Vec3, forward: Vec3): Quat {
  const m00 = right.x,
    m01 = up.x,
    m02 = forward.x;
  const m10 = right.y,
    m11 = up.y,
    m12 = forward.y;
  const m20 = right.z,
    m21 = up.z,
    m22 = forward.z;
  const trace = m00 + m11 + m22;
  let x = 0,
    y = 0,
    z = 0,
    w = 1;
  if (trace > 0) {
    const s = 0.5 / Math.sqrt(trace + 1.0);
    w = 0.25 / s;
    x = (m21 - m12) * s;
    y = (m02 - m20) * s;
    z = (m10 - m01) * s;
  } else if (m00 > m11 && m00 > m22) {
    const s = 2.0 * Math.sqrt(1.0 + m00 - m11 - m22);
    w = (m21 - m12) / s;
    x = 0.25 * s;
    y = (m01 + m10) / s;
    z = (m02 + m20) / s;
  } else if (m11 > m22) {
    const s = 2.0 * Math.sqrt(1.0 + m11 - m00 - m22);
    w = (m02 - m20) / s;
    x = (m01 + m10) / s;
    y = 0.25 * s;
    z = (m12 + m21) / s;
  } else {
    const s = 2.0 * Math.sqrt(1.0 + m22 - m00 - m11);
    w = (m10 - m01) / s;
    x = (m02 + m20) / s;
    y = (m12 + m21) / s;
    z = 0.25 * s;
  }
  const qLen = Math.hypot(x, y, z, w) || 1;
  return { x: x / qLen, y: y / qLen, z: z / qLen, w: w / qLen };
}

function buildOrthonormalBasis(dir: Vec3): { u: Vec3; v: Vec3 } {
  const n = norm3(dir);
  const ref = Math.abs(n.y) < 0.92 ? v3(0, 1, 0) : v3(1, 0, 0);
  const u = norm3(cross3(ref, n));
  const v = norm3(cross3(n, u));
  return { u, v };
}

function hexToRgb(hex: string): [number, number, number] {
  const clean = hex.replace('#', '');
  if (clean.length !== 6) return [0.4, 0.6, 0.3];
  const n = parseInt(clean, 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255].map(
    (c) => c / 255
  ) as [number, number, number];
}

function rgbToHex(r: number, g: number, b: number): string {
  const clamp = (x: number) =>
    Math.max(0, Math.min(255, Math.round(x * 255)))
      .toString(16)
      .padStart(2, '0');
  return `#${clamp(r)}${clamp(g)}${clamp(b)}`;
}

function lerpColorHex(a: string, b: string, t: number): string {
  const [ar, ag, ab] = hexToRgb(a);
  const [br, bg, bb] = hexToRgb(b);
  const k = Math.max(0, Math.min(1, t));
  return rgbToHex(ar + (br - ar) * k, ag + (bg - ag) * k, ab + (bb - ab) * k);
}

/**
 * Topologically orders PVE nodes by their graph connections.
 */
export function topologicalSortNodes(graph: PVEGraph): PVENode[] {
  const nodeMap = new Map<string, PVENode>();
  const inDegree = new Map<string, number>();
  const adj = new Map<string, string[]>();

  for (const node of graph.nodes) {
    nodeMap.set(node.id, node);
    inDegree.set(node.id, 0);
    adj.set(node.id, []);
  }

  for (const conn of graph.connections) {
    if (!nodeMap.has(conn.fromNodeId) || !nodeMap.has(conn.toNodeId)) continue;
    adj.get(conn.fromNodeId)!.push(conn.toNodeId);
    inDegree.set(conn.toNodeId, (inDegree.get(conn.toNodeId) ?? 0) + 1);
  }

  const queue: string[] = [];
  for (const [id, deg] of inDegree.entries()) {
    if (deg === 0) queue.push(id);
  }

  const ordered: PVENode[] = [];
  while (queue.length > 0) {
    const id = queue.shift()!;
    const node = nodeMap.get(id);
    if (node) ordered.push(node);
    for (const nextId of adj.get(id) ?? []) {
      const nextDeg = (inDegree.get(nextId) ?? 0) - 1;
      inDegree.set(nextId, nextDeg);
      if (nextDeg === 0) queue.push(nextId);
    }
  }

  // Append any disconnected or cyclic remainder deterministically
  for (const node of graph.nodes) {
    if (!ordered.includes(node)) ordered.push(node);
  }
  return ordered;
}

/**
 * Re-attaches all child bones after a parent bone's endpoints move.
 */
function propagateBoneHierarchy(bones: PVEBone[]): void {
  const byId = new Map<number, PVEBone>();
  for (const b of bones) byId.set(b.id, b);

  for (const bone of bones) {
    if (bone.parentId === -1) continue;
    const parent = byId.get(bone.parentId);
    if (!parent) continue;
    const delta = sub3(parent.end, bone.start);
    if (Math.abs(delta.x) > 1e-6 || Math.abs(delta.y) > 1e-6 || Math.abs(delta.z) > 1e-6) {
      bone.start = { ...parent.end };
      bone.end = add3(bone.end, delta);
      bone.direction = norm3(sub3(bone.end, bone.start));
      bone.length = len3(sub3(bone.end, bone.start));
    }
  }
}

function updateTipFlags(bones: PVEBone[]): void {
  const hasChild = new Set<number>();
  for (const b of bones) {
    if (!b.prunedByCarve && b.parentId !== -1) {
      hasChild.add(b.parentId);
    }
  }
  for (const b of bones) {
    b.isTip = !b.prunedByCarve && !hasChild.has(b.id);
  }
}

function generateGrowerSkeleton(
  params: GrowerNodeParams,
  seedOffset = 0
): PVEBone[] {
  const rng = new SeededRNG(params.seed + seedOffset);
  const bones: PVEBone[] = [];
  let nextBoneId = 0;
  const maxBones = 1400;

  interface QueueBranch {
    parentId: number;
    generation: number;
    start: Vec3;
    direction: Vec3;
    totalLength: number;
    startRadius: number;
    endRadius: number;
    phase: number;
    grafted: boolean;
    segCount: number;
  }

  const queue: QueueBranch[] = [
    {
      parentId: -1,
      generation: 0,
      start: v3(0, 0, 0),
      direction: norm3(v3(rng.signed() * 0.04, 1, rng.signed() * 0.04)),
      totalLength: Math.max(0.6, params.treeHeight),
      startRadius: Math.max(0.025, params.trunkRadius),
      endRadius: Math.max(0.008, params.trunkRadius * 0.16),
      phase: rng.next(),
      grafted: false,
      segCount: Math.max(4, Math.round(params.segmentsPerBranch)),
    },
  ];

  while (queue.length > 0 && bones.length < maxBones) {
    const branch = queue.shift()!;
    const segLen = branch.totalLength / branch.segCount;
    let curStart = { ...branch.start };
    let curDir = norm3(branch.direction);
    let curParent = branch.parentId;
    const branchBones: PVEBone[] = [];

    for (let s = 0; s < branch.segCount; s++) {
      const t0 = s / branch.segCount;
      const t1 = (s + 1) / branch.segCount;

      // Apical / phototropism / gravitropism steering
      const tropismY =
        params.phototropism * (0.12 + 0.15 * (1 - branch.generation / 4)) -
        params.gravitropism * 0.22;
      const wobbleScale = 0.08 + branch.generation * 0.04;
      const steer = v3(
        rng.signed() * wobbleScale,
        tropismY,
        rng.signed() * wobbleScale
      );
      curDir = norm3(add3(curDir, steer));

      const curEnd = add3(curStart, mul3(curDir, segLen));
      const flare0 =
        branch.generation === 0 && s === 0 ? params.rootFlare : 1.0;
      const r0 =
        (branch.startRadius +
          (branch.endRadius - branch.startRadius) *
            Math.pow(t0, params.taperExponent)) *
        flare0;
      const r1 =
        branch.startRadius +
        (branch.endRadius - branch.startRadius) *
          Math.pow(t1, params.taperExponent);

      const stiffness = Math.max(
        0.04,
        Math.min(
          1,
          (1 - branch.generation * 0.24) * (1 - t0 * 0.45)
        )
      );
      const radialDist = Math.hypot(curEnd.x, curEnd.z);
      const sunExposure = Math.max(
        0.05,
        Math.min(
          1,
          0.32 +
            0.38 * Math.max(0, curEnd.y / Math.max(1, params.treeHeight)) +
            0.3 * Math.min(1, radialDist / Math.max(0.5, params.treeHeight * 0.55))
        )
      );

      const bone: PVEBone = {
        id: nextBoneId++,
        parentId: curParent,
        generation: branch.generation,
        chainIndex: s,
        chainLength: branch.segCount,
        normalizedChainPos: t1,
        start: curStart,
        end: curEnd,
        direction: curDir,
        length: segLen,
        radiusStart: Math.max(0.0035, r0),
        radiusEnd: Math.max(0.0025, r1),
        sunExposure,
        stiffness,
        phase: branch.phase,
        isTip: s === branch.segCount - 1,
        grafted: branch.grafted,
        prunedByCarve: false,
      };
      bones.push(bone);
      branchBones.push(bone);
      curParent = bone.id;
      curStart = curEnd;
    }

    // Spawn child branches if below max generation
    if (branch.generation < params.generations) {
      const nextGen = branch.generation + 1;
      const baseAngleRad = (params.branchAngle * Math.PI) / 180;
      const varAngleRad = (params.branchAngleVariance * Math.PI) / 180;
      let azimuth = rng.range(0, Math.PI * 2);

      let spawnedOnBranch = 0;
      for (let s = 0; s < branchBones.length; s++) {
        const host = branchBones[s];
        const normPos = (s + 1) / branchBones.length;
        if (normPos < params.pruneThreshold) continue;

        const spawnProb =
          params.branchDensity *
          (0.45 + 0.55 * normPos) *
          (branch.generation === 0 ? 1.0 : 0.85);

        const forceTrunkLimb =
          branch.generation === 0 &&
          spawnedOnBranch < 4 &&
          s >= branchBones.length - (4 - spawnedOnBranch);

        if (!forceTrunkLimb && !rng.chance(Math.min(0.96, spawnProb))) continue;
        spawnedOnBranch += 1;

        let spokes = 1;
        if (params.phyllotaxy === 'opposite') {
          spokes = s % 2 === 0 ? 2 : 1;
        } else if (params.phyllotaxy === 'whorled' && branch.generation === 0) {
          spokes = rng.int(2, 4);
        }

        for (let k = 0; k < spokes; k++) {
          if (bones.length + queue.length >= maxBones) break;
          if (params.phyllotaxy === 'golden') {
            azimuth += GOLDEN_ANGLE_RAD;
          } else if (params.phyllotaxy === 'opposite') {
            azimuth += k === 0 ? Math.PI * 0.5 : Math.PI;
          } else if (params.phyllotaxy === 'whorled') {
            azimuth += (Math.PI * 2) / spokes + rng.signed() * 0.15;
          } else {
            azimuth += Math.PI + rng.signed() * 0.6;
          }

          const { u, v } = buildOrthonormalBasis(host.direction);
          const radialVec = norm3(
            add3(mul3(u, Math.cos(azimuth)), mul3(v, Math.sin(azimuth)))
          );
          const tilt = Math.max(
            0.18,
            baseAngleRad +
              rng.signed() * varAngleRad -
              params.apicalDominance * 0.14 * (1 - normPos)
          );
          const childDir = norm3(
            add3(
              mul3(host.direction, Math.cos(tilt)),
              mul3(radialVec, Math.sin(tilt))
            )
          );

          const apicalScale =
            1 - params.apicalDominance * 0.35 * (1 - normPos);
          const childLen =
            branch.totalLength *
            params.lengthDecay *
            apicalScale *
            rng.range(0.78, 1.15);
          const childRadius = Math.min(
            host.radiusEnd * 0.86,
            host.radiusEnd * params.radiusDecay * rng.range(0.85, 1.1)
          );

          if (childLen < 0.08) continue;

          queue.push({
            parentId: host.id,
            generation: nextGen,
            start: { ...host.end },
            direction: childDir,
            totalLength: childLen,
            startRadius: Math.max(0.004, childRadius),
            endRadius: Math.max(0.002, childRadius * 0.24),
            phase: rng.next(),
            grafted: false,
            segCount: Math.max(3, branch.segCount - 1),
          });
        }
      }
    }
  }

  return bones;
}

function applyGrafter(
  bones: PVEBone[],
  params: GrafterNodeParams,
  seed: number
): PVEBone[] {
  if (!params.enabled) return bones;
  const rng = new SeededRNG(seed + 511);
  const result = bones.map((b) => ({ ...b }));
  let nextId = result.reduce((m, b) => Math.max(m, b.id), 0) + 1;
  const maxTotal = 1650;

  // Optional basal coppice shoots (e.g. Common Hazel)
  if (params.basalShoots > 0 && result.length > 0) {
    const rootOrigin = result[0].start;
    const shootCount = Math.min(6, Math.round(params.basalShoots));
    for (let i = 0; i < shootCount; i++) {
      const ang = (i / shootCount) * Math.PI * 2 + rng.range(-0.2, 0.2);
      const tilt = rng.range(0.28, 0.55);
      let dir = norm3(
        v3(Math.cos(ang) * Math.sin(tilt), Math.cos(tilt), Math.sin(ang) * Math.sin(tilt))
      );
      let curStart = add3(rootOrigin, v3(Math.cos(ang) * 0.04, 0, Math.sin(ang) * 0.04));
      let curParent = result[0].id;
      const shootLen = (result[0].length * result[0].chainLength) * params.graftScale * rng.range(0.75, 0.98);
      const segs = 5;
      const baseR = result[0].radiusStart * 0.42;
      for (let s = 0; s < segs; s++) {
        const t0 = s / segs;
        const t1 = (s + 1) / segs;
        dir = norm3(add3(dir, v3(rng.signed() * 0.08, 0.12, rng.signed() * 0.08)));
        const end = add3(curStart, mul3(dir, shootLen / segs));
        const bone: PVEBone = {
          id: nextId++,
          parentId: curParent,
          generation: 1,
          chainIndex: s,
          chainLength: segs,
          normalizedChainPos: t1,
          start: curStart,
          end,
          direction: dir,
          length: shootLen / segs,
          radiusStart: Math.max(0.004, baseR * (1 - t0 * 0.72)),
          radiusEnd: Math.max(0.0025, baseR * (1 - t1 * 0.72)),
          sunExposure: 0.45 + 0.45 * t1,
          stiffness: 0.65 * (1 - t0 * 0.4),
          phase: rng.next(),
          isTip: s === segs - 1,
          grafted: true,
          prunedByCarve: false,
        };
        result.push(bone);
        curParent = bone.id;
        curStart = end;
      }
    }
  }

  // Secondary graft twigs along qualifying host bones
  const candidates = result.filter(
    (b) =>
      !b.grafted &&
      b.generation >= params.minGeneration &&
      b.generation <= params.maxGeneration &&
      b.normalizedChainPos >= 0.3
  );

  const spreadRad = (params.graftSpreadAngle * Math.PI) / 180;
  for (const host of candidates) {
    if (result.length >= maxTotal) break;
    if (!rng.chance(params.graftProbability * 0.55)) continue;

    const count = Math.max(1, Math.min(3, Math.round(params.graftSubBranches)));
    for (let k = 0; k < count; k++) {
      if (result.length >= maxTotal) break;
      const { u, v } = buildOrthonormalBasis(host.direction);
      const az = rng.range(0, Math.PI * 2);
      const radial = norm3(add3(mul3(u, Math.cos(az)), mul3(v, Math.sin(az))));
      let dir = norm3(
        add3(
          mul3(host.direction, Math.cos(spreadRad)),
          mul3(radial, Math.sin(spreadRad))
        )
      );
      const segs = 3;
      const graftLen = host.length * 1.45 * params.graftScale * rng.range(0.8, 1.25);
      const startR = Math.max(0.003, host.radiusEnd * 0.68);
      let curStart = { ...host.end };
      let curParent = host.id;
      const gen = Math.min(3, host.generation + 1);
      const phase = rng.next();

      for (let s = 0; s < segs; s++) {
        const t0 = s / segs;
        const t1 = (s + 1) / segs;
        dir = norm3(add3(dir, v3(rng.signed() * 0.08, 0.08, rng.signed() * 0.08)));
        const end = add3(curStart, mul3(dir, graftLen / segs));
        const bone: PVEBone = {
          id: nextId++,
          parentId: curParent,
          generation: gen,
          chainIndex: s,
          chainLength: segs,
          normalizedChainPos: t1,
          start: curStart,
          end,
          direction: dir,
          length: graftLen / segs,
          radiusStart: Math.max(0.0025, startR * (1 - t0 * 0.7)),
          radiusEnd: Math.max(0.0018, startR * (1 - t1 * 0.7)),
          sunExposure: Math.min(1, host.sunExposure + 0.12),
          stiffness: Math.max(0.04, 0.28 - gen * 0.06),
          phase,
          isTip: s === segs - 1,
          grafted: true,
          prunedByCarve: false,
        };
        result.push(bone);
        curParent = bone.id;
        curStart = end;
      }
    }
  }

  return result;
}

function applyTwistAndNoise(
  bones: PVEBone[],
  params: TwistNodeParams,
  seed: number
): void {
  const byId = new Map<number, PVEBone>();
  for (const b of bones) byId.set(b.id, b);

  for (const bone of bones) {
    if (bone.parentId !== -1) {
      const parent = byId.get(bone.parentId);
      if (parent) bone.start = { ...parent.end };
    }

    const height = Math.max(0, bone.end.y);
    const twistAngle = height * params.trunkTwistTurns * 0.55;
    let dir = rotateAroundAxis(bone.direction, v3(0, 1, 0), twistAngle * 0.25);

    const nX = fbm3D(
      bone.end.x * params.noiseFrequency,
      bone.end.y * params.noiseFrequency,
      bone.end.z * params.noiseFrequency,
      seed + 13
    );
    const nZ = fbm3D(
      bone.end.x * params.noiseFrequency + 17.3,
      bone.end.y * params.noiseFrequency,
      bone.end.z * params.noiseFrequency + 9.1,
      seed + 71
    );
    const curl = params.branchCurlStrength * (0.4 + bone.generation * 0.35);
    dir = norm3(add3(dir, v3(nX * curl, 0, nZ * curl)));

    const knotWave = Math.sin(height * 4.5 + bone.phase * 6.28);
    if (bone.generation === 0 && knotWave > 0.65) {
      bone.radiusStart *= 1 + params.knotStrength * 0.22;
    }

    bone.direction = dir;
    bone.end = add3(bone.start, mul3(dir, bone.length));
  }
}

function applyScale(bones: PVEBone[], params: ScaleNodeParams): void {
  const sx = params.globalScale * params.crownSpreadScale;
  const sy = params.globalScale * params.heightScale;
  const sz = params.globalScale * params.crownSpreadScale;
  const sr = params.globalScale * params.radiusScale;

  for (const bone of bones) {
    const genTwig = bone.generation >= 2 ? params.twigScale : 1.0;
    bone.start = v3(bone.start.x * sx, bone.start.y * sy, bone.start.z * sz);
    bone.end = v3(bone.end.x * sx, bone.end.y * sy, bone.end.z * sz);
    const diff = sub3(bone.end, bone.start);
    bone.length = len3(diff) * (bone.generation >= 2 ? genTwig : 1);
    bone.direction = norm3(diff);
    if (bone.generation >= 2) {
      bone.end = add3(bone.start, mul3(bone.direction, bone.length));
    }
    bone.radiusStart *= sr * (bone.generation >= 2 ? genTwig : 1);
    bone.radiusEnd *= sr * (bone.generation >= 2 ? genTwig : 1);
  }
  propagateBoneHierarchy(bones);
}

function applyGravity(bones: PVEBone[], params: GravityNodeParams): void {
  const byId = new Map<number, PVEBone>();
  for (const b of bones) byId.set(b.id, b);

  for (const bone of bones) {
    if (bone.parentId !== -1) {
      const parent = byId.get(bone.parentId);
      if (parent) bone.start = { ...parent.end };
    }
    if (bone.generation === 0) {
      bone.end = add3(bone.start, mul3(bone.direction, bone.length));
      continue;
    }

    const flex = (1 - bone.stiffness) * params.branchFlexibility;
    const tipBoost =
      bone.normalizedChainPos > 0.65 ? params.tipDroopBias * 0.65 : 0;
    const droop = params.gravityStrength * (flex + tipBoost);
    const lift = params.sunUpwardLift * bone.sunExposure * 0.45;
    const deltaY = -droop + (bone.isTip ? lift : lift * 0.35);

    bone.direction = norm3(add3(bone.direction, v3(0, deltaY, 0)));
    bone.end = add3(bone.start, mul3(bone.direction, bone.length));
  }
}

function applyCarve(bones: PVEBone[], params: CarveNodeParams): void {
  const windRad = (params.windShearDirectionDeg * Math.PI) / 180;
  const windVec = v3(Math.cos(windRad), 0, Math.sin(windRad));

  for (const bone of bones) {
    if (bone.generation === 0) continue;

    if (params.mode === 'clearance') {
      if (bone.end.y < params.clearanceHeight && bone.generation >= 1) {
        if (bone.start.y < params.clearanceHeight) {
          bone.prunedByCarve = true;
        }
      }
    } else if (params.mode === 'dome') {
      const rXZ = Math.max(0.3, params.crownRadius);
      const rY = Math.max(0.4, params.crownRadius * 0.95);
      const dx = bone.end.x / rXZ;
      const dy = (bone.end.y - params.crownHeightOffset) / rY;
      const dz = bone.end.z / rXZ;
      const distSq = dx * dx + dy * dy + dz * dz;

      const sdx = bone.start.x / rXZ;
      const sdy = (bone.start.y - params.crownHeightOffset) / rY;
      const sdz = bone.start.z / rXZ;
      const startDistSq = sdx * sdx + sdy * sdy + sdz * sdz;

      const threshold = 1.0 + (1 - params.carveHardness) * 0.65;
      if (startDistSq > threshold * 1.15 && bone.generation >= 2) {
        bone.prunedByCarve = true;
      } else if (distSq > threshold) {
        bone.length *= Math.max(0.35, Math.sqrt(threshold / distSq));
        bone.end = add3(bone.start, mul3(bone.direction, bone.length));
      }
    } else if (params.mode === 'windShear') {
      const upwindProj = -dot3(bone.end, windVec);
      if (upwindProj > params.crownRadius * (0.75 - params.windShearStrength * 0.45)) {
        if (bone.generation >= 2) {
          bone.prunedByCarve = true;
        }
      }
      if (bone.end.y < params.clearanceHeight && bone.generation >= 1) {
        bone.prunedByCarve = true;
      }
      // Also lean branches gently downwind
      const lean = params.windShearStrength * 0.25 * (1 - bone.stiffness);
      bone.direction = norm3(add3(bone.direction, mul3(windVec, lean)));
      bone.end = add3(bone.start, mul3(bone.direction, bone.length));
    } else if (params.mode === 'asymmetric') {
      const asymDist = Math.hypot(
        bone.end.x - params.crownRadius * 0.25,
        bone.end.z
      );
      if (asymDist > params.crownRadius * (1.15 - params.carveHardness * 0.35)) {
        if (bone.generation >= 2) bone.prunedByCarve = true;
      }
    }
  }

  // Cascade prune children whose parent was pruned
  const prunedIds = new Set<number>();
  for (const b of bones) {
    if (b.prunedByCarve) prunedIds.add(b.id);
    else if (b.parentId !== -1 && prunedIds.has(b.parentId)) {
      b.prunedByCarve = true;
      prunedIds.add(b.id);
    }
  }

  propagateBoneHierarchy(bones);
  updateTipFlags(bones);
}

function buildBranchSectionMesh(
  bones: PVEBone[],
  params: MeshBuilderNodeParams
): PVEBranchSectionMesh {
  const activeBones = bones.filter((b) => !b.prunedByCarve);
  const positions: number[] = [];
  const normals: number[] = [];
  const uvs: number[] = [];
  const colors: number[] = [];
  const boneIndices: number[] = [];
  const indices: number[] = [];

  // Group into contiguous chains for seamless cylindrical rings
  const chains: PVEBone[][] = [];
  let currentChain: PVEBone[] = [];

  for (let i = 0; i < activeBones.length; i++) {
    const b = activeBones[i];
    if (
      currentChain.length === 0 ||
      (b.parentId === currentChain[currentChain.length - 1].id &&
        b.chainIndex > 0)
    ) {
      currentChain.push(b);
    } else {
      if (currentChain.length > 0) chains.push(currentChain);
      currentChain = [b];
    }
  }
  if (currentChain.length > 0) chains.push(currentChain);

  let vertexOffset = 0;

  for (const chain of chains) {
    const gen = chain[0].generation;
    const radialSegs = Math.max(
      4,
      gen === 0
        ? Math.round(params.radialSegmentsTrunk)
        : gen === 1
          ? Math.max(5, Math.round(params.radialSegmentsBranch + 2))
          : Math.round(params.radialSegmentsBranch)
    );
    const ringStride = radialSegs + 1;
    let arcV = 0;

    for (let s = 0; s <= chain.length; s++) {
      const isLastRing = s === chain.length;
      const bone = isLastRing ? chain[chain.length - 1] : chain[s];
      const pos = isLastRing ? bone.end : bone.start;
      const radius = isLastRing ? bone.radiusEnd : bone.radiusStart;
      const dir = bone.direction;
      const { u, v } = buildOrthonormalBasis(dir);
      const flex = 1 - bone.stiffness;
      const ao = Math.max(0.25, Math.min(1, 0.35 + bone.sunExposure * 0.65));
      const tipFalloff = isLastRing ? 1 : s / chain.length;

      if (s > 0) {
        arcV += chain[s - 1].length;
      }

      for (let r = 0; r <= radialSegs; r++) {
        const theta = (r / radialSegs) * Math.PI * 2;
        const cosT = Math.cos(theta);
        const sinT = Math.sin(theta);

        // Root buttress lobe modulation at trunk base
        let lobeScale = 1.0;
        if (gen === 0 && s === 0) {
          lobeScale = 1.0 + 0.18 * Math.sin(theta * 5);
        }

        const nx = u.x * cosT + v.x * sinT;
        const ny = u.y * cosT + v.y * sinT;
        const nz = u.z * cosT + v.z * sinT;

        positions.push(
          pos.x + nx * radius * lobeScale,
          pos.y + ny * radius * lobeScale,
          pos.z + nz * radius * lobeScale
        );
        normals.push(nx, ny, nz);
        uvs.push(
          (r / radialSegs) * params.barkUVTileU,
          arcV * params.barkUVTileV
        );
        colors.push(flex, bone.phase, ao, tipFalloff);
        boneIndices.push(bone.id);
      }
    }

    for (let s = 0; s < chain.length; s++) {
      const row0 = vertexOffset + s * ringStride;
      const row1 = vertexOffset + (s + 1) * ringStride;
      for (let r = 0; r < radialSegs; r++) {
        const a = row0 + r;
        const b = row0 + r + 1;
        const c = row1 + r;
        const d = row1 + r + 1;
        indices.push(a, b, d);
        indices.push(a, d, c);
      }
    }

    vertexOffset += (chain.length + 1) * ringStride;
  }

  return {
    positions: new Float32Array(positions),
    normals: new Float32Array(normals),
    uvs: new Float32Array(uvs),
    colors: new Float32Array(colors),
    boneIndices: new Uint16Array(boneIndices),
    indices: new Uint32Array(indices),
    vertexCount: positions.length / 3,
    triangleCount: indices.length / 3,
  };
}

function distributeFoliage(
  bones: PVEBone[],
  palette: FoliagePaletteNodeParams,
  dist: FoliageDistributorNodeParams,
  seed: number
): PVEFoliageInstance[] {
  const rng = new SeededRNG(seed + 997);
  const instances: PVEFoliageInstance[] = [];
  const activeBones = bones.filter(
    (b) =>
      !b.prunedByCarve &&
      b.generation >= dist.minGeneration &&
      b.generation <= dist.maxGeneration &&
      b.normalizedChainPos >= dist.minNormalizedPos &&
      b.normalizedChainPos <= dist.maxNormalizedPos
  );

  // Spatial grid for O(1) Chain Masking checks
  const cellSize = Math.max(0.05, dist.chainMaskRadius);
  const spatialHash = new Map<string, Vec3[]>();

  const isChainMasked = (pos: Vec3, radius: number): boolean => {
    if (radius <= 0.005) return false;
    const gx = Math.floor(pos.x / cellSize);
    const gy = Math.floor(pos.y / cellSize);
    const gz = Math.floor(pos.z / cellSize);
    const r2 = radius * radius;
    for (let dx = -1; dx <= 1; dx++) {
      for (let dy = -1; dy <= 1; dy++) {
        for (let dz = -1; dz <= 1; dz++) {
          const key = `${gx + dx},${gy + dy},${gz + dz}`;
          const pts = spatialHash.get(key);
          if (!pts) continue;
          for (const p of pts) {
            const ddx = p.x - pos.x;
            const ddy = p.y - pos.y;
            const ddz = p.z - pos.z;
            if (ddx * ddx + ddy * ddy + ddz * ddz < r2) {
              return true;
            }
          }
        }
      }
    }
    return false;
  };

  const insertSpatial = (pos: Vec3) => {
    const gx = Math.floor(pos.x / cellSize);
    const gy = Math.floor(pos.y / cellSize);
    const gz = Math.floor(pos.z / cellSize);
    const key = `${gx},${gy},${gz}`;
    let pts = spatialHash.get(key);
    if (!pts) {
      pts = [];
      spatialHash.set(key, pts);
    }
    pts.push(pos);
  };

  const maxInstances = 1400;
  const slots = palette.slots;
  if (slots.length === 0) return instances;

  // Pass 0 -> Slot 0 (Primary), Pass 1 -> Slot 1 (Tip shoots), Pass 2 -> Slot 2 (Inner)
  const slotOrder = slots.map((_, idx) => idx);

  for (const slotIndex of slotOrder) {
    const slot = slots[slotIndex];
    for (const bone of activeBones) {
      if (instances.length >= maxInstances) break;

      if (slotIndex === 1 && !bone.isTip && bone.normalizedChainPos < 0.72) {
        continue;
      }
      if (slotIndex === 2 && bone.sunExposure > 0.72) {
        continue;
      }

      const botanicalFactor =
        dist.distributionMethod === 'botanical'
          ? 0.4 + bone.sunExposure * dist.sunExposureBias
          : 0.75;
      const slotDensityWeight =
        slotIndex === 0 ? 1.0 : slotIndex === 1 ? 0.65 : 0.45;
      const expectedCount =
        bone.length * dist.densityPerMeter * botanicalFactor * slotDensityWeight;

      const count = Math.floor(expectedCount) + (rng.chance(expectedCount % 1) ? 1 : 0);

      for (let c = 0; c < count; c++) {
        if (instances.length >= maxInstances) break;
        const along = bone.isTip ? rng.range(0.45, 1.05) : rng.next();
        const center = add3(bone.start, mul3(sub3(bone.end, bone.start), along));
        const jitterR = bone.radiusStart * 1.4 + 0.04;
        const pos = add3(
          center,
          v3(
            rng.signed() * jitterR,
            rng.signed() * jitterR * 0.7,
            rng.signed() * jitterR
          )
        );

        const maskR =
          slotIndex === 0
            ? dist.chainMaskRadius * 0.75
            : dist.chainMaskRadius * 0.95;
        if (isChainMasked(pos, maskR)) continue;
        insertSpatial(pos);

        // Compute orientation blending branch direction and upward sun bias
        const yaw = rng.range(0, Math.PI * 2);
        const pitchRad =
          ((rng.signed() * dist.pitchJitterDeg) * Math.PI) / 180;
        const upVec = norm3(
          add3(
            mul3(bone.direction, 1 - dist.orientationUpBias),
            mul3(v3(0, 1, 0), dist.orientationUpBias)
          )
        );
        const forwardRef = norm3(
          v3(Math.cos(yaw), Math.sin(pitchRad), Math.sin(yaw))
        );
        const right = norm3(cross3(upVec, forwardRef));
        const trueUp = norm3(cross3(forwardRef, right));
        const quat = quatFromBasis(right, trueUp, forwardRef);

        const scaleVar = 1 + rng.signed() * dist.scaleVariance;
        const tipScale = bone.isTip ? 0.9 : 1.05;
        const finalScale = Math.max(0.08, slot.leafSize * scaleVar * tipScale);

        // Seasonal + sun-exposure color blend
        let tint = lerpColorHex(
          slot.baseColorHex,
          slot.tipColorHex,
          Math.min(1, bone.sunExposure * 0.8 + rng.next() * 0.25)
        );
        if (palette.seasonality > 0.01) {
          const autumnMix = Math.max(
            0,
            Math.min(1, (palette.seasonality - 0.15) * 1.25 + rng.signed() * 0.15)
          );
          tint = lerpColorHex(tint, slot.autumnColorHex, autumnMix);
        }

        instances.push({
          id: instances.length,
          slotIndex,
          boneId: bone.id,
          position: pos,
          quaternion: quat,
          scale: finalScale,
          tintHex: tint,
          windWeight: 1 - bone.stiffness * 0.75,
          windPhase: bone.phase + rng.next() * 0.3,
          chainMaskedLayer: slotIndex,
        });
      }
    }
  }

  return instances;
}

interface NodeStreamOutputs {
  recipe?: PresetNodeParams;
  skeleton?: PVEBone[];
  mesh?: PVEBranchSectionMesh;
  foliagePalette?: FoliagePaletteNodeParams;
  foliageInstances?: PVEFoliageInstance[];
}

function cloneBones(bones: PVEBone[]): PVEBone[] {
  return bones.map((b) => ({
    ...b,
    start: { ...b.start },
    end: { ...b.end },
    direction: { ...b.direction },
  }));
}

/**
 * Evaluates a full UE5 PVE Node Graph strictly along its wired connections
 * into skeleton, swept branch mesh, and foliage scatter.
 */
export function evaluatePVEGraph(graph: PVEGraph): PVEGeneratedTree {
  const tStart =
    typeof performance !== 'undefined' ? performance.now() : Date.now();
  const ordered = topologicalSortNodes(graph);

  let presetMeta: PresetNodeParams = {
    presetId: graph.presetId,
    speciesName: 'Procedural Tree',
    scientificName: 'Fagus sylvatica',
    barkStyle: 'beech',
    seed: 1337,
  };
  let meshParams: MeshBuilderNodeParams = {
    radialSegmentsTrunk: 10,
    radialSegmentsBranch: 6,
    barkUVTileU: 2,
    barkUVTileV: 4,
    barkColorHex: '#756e64',
    barkSecondaryHex: '#4f4940',
    barkRoughness: 0.8,
    boneReductionRatio: 0.35,
    naniteDisplacementScale: 0.015,
  };
  let paletteParams: FoliagePaletteNodeParams = {
    seasonality: 0.2,
    slots: [],
  };
  let carveParams: CarveNodeParams | null = null;
  let outputParams: OutputNodeParams = {
    enableNaniteFoliage: true,
    enableVoxelFallback: true,
    windSpeed: 1.0,
    windStrength: 0.4,
    windDirectionDeg: 35,
    lodCount: 4,
  };

  let finalBones: PVEBone[] = [];
  let branchMesh: PVEBranchSectionMesh = {
    positions: new Float32Array(0),
    normals: new Float32Array(0),
    uvs: new Float32Array(0),
    colors: new Float32Array(0),
    boneIndices: new Uint16Array(0),
    indices: new Uint32Array(0),
    vertexCount: 0,
    triangleCount: 0,
  };
  let foliageInstances: PVEFoliageInstance[] = [];
  const nodeMetrics: Record<string, string> = {};

  // Index incoming connections by target (nodeId:pinId)
  const incomingByPin = new Map<
    string,
    { fromNodeId: string; fromPinId: string }
  >();
  for (const conn of graph.connections) {
    incomingByPin.set(`${conn.toNodeId}:${conn.toPinId}`, {
      fromNodeId: conn.fromNodeId,
      fromPinId: conn.fromPinId,
    });
  }

  const nodeOutputs = new Map<string, NodeStreamOutputs>();

  const readInput = (nodeId: string, pinId: string): NodeStreamOutputs | undefined => {
    const link = incomingByPin.get(`${nodeId}:${pinId}`);
    if (!link) return undefined;
    return nodeOutputs.get(link.fromNodeId);
  };

  for (const node of ordered) {
    // Bypassable modifiers pass incoming skeleton straight through when disabled
    if (!node.enabled && node.type !== 'preset' && node.type !== 'output') {
      const skelIn = readInput(node.id, 'in_skel')?.skeleton;
      if (skelIn) {
        nodeOutputs.set(node.id, { skeleton: cloneBones(skelIn) });
      }
      nodeMetrics[node.id] = 'Bypassed';
      continue;
    }

    switch (node.type) {
      case 'preset': {
        presetMeta = node.params as PresetNodeParams;
        nodeOutputs.set(node.id, { recipe: presetMeta });
        nodeMetrics[node.id] = `Seed #${presetMeta.seed}`;
        break;
      }
      case 'grower': {
        const recipeIn = readInput(node.id, 'in_recipe')?.recipe;
        if (!recipeIn) {
          nodeOutputs.set(node.id, { skeleton: [] });
          nodeMetrics[node.id] = 'No Recipe';
          break;
        }
        const p = node.params as GrowerNodeParams;
        const skel = generateGrowerSkeleton(p, recipeIn.seed % 997);
        nodeOutputs.set(node.id, { skeleton: skel });
        nodeMetrics[node.id] = `${skel.length} bones`;
        break;
      }
      case 'grafter': {
        const skelIn = readInput(node.id, 'in_skel')?.skeleton;
        if (!skelIn) {
          nodeOutputs.set(node.id, { skeleton: [] });
          nodeMetrics[node.id] = 'No Input';
          break;
        }
        const p = node.params as GrafterNodeParams;
        const out = applyGrafter(cloneBones(skelIn), p, presetMeta.seed);
        nodeOutputs.set(node.id, { skeleton: out });
        nodeMetrics[node.id] = `+${out.length - skelIn.length} grafts`;
        break;
      }
      case 'twist': {
        const skelIn = readInput(node.id, 'in_skel')?.skeleton;
        if (!skelIn) {
          nodeOutputs.set(node.id, { skeleton: [] });
          nodeMetrics[node.id] = 'No Input';
          break;
        }
        const p = node.params as TwistNodeParams;
        const out = cloneBones(skelIn);
        applyTwistAndNoise(out, p, presetMeta.seed);
        nodeOutputs.set(node.id, { skeleton: out });
        nodeMetrics[node.id] = `${p.trunkTwistTurns.toFixed(2)} turns`;
        break;
      }
      case 'scale': {
        const skelIn = readInput(node.id, 'in_skel')?.skeleton;
        if (!skelIn) {
          nodeOutputs.set(node.id, { skeleton: [] });
          nodeMetrics[node.id] = 'No Input';
          break;
        }
        const p = node.params as ScaleNodeParams;
        const out = cloneBones(skelIn);
        applyScale(out, p);
        nodeOutputs.set(node.id, { skeleton: out });
        nodeMetrics[node.id] = `${p.globalScale.toFixed(2)}x`;
        break;
      }
      case 'gravity': {
        const skelIn = readInput(node.id, 'in_skel')?.skeleton;
        if (!skelIn) {
          nodeOutputs.set(node.id, { skeleton: [] });
          nodeMetrics[node.id] = 'No Input';
          break;
        }
        const p = node.params as GravityNodeParams;
        const out = cloneBones(skelIn);
        applyGravity(out, p);
        nodeOutputs.set(node.id, { skeleton: out });
        nodeMetrics[node.id] = `g=${p.gravityStrength.toFixed(2)}`;
        break;
      }
      case 'carve': {
        const skelIn = readInput(node.id, 'in_skel')?.skeleton;
        if (!skelIn) {
          nodeOutputs.set(node.id, { skeleton: [] });
          nodeMetrics[node.id] = 'No Input';
          break;
        }
        const p = node.params as CarveNodeParams;
        carveParams = p;
        const out = cloneBones(skelIn);
        const beforeActive = out.filter((b) => !b.prunedByCarve).length;
        applyCarve(out, p);
        const afterActive = out.filter((b) => !b.prunedByCarve).length;
        nodeOutputs.set(node.id, { skeleton: out });
        nodeMetrics[node.id] = `-${beforeActive - afterActive} pruned`;
        break;
      }
      case 'meshBuilder': {
        const skelIn = readInput(node.id, 'in_skel')?.skeleton;
        meshParams = node.params as MeshBuilderNodeParams;
        if (!skelIn || skelIn.length === 0) {
          const emptyMesh: PVEBranchSectionMesh = {
            positions: new Float32Array(0),
            normals: new Float32Array(0),
            uvs: new Float32Array(0),
            colors: new Float32Array(0),
            boneIndices: new Uint16Array(0),
            indices: new Uint32Array(0),
            vertexCount: 0,
            triangleCount: 0,
          };
          nodeOutputs.set(node.id, { skeleton: [], mesh: emptyMesh });
          nodeMetrics[node.id] = 'No Skeleton';
          break;
        }
        const outSkel = cloneBones(skelIn);
        const built = buildBranchSectionMesh(outSkel, meshParams);
        nodeOutputs.set(node.id, { skeleton: outSkel, mesh: built });
        nodeMetrics[node.id] = `${built.triangleCount.toLocaleString()} tris`;
        break;
      }
      case 'foliagePalette': {
        paletteParams = node.params as FoliagePaletteNodeParams;
        nodeOutputs.set(node.id, { foliagePalette: paletteParams });
        nodeMetrics[node.id] = `${paletteParams.slots.length} slots`;
        break;
      }
      case 'foliageDistributor': {
        const skelIn = readInput(node.id, 'in_skel')?.skeleton;
        const palIn = readInput(node.id, 'in_pal')?.foliagePalette;
        if (!skelIn || !palIn || skelIn.length === 0) {
          nodeOutputs.set(node.id, { foliageInstances: [] });
          nodeMetrics[node.id] = !skelIn ? 'No Skeleton' : 'No Palette';
          break;
        }
        const p = node.params as FoliageDistributorNodeParams;
        const scattered = distributeFoliage(
          skelIn,
          palIn,
          p,
          presetMeta.seed
        );
        nodeOutputs.set(node.id, { foliageInstances: scattered });
        nodeMetrics[node.id] = `${scattered.length} clusters`;
        break;
      }
      case 'output': {
        outputParams = node.params as OutputNodeParams;
        const meshStream = readInput(node.id, 'in_mesh');
        const folStream = readInput(node.id, 'in_foliage');
        if (meshStream?.mesh) {
          branchMesh = meshStream.mesh;
        }
        if (meshStream?.skeleton) {
          finalBones = meshStream.skeleton;
        } else {
          const folLink = incomingByPin.get(`${node.id}:in_foliage`);
          const distSkel = folLink
            ? readInput(folLink.fromNodeId, 'in_skel')?.skeleton
            : undefined;
          if (distSkel) finalBones = distSkel;
        }
        if (folStream?.foliageInstances) {
          foliageInstances = folStream.foliageInstances;
        }
        nodeMetrics[node.id] = outputParams.enableNaniteFoliage
          ? 'Nanite Foliage'
          : 'Static/Skel';
        break;
      }
    }
  }

  const bones = finalBones;
  const activeBones = bones.filter((b) => !b.prunedByCarve);
  const prunedBranches = bones.length - activeBones.length;
  const activeTips = activeBones.filter((b) => b.isTip).length;
  const reducedBones = Math.max(
    1,
    Math.round(activeBones.length * (1 - meshParams.boneReductionRatio))
  );

  // Estimate triangles per leaf cluster (each crossed card cluster = cardsPerCluster * 4 tris)
  const avgCards =
    paletteParams.slots.reduce((s, slot) => s + slot.cardsPerCluster, 0) /
    Math.max(1, paletteParams.slots.length);
  const foliageTriangles = Math.round(foliageInstances.length * avgCards * 4);
  const totalTriangles = branchMesh.triangleCount + foliageTriangles;

  // Bounds calculation
  let minX = Infinity,
    minY = 0,
    minZ = Infinity;
  let maxX = -Infinity,
    maxY = -Infinity,
    maxZ = -Infinity;
  for (const b of activeBones) {
    minX = Math.min(minX, b.start.x - b.radiusStart, b.end.x - b.radiusEnd);
    maxX = Math.max(maxX, b.start.x + b.radiusStart, b.end.x + b.radiusEnd);
    minY = Math.min(minY, b.start.y, b.end.y);
    maxY = Math.max(maxY, b.start.y, b.end.y);
    minZ = Math.min(minZ, b.start.z - b.radiusStart, b.end.z - b.radiusEnd);
    maxZ = Math.max(maxZ, b.start.z + b.radiusStart, b.end.z + b.radiusEnd);
  }
  for (const inst of foliageInstances) {
    minX = Math.min(minX, inst.position.x - inst.scale * 0.5);
    maxX = Math.max(maxX, inst.position.x + inst.scale * 0.5);
    maxY = Math.max(maxY, inst.position.y + inst.scale * 0.5);
    minZ = Math.min(minZ, inst.position.z - inst.scale * 0.5);
    maxZ = Math.max(maxZ, inst.position.z + inst.scale * 0.5);
  }
  if (!Number.isFinite(minX)) {
    minX = -0.5;
    maxX = 0.5;
    maxY = 1;
    minZ = -0.5;
    maxZ = 0.5;
  }

  const tEnd =
    typeof performance !== 'undefined' ? performance.now() : Date.now();

  return {
    graph,
    presetMeta,
    meshParams,
    paletteParams,
    carveParams,
    outputParams,
    bones,
    branchMesh,
    foliageInstances,
    stats: {
      totalBones: activeBones.length,
      reducedBones,
      activeTips,
      prunedBranches,
      trunkTriangles: branchMesh.triangleCount,
      foliageInstances: foliageInstances.length,
      foliageTriangles,
      totalTriangles,
      naniteClusterEstimate: Math.max(1, Math.ceil(totalTriangles / 128)),
      boundsMin: { x: minX, y: minY, z: minZ },
      boundsMax: { x: maxX, y: maxY, z: maxZ },
      treeHeightMeters: Math.max(0, maxY - minY),
      canopyDiameterMeters: Math.max(maxX - minX, maxZ - minZ),
      evaluationMs: Math.max(0.1, tEnd - tStart),
      nodeMetrics,
    },
  };
}
