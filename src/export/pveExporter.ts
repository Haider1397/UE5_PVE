import * as THREE from 'three';
import { GLTFExporter } from 'three/addons/exporters/GLTFExporter.js';
import type {
  PVECustomFile,
  PVEGeneratedTree,
  PVEGraph,
  PVEMappingReport,
  PVEMappingReportItem,
  Quat,
  Vec3,
} from '../types/pve';
import { migratePVEGraph } from '../pve/migration';
import { getNodeDefinition } from '../pve/nodeRegistry';
import {
  collectUpstreamNodeIds,
  findTargetSinkNode,
  validatePVEGraph,
} from '../pve/validator';

/**
 * Converts Three.js Y-up right-handed meters to Unreal Engine 5 Z-up left-handed centimeters.
 */
export function toUE5PositionCm(v: Vec3): Vec3 {
  return {
    x: Number((v.x * 100).toFixed(3)),
    y: Number((-v.z * 100).toFixed(3)),
    z: Number((v.y * 100).toFixed(3)),
  };
}

export function toUE5Direction(v: Vec3): Vec3 {
  return {
    x: Number(v.x.toFixed(5)),
    y: Number((-v.z).toFixed(5)),
    z: Number(v.y.toFixed(5)),
  };
}

export function toUE5Quat(q: Quat): Quat {
  return {
    x: Number(q.x.toFixed(5)),
    y: Number((-q.z).toFixed(5)),
    z: Number(q.y.toFixed(5)),
    w: Number(q.w.toFixed(5)),
  };
}

/**
 * Generates a pre-import Unreal Engine 5.9.0 mapping report for a PVE graph,
 * identifying exact UE 5.9 nodes, Studio-native approximations, deprecated/debug
 * blockers, Dynamic Wind skeletal requirements, and required Unreal plugins.
 */
export function generatePreImportMappingReport(graph: PVEGraph): PVEMappingReport {
  const validation = validatePVEGraph(graph);
  const sink = findTargetSinkNode(graph);
  const activeUpstream = sink
    ? collectUpstreamNodeIds(graph, sink.id)
    : new Set(graph.nodes.map((n) => n.id));

  const items: PVEMappingReportItem[] = [];
  const blockers: string[] = [];
  let exactCount = 0;
  let approximatedCount = 0;
  let unsupportedCount = 0;

  for (const err of validation.errors) {
    blockers.push(err.message);
  }

  for (const node of graph.nodes) {
    if (!activeUpstream.has(node.id) || !node.enabled) continue;
    const def = getNodeDefinition(node.type);

    if (def.visibility === 'Deprecated') {
      unsupportedCount += 1;
      items.push({
        nodeId: node.id,
        studioType: node.type,
        unrealClass: def.unrealClass,
        status: 'deprecated',
        detail: `Deprecated UE 5.7 stub (${def.unrealClass}) produces empty output in UE 5.9.0. Run "Migrate Legacy 5.7" before import.`,
      });
      blockers.push(
        `Node "${node.title}" is a deprecated UE 5.7 stub (${def.unrealClass}); migrate to Grower/Export before native UE 5.9.0 import.`
      );
    } else if (def.visibility === 'DebugOnly') {
      unsupportedCount += 1;
      items.push({
        nodeId: node.id,
        studioType: node.type,
        unrealClass: def.unrealClass,
        status: 'unsupported',
        detail: `DebugOnly UE 5.9 internal node (${def.unrealClass}) cannot be authored cleanly in shipped asset graphs.`,
      });
      blockers.push(
        `DebugOnly node "${node.title}" (${def.unrealClass}) blocks clean native graph import.`
      );
    } else if (node.type === 'twist') {
      approximatedCount += 1;
      items.push({
        nodeId: node.id,
        studioType: node.type,
        unrealClass: 'UPVManualEditSettings (Studio Twist Approx)',
        status: 'approximated',
        detail:
          'Studio-native Twist & Noise has no exact 1:1 UE 5.9 node; importer maps torsion parameters onto UPVManualEditSettings / Grower noise.',
      });
    } else if (node.type === 'preset') {
      approximatedCount += 1;
      items.push({
        nodeId: node.id,
        studioType: node.type,
        unrealClass: 'UPVGrowerSettings (Species Metadata Seed)',
        status: 'approximated',
        detail:
          'Studio Species Recipe transfers seed & bark palette metadata onto the downstream Grower & MeshBuilder nodes.',
      });
    } else if (node.type === 'output') {
      exactCount += 1;
      items.push({
        nodeId: node.id,
        studioType: node.type,
        unrealClass: 'UPVExportSettings',
        status: 'exact',
        detail:
          'Legacy v1 Output node upgrades cleanly to UE 5.9 UPVExportSettings (FPVExportParams + UPVWindSettings).',
      });
    } else if (def.executionSupport.mappedToUnreal) {
      exactCount += 1;
      items.push({
        nodeId: node.id,
        studioType: node.type,
        unrealClass: def.unrealClass,
        status: 'exact',
        detail: `Exact UE 5.9.0 class ${def.unrealClass} (${def.unrealHeader}).`,
      });
    } else {
      unsupportedCount += 1;
      items.push({
        nodeId: node.id,
        studioType: node.type,
        unrealClass: def.unrealClass,
        status: 'unsupported',
        detail: def.executionSupport.note,
      });
    }
  }

  return {
    targetUnrealVersion: '5.9.0',
    canImportNativeGraph: blockers.length === 0 && items.length > 0,
    hasBlockers: blockers.length > 0,
    blockers,
    exactCount,
    approximatedCount,
    unsupportedCount,
    missingDependencies: [
      'ProceduralVegetationEditor',
      'ProceduralVegetation',
      'PCG',
      'DynamicWind',
    ],
    items,
  };
}

export function buildPVECustomFile(tree: PVEGeneratedTree): PVECustomFile {
  const activeBones = tree.bones.filter((b) => !b.prunedByCarve);
  const boneIndexMap = new Map<number, number>();
  activeBones.forEach((b, idx) => boneIndexMap.set(b.id, idx));

  const ueBones = activeBones.map((b, idx) => ({
    id: idx,
    parentId: b.parentId === -1 ? -1 : (boneIndexMap.get(b.parentId) ?? -1),
    name:
      b.generation === 0
        ? `Trunk_${idx}`
        : b.grafted
          ? `Graft_Gen${b.generation}_${idx}`
          : `Branch_Gen${b.generation}_${idx}`,
    generation: b.generation,
    startCmUE5: toUE5PositionCm(b.start),
    endCmUE5: toUE5PositionCm(b.end),
    radiusStartCm: Number((b.radiusStart * 100).toFixed(3)),
    radiusEndCm: Number((b.radiusEnd * 100).toFixed(3)),
    stiffness: Number(b.stiffness.toFixed(4)),
    sunExposure: Number(b.sunExposure.toFixed(4)),
    grafted: b.grafted,
  }));

  const posCm: number[] = [];
  const normUE: number[] = [];
  const uvs: number[] = [];
  const vcols: number[] = [];
  const bIndices: number[] = [];

  const { positions, normals, uvs: srcUvs, colors, boneIndices, indices } =
    tree.branchMesh;

  for (let i = 0; i < tree.branchMesh.vertexCount; i++) {
    const p = toUE5PositionCm({
      x: positions[i * 3],
      y: positions[i * 3 + 1],
      z: positions[i * 3 + 2],
    });
    posCm.push(p.x, p.y, p.z);

    const n = toUE5Direction({
      x: normals[i * 3],
      y: normals[i * 3 + 1],
      z: normals[i * 3 + 2],
    });
    normUE.push(n.x, n.y, n.z);

    uvs.push(
      Number(srcUvs[i * 2].toFixed(4)),
      Number(srcUvs[i * 2 + 1].toFixed(4))
    );
    vcols.push(
      Number(colors[i * 4].toFixed(3)),
      Number(colors[i * 4 + 1].toFixed(3)),
      Number(colors[i * 4 + 2].toFixed(3)),
      Number(colors[i * 4 + 3].toFixed(3))
    );
    bIndices.push(boneIndexMap.get(boneIndices[i]) ?? 0);
  }

  const foliageInstances = tree.foliageInstances.map((inst) => ({
    slotIndex: inst.slotIndex,
    boneId: boneIndexMap.get(inst.boneId) ?? 0,
    positionCmUE5: toUE5PositionCm(inst.position),
    rotationQuatUE5: toUE5Quat(inst.quaternion),
    scale: Number(inst.scale.toFixed(4)),
    tintHex: inst.tintHex,
    windWeight: Number(inst.windWeight.toFixed(3)),
    windPhase: Number(inst.windPhase.toFixed(3)),
  }));

  const mappingReport = generatePreImportMappingReport(tree.graph);

  return {
    magic: 'PVE_STUDIO_ASSET',
    formatVersion: '2.0.0',
    targetUnrealVersion: '5.9.0',
    exportedAt: new Date().toISOString(),
    coordinateSystem: 'UE5_Z_UP_LEFT_HANDED_CM',
    species: {
      presetId: tree.presetMeta.presetId,
      speciesName: tree.presetMeta.speciesName,
      scientificName: tree.presetMeta.scientificName,
      barkStyle: tree.presetMeta.barkStyle,
      seed: tree.presetMeta.seed,
    },
    graph: tree.graph,
    stats: tree.stats,
    skeleton: {
      boneCount: ueBones.length,
      reducedBoneCount: tree.stats.reducedBones,
      bones: ueBones,
    },
    trunkMesh: {
      vertexCount: tree.branchMesh.vertexCount,
      triangleCount: tree.branchMesh.triangleCount,
      positionsCmUE5: posCm,
      normalsUE5: normUE,
      uvs,
      vertexColorsRGBA: vcols,
      boneIndices: bIndices,
      indices: Array.from(indices),
      material: {
        barkStyle: tree.presetMeta.barkStyle,
        primaryColorHex: tree.meshParams.barkColorHex,
        secondaryColorHex: tree.meshParams.barkSecondaryHex,
        roughness: tree.meshParams.barkRoughness,
        uvTileU: tree.meshParams.barkUVTileU,
        uvTileV: tree.meshParams.barkUVTileV,
      },
    },
    foliage: {
      palette: tree.paletteParams.slots,
      seasonality: tree.paletteParams.seasonality,
      instanceCount: foliageInstances.length,
      instances: foliageInstances,
    },
    naniteAndWind: {
      enableNaniteFoliage: tree.outputParams.enableNaniteFoliage,
      enableVoxelFallback: tree.outputParams.enableVoxelFallback,
      naniteClusterEstimate: tree.stats.naniteClusterEstimate,
      windSpeed: tree.outputParams.windSpeed,
      windStrength: tree.outputParams.windStrength,
      windDirectionDeg: tree.outputParams.windDirectionDeg,
      lodCount: tree.outputParams.lodCount,
      exportMeshType: tree.outputParams.exportMeshType ?? 'SkeletalMesh',
      naniteShapePreservation:
        tree.outputParams.naniteShapePreservation ?? 'Voxelize',
      collisionGeneration:
        tree.outputParams.collisionGeneration ?? 'TrunkOnly',
      dynamicWindEnabled: tree.outputParams.dynamicWindEnabled !== false,
      windSettingsAsset:
        tree.outputParams.windSettingsAsset ?? 'DefaultWindSettings',
      contentBrowserFolder:
        tree.outputParams.contentBrowserFolder ?? '/Game/PVEStudio/Generated',
      meshName: tree.outputParams.meshName ?? `PVE_${tree.presetMeta.presetId}`,
      replacePolicy: tree.outputParams.replacePolicy ?? 'Replace',
    },
    mappingReport,
  };
}

export function serializePVEFile(tree: PVEGeneratedTree): string {
  const payload = buildPVECustomFile(tree);
  return JSON.stringify(payload, null, 2);
}

function assertFiniteVec3(v: unknown, label: string): void {
  if (!v || typeof v !== 'object') {
    throw new Error(`Invalid .pve file: ${label} must be a 3D vector object.`);
  }
  const vec = v as Record<string, unknown>;
  if (
    typeof vec.x !== 'number' ||
    !Number.isFinite(vec.x) ||
    typeof vec.y !== 'number' ||
    !Number.isFinite(vec.y) ||
    typeof vec.z !== 'number' ||
    !Number.isFinite(vec.z)
  ) {
    throw new Error(`Invalid .pve file: ${label} contains non-finite coordinates.`);
  }
}

/**
 * Strictly validates .pve JSON payloads (both v1.0.0 and v2.0.0), enforces coordinate/numeric
 * bounds & mesh buffer integrity, and migrates loaded graphs to UE 5.9.0 schema while keeping IDs.
 */
export function parsePVEFile(jsonText: string): PVEGraph {
  let parsed: Partial<PVECustomFile>;
  try {
    parsed = JSON.parse(jsonText) as Partial<PVECustomFile>;
  } catch {
    throw new Error('Invalid .pve file: malformed JSON.');
  }

  if (
    !parsed ||
    parsed.magic !== 'PVE_STUDIO_ASSET' ||
    !parsed.graph ||
    !Array.isArray(parsed.graph.nodes) ||
    !Array.isArray(parsed.graph.connections)
  ) {
    throw new Error(
      'Invalid .pve file: expected PVE_STUDIO_ASSET with valid node graph.'
    );
  }

  if (
    parsed.coordinateSystem !== undefined &&
    parsed.coordinateSystem !== 'UE5_Z_UP_LEFT_HANDED_CM'
  ) {
    throw new Error(
      `Invalid .pve file: unsupported coordinateSystem "${String(parsed.coordinateSystem)}".`
    );
  }

  if (parsed.skeleton?.bones) {
    const bones = parsed.skeleton.bones;
    for (let i = 0; i < bones.length; i++) {
      const b = bones[i];
      assertFiniteVec3(b.startCmUE5, `bone[${i}].startCmUE5`);
      assertFiniteVec3(b.endCmUE5, `bone[${i}].endCmUE5`);
      if (
        typeof b.radiusStartCm !== 'number' ||
        !Number.isFinite(b.radiusStartCm) ||
        b.radiusStartCm < 0 ||
        typeof b.radiusEndCm !== 'number' ||
        !Number.isFinite(b.radiusEndCm) ||
        b.radiusEndCm < 0
      ) {
        throw new Error(
          `Invalid .pve file: bone[${i}] has invalid or negative radius.`
        );
      }
      if (
        typeof b.parentId !== 'number' ||
        (b.parentId !== -1 && (b.parentId < 0 || b.parentId >= bones.length))
      ) {
        throw new Error(
          `Invalid .pve file: bone[${i}] parentId (${b.parentId}) is out of range.`
        );
      }
    }
  }

  if (parsed.trunkMesh) {
    const tm = parsed.trunkMesh;
    if (
      typeof tm.vertexCount !== 'number' ||
      tm.vertexCount < 0 ||
      !Array.isArray(tm.positionsCmUE5) ||
      tm.positionsCmUE5.length !== tm.vertexCount * 3
    ) {
      throw new Error(
        'Invalid .pve file: trunkMesh positionsCmUE5 buffer length does not match vertexCount * 3.'
      );
    }
    for (let i = 0; i < tm.positionsCmUE5.length; i++) {
      if (
        typeof tm.positionsCmUE5[i] !== 'number' ||
        !Number.isFinite(tm.positionsCmUE5[i])
      ) {
        throw new Error(
          `Invalid .pve file: trunkMesh positionsCmUE5[${i}] is non-finite.`
        );
      }
    }
    if (Array.isArray(tm.normalsUE5) && tm.normalsUE5.length !== tm.vertexCount * 3) {
      throw new Error(
        'Invalid .pve file: trunkMesh normalsUE5 buffer length does not match vertexCount * 3.'
      );
    }
    if (Array.isArray(tm.uvs) && tm.uvs.length !== tm.vertexCount * 2) {
      throw new Error(
        'Invalid .pve file: trunkMesh uvs buffer length does not match vertexCount * 2.'
      );
    }
    if (
      typeof tm.triangleCount !== 'number' ||
      tm.triangleCount < 0 ||
      !Array.isArray(tm.indices) ||
      tm.indices.length !== tm.triangleCount * 3
    ) {
      throw new Error(
        'Invalid .pve file: trunkMesh indices length does not match triangleCount * 3.'
      );
    }
    for (let i = 0; i < tm.indices.length; i++) {
      const idx = tm.indices[i];
      if (
        typeof idx !== 'number' ||
        !Number.isInteger(idx) ||
        idx < 0 ||
        idx >= tm.vertexCount
      ) {
        throw new Error(
          `Invalid .pve file: triangle index ${idx} out of vertex bounds [0, ${tm.vertexCount}).`
        );
      }
    }
  }

  return migratePVEGraph(parsed.graph).graph;
}

export function triggerBlobDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2500);
}

export async function exportTreeToGLB(
  rootGroup: THREE.Group,
  filename: string
): Promise<void> {
  const exporter = new GLTFExporter();
  const buffer = await exporter.parseAsync(rootGroup, { binary: true });
  const blob = new Blob([buffer as ArrayBuffer], {
    type: 'model/gltf-binary',
  });
  triggerBlobDownload(blob, filename);
}
