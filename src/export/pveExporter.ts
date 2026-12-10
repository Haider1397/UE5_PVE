import * as THREE from 'three';
import { GLTFExporter } from 'three/addons/exporters/GLTFExporter.js';
import type {
  PVECustomFile,
  PVEGeneratedTree,
  PVEGraph,
  Quat,
  Vec3,
} from '../types/pve';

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

  return {
    magic: 'PVE_STUDIO_ASSET',
    formatVersion: '1.0.0',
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
    },
  };
}

export function serializePVEFile(tree: PVEGeneratedTree): string {
  const payload = buildPVECustomFile(tree);
  return JSON.stringify(payload, null, 2);
}

export function parsePVEFile(jsonText: string): PVEGraph {
  const parsed = JSON.parse(jsonText) as Partial<PVECustomFile>;
  if (
    parsed.magic !== 'PVE_STUDIO_ASSET' ||
    !parsed.graph ||
    !Array.isArray(parsed.graph.nodes) ||
    !Array.isArray(parsed.graph.connections)
  ) {
    throw new Error(
      'Invalid .pve file: expected PVE_STUDIO_ASSET v1.0.0 with valid node graph.'
    );
  }
  return parsed.graph;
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
