import type {
  CarveNodeParams,
  GrafterNodeParams,
  GravityNodeParams,
  GrowerNodeParams,
  OutputNodeParams,
  PVEGraph,
  PVENode,
} from '../types/pve';
import { getNodeDefinition } from './nodeRegistry';

export interface PVEMigrationResult {
  graph: PVEGraph;
  migrated: boolean;
  notes: string[];
}

function clone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

/**
 * Safely upgrades any v1.0.0 Studio PVEGraph (from saved presets or .pve files)
 * to include UE 5.9.0 pin metadata and Dynamic Wind / Export defaults while
 * preserving 100% of existing node IDs, pin IDs, connections, and numeric values.
 */
export function migratePVEGraph(rawGraph: PVEGraph): PVEMigrationResult {
  const graph = clone(rawGraph);
  const notes: string[] = [];
  let migrated = false;

  if (graph.schemaVersion !== '2.0.0') {
    graph.schemaVersion = '2.0.0';
    migrated = true;
    notes.push('Upgraded schemaVersion metadata to 2.0.0 (UE 5.9.0 target).');
  }

  for (const node of graph.nodes) {
    const def = getNodeDefinition(node.type);

    // Ensure registry-aligned pin metadata (cardinality, required) without changing IDs
    for (const pin of node.inputs) {
      const regPin = def.inputs.find((p) => p.id === pin.id);
      if (regPin) {
        if (pin.cardinality === undefined && regPin.cardinality) {
          pin.cardinality = regPin.cardinality;
        }
        if (pin.required === undefined && regPin.required !== undefined) {
          pin.required = regPin.required;
        }
      }
    }

    if (node.type === 'output' || node.type === 'export') {
      const p = node.params as OutputNodeParams;
      if (p.exportMeshType === undefined) {
        p.exportMeshType = 'SkeletalMesh';
        migrated = true;
      }
      if (p.dynamicWindEnabled === undefined) {
        p.dynamicWindEnabled = true;
      }
      if (p.replacePolicy === undefined) {
        p.replacePolicy = 'Replace';
      }
      if (p.naniteShapePreservation === undefined) {
        p.naniteShapePreservation = 'Voxelize';
      }
      if (p.bCollision === undefined) {
        p.bCollision = true;
      }
      if (p.collisionGeneration === undefined) {
        p.collisionGeneration = 'TrunkOnly';
      }
      if (!p.contentBrowserFolder) {
        p.contentBrowserFolder = '/Game/PVEStudio/Generated';
      }
      if (!p.meshName) {
        p.meshName = `PVE_${graph.presetId || 'Vegetation'}`;
      }
      if (!p.windSettingsAsset) {
        p.windSettingsAsset = 'DefaultWindSettings';
      }
    } else if (node.type === 'gravity') {
      const p = node.params as GravityNodeParams;
      if (!p.mode) {
        p.mode = 'combined';
      }
      if (!p.direction) {
        p.direction = { x: 0, y: -1, z: 0 };
      }
    } else if (node.type === 'carve') {
      const p = node.params as CarveNodeParams;
      if (p.carveAmount === undefined) {
        p.carveAmount = 1.0;
      }
      if (p.carveLengthLimit === undefined) {
        p.carveLengthLimit = p.crownRadius;
      }
      if (p.carveRadiusThreshold === undefined) {
        p.carveRadiusThreshold = 0.008;
      }
    } else if (node.type === 'grafter' || node.type === 'graftDistributor') {
      const p = node.params as GrafterNodeParams;
      if (!p.mode) {
        p.mode = 'ParametricSettings';
      }
      if (p.recomputeLight === undefined) {
        p.recomputeLight = true;
      }
    }
  }

  return { graph, migrated, notes };
}

/**
 * Explicit migration from legacy UE 5.7 PresetLoader / Importer / Output nodes
 * to the UE 5.8 / UE 5.9 Grower + GrowthData + Export workflow.
 */
export function migrateLegacy57PresetGraph(rawGraph: PVEGraph): PVEMigrationResult {
  const base = migratePVEGraph(rawGraph);
  const graph = base.graph;
  const notes = [...base.notes];
  let migrated = base.migrated;

  for (let i = 0; i < graph.nodes.length; i++) {
    const node: PVENode = graph.nodes[i];
    if (node.type === 'presetLoader' || node.type === 'importer') {
      const legacyParams = node.params as Record<string, unknown>;
      const legacyName = String(
        legacyParams.legacyPresetName ?? legacyParams.legacyAssetPath ?? 'AleppoPine'
      );
      const growerDef = getNodeDefinition('grower');
      const growerDefaults = clone(growerDef.defaultParams) as GrowerNodeParams;
      // Preserve seed if present
      if (typeof legacyParams.seed === 'number' && Number.isFinite(legacyParams.seed)) {
        growerDefaults.seed = legacyParams.seed;
      }

      const oldOutIds = new Set(node.outputs.map((o) => o.id));
      node.type = 'grower';
      node.title = 'Grower (Migrated)';
      node.subtitle = `From 5.7 ${legacyName}`;
      node.category = 'Growth';
      node.inputs = clone(growerDef.inputs);
      node.outputs = clone(growerDef.outputs);
      node.params = growerDefaults;

      // Rewire any outgoing connection from the legacy stub output pin to Grower.out_skel
      for (const conn of graph.connections) {
        if (conn.fromNodeId === node.id && oldOutIds.has(conn.fromPinId)) {
          conn.fromPinId = 'out_skel';
          conn.stream = 'skeleton';
        }
      }
      migrated = true;
      notes.push(
        `Migrated deprecated 5.7 node "${node.id}" (${legacyName}) -> UE 5.9 Grower (UPVGrowerSettings).`
      );
    } else if (node.type === 'output') {
      const exportDef = getNodeDefinition('export');
      const outParams = node.params as OutputNodeParams;
      node.type = 'export';
      node.title = exportDef.displayName;
      node.subtitle = exportDef.subtitle;
      node.category = 'Output';
      node.params = {
        ...(clone(exportDef.defaultParams) as OutputNodeParams),
        ...outParams,
      };
      migrated = true;
      notes.push(
        `Upgraded 5.7 Output node "${node.id}" (PVOutputSettings) -> UE 5.9 Export (UPVExportSettings).`
      );
    }
  }

  return { graph, migrated, notes };
}
