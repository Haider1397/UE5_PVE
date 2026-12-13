import type {
  CarveNodeParams,
  GrafterNodeParams,
  GravityNodeParams,
  OutputNodeParams,
  PresetNodeParams,
  PVEGraph,
  PVENode,
  PVENodeType,
  PVEPinStreamType,
} from '../types/pve';
import { buildUE59SettingsObject, getNodeDefinition } from './nodeRegistry';

export interface PVEMigrationResult {
  graph: PVEGraph;
  migrated: boolean;
  notes: string[];
}

function clone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

const VALID_STREAMS = new Set<string>([
  'pcgPoints',
  'growthData',
  'graftPalette',
  'foliagePalette',
  'mesh',
  'plantProfile',
  'trunkTexture',
  'settings',
  'growerParams',
]);

/**
 * Normalizes loaded PVEGraph payloads strictly to the UE 5.9.0 native schema
 * while preserving author node IDs, positions, and numeric parameters.
 */
export function migratePVEGraph(rawGraph: PVEGraph): PVEMigrationResult {
  const graph = clone(rawGraph);
  const notes: string[] = [];
  let migrated = false;

  if ((graph.schemaVersion as string | undefined) !== '2.0.0') {
    graph.schemaVersion = '2.0.0';
    migrated = true;
    notes.push('Normalized schemaVersion metadata to 2.0.0 (UE 5.9.0).');
  }

  // Remap any older external node type tags onto strict UE 5.9.0 equivalents
  const droppedNodeIds = new Set<string>();
  const keptNodes: PVENode[] = [];

  for (const node of graph.nodes) {
    const rawType = node.type as string;
    if (rawType === 'preset' && !graph.speciesMeta) {
      graph.speciesMeta = clone(node.params as PresetNodeParams);
      droppedNodeIds.add(node.id);
      migrated = true;
      notes.push(`Folded Studio metadata node "${node.id}" into graph.speciesMeta.`);
      continue;
    }
    if (rawType === 'preset' || rawType === 'twist') {
      droppedNodeIds.add(node.id);
      migrated = true;
      continue;
    }

    const remappedType: PVENodeType =
      rawType === 'output'
        ? 'export'
        : rawType === 'grafter'
          ? 'graftDistributor'
          : rawType === 'prune'
            ? 'removeBranches'
            : rawType === 'presetLoader' || rawType === 'importer'
              ? 'grower'
              : node.type;

    if (remappedType !== rawType) {
      node.type = remappedType;
      migrated = true;
      notes.push(`Normalized node "${node.id}" (${rawType} -> ${remappedType}).`);
    }

    const def = getNodeDefinition(node.type);
    node.unrealClass = def.unrealClass;
    node.category = def.category;
    node.inputs = clone(def.inputs);
    node.outputs = clone(def.outputs);

    if (node.type === 'export') {
      const p = node.params as OutputNodeParams;
      if (p.exportMeshType === undefined) {
        p.exportMeshType = 'SkeletalMesh';
        migrated = true;
      }
      if (p.dynamicWindEnabled === undefined) p.dynamicWindEnabled = true;
      if (p.replacePolicy === undefined) p.replacePolicy = 'Replace';
      if (p.naniteShapePreservation === undefined) p.naniteShapePreservation = 'Voxelize';
      if (p.bCollision === undefined) p.bCollision = true;
      if (p.collisionGeneration === undefined) p.collisionGeneration = 'TrunkOnly';
      if (!p.contentBrowserFolder) p.contentBrowserFolder = '/Game/PVEStudio/Generated';
      if (!p.meshName) p.meshName = `PVE_${graph.presetId || 'Vegetation'}`;
      if (!p.windSettingsAsset) {
        p.windSettingsAsset = '/ProceduralVegetation/Wind/DA_PVE_DefaultWind';
      }
    } else if (node.type === 'gravity') {
      const p = node.params as GravityNodeParams;
      if (!p.mode) p.mode = 'combined';
      if (!p.direction) p.direction = { x: 0, y: -1, z: 0 };
    } else if (node.type === 'carve') {
      const p = node.params as CarveNodeParams;
      if (p.carveAmount === undefined) p.carveAmount = 1.0;
      if (p.carveLengthLimit === undefined) p.carveLengthLimit = p.crownRadius;
      if (p.carveRadiusThreshold === undefined) p.carveRadiusThreshold = 0.008;
    } else if (node.type === 'graftDistributor') {
      const p = node.params as GrafterNodeParams;
      if (!p.mode) p.mode = 'ParametricSettings';
      if (p.recomputeLight === undefined) p.recomputeLight = true;
    }

    node.ue59Settings = buildUE59SettingsObject(
      node.type,
      node.params as Record<string, unknown>
    );
    keptNodes.push(node);
  }

  // Bridge over dropped legacy metadata/twist nodes if present in external .pve files
  if (droppedNodeIds.size > 0) {
    const rewrittenConns = [];
    for (const c of graph.connections) {
      if (droppedNodeIds.has(c.fromNodeId)) {
        const incoming = graph.connections.find(
          (prev) => prev.toNodeId === c.fromNodeId && !droppedNodeIds.has(prev.fromNodeId)
        );
        if (incoming) {
          c.fromNodeId = incoming.fromNodeId;
          c.fromPinId = incoming.fromPinId;
          rewrittenConns.push(c);
        }
        continue;
      }
      if (droppedNodeIds.has(c.toNodeId)) continue;
      rewrittenConns.push(c);
    }
    graph.connections = rewrittenConns;
    graph.nodes = keptNodes;
  }

  // Normalize pin IDs & streams onto canonical UE 5.9 names
  const nodeById = new Map(graph.nodes.map((n) => [n.id, n]));
  const normalizedConnections = [];
  for (const conn of graph.connections) {
    const fromNode = nodeById.get(conn.fromNodeId);
    const toNode = nodeById.get(conn.toNodeId);
    if (!fromNode || !toNode) continue;

    if (toNode.type === 'grower' && (conn.toPinId as string) === 'in_recipe') {
      conn.toPinId = 'in_seed';
    }
    if (
      toNode.type === 'foliageDistributor' &&
      ((conn.toPinId as string) === 'in_skel' || (conn.toPinId as string) === 'in_prev_foliage')
    ) {
      conn.toPinId = 'in_mesh';
    }
    if (fromNode.type === 'foliageDistributor' && (conn.fromPinId as string) === 'out_foliage') {
      conn.fromPinId = 'out_mesh';
    }
    if (toNode.type === 'export' && (conn.toPinId as string) === 'in_foliage') {
      // Check if an existing mesh wire already feeds export.in_mesh (replace it with the downstream foliage distributor output)
      const existingIdx = normalizedConnections.findIndex(
        (other) => other.toNodeId === toNode.id && other.toPinId === 'in_mesh'
      );
      if (existingIdx !== -1) {
        normalizedConnections.splice(existingIdx, 1);
      }
      conn.toPinId = 'in_mesh';
    }

    const fromPin = fromNode.outputs.find((p) => p.id === conn.fromPinId);
    const rawStream = conn.stream as string;
    const mappedStream =
      fromPin?.stream ??
      ((rawStream === 'skeleton'
        ? 'growthData'
        : rawStream === 'foliageInstances'
          ? 'mesh'
          : VALID_STREAMS.has(rawStream)
            ? (rawStream as PVEPinStreamType)
            : 'growthData') as PVEPinStreamType);
    if (conn.stream !== mappedStream) {
      conn.stream = mappedStream;
      migrated = true;
    }
    normalizedConnections.push(conn);
  }
  graph.connections = normalizedConnections;

  return { graph, migrated, notes };
}
