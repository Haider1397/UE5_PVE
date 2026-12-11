import type {
  BoneReductionNodeParams,
  CarveNodeParams,
  FoliageDistributorNodeParams,
  FoliagePaletteNodeParams,
  GrafterNodeParams,
  GraftPaletteNodeParams,
  GravityNodeParams,
  GrowerNodeParams,
  ManualEditNodeParams,
  MeshBuilderNodeParams,
  ObjectInteractionNodeParams,
  OutputNodeParams,
  PlantProfileLoaderNodeParams,
  PointScatterNodeParams,
  PresetNodeParams,
  PruneNodeParams,
  PVEBone,
  PVEBranchSectionMesh,
  PVEFoliageInstance,
  PVEGeneratedTree,
  PVEGraph,
  PVENode,
  PVENodeInspectionData,
  PVEPinStreamType,
  Quat,
  RecomputePointScaleNodeParams,
  RotateBranchesNodeParams,
  ScaleNodeParams,
  SeedGeneratorNodeParams,
  SimplifyNodeParams,
  SlopeNodeParams,
  TrunkTextureSetupNodeParams,
  TwistNodeParams,
  Vec3,
} from '../types/pve';
import { getNodeDefinition } from './nodeRegistry';
import { fbm3D, SeededRNG } from './rng';
import {
  collectUpstreamNodeIds,
  findTargetSinkNode,
  validatePVEGraph,
} from './validator';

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

  for (const node of graph.nodes) {
    if (!ordered.includes(node)) ordered.push(node);
  }
  return ordered;
}

function propagateBoneHierarchy(bones: PVEBone[]): void {
  const byId = new Map<number, PVEBone>();
  for (const b of bones) byId.set(b.id, b);

  for (const bone of bones) {
    if (bone.parentId === -1) continue;
    const parent = byId.get(bone.parentId);
    if (!parent) continue;
    const delta = sub3(parent.end, bone.start);
    if (
      Math.abs(delta.x) > 1e-6 ||
      Math.abs(delta.y) > 1e-6 ||
      Math.abs(delta.z) > 1e-6
    ) {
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

/**
 * UE 5.9 Branch Repair:
 * Strips detached subtrees whose parent is missing/pruned and trims degenerate
 * too-short stubs (< 1% of height) while preserving shared parent junctions.
 */
function repairBranches(bones: PVEBone[]): number {
  const byId = new Map<number, PVEBone>();
  for (const b of bones) byId.set(b.id, b);

  let repaired = 0;
  // Pass 1: cascade prune any orphan whose ancestor is pruned or missing
  for (const b of bones) {
    if (b.prunedByCarve) continue;
    if (b.parentId !== -1) {
      const parent = byId.get(b.parentId);
      if (!parent || parent.prunedByCarve) {
        b.prunedByCarve = true;
        repaired += 1;
      }
    }
  }
  // Pass 2: remove sub-millimeter degenerate tips (< 0.002m) on non-trunk bones
  for (const b of bones) {
    if (!b.prunedByCarve && b.generation > 0 && b.length < 0.002) {
      b.prunedByCarve = true;
      repaired += 1;
    }
  }
  // Second cascade if Pass 2 pruned a non-tip
  for (const b of bones) {
    if (b.prunedByCarve || b.parentId === -1) continue;
    const parent = byId.get(b.parentId);
    if (parent && parent.prunedByCarve) {
      b.prunedByCarve = true;
      repaired += 1;
    }
  }
  updateTipFlags(bones);
  return repaired;
}

function cascadePrune(bones: PVEBone[]): number {
  const prunedIds = new Set<number>();
  for (const b of bones) {
    if (b.prunedByCarve) prunedIds.add(b.id);
    else if (b.parentId !== -1 && prunedIds.has(b.parentId)) {
      b.prunedByCarve = true;
      prunedIds.add(b.id);
    }
  }
  const extraRepaired = repairBranches(bones);
  propagateBoneHierarchy(bones);
  return extraRepaired;
}

function generateGrowerSkeleton(
  params: GrowerNodeParams,
  seedOffset = 0,
  seedOrigins?: Vec3[]
): PVEBone[] {
  const rng = new SeededRNG(Math.round(params.seed) + seedOffset);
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

  const targetHeight = Math.max(0.05, params.plantTargetLengthM ?? params.treeHeight);
  const minBoneR = Math.max(0.0005, params.trunkRadius * 0.04);

  const origins: Vec3[] =
    seedOrigins && seedOrigins.length > 0
      ? seedOrigins
      : (() => {
          const count = Math.max(1, Math.min(12, Math.round(params.stemCount ?? 1)));
          const pts: Vec3[] = [];
          for (let i = 0; i < count; i++) {
            if (count === 1) {
              pts.push(v3(0, 0, 0));
            } else {
              const ang = (i / count) * Math.PI * 2 + rng.range(-0.18, 0.18);
              const rad = rng.range(0.02, Math.max(0.04, targetHeight * 0.14));
              pts.push(v3(Math.cos(ang) * rad, 0, Math.sin(ang) * rad));
            }
          }
          return pts;
        })();

  const queue: QueueBranch[] = origins.map((origin, idx) => {
    const lean = origins.length > 1 ? 0.14 : 0.04;
    const hVar = origins.length > 1 ? rng.range(0.75, 1.1) : 1.0;
    const radialOut =
      origins.length > 1 && len3(origin) > 0.001
        ? norm3(v3(origin.x, 0, origin.z))
        : v3(rng.signed(), 0, rng.signed());
    return {
      parentId: -1,
      generation: 0,
      start: { ...origin },
      direction: norm3(
        v3(
          radialOut.x * lean + rng.signed() * 0.04,
          1,
          radialOut.z * lean + rng.signed() * 0.04
        )
      ),
      totalLength: targetHeight * hVar,
      startRadius: Math.max(0.001, params.trunkRadius * (idx === 0 ? 1 : 0.85)),
      endRadius: Math.max(minBoneR, params.trunkRadius * 0.16),
      phase: rng.next(),
      grafted: false,
      segCount: Math.max(4, Math.round(params.segmentsPerBranch)),
    };
  });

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
        Math.min(1, (1 - branch.generation * 0.24) * (1 - t0 * 0.45))
      );
      const radialDist = Math.hypot(curEnd.x, curEnd.z);
      const sunExposure = Math.max(
        0.05,
        Math.min(
          1,
          0.32 +
            0.38 * Math.max(0, curEnd.y / Math.max(0.1, targetHeight)) +
            0.3 * Math.min(1, radialDist / Math.max(0.1, targetHeight * 0.55))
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
        radiusStart: Math.max(minBoneR, r0),
        radiusEnd: Math.max(minBoneR * 0.7, r1),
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

          const apicalScale = 1 - params.apicalDominance * 0.35 * (1 - normPos);
          const childLen =
            branch.totalLength *
            params.lengthDecay *
            apicalScale *
            rng.range(0.78, 1.15);
          const childRadius = Math.min(
            host.radiusEnd * 0.86,
            host.radiusEnd * params.radiusDecay * rng.range(0.85, 1.1)
          );

          if (childLen < Math.max(0.012, targetHeight * 0.015)) continue;

          queue.push({
            parentId: host.id,
            generation: nextGen,
            start: { ...host.end },
            direction: childDir,
            totalLength: childLen,
            startRadius: Math.max(minBoneR, childRadius),
            endRadius: Math.max(minBoneR * 0.65, childRadius * 0.24),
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
  seed: number,
  donorSkeleton?: PVEBone[]
): PVEBone[] {
  if (!params.enabled) return bones;
  const rng = new SeededRNG(seed + 511);
  const result = bones.map((b) => ({ ...b }));
  let nextId = result.reduce((m, b) => Math.max(m, b.id), 0) + 1;
  const maxTotal = 1650;

  // Basal shoots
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
      const shootLen =
        result[0].length * result[0].chainLength * params.graftScale * rng.range(0.75, 0.98);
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
          radiusStart: Math.max(0.001, baseR * (1 - t0 * 0.72)),
          radiusEnd: Math.max(0.0008, baseR * (1 - t1 * 0.72)),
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

  const candidates = result.filter(
    (b) =>
      !b.grafted &&
      !b.prunedByCarve &&
      b.generation >= params.minGeneration &&
      b.generation <= params.maxGeneration &&
      b.normalizedChainPos >= 0.3
  );

  // Prepare donor primary subtree if Donor GrowthData was provided via GraftPalette
  const donorActive =
    donorSkeleton && donorSkeleton.length > 0
      ? donorSkeleton.filter((d) => !d.prunedByCarve).slice(0, 32)
      : null;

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
      const graftAxis = norm3(
        add3(
          mul3(host.direction, Math.cos(spreadRad)),
          mul3(radial, Math.sin(spreadRad))
        )
      );

      if (donorActive && donorActive.length > 0) {
        // Map donor skeleton subtree onto host attachment point
        const donorIdMap = new Map<number, number>();
        const donorRootStart = donorActive[0].start;
        const { u: du, v: dv } = buildOrthonormalBasis(graftAxis);
        const scaleM = params.graftScale * 0.5;
        const genOffset = Math.min(2, host.generation + 1);

        for (const dBone of donorActive) {
          if (result.length >= maxTotal) break;
          const mappedParent =
            dBone.parentId === -1
              ? host.id
              : donorIdMap.get(dBone.parentId) ?? host.id;
          const relS = sub3(dBone.start, donorRootStart);
          const relE = sub3(dBone.end, donorRootStart);
          const mapVec = (p: Vec3): Vec3 =>
            add3(
              host.end,
              mul3(
                add3(
                  add3(mul3(du, p.x), mul3(graftAxis, p.y)),
                  mul3(dv, p.z)
                ),
                scaleM
              )
            );
          const start = mapVec(relS);
          const end = mapVec(relE);
          const diff = sub3(end, start);
          const assignedId = nextId++;
          donorIdMap.set(dBone.id, assignedId);
          result.push({
            id: assignedId,
            parentId: mappedParent,
            generation: Math.min(3, dBone.generation + genOffset),
            chainIndex: dBone.chainIndex,
            chainLength: dBone.chainLength,
            normalizedChainPos: dBone.normalizedChainPos,
            start,
            end,
            direction: norm3(diff),
            length: len3(diff),
            radiusStart: Math.max(0.001, dBone.radiusStart * scaleM),
            radiusEnd: Math.max(0.0008, dBone.radiusEnd * scaleM),
            sunExposure: Math.min(1, host.sunExposure + 0.12),
            stiffness: Math.max(0.04, dBone.stiffness * 0.7),
            phase: dBone.phase,
            isTip: dBone.isTip,
            grafted: true,
            prunedByCarve: false,
          });
        }
        continue;
      }

      let dir = graftAxis;
      const segs = 3;
      const graftLen = host.length * 1.45 * params.graftScale * rng.range(0.8, 1.25);
      const startR = Math.max(0.0015, host.radiusEnd * 0.68);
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
          radiusStart: Math.max(0.0012, startR * (1 - t0 * 0.7)),
          radiusEnd: Math.max(0.0008, startR * (1 - t1 * 0.7)),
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

  updateTipFlags(result);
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
  const mode = params.mode ?? 'combined';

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
    const droop =
      mode === 'phototropic' ? 0 : params.gravityStrength * (flex + tipBoost);
    const lift =
      mode === 'gravity' ? 0 : params.sunUpwardLift * bone.sunExposure * 0.45;
    const deltaY = -droop + (bone.isTip ? lift : lift * 0.35);

    bone.direction = norm3(add3(bone.direction, v3(0, deltaY, 0)));
    bone.end = add3(bone.start, mul3(bone.direction, bone.length));
  }
}

function applyCarve(bones: PVEBone[], params: CarveNodeParams): number {
  const windRad = (params.windShearDirectionDeg * Math.PI) / 180;
  const windVec = v3(Math.cos(windRad), 0, Math.sin(windRad));
  const amount = Math.max(0, Math.min(1, params.carveAmount ?? 1.0));

  for (const bone of bones) {
    if (bone.generation === 0 || bone.prunedByCarve) continue;

    if (params.mode === 'clearance' || params.mode === 'fromBottom') {
      if (bone.end.y < params.clearanceHeight && bone.generation >= 1) {
        if (bone.start.y < params.clearanceHeight) {
          bone.prunedByCarve = true;
        }
      }
    } else if (params.mode === 'zPosition') {
      if (bone.end.y < params.clearanceHeight && bone.generation >= 1) {
        bone.prunedByCarve = true;
      }
    } else if (params.mode === 'radius') {
      const minR = params.carveRadiusThreshold ?? 0.008;
      if (bone.radiusEnd < minR && bone.generation >= 2) {
        bone.prunedByCarve = true;
      }
    } else if (params.mode === 'lengthFromRoot') {
      const limit = Math.max(0.1, params.carveLengthLimit ?? params.crownRadius);
      const rootDist = len3(bone.end);
      if (rootDist > limit && bone.generation >= 2) {
        bone.prunedByCarve = true;
      }
    } else if (params.mode === 'dome') {
      const rXZ = Math.max(0.15, params.crownRadius);
      const rY = Math.max(0.2, params.crownRadius * 0.95);
      const dx = bone.end.x / rXZ;
      const dy = (bone.end.y - params.crownHeightOffset) / rY;
      const dz = bone.end.z / rXZ;
      const distSq = dx * dx + dy * dy + dz * dz;

      const sdx = bone.start.x / rXZ;
      const sdy = (bone.start.y - params.crownHeightOffset) / rY;
      const sdz = bone.start.z / rXZ;
      const startDistSq = sdx * sdx + sdy * sdy + sdz * sdz;

      const threshold = 1.0 + (1 - params.carveHardness * amount) * 0.65;
      if (startDistSq > threshold * 1.15 && bone.generation >= 2) {
        bone.prunedByCarve = true;
      } else if (distSq > threshold) {
        bone.length *= Math.max(0.35, Math.sqrt(threshold / distSq));
        bone.end = add3(bone.start, mul3(bone.direction, bone.length));
      }
    } else if (params.mode === 'windShear') {
      const upwindProj = -dot3(bone.end, windVec);
      if (
        upwindProj >
        params.crownRadius * (0.75 - params.windShearStrength * 0.45)
      ) {
        if (bone.generation >= 2) {
          bone.prunedByCarve = true;
        }
      }
      if (bone.end.y < params.clearanceHeight && bone.generation >= 1) {
        bone.prunedByCarve = true;
      }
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

  return cascadePrune(bones);
}

function applyRemoveBranches(
  bones: PVEBone[],
  params: PruneNodeParams,
  seed: number
): number {
  const rng = new SeededRNG(seed + 307);
  for (const b of bones) {
    if (b.generation === 0 || b.prunedByCarve) continue;
    if (b.generation > params.maxGeneration) {
      b.prunedByCarve = true;
    } else if (b.length < params.minBranchLength && b.generation >= 2) {
      b.prunedByCarve = true;
    } else if (b.radiusEnd < params.minBranchRadius && b.generation >= 2) {
      b.prunedByCarve = true;
    } else if (b.sunExposure < params.minSunExposure && b.generation >= 2) {
      b.prunedByCarve = true;
    } else if (params.randomThinning > 0 && b.generation >= 2 && rng.chance(params.randomThinning)) {
      b.prunedByCarve = true;
    }
  }
  return cascadePrune(bones);
}

function applyObjectInteraction(
  bones: PVEBone[],
  params: ObjectInteractionNodeParams
): number {
  for (const b of bones) {
    if (b.generation === 0 || b.prunedByCarve) continue;
    const d = len3(sub3(b.end, params.center));
    if (params.mode === 'TRIM_INSIDE' && d < params.radiusM) {
      b.prunedByCarve = true;
    } else if (params.mode === 'TRIM_OUTSIDE' && d > params.radiusM) {
      b.prunedByCarve = true;
    } else if (params.mode === 'AVOID' && d < params.radiusM + params.falloff) {
      const away = norm3(sub3(b.end, params.center));
      const strength = Math.max(
        0,
        1 - d / Math.max(0.05, params.radiusM + params.falloff)
      );
      b.direction = norm3(add3(b.direction, mul3(away, strength * 0.85)));
      b.end = add3(b.start, mul3(b.direction, b.length));
    }
  }
  return cascadePrune(bones);
}

function applyManualEdit(bones: PVEBone[], params: ManualEditNodeParams): number {
  if (params.editMode === 'BranchRemoval') {
    for (const b of bones) {
      if (b.generation >= params.targetGeneration && b.generation > 0) {
        b.prunedByCarve = true;
      }
    }
    return cascadePrune(bones);
  }
  const bendRad = (params.bendDeg * Math.PI) / 180;
  const twistRad = (params.twistDeg * Math.PI) / 180;
  for (const b of bones) {
    if (b.generation < params.targetGeneration) continue;
    let dir = rotateAroundAxis(b.direction, v3(0, 0, 1), bendRad * 0.35);
    dir = rotateAroundAxis(dir, v3(0, 1, 0), twistRad * 0.35);
    b.direction = norm3(dir);
    b.length *= Math.max(0.1, params.scaleFactor);
    b.end = add3(b.start, mul3(b.direction, b.length));
  }
  propagateBoneHierarchy(bones);
  return 0;
}

function applyRotateBranches(
  bones: PVEBone[],
  params: RotateBranchesNodeParams,
  seed: number
): void {
  const rng = new SeededRNG(seed + 421);
  const axis =
    params.axis === 'X'
      ? v3(1, 0, 0)
      : params.axis === 'Z'
        ? v3(0, 0, 1)
        : v3(0, 1, 0);
  const baseRad = (params.angleDeg * Math.PI) / 180;
  for (const b of bones) {
    if (b.generation < params.minGeneration) continue;
    const rad = baseRad * (1 + rng.signed() * params.randomness);
    b.direction = norm3(rotateAroundAxis(b.direction, axis, rad));
    b.end = add3(b.start, mul3(b.direction, b.length));
  }
  propagateBoneHierarchy(bones);
}

function applySlope(bones: PVEBone[], params: SlopeNodeParams): void {
  const dirRad = (params.slopeDirectionDeg * Math.PI) / 180;
  const leanVec = v3(Math.cos(dirRad), 0, Math.sin(dirRad));
  const leanAmt = Math.tan((params.slopeAngleDeg * Math.PI) / 180) * params.bendStrength;
  for (const b of bones) {
    if (params.trunkPivotPoint === 'Trunk' && b.generation === 0 && b.chainIndex === 0) {
      continue;
    }
    b.direction = norm3(add3(b.direction, mul3(leanVec, leanAmt * 0.4)));
    b.end = add3(b.start, mul3(b.direction, b.length));
  }
  propagateBoneHierarchy(bones);
}

function applyRecomputePointScale(
  bones: PVEBone[],
  params: RecomputePointScaleNodeParams
): void {
  const baseR = params.useMaxScaleAsTrunkRadius
    ? Math.max(0.01, ...bones.map((b) => b.radiusStart))
    : Math.max(0.002, params.userTrunkRadiusCm / 100);
  for (const b of bones) {
    const genFactor = Math.pow(0.55, b.generation);
    const t0 = Math.max(0, (b.chainIndex) / Math.max(1, b.chainLength));
    const t1 = Math.max(0, (b.chainIndex + 1) / Math.max(1, b.chainLength));
    const taper0 = params.smoothTaper ? 1 - t0 * 0.65 : 1 - t0 * 0.45;
    const taper1 = params.smoothTaper ? 1 - t1 * 0.65 : 1 - t1 * 0.45;
    b.radiusStart = Math.max(0.0008, baseR * genFactor * taper0);
    b.radiusEnd = Math.max(0.0006, baseR * genFactor * taper1);
  }
}

function applySimplify(bones: PVEBone[], params: SimplifyNodeParams): number {
  const dropProb = Math.max(0, Math.min(0.85, params.amount));
  if (dropProb <= 0.01) return 0;
  const hasMultipleChildren = new Set<number>();
  const childCount = new Map<number, number>();
  for (const b of bones) {
    if (!b.prunedByCarve && b.parentId !== -1) {
      childCount.set(b.parentId, (childCount.get(b.parentId) ?? 0) + 1);
    }
  }
  for (const [id, c] of childCount.entries()) {
    if (c > 1) hasMultipleChildren.add(id);
  }
  let removed = 0;
  for (const b of bones) {
    if (b.generation === 0 || b.prunedByCarve || b.isTip) continue;
    if (params.preserveJunctions && hasMultipleChildren.has(b.id)) continue;
    if (b.chainIndex % Math.max(2, Math.round(1 / Math.max(0.15, dropProb))) === 1 && !b.isTip) {
      // Only remove outer terminal stubs safely
      if (b.generation >= 3 && b.normalizedChainPos > 0.8) {
        b.prunedByCarve = true;
        removed += 1;
      }
    }
  }
  return removed + cascadePrune(bones);
}

function buildBranchSectionMesh(
  bones: PVEBone[],
  params: MeshBuilderNodeParams,
  profile?: PlantProfileLoaderNodeParams
): PVEBranchSectionMesh {
  const activeBones = bones.filter((b) => !b.prunedByCarve);
  const positions: number[] = [];
  const normals: number[] = [];
  const uvs: number[] = [];
  const colors: number[] = [];
  const boneIndices: number[] = [];
  const indices: number[] = [];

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

  const lobeCount = profile ? Math.max(0, Math.round(profile.lobeCount)) : 5;
  const lobeDepth = profile ? profile.lobeDepth : 0.18;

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

        let lobeScale = 1.0;
        if (gen === 0 && (s === 0 || profile)) {
          const decay = profile ? 1 - (s / Math.max(1, chain.length)) * 0.6 : 1;
          lobeScale = 1.0 + lobeDepth * decay * Math.sin(theta * lobeCount);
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
  seed: number,
  previousPass: PVEFoliageInstance[] = [],
  slotOffset = 0,
  passLabel?: string
): PVEFoliageInstance[] {
  const rng = new SeededRNG(seed + 997 + slotOffset * 131);
  const instances: PVEFoliageInstance[] = previousPass.map((p) => ({ ...p }));
  const activeBones = bones.filter(
    (b) =>
      !b.prunedByCarve &&
      b.generation >= dist.minGeneration &&
      b.generation <= dist.maxGeneration &&
      b.normalizedChainPos >= dist.minNormalizedPos &&
      b.normalizedChainPos <= dist.maxNormalizedPos
  );

  const cellSize = Math.max(0.02, dist.chainMaskRadius);
  const spatialHash = new Map<string, Vec3[]>();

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

  for (const prev of previousPass) {
    insertSpatial(prev.position);
  }

  const isChainMasked = (pos: Vec3, radius: number): boolean => {
    if (radius <= 0.004) return false;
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

  const maxInstances = 1500;
  const slots = palette.slots;
  if (slots.length === 0) return instances;

  const slotOrder = slots.map((_, idx) => idx);

  for (const localSlotIdx of slotOrder) {
    const slot = slots[localSlotIdx];
    const globalSlotIdx = slotOffset + localSlotIdx;
    for (const bone of activeBones) {
      if (instances.length >= maxInstances) break;

      if (localSlotIdx === 1 && !bone.isTip && bone.normalizedChainPos < 0.72) {
        continue;
      }
      if (localSlotIdx === 2 && bone.sunExposure > 0.72) {
        continue;
      }

      const methodFactor =
        dist.distributionMethod === 'botanical' ||
        dist.distributionMethod === 'hormoneBased'
          ? 0.4 + bone.sunExposure * dist.sunExposureBias
          : dist.distributionMethod === 'rosette'
            ? bone.isTip
              ? 1.15
              : 0.45
            : dist.distributionMethod === 'culmNode'
              ? 0.85
              : 0.75;

      const slotDensityWeight =
        localSlotIdx === 0 ? 1.0 : localSlotIdx === 1 ? 0.65 : 0.45;
      const expectedCount =
        Math.max(0.05, bone.length) *
        dist.densityPerMeter *
        methodFactor *
        slotDensityWeight;

      const count =
        Math.floor(expectedCount) + (rng.chance(expectedCount % 1) ? 1 : 0);

      for (let c = 0; c < count; c++) {
        if (instances.length >= maxInstances) break;
        const along = bone.isTip ? rng.range(0.45, 1.05) : rng.next();
        const center = add3(
          bone.start,
          mul3(sub3(bone.end, bone.start), along)
        );
        const jitterR = bone.radiusStart * 1.4 + 0.02;
        const pos = add3(
          center,
          v3(
            rng.signed() * jitterR,
            rng.signed() * jitterR * 0.7,
            rng.signed() * jitterR
          )
        );

        const maskR =
          localSlotIdx === 0
            ? dist.chainMaskRadius * 0.75
            : dist.chainMaskRadius * 0.95;
        if (isChainMasked(pos, maskR)) continue;
        insertSpatial(pos);

        const yaw = rng.range(0, Math.PI * 2);
        const pitchRad = ((rng.signed() * dist.pitchJitterDeg) * Math.PI) / 180;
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
        const finalScale = Math.max(0.02, slot.leafSize * scaleVar * tipScale);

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
          slotIndex: globalSlotIdx,
          boneId: bone.id,
          position: pos,
          quaternion: quat,
          scale: finalScale,
          tintHex: tint,
          windWeight: 1 - bone.stiffness * 0.75,
          windPhase: bone.phase + rng.next() * 0.3,
          chainMaskedLayer: globalSlotIdx,
          passLabel,
        });
      }
    }
  }

  return instances;
}

interface NodeStreamOutputs {
  recipe?: PresetNodeParams;
  pcgPoints?: Vec3[];
  seedPoints?: Vec3[];
  skeleton?: PVEBone[];
  donorSkeleton?: PVEBone[];
  mesh?: PVEBranchSectionMesh;
  meshParams?: MeshBuilderNodeParams;
  plantProfile?: PlantProfileLoaderNodeParams;
  trunkTexture?: TrunkTextureSetupNodeParams;
  foliagePalette?: FoliagePaletteNodeParams;
  foliagePalettesList?: FoliagePaletteNodeParams[];
  foliageInstances?: PVEFoliageInstance[];
  settingsPayload?: Record<string, unknown>;
  presetMeta?: PresetNodeParams;
  carveParams?: CarveNodeParams | null;
  reducedBoneTarget?: number;
}

function cloneBones(bones: PVEBone[]): PVEBone[] {
  return bones.map((b) => ({
    ...b,
    start: { ...b.start },
    end: { ...b.end },
    direction: { ...b.direction },
  }));
}

function emptyMesh(): PVEBranchSectionMesh {
  return {
    positions: new Float32Array(0),
    normals: new Float32Array(0),
    uvs: new Float32Array(0),
    colors: new Float32Array(0),
    boneIndices: new Uint16Array(0),
    indices: new Uint32Array(0),
    vertexCount: 0,
    triangleCount: 0,
  };
}

function mergeTypedSettings(
  connSettingsList: NodeStreamOutputs[],
  baseObj: Record<string, unknown>
): Record<string, unknown> {
  const merged = { ...baseObj };
  for (const s of connSettingsList) {
    if (!s.settingsPayload) continue;
    for (const [k, val] of Object.entries(s.settingsPayload)) {
      if (k.startsWith('__') || val === undefined) continue;
      merged[k] = val;
    }
  }
  return merged;
}

/**
 * Evaluates a full UE 5.9.0 PVE Node Graph strictly along wired upstream connections
 * leading to the selected Output/Export sink node, isolating branches and generating
 * per-node inspection records and validation results.
 */
export function evaluatePVEGraph(graph: PVEGraph): PVEGeneratedTree {
  const tStart =
    typeof performance !== 'undefined' ? performance.now() : Date.now();
  const validation = validatePVEGraph(graph);
  const sinkNode = findTargetSinkNode(graph);
  const activeUpstream = sinkNode
    ? collectUpstreamNodeIds(graph, sinkNode.id)
    : new Set(graph.nodes.map((n) => n.id));
  const ordered = topologicalSortNodes(graph);

  const defaultPresetMeta: PresetNodeParams = {
    presetId: graph.presetId,
    speciesName: graph.name || 'Procedural Tree',
    scientificName: 'UE 5.9 Procedural Vegetation',
    barkStyle: 'beech',
    seed: 5901,
  };
  const defaultMeshParams: MeshBuilderNodeParams = {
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
  let outputParams: OutputNodeParams = {
    enableNaniteFoliage: true,
    enableVoxelFallback: true,
    windSpeed: 1.0,
    windStrength: 0.4,
    windDirectionDeg: 35,
    lodCount: 4,
    exportMeshType: 'SkeletalMesh',
    dynamicWindEnabled: true,
    replacePolicy: 'Replace',
    contentBrowserFolder: '/Game/PVEStudio/Generated',
  };

  let presetMeta: PresetNodeParams = { ...defaultPresetMeta };
  let meshParams: MeshBuilderNodeParams = { ...defaultMeshParams };
  let paletteParams: FoliagePaletteNodeParams = { seasonality: 0.2, slots: [] };
  let carveParams: CarveNodeParams | null = null;
  let finalBones: PVEBone[] = [];
  let branchMesh: PVEBranchSectionMesh = emptyMesh();
  let foliageInstances: PVEFoliageInstance[] = [];
  let explicitReducedBones: number | undefined;
  let repairedBranchesTotal = 0;

  const nodeMetrics: Record<string, string> = {};
  const nodeInspections: Record<string, PVENodeInspectionData> = {};

  const incomingLinksByPin = new Map<
    string,
    { fromNodeId: string; fromPinId: string }[]
  >();
  for (const conn of graph.connections) {
    const key = `${conn.toNodeId}:${conn.toPinId}`;
    const arr = incomingLinksByPin.get(key) ?? [];
    arr.push({ fromNodeId: conn.fromNodeId, fromPinId: conn.fromPinId });
    incomingLinksByPin.set(key, arr);
  }

  const nodeOutputs = new Map<string, NodeStreamOutputs>();

  const readInput = (
    nodeId: string,
    pinId: string
  ): NodeStreamOutputs | undefined => {
    const links = incomingLinksByPin.get(`${nodeId}:${pinId}`);
    if (!links || links.length === 0) return undefined;
    return nodeOutputs.get(links[0].fromNodeId);
  };

  const readMultiInputs = (
    nodeId: string,
    pinId: string
  ): NodeStreamOutputs[] => {
    const links = incomingLinksByPin.get(`${nodeId}:${pinId}`) ?? [];
    return links
      .map((l) => nodeOutputs.get(l.fromNodeId))
      .filter((x): x is NodeStreamOutputs => Boolean(x));
  };

  const recordInspection = (
    node: PVENode,
    status: PVENodeInspectionData['status'],
    summary: string,
    outputStreams: PVEPinStreamType[],
    counts: PVENodeInspectionData['counts'],
    sampleItems: string[] = [],
    warnings: string[] = []
  ) => {
    nodeInspections[node.id] = {
      nodeId: node.id,
      nodeType: node.type,
      status,
      summary,
      outputStreams,
      counts,
      sampleItems,
      warnings,
    };
  };

  for (const node of ordered) {
    const def = getNodeDefinition(node.type);

    if (!activeUpstream.has(node.id)) {
      nodeMetrics[node.id] = 'Unwired';
      recordInspection(
        node,
        'bypassed',
        'Disconnected from active Export sink; excluded from final output.',
        [],
        {},
        []
      );
      continue;
    }

    if (
      !node.enabled &&
      node.type !== 'preset' &&
      node.type !== 'output' &&
      node.type !== 'export'
    ) {
      const skelIn = readInput(node.id, 'in_skel');
      if (skelIn?.skeleton) {
        nodeOutputs.set(node.id, {
          ...skelIn,
          skeleton: cloneBones(skelIn.skeleton),
        });
      }
      nodeMetrics[node.id] = 'Bypassed';
      recordInspection(
        node,
        'bypassed',
        'Node bypassed (disabled by user); passes upstream skeleton through.',
        skelIn?.skeleton ? ['skeleton'] : [],
        { bones: skelIn?.skeleton?.length ?? 0 }
      );
      continue;
    }

    // Deprecated & DebugOnly UE 5.9 nodes emit empty output + clear warning
    if (def.visibility === 'Deprecated' || def.visibility === 'DebugOnly') {
      nodeOutputs.set(node.id, { skeleton: [] });
      nodeMetrics[node.id] =
        def.visibility === 'Deprecated' ? 'Deprecated (Empty)' : 'DebugOnly';
      recordInspection(
        node,
        'warning',
        def.executionSupport.note,
        [],
        { bones: 0 },
        [],
        [def.executionSupport.note]
      );
      continue;
    }

    switch (node.type) {
      case 'preset': {
        const meta = node.params as PresetNodeParams;
        nodeOutputs.set(node.id, { recipe: meta, presetMeta: meta });
        nodeMetrics[node.id] = `Seed #${meta.seed}`;
        recordInspection(
          node,
          'ok',
          `${meta.speciesName} (${meta.barkStyle})`,
          ['recipe'],
          {},
          [`Bark: ${meta.barkStyle}`, `Seed: ${meta.seed}`]
        );
        break;
      }
      case 'pointScatter': {
        const p = node.params as PointScatterNodeParams;
        const rng = new SeededRNG(Math.round(p.seed));
        const pts: Vec3[] = [];
        const targetCount = Math.max(1, Math.min(48, Math.round(p.pointCount)));
        for (let i = 0; i < targetCount * 3 && pts.length < targetCount; i++) {
          const ang = rng.range(0, Math.PI * 2);
          const rad = Math.sqrt(rng.next()) * Math.max(0.05, p.scatterRadiusM);
          const candidate = v3(
            Math.cos(ang) * rad,
            rng.signed() * p.jitterHeightM,
            Math.sin(ang) * rad
          );
          const tooClose = pts.some(
            (q) => len3(sub3(q, candidate)) < p.minSpacingM
          );
          if (!tooClose || pts.length === 0) {
            pts.push(candidate);
          }
        }
        nodeOutputs.set(node.id, { pcgPoints: pts });
        nodeMetrics[node.id] = `${pts.length} pts`;
        recordInspection(
          node,
          'ok',
          `Scattered ${pts.length} PCG placement points`,
          ['pcgPoints'],
          { pcgPoints: pts.length },
          pts.slice(0, 3).map((pt, idx) => `Pt${idx}: (${pt.x.toFixed(2)}, ${pt.y.toFixed(2)}, ${pt.z.toFixed(2)})m`)
        );
        break;
      }
      case 'seedGenerator': {
        const p = node.params as SeedGeneratorNodeParams;
        const ptsIn = (readInput(node.id, 'in_points') ?? readInput(node.id, 'in_pts'))?.pcgPoints;
        const seedPoints =
          ptsIn && ptsIn.length > 0 ? ptsIn : [v3(0, 0, 0)];
        nodeOutputs.set(node.id, { seedPoints });
        nodeMetrics[node.id] = `${seedPoints.length} seeds`;
        recordInspection(
          node,
          'ok',
          `${seedPoints.length} GrowthData seed frames (${p.convertMethod})`,
          ['growthData'],
          { pcgPoints: seedPoints.length },
          seedPoints.slice(0, 3).map((pt, i) => `Seed ${i}: x=${pt.x.toFixed(2)}m z=${pt.z.toFixed(2)}m`)
        );
        break;
      }
      case 'grower': {
        const recipeStream = readInput(node.id, 'in_recipe');
        const settingsStreams = readMultiInputs(node.id, 'in_settings');
        const mergedParams = mergeTypedSettings(
          settingsStreams,
          node.params as unknown as Record<string, unknown>
        ) as unknown as GrowerNodeParams;
        const recipeMeta = recipeStream?.recipe ?? recipeStream?.presetMeta;
        const seedPoints = recipeStream?.seedPoints;
        const seedOffset = recipeMeta ? recipeMeta.seed % 997 : 0;
        const skel = generateGrowerSkeleton(mergedParams, seedOffset, seedPoints);
        const activeCount = skel.filter((b) => !b.prunedByCarve).length;
        nodeOutputs.set(node.id, {
          skeleton: skel,
          presetMeta: recipeMeta,
        });
        nodeMetrics[node.id] = `${activeCount} bones`;
        recordInspection(
          node,
          'ok',
          `Generated ${activeCount} hierarchical bones (${mergedParams.generations} gens)`,
          ['skeleton', 'growerParams'],
          { bones: skel.length, activeBones: activeCount },
          skel.slice(0, 3).map((b) => `Bone #${b.id} G${b.generation} r=${(b.radiusStart * 100).toFixed(1)}cm`)
        );
        break;
      }
      case 'graftPalette': {
        const donorStream =
          readInput(node.id, 'in_graft0') ??
          readInput(node.id, 'in_graft1') ??
          readInput(node.id, 'in_donor');
        const p = node.params as GraftPaletteNodeParams;
        const donorSkel = donorStream?.skeleton ?? [];
        nodeOutputs.set(node.id, {
          donorSkeleton: cloneBones(donorSkel),
        });
        nodeMetrics[node.id] =
          donorSkel.length > 0 ? `${donorSkel.length} donor bones` : 'Ready';
        recordInspection(
          node,
          'ok',
          donorSkel.length > 0
            ? `Loaded ${donorSkel.length} donor bones for grafting`
            : 'No donor Grower attached (procedural secondary shoots ready)',
          ['graftPalette'],
          { bones: donorSkel.length },
          [`Blend radius: ${p.blendRadius}`]
        );
        break;
      }
      case 'grafter':
      case 'graftDistributor': {
        const hostStream = readInput(node.id, 'in_skel');
        const graftPalStream = readInput(node.id, 'in_graft_pal');
        const settingsStreams = readMultiInputs(node.id, 'in_settings');
        if (!hostStream?.skeleton) {
          nodeOutputs.set(node.id, { skeleton: [] });
          nodeMetrics[node.id] = 'No Input';
          recordInspection(node, 'warning', 'Missing Host GrowthData input.', ['skeleton'], { bones: 0 });
          break;
        }
        const merged = mergeTypedSettings(
          settingsStreams,
          node.params as unknown as Record<string, unknown>
        ) as unknown as GrafterNodeParams;
        const out = applyGrafter(
          cloneBones(hostStream.skeleton),
          merged,
          hostStream.presetMeta?.seed ?? defaultPresetMeta.seed,
          graftPalStream?.donorSkeleton
        );
        nodeOutputs.set(node.id, {
          ...hostStream,
          skeleton: out,
        });
        const added = out.length - hostStream.skeleton.length;
        nodeMetrics[node.id] = `+${added} grafts`;
        recordInspection(
          node,
          'ok',
          `Added ${added} grafted branch segments`,
          ['skeleton'],
          { bones: out.length, activeBones: out.filter((b) => !b.prunedByCarve).length }
        );
        break;
      }
      case 'twist': {
        const skelStream = readInput(node.id, 'in_skel');
        if (!skelStream?.skeleton) {
          nodeOutputs.set(node.id, { skeleton: [] });
          nodeMetrics[node.id] = 'No Input';
          recordInspection(node, 'warning', 'Missing Skeleton input.', ['skeleton'], { bones: 0 });
          break;
        }
        const p = node.params as TwistNodeParams;
        const out = cloneBones(skelStream.skeleton);
        applyTwistAndNoise(out, p, skelStream.presetMeta?.seed ?? defaultPresetMeta.seed);
        nodeOutputs.set(node.id, { ...skelStream, skeleton: out });
        nodeMetrics[node.id] = `${p.trunkTwistTurns.toFixed(2)} turns`;
        recordInspection(
          node,
          'ok',
          `Studio torsion: ${p.trunkTwistTurns.toFixed(2)} turns`,
          ['skeleton'],
          { bones: out.length, activeBones: out.filter((b) => !b.prunedByCarve).length }
        );
        break;
      }
      case 'scale': {
        const skelStream = readInput(node.id, 'in_skel');
        if (!skelStream?.skeleton) {
          nodeOutputs.set(node.id, { skeleton: [] });
          nodeMetrics[node.id] = 'No Input';
          break;
        }
        const p = node.params as ScaleNodeParams;
        const out = cloneBones(skelStream.skeleton);
        applyScale(out, p);
        nodeOutputs.set(node.id, { ...skelStream, skeleton: out });
        nodeMetrics[node.id] = `${p.globalScale.toFixed(2)}x`;
        recordInspection(
          node,
          'ok',
          `Scaled ${p.globalScale.toFixed(2)}x (spread ${p.crownSpreadScale.toFixed(2)}x)`,
          ['skeleton'],
          { bones: out.length, activeBones: out.filter((b) => !b.prunedByCarve).length }
        );
        break;
      }
      case 'gravity': {
        const skelStream = readInput(node.id, 'in_skel');
        if (!skelStream?.skeleton) {
          nodeOutputs.set(node.id, { skeleton: [] });
          nodeMetrics[node.id] = 'No Input';
          break;
        }
        const p = node.params as GravityNodeParams;
        const out = cloneBones(skelStream.skeleton);
        applyGravity(out, p);
        nodeOutputs.set(node.id, { ...skelStream, skeleton: out });
        nodeMetrics[node.id] = `g=${p.gravityStrength.toFixed(2)}`;
        recordInspection(
          node,
          'ok',
          `${p.mode ?? 'combined'} tropism applied`,
          ['skeleton'],
          { bones: out.length, activeBones: out.filter((b) => !b.prunedByCarve).length }
        );
        break;
      }
      case 'carve': {
        const skelStream = readInput(node.id, 'in_skel');
        if (!skelStream?.skeleton) {
          nodeOutputs.set(node.id, { skeleton: [] });
          nodeMetrics[node.id] = 'No Input';
          break;
        }
        const p = node.params as CarveNodeParams;
        const out = cloneBones(skelStream.skeleton);
        const beforeActive = out.filter((b) => !b.prunedByCarve).length;
        const repaired = applyCarve(out, p);
        repairedBranchesTotal += repaired;
        const afterActive = out.filter((b) => !b.prunedByCarve).length;
        nodeOutputs.set(node.id, { ...skelStream, skeleton: out, carveParams: p });
        nodeMetrics[node.id] = `-${beforeActive - afterActive} pruned`;
        recordInspection(
          node,
          'ok',
          `Carved (${p.mode}): removed ${beforeActive - afterActive} bones, UE 5.9 branch repair cleaned ${repaired} orphaned segments`,
          ['skeleton'],
          {
            bones: out.length,
            activeBones: afterActive,
            branchesRemovedByRepair: repaired,
          }
        );
        break;
      }
      case 'prune':
      case 'removeBranches': {
        const skelStream = readInput(node.id, 'in_skel');
        if (!skelStream?.skeleton) {
          nodeOutputs.set(node.id, { skeleton: [] });
          nodeMetrics[node.id] = 'No Input';
          break;
        }
        const p = node.params as PruneNodeParams;
        const out = cloneBones(skelStream.skeleton);
        const beforeActive = out.filter((b) => !b.prunedByCarve).length;
        const repaired = applyRemoveBranches(
          out,
          p,
          skelStream.presetMeta?.seed ?? defaultPresetMeta.seed
        );
        repairedBranchesTotal += repaired;
        const afterActive = out.filter((b) => !b.prunedByCarve).length;
        nodeOutputs.set(node.id, { ...skelStream, skeleton: out });
        nodeMetrics[node.id] = `-${beforeActive - afterActive} pruned`;
        recordInspection(
          node,
          'ok',
          `Removed ${beforeActive - afterActive} thin/shaded bones (+${repaired} repaired stubs)`,
          ['skeleton'],
          { bones: out.length, activeBones: afterActive, branchesRemovedByRepair: repaired }
        );
        break;
      }
      case 'objectInteraction': {
        const skelStream = readInput(node.id, 'in_skel');
        if (!skelStream?.skeleton) {
          nodeOutputs.set(node.id, { skeleton: [] });
          break;
        }
        const p = node.params as ObjectInteractionNodeParams;
        const out = cloneBones(skelStream.skeleton);
        const repaired = applyObjectInteraction(out, p);
        repairedBranchesTotal += repaired;
        nodeOutputs.set(node.id, { ...skelStream, skeleton: out });
        nodeMetrics[node.id] = `${p.mode}`;
        recordInspection(
          node,
          'ok',
          `Object Interaction (${p.mode} r=${p.radiusM}m)`,
          ['skeleton'],
          { bones: out.length, activeBones: out.filter((b) => !b.prunedByCarve).length }
        );
        break;
      }
      case 'manualEdit': {
        const skelStream = readInput(node.id, 'in_skel');
        if (!skelStream?.skeleton) {
          nodeOutputs.set(node.id, { skeleton: [] });
          break;
        }
        const p = node.params as ManualEditNodeParams;
        const out = cloneBones(skelStream.skeleton);
        const repaired = applyManualEdit(out, p);
        repairedBranchesTotal += repaired;
        nodeOutputs.set(node.id, { ...skelStream, skeleton: out });
        nodeMetrics[node.id] = p.editMode;
        recordInspection(
          node,
          'ok',
          `Manual Edit (${p.editMode}) applied`,
          ['skeleton'],
          { bones: out.length, activeBones: out.filter((b) => !b.prunedByCarve).length }
        );
        break;
      }
      case 'recomputePointScale': {
        const skelStream = readInput(node.id, 'in_skel');
        if (!skelStream?.skeleton) {
          nodeOutputs.set(node.id, { skeleton: [] });
          break;
        }
        const p = node.params as RecomputePointScaleNodeParams;
        const out = cloneBones(skelStream.skeleton);
        applyRecomputePointScale(out, p);
        nodeOutputs.set(node.id, { ...skelStream, skeleton: out });
        nodeMetrics[node.id] = `${p.userTrunkRadiusCm}cm`;
        recordInspection(
          node,
          'ok',
          `Recomputed smooth radial taper from ${p.userTrunkRadiusCm} cm trunk`,
          ['skeleton'],
          { bones: out.length, activeBones: out.filter((b) => !b.prunedByCarve).length }
        );
        break;
      }
      case 'rotateBranches': {
        const skelStream = readInput(node.id, 'in_skel');
        if (!skelStream?.skeleton) {
          nodeOutputs.set(node.id, { skeleton: [] });
          break;
        }
        const p = node.params as RotateBranchesNodeParams;
        const out = cloneBones(skelStream.skeleton);
        applyRotateBranches(out, p, skelStream.presetMeta?.seed ?? defaultPresetMeta.seed);
        nodeOutputs.set(node.id, { ...skelStream, skeleton: out });
        nodeMetrics[node.id] = `${p.angleDeg}° ${p.axis}`;
        recordInspection(
          node,
          'ok',
          `Rotated G>=${p.minGeneration} branches by ${p.angleDeg}° around ${p.axis}`,
          ['skeleton'],
          { bones: out.length, activeBones: out.filter((b) => !b.prunedByCarve).length }
        );
        break;
      }
      case 'simplify': {
        const skelStream = readInput(node.id, 'in_skel');
        if (!skelStream?.skeleton) {
          nodeOutputs.set(node.id, { skeleton: [] });
          break;
        }
        const p = node.params as SimplifyNodeParams;
        const out = cloneBones(skelStream.skeleton);
        const removed = applySimplify(out, p);
        repairedBranchesTotal += removed;
        nodeOutputs.set(node.id, { ...skelStream, skeleton: out });
        nodeMetrics[node.id] = `${Math.round(p.amount * 100)}%`;
        recordInspection(
          node,
          'ok',
          `Simplified skeleton (-${removed} redundant bones)`,
          ['skeleton'],
          { bones: out.length, activeBones: out.filter((b) => !b.prunedByCarve).length }
        );
        break;
      }
      case 'slope': {
        const skelStream = readInput(node.id, 'in_skel');
        if (!skelStream?.skeleton) {
          nodeOutputs.set(node.id, { skeleton: [] });
          break;
        }
        const p = node.params as SlopeNodeParams;
        const out = cloneBones(skelStream.skeleton);
        applySlope(out, p);
        nodeOutputs.set(node.id, { ...skelStream, skeleton: out });
        nodeMetrics[node.id] = `${p.slopeAngleDeg}°`;
        recordInspection(
          node,
          'ok',
          `Adapted trunk/crown to ${p.slopeAngleDeg}° terrain slope`,
          ['skeleton'],
          { bones: out.length, activeBones: out.filter((b) => !b.prunedByCarve).length }
        );
        break;
      }
      case 'boneReduction': {
        const skelStream = readInput(node.id, 'in_skel');
        if (!skelStream?.skeleton) {
          nodeOutputs.set(node.id, { skeleton: [] });
          break;
        }
        const p = node.params as BoneReductionNodeParams;
        const out = cloneBones(skelStream.skeleton);
        const activeCount = out.filter((b) => !b.prunedByCarve).length;
        const reducedCount = Math.max(
          1,
          Math.min(
            p.maxActiveBones,
            Math.round(activeCount * (1 - Math.max(0, Math.min(0.95, p.reductionRatio))))
          )
        );
        nodeOutputs.set(node.id, {
          ...skelStream,
          skeleton: out,
          reducedBoneTarget: reducedCount,
        });
        nodeMetrics[node.id] = `${reducedCount} bones`;
        recordInspection(
          node,
          'ok',
          `Reduced skeletal bone budget from ${activeCount} -> ${reducedCount} (max ${p.maxActiveBones})`,
          ['skeleton'],
          { bones: activeCount, activeBones: reducedCount }
        );
        break;
      }
      case 'plantProfileLoader': {
        const p = node.params as PlantProfileLoaderNodeParams;
        nodeOutputs.set(node.id, { plantProfile: p });
        nodeMetrics[node.id] = `${p.lobeCount} lobes`;
        recordInspection(
          node,
          'ok',
          `Loaded ${p.lobeCount}-lobe cross-section profile (${p.sampleCount} samples)`,
          ['plantProfile'],
          {}
        );
        break;
      }
      case 'trunkTextureSetup': {
        const p = node.params as TrunkTextureSetupNodeParams;
        nodeOutputs.set(node.id, { trunkTexture: p });
        nodeMetrics[node.id] = `${p.resolution}px`;
        recordInspection(
          node,
          'ok',
          `Trunk texture UVs ${p.tileU}x${p.tileV} (${p.resolution}px)`,
          ['trunkTexture'],
          {}
        );
        break;
      }
      case 'meshBuilder': {
        const skelStream = readInput(node.id, 'in_skel');
        const profileStream = readInput(node.id, 'in_profile')?.plantProfile;
        const texStream = readInput(node.id, 'in_tex')?.trunkTexture;
        const settingsStreams = readMultiInputs(node.id, 'in_settings');

        const localMeshParams = mergeTypedSettings(
          settingsStreams,
          node.params as unknown as Record<string, unknown>
        ) as unknown as MeshBuilderNodeParams;
        if (texStream) {
          localMeshParams.barkUVTileU = texStream.tileU;
          localMeshParams.barkUVTileV = texStream.tileV;
        }

        if (!skelStream?.skeleton || skelStream.skeleton.length === 0) {
          nodeOutputs.set(node.id, {
            ...skelStream,
            skeleton: [],
            mesh: emptyMesh(),
            meshParams: localMeshParams,
          });
          nodeMetrics[node.id] = 'No Skeleton';
          recordInspection(
            node,
            'warning',
            'Mesh Builder received an empty skeleton.',
            ['mesh', 'skeleton'],
            { vertices: 0, triangles: 0 }
          );
          break;
        }
        const outSkel = cloneBones(skelStream.skeleton);
        const built = buildBranchSectionMesh(outSkel, localMeshParams, profileStream);
        nodeOutputs.set(node.id, {
          ...skelStream,
          skeleton: outSkel,
          mesh: built,
          meshParams: localMeshParams,
        });
        nodeMetrics[node.id] = `${built.triangleCount.toLocaleString()} tris`;
        recordInspection(
          node,
          'ok',
          `Swept ${built.vertexCount.toLocaleString()} vertices / ${built.triangleCount.toLocaleString()} triangles`,
          ['mesh', 'skeleton'],
          {
            bones: outSkel.length,
            activeBones: outSkel.filter((b) => !b.prunedByCarve).length,
            vertices: built.vertexCount,
            triangles: built.triangleCount,
          }
        );
        break;
      }
      case 'foliagePalette': {
        const pal = node.params as FoliagePaletteNodeParams;
        nodeOutputs.set(node.id, { foliagePalette: pal });
        nodeMetrics[node.id] = `${pal.slots.length} slots`;
        recordInspection(
          node,
          'ok',
          `${pal.slots.length} foliage slot(s) configured`,
          ['foliagePalette'],
          { slots: pal.slots.length },
          pal.slots.map((s) => `${s.name} (${s.leafShape}, ${(s.leafSize * 100).toFixed(0)}cm)`)
        );
        break;
      }
      case 'foliageDistributor': {
        const skelStream = readInput(node.id, 'in_skel');
        const palStream = readInput(node.id, 'in_pal')?.foliagePalette;
        const prevFoliageStream = readInput(node.id, 'in_prev_foliage');
        const settingsStreams = readMultiInputs(node.id, 'in_settings');

        if (!skelStream?.skeleton || !palStream || skelStream.skeleton.length === 0) {
          const fallbackPrev = prevFoliageStream?.foliageInstances ?? [];
          nodeOutputs.set(node.id, {
            ...skelStream,
            foliageInstances: fallbackPrev,
            foliagePalettesList: prevFoliageStream?.foliagePalettesList ?? [],
          });
          nodeMetrics[node.id] = !skelStream?.skeleton ? 'No Skeleton' : 'No Palette';
          recordInspection(
            node,
            'warning',
            !skelStream?.skeleton ? 'Missing Skeleton input.' : 'Missing Foliage Palette input.',
            ['foliageInstances'],
            { foliageInstances: fallbackPrev.length }
          );
          break;
        }

        const mergedDist = mergeTypedSettings(
          settingsStreams,
          node.params as unknown as Record<string, unknown>
        ) as unknown as FoliageDistributorNodeParams;

        const prevPalettes = prevFoliageStream?.foliagePalettesList ?? [];
        const prevInstances = prevFoliageStream?.foliageInstances ?? [];
        const slotOffset = prevPalettes.reduce((acc, p) => acc + p.slots.length, 0);
        const scattered = distributeFoliage(
          skelStream.skeleton,
          palStream,
          mergedDist,
          skelStream.presetMeta?.seed ?? defaultPresetMeta.seed,
          prevInstances,
          slotOffset,
          node.title
        );
        const combinedPalettes = [...prevPalettes, palStream];
        nodeOutputs.set(node.id, {
          ...skelStream,
          foliageInstances: scattered,
          foliagePalettesList: combinedPalettes,
        });
        const newCount = scattered.length - prevInstances.length;
        nodeMetrics[node.id] = `${scattered.length} clusters`;
        recordInspection(
          node,
          'ok',
          `Distributed ${newCount} clusters (${scattered.length} cumulative across ${combinedPalettes.length} pass${combinedPalettes.length > 1 ? 'es' : ''})`,
          ['foliageInstances'],
          { foliageInstances: scattered.length, slots: palStream.slots.length }
        );
        break;
      }
      case 'export':
      case 'output': {
        outputParams = node.params as OutputNodeParams;
        const meshStream = readInput(node.id, 'in_mesh');
        const folStream = readInput(node.id, 'in_foliage');

        if (meshStream?.mesh) branchMesh = meshStream.mesh;
        if (meshStream?.meshParams) meshParams = meshStream.meshParams;
        if (meshStream?.presetMeta) presetMeta = meshStream.presetMeta;
        if (meshStream?.carveParams !== undefined) carveParams = meshStream.carveParams;
        if (meshStream?.reducedBoneTarget !== undefined) {
          explicitReducedBones = meshStream.reducedBoneTarget;
        }

        if (meshStream?.skeleton) {
          finalBones = meshStream.skeleton;
        } else if (folStream?.skeleton) {
          finalBones = folStream.skeleton;
        }
        if (folStream?.presetMeta && !meshStream?.presetMeta) {
          presetMeta = folStream.presetMeta;
        }
        if (folStream?.foliageInstances) {
          foliageInstances = folStream.foliageInstances;
        }
        if (folStream?.foliagePalettesList && folStream.foliagePalettesList.length > 0) {
          const allSlots = folStream.foliagePalettesList.flatMap((p) => p.slots);
          const avgSeason =
            folStream.foliagePalettesList.reduce((s, p) => s + p.seasonality, 0) /
            folStream.foliagePalettesList.length;
          paletteParams = { seasonality: avgSeason, slots: allSlots };
        }

        const isSkelWind =
          outputParams.exportMeshType !== 'StaticMesh' &&
          outputParams.dynamicWindEnabled !== false;
        nodeMetrics[node.id] = isSkelWind
          ? 'UE5.9 Skel+Wind'
          : outputParams.enableNaniteFoliage
            ? 'Nanite Foliage'
            : 'StaticMesh';
        recordInspection(
          node,
          'ok',
          `Target ${outputParams.exportMeshType ?? 'SkeletalMesh'} • Dynamic Wind ${isSkelWind ? 'Enabled' : 'Disabled'}`,
          [],
          {
            bones: finalBones.length,
            triangles: branchMesh.triangleCount,
            foliageInstances: foliageInstances.length,
          }
        );
        break;
      }
      // All 20 Typed Settings Adapter nodes + Utility constants/math/multiselect
      case 'createConstant':
      case 'attributeMaths':
      case 'multiSelect':
      case 'growerPhyllotaxySettings':
      case 'growerTrunkGrowthSettings':
      case 'growerPhototropismSettings':
      case 'growerGravitySettings':
      case 'growerBifurcationSettings':
      case 'growerDirectionalSettings':
      case 'growerFoliageSettings':
      case 'growerAuxinSettings':
      case 'growerLightSenescenceSettings':
      case 'growerAgeSenescenceSettings':
      case 'meshSkeletonShapingSettings':
      case 'meshBranchRadiusSettings':
      case 'meshProfileDetailSettings':
      case 'meshMeshDetailSettings':
      case 'meshMaterialDetailSettings':
      case 'meshDisplacementSettings':
      case 'distParametricSettings':
      case 'distHormoneBasedSettings':
      case 'distVectorSettings':
      case 'distConditionSettings': {
        const payload = node.params as Record<string, unknown>;
        nodeOutputs.set(node.id, { settingsPayload: payload });
        nodeMetrics[node.id] = 'Settings';
        recordInspection(
          node,
          'ok',
          `Typed settings payload ready (${def.unrealClass})`,
          ['settings'],
          {}
        );
        break;
      }
      // Reference-only UE5 Editor nodes (ExtractFromImage, ExtractFromMesh, SaveGrowerPreset, GrowthDataLoader, Subgraph)
      default: {
        const skelIn = readInput(node.id, 'in_skel');
        if (skelIn) {
          nodeOutputs.set(node.id, { ...skelIn });
        } else {
          nodeOutputs.set(node.id, { skeleton: [] });
        }
        nodeMetrics[node.id] = 'UE5 Ref';
        recordInspection(
          node,
          'referenceOnly',
          def.executionSupport.note,
          def.outputs.map((o) => o.stream),
          { bones: skelIn?.skeleton?.length ?? 0 },
          [],
          [def.executionSupport.note]
        );
        break;
      }
    }
  }

  const bones = finalBones;
  const activeBones = bones.filter((b) => !b.prunedByCarve);
  const prunedBranches = bones.length - activeBones.length;
  const activeTips = activeBones.filter((b) => b.isTip).length;
  const reducedBones =
    explicitReducedBones !== undefined
      ? explicitReducedBones
      : Math.max(
          1,
          Math.round(activeBones.length * (1 - meshParams.boneReductionRatio))
        );

  const avgCards =
    paletteParams.slots.reduce((s, slot) => s + slot.cardsPerCluster, 0) /
    Math.max(1, paletteParams.slots.length);
  const foliageTriangles = Math.round(foliageInstances.length * avgCards * 4);
  const totalTriangles = branchMesh.triangleCount + foliageTriangles;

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
      repairedBranches: repairedBranchesTotal,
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
    nodeInspections,
    validation,
  };
}
