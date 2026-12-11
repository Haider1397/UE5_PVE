import type {
  CarveNodeParams,
  FoliageDistributorNodeParams,
  FoliagePaletteNodeParams,
  GrafterNodeParams,
  GravityNodeParams,
  GrowerNodeParams,
  MeshBuilderNodeParams,
  OutputNodeParams,
  PVEConnection,
  PVEGraph,
  PVENode,
  ScaleNodeParams,
  TreePresetDefinition,
} from '../types/pve';
import { createNodeByType } from './graphBuilder';
import { getNodeDefinition } from './nodeRegistry';
import { buildSpeciesPresetsFromCatalog } from './speciesCatalog';

/**
 * Full 260+ curated vegetation species catalog (0.10m ground flora -> 35m redwoods),
 * including all 44 official Quixel Megaplants Fab assets with direct listing links.
 */
export const PVE_PRESETS: TreePresetDefinition[] = buildSpeciesPresetsFromCatalog();

function makeRegistryNode(
  id: string,
  type: PVENode['type'],
  pos: { x: number; y: number },
  overrides?: {
    title?: string;
    subtitle?: string;
    params?: Record<string, unknown>;
  }
): PVENode {
  const def = getNodeDefinition(type);
  const baseParams = JSON.parse(JSON.stringify(def.defaultParams)) as Record<string, unknown>;
  return {
    id,
    type,
    title: overrides?.title ?? def.displayName,
    subtitle: overrides?.subtitle ?? def.subtitle,
    category: def.category,
    enabled: true,
    position: pos,
    inputs: JSON.parse(JSON.stringify(def.inputs)),
    outputs: JSON.parse(JSON.stringify(def.outputs)),
    params: { ...baseParams, ...(overrides?.params ?? {}) } as PVENode['params'],
  };
}

function wire(
  id: string,
  fromNodeId: string,
  fromPinId: string,
  toNodeId: string,
  toPinId: string,
  stream: PVEConnection['stream']
): PVEConnection {
  return { id, fromNodeId, fromPinId, toNodeId, toPinId, stream };
}

function buildExampleGraphs(): TreePresetDefinition[] {
  // 1. Basic UE 5.9 Authoring Tree: Grower -> Mesh Builder -> Foliage Distributor -> Export
  const basicNodes: PVENode[] = [
    makeRegistryNode('ex1_grower', 'grower', { x: 80, y: 160 }, {
      subtitle: 'Direct 5.9 Grower (No Preset)',
      params: {
        seed: 5901,
        treeHeight: 4.8,
        trunkRadius: 0.16,
        rootFlare: 1.55,
        generations: 3,
        segmentsPerBranch: 6,
        branchAngle: 44,
        branchDensity: 0.85,
      } satisfies Partial<GrowerNodeParams>,
    }),
    makeRegistryNode('ex1_mesh', 'meshBuilder', { x: 380, y: 120 }, {
      params: {
        barkColorHex: '#7d786f',
        barkSecondaryHex: '#4f4a43',
      } satisfies Partial<MeshBuilderNodeParams>,
    }),
    makeRegistryNode('ex1_pal', 'foliagePalette', { x: 380, y: 340 }),
    makeRegistryNode('ex1_dist', 'foliageDistributor', { x: 680, y: 240 }),
    makeRegistryNode('ex1_export', 'export', { x: 980, y: 170 }, {
      params: {
        meshName: 'PVE_UE59_BasicTree',
        exportMeshType: 'SkeletalMesh',
        dynamicWindEnabled: true,
      } satisfies Partial<OutputNodeParams>,
    }),
  ];
  const basicGraph: PVEGraph = {
    id: 'graph_ex_ue59_basic',
    name: 'UE59_Basic_Tree',
    presetId: 'example_ue59_basic_tree',
    schemaVersion: '2.0.0',
    nodes: basicNodes,
    connections: [
      wire('c1_1', 'ex1_grower', 'out_skel', 'ex1_mesh', 'in_skel', 'skeleton'),
      wire('c1_2', 'ex1_mesh', 'out_mesh', 'ex1_dist', 'in_skel', 'mesh'),
      wire('c1_3', 'ex1_pal', 'out_pal', 'ex1_dist', 'in_pal', 'foliagePalette'),
      wire('c1_4', 'ex1_mesh', 'out_mesh', 'ex1_export', 'in_mesh', 'mesh'),
      wire('c1_5', 'ex1_dist', 'out_foliage', 'ex1_export', 'in_foliage', 'foliageInstances'),
    ],
  };

  // 2. Multi-Seed Cluster: Point Scatter -> Seed Generator -> Grower -> Scale -> Mesh -> Foliage -> Export
  const multiSeedNodes: PVENode[] = [
    makeRegistryNode('ex2_scatter', 'pointScatter', { x: 40, y: 180 }, {
      params: { pointCount: 4, scatterRadiusM: 1.4, minSpacingM: 0.55, seed: 5902 },
    }),
    makeRegistryNode('ex2_seedgen', 'seedGenerator', { x: 290, y: 180 }, {
      params: { convertMethod: 'FromPoints', baseScale: 1.0, scaleRandomness: 0.28 },
    }),
    makeRegistryNode('ex2_grower', 'grower', { x: 540, y: 180 }, {
      subtitle: 'Multi-Seed Cluster Grower',
      params: {
        seed: 5902,
        treeHeight: 2.9,
        trunkRadius: 0.085,
        generations: 2,
        segmentsPerBranch: 5,
        branchDensity: 0.78,
        pruneThreshold: 0.18,
      } satisfies Partial<GrowerNodeParams>,
    }),
    makeRegistryNode('ex2_scale', 'scale', { x: 790, y: 150 }, {
      params: { globalScale: 1.0, crownSpreadScale: 1.15 } satisfies Partial<ScaleNodeParams>,
    }),
    makeRegistryNode('ex2_mesh', 'meshBuilder', { x: 1030, y: 120 }, {
      params: { barkColorHex: '#6b5e4c', barkSecondaryHex: '#42382c' } satisfies Partial<MeshBuilderNodeParams>,
    }),
    makeRegistryNode('ex2_pal', 'foliagePalette', { x: 1030, y: 340 }),
    makeRegistryNode('ex2_dist', 'foliageDistributor', { x: 1280, y: 240 }),
    makeRegistryNode('ex2_export', 'export', { x: 1540, y: 170 }, {
      params: { meshName: 'PVE_UE59_MultiSeedCluster', dynamicWindEnabled: true } satisfies Partial<OutputNodeParams>,
    }),
  ];
  const multiSeedGraph: PVEGraph = {
    id: 'graph_ex_ue59_multiseed',
    name: 'UE59_MultiSeed_Cluster',
    presetId: 'example_ue59_multi_seed',
    schemaVersion: '2.0.0',
    nodes: multiSeedNodes,
    connections: [
      wire('c2_1', 'ex2_scatter', 'out_points', 'ex2_seedgen', 'in_points', 'pcgPoints'),
      wire('c2_2', 'ex2_seedgen', 'out_growth', 'ex2_grower', 'in_recipe', 'growthData'),
      wire('c2_3', 'ex2_grower', 'out_skel', 'ex2_scale', 'in_skel', 'skeleton'),
      wire('c2_4', 'ex2_scale', 'out_skel', 'ex2_mesh', 'in_skel', 'skeleton'),
      wire('c2_5', 'ex2_mesh', 'out_mesh', 'ex2_dist', 'in_skel', 'mesh'),
      wire('c2_6', 'ex2_pal', 'out_pal', 'ex2_dist', 'in_pal', 'foliagePalette'),
      wire('c2_7', 'ex2_mesh', 'out_mesh', 'ex2_export', 'in_mesh', 'mesh'),
      wire('c2_8', 'ex2_dist', 'out_foliage', 'ex2_export', 'in_foliage', 'foliageInstances'),
    ],
  };

  // 3. Host + Donor Grafting: Host Grower -> Graft Distributor <- Graft Palette <- Donor Grower
  const graftNodes: PVENode[] = [
    makeRegistryNode('ex3_host', 'grower', { x: 60, y: 110 }, {
      title: 'Host Grower',
      subtitle: 'Primary Oak Trunk',
      params: {
        seed: 5903,
        treeHeight: 4.5,
        trunkRadius: 0.18,
        generations: 2,
        branchAngle: 52,
        branchDensity: 0.72,
      } satisfies Partial<GrowerNodeParams>,
    }),
    makeRegistryNode('ex3_donor', 'grower', { x: 60, y: 340 }, {
      title: 'Donor Grower',
      subtitle: 'Secondary Crown Shoots',
      params: {
        seed: 9914,
        treeHeight: 1.6,
        trunkRadius: 0.045,
        generations: 2,
        branchAngle: 38,
        branchDensity: 0.9,
      } satisfies Partial<GrowerNodeParams>,
    }),
    makeRegistryNode('ex3_gpal', 'graftPalette', { x: 320, y: 340 }),
    makeRegistryNode('ex3_gdist', 'graftDistributor', { x: 560, y: 170 }, {
      params: {
        enabled: true,
        minGeneration: 1,
        maxGeneration: 2,
        graftProbability: 0.8,
        graftSubBranches: 2,
        graftScale: 0.72,
        graftSpreadAngle: 35,
        basalShoots: 2,
      } satisfies Partial<GrafterNodeParams>,
    }),
    makeRegistryNode('ex3_grav', 'gravity', { x: 810, y: 170 }, {
      params: { mode: 'combined', gravityStrength: 0.25, sunUpwardLift: 0.22 } satisfies Partial<GravityNodeParams>,
    }),
    makeRegistryNode('ex3_mesh', 'meshBuilder', { x: 1050, y: 130 }),
    makeRegistryNode('ex3_fpal', 'foliagePalette', { x: 1050, y: 340 }),
    makeRegistryNode('ex3_fdist', 'foliageDistributor', { x: 1300, y: 240 }),
    makeRegistryNode('ex3_export', 'export', { x: 1560, y: 170 }, {
      params: { meshName: 'PVE_UE59_HostDonorGraft', dynamicWindEnabled: true } satisfies Partial<OutputNodeParams>,
    }),
  ];
  const graftGraph: PVEGraph = {
    id: 'graph_ex_ue59_graft',
    name: 'UE59_Host_Donor_Grafting',
    presetId: 'example_ue59_host_donor_graft',
    schemaVersion: '2.0.0',
    nodes: graftNodes,
    connections: [
      wire('c3_1', 'ex3_donor', 'out_skel', 'ex3_gpal', 'in_graft0', 'growthData'),
      wire('c3_2', 'ex3_host', 'out_skel', 'ex3_gdist', 'in_skel', 'skeleton'),
      wire('c3_3', 'ex3_gpal', 'out_graft_pal', 'ex3_gdist', 'in_graft_pal', 'graftPalette'),
      wire('c3_4', 'ex3_gdist', 'out_skel', 'ex3_grav', 'in_skel', 'skeleton'),
      wire('c3_5', 'ex3_grav', 'out_skel', 'ex3_mesh', 'in_skel', 'skeleton'),
      wire('c3_6', 'ex3_mesh', 'out_mesh', 'ex3_fdist', 'in_skel', 'mesh'),
      wire('c3_7', 'ex3_fpal', 'out_pal', 'ex3_fdist', 'in_pal', 'foliagePalette'),
      wire('c3_8', 'ex3_mesh', 'out_mesh', 'ex3_export', 'in_mesh', 'mesh'),
      wire('c3_9', 'ex3_fdist', 'out_foliage', 'ex3_export', 'in_foliage', 'foliageInstances'),
    ],
  };

  // 4. Two-Pass Flowers + Leaves: Grower -> Carve -> Mesh -> Flower Distributor -> Leaf Distributor -> Export
  const twoPassNodes: PVENode[] = [
    makeRegistryNode('ex4_grower', 'grower', { x: 50, y: 160 }, {
      subtitle: 'Flowering Cherry Architecture',
      params: {
        seed: 5904,
        treeHeight: 4.1,
        trunkRadius: 0.145,
        generations: 3,
        branchAngle: 48,
        branchDensity: 0.86,
      } satisfies Partial<GrowerNodeParams>,
    }),
    makeRegistryNode('ex4_carve', 'carve', { x: 300, y: 160 }, {
      params: { mode: 'dome', crownRadius: 2.3, crownHeightOffset: 2.75 } satisfies Partial<CarveNodeParams>,
    }),
    makeRegistryNode('ex4_mesh', 'meshBuilder', { x: 550, y: 120 }, {
      params: { barkColorHex: '#5e4942', barkSecondaryHex: '#3b2b27' } satisfies Partial<MeshBuilderNodeParams>,
    }),
    makeRegistryNode('ex4_pal_flower', 'foliagePalette', { x: 550, y: 340 }, {
      title: 'Flower Palette (Pass 1)',
      params: {
        seasonality: 0.05,
        slots: [
          {
            id: 'blossom_pink',
            name: 'Cherry Blossoms',
            leafShape: 'flower',
            baseColorHex: '#f5b8d0',
            tipColorHex: '#ffe8f2',
            autumnColorHex: '#f5b8d0',
            leafSize: 0.28,
            cardsPerCluster: 3,
            roughness: 0.38,
            subsurfaceStrength: 0.85,
          },
        ],
      } satisfies FoliagePaletteNodeParams,
    }),
    makeRegistryNode('ex4_dist_flower', 'foliageDistributor', { x: 820, y: 260 }, {
      title: 'Foliage Dist (Blossoms)',
      params: {
        distributionMethod: 'parametric',
        minGeneration: 2,
        maxGeneration: 3,
        densityPerMeter: 7.5,
        chainMaskRadius: 0.14,
      } satisfies Partial<FoliageDistributorNodeParams>,
    }),
    makeRegistryNode('ex4_pal_leaf', 'foliagePalette', { x: 820, y: 460 }, {
      title: 'Leaf Palette (Pass 2)',
      params: {
        seasonality: 0.15,
        slots: [
          {
            id: 'cherry_leaf_main',
            name: 'Cherry Leaves',
            leafShape: 'cherry',
            baseColorHex: '#3f7d32',
            tipColorHex: '#6cb344',
            autumnColorHex: '#cf6424',
            leafSize: 0.34,
            cardsPerCluster: 3,
            roughness: 0.44,
            subsurfaceStrength: 0.65,
          },
        ],
      } satisfies FoliagePaletteNodeParams,
    }),
    makeRegistryNode('ex4_dist_leaf', 'foliageDistributor', { x: 1110, y: 310 }, {
      title: 'Foliage Dist (Leaves)',
      params: {
        distributionMethod: 'botanical',
        minGeneration: 2,
        maxGeneration: 3,
        densityPerMeter: 6.5,
        chainMaskRadius: 0.11,
      } satisfies Partial<FoliageDistributorNodeParams>,
    }),
    makeRegistryNode('ex4_export', 'export', { x: 1390, y: 180 }, {
      params: { meshName: 'PVE_UE59_TwoPassBlossomLeaf', dynamicWindEnabled: true } satisfies Partial<OutputNodeParams>,
    }),
  ];
  const twoPassGraph: PVEGraph = {
    id: 'graph_ex_ue59_twopass',
    name: 'UE59_TwoPass_Flowers_Leaves',
    presetId: 'example_ue59_two_pass_foliage',
    schemaVersion: '2.0.0',
    nodes: twoPassNodes,
    connections: [
      wire('c4_1', 'ex4_grower', 'out_skel', 'ex4_carve', 'in_skel', 'skeleton'),
      wire('c4_2', 'ex4_carve', 'out_skel', 'ex4_mesh', 'in_skel', 'skeleton'),
      wire('c4_3', 'ex4_mesh', 'out_mesh', 'ex4_dist_flower', 'in_skel', 'mesh'),
      wire('c4_4', 'ex4_pal_flower', 'out_pal', 'ex4_dist_flower', 'in_pal', 'foliagePalette'),
      wire('c4_5', 'ex4_mesh', 'out_mesh', 'ex4_dist_leaf', 'in_skel', 'mesh'),
      wire('c4_6', 'ex4_pal_leaf', 'out_pal', 'ex4_dist_leaf', 'in_pal', 'foliagePalette'),
      wire('c4_7', 'ex4_dist_flower', 'out_foliage', 'ex4_dist_leaf', 'in_prev_foliage', 'foliageInstances'),
      wire('c4_8', 'ex4_mesh', 'out_mesh', 'ex4_export', 'in_mesh', 'mesh'),
      wire('c4_9', 'ex4_dist_leaf', 'out_foliage', 'ex4_export', 'in_foliage', 'foliageInstances'),
    ],
  };

  // 5. Legacy UE 5.7 PresetLoader Migration Fixture
  const legacyNodes: PVENode[] = [
    makeRegistryNode('ex5_legacy_loader', 'presetLoader', { x: 60, y: 180 }, {
      title: 'PV Preset Loader (5.7)',
      subtitle: 'Deprecated Legacy Source',
      params: { legacyPresetName: 'AleppoPine', seed: 5701 },
    }),
    makeRegistryNode('ex5_grav', 'gravity', { x: 340, y: 180 }, {
      params: { gravityStrength: 0.2 } satisfies Partial<GravityNodeParams>,
    }),
    makeRegistryNode('ex5_scale', 'scale', { x: 600, y: 180 }, {
      params: { globalScale: 1.0 } satisfies Partial<ScaleNodeParams>,
    }),
    makeRegistryNode('ex5_mesh', 'meshBuilder', { x: 860, y: 140 }),
    makeRegistryNode('ex5_pal', 'foliagePalette', { x: 860, y: 340 }),
    makeRegistryNode('ex5_dist', 'foliageDistributor', { x: 1120, y: 260 }),
    makeRegistryNode('ex5_out', 'output', { x: 1380, y: 170 }, {
      title: 'PVOutputSettings (5.7)',
      subtitle: 'Deprecated Output Node',
    }),
  ];
  const legacyGraph: PVEGraph = {
    id: 'graph_ex_ue57_legacy',
    name: 'UE57_Legacy_PresetLoader_Fixture',
    presetId: 'example_ue57_legacy_migration',
    schemaVersion: '1.0.0',
    nodes: legacyNodes,
    connections: [
      wire('c5_1', 'ex5_legacy_loader', 'out_skel', 'ex5_grav', 'in_skel', 'growthData'),
      wire('c5_2', 'ex5_grav', 'out_skel', 'ex5_scale', 'in_skel', 'skeleton'),
      wire('c5_3', 'ex5_scale', 'out_skel', 'ex5_mesh', 'in_skel', 'skeleton'),
      wire('c5_4', 'ex5_mesh', 'out_mesh', 'ex5_dist', 'in_skel', 'mesh'),
      wire('c5_5', 'ex5_pal', 'out_pal', 'ex5_dist', 'in_pal', 'foliagePalette'),
      wire('c5_6', 'ex5_mesh', 'out_mesh', 'ex5_out', 'in_mesh', 'mesh'),
      wire('c5_7', 'ex5_dist', 'out_foliage', 'ex5_out', 'in_foliage', 'foliageInstances'),
    ],
  };

  return [
    {
      id: 'example_ue59_basic_tree',
      name: 'UE 5.9 Example: Basic Tree',
      scientificName: 'Grower -> Mesh -> Foliage -> Export',
      category: 'Canopy Trees',
      growthHabit: 'tree',
      targetHeightMeters: 4.8,
      isMegaplantsOfficial: false,
      isExampleGraph: true,
      sourceLabel: 'Studio UE 5.9 Reference Graph',
      description: 'Minimal UE 5.9.0 authoring pipeline starting directly from Grower (UPVGrowerSettings) to Export.',
      graph: basicGraph,
    },
    {
      id: 'example_ue59_multi_seed',
      name: 'UE 5.9 Example: Multi-Seed Cluster',
      scientificName: 'PointScatter -> SeedGen -> Grower',
      category: 'Shrubs & Bushes',
      growthHabit: 'shrub',
      targetHeightMeters: 2.9,
      isMegaplantsOfficial: false,
      isExampleGraph: true,
      sourceLabel: 'Studio UE 5.9 Reference Graph',
      description: 'Generates 4 clustered vegetation stems driven by PCG Point Scatter and Seed Generator.',
      graph: multiSeedGraph,
    },
    {
      id: 'example_ue59_host_donor_graft',
      name: 'UE 5.9 Example: Host + Donor Grafting',
      scientificName: 'Donor Grower -> GraftPalette -> GraftDist',
      category: 'Canopy Trees',
      growthHabit: 'tree',
      targetHeightMeters: 4.5,
      isMegaplantsOfficial: false,
      isExampleGraph: true,
      sourceLabel: 'Studio UE 5.9 Reference Graph',
      description: 'Grafts branches from a Donor Grower via Graft Palette onto a Host Grower skeleton.',
      graph: graftGraph,
    },
    {
      id: 'example_ue59_two_pass_foliage',
      name: 'UE 5.9 Example: Two-Pass Flowers + Leaves',
      scientificName: 'Distributor Pass 1 -> Pass 2 -> Export',
      category: 'Canopy Trees',
      growthHabit: 'tree',
      targetHeightMeters: 4.1,
      isMegaplantsOfficial: false,
      isExampleGraph: true,
      sourceLabel: 'Studio UE 5.9 Reference Graph',
      description: 'Layered two-pass Foliage Distribution combining Pink Blossoms (Pass 1) and Cherry Leaves (Pass 2).',
      graph: twoPassGraph,
    },
    {
      id: 'example_ue57_legacy_migration',
      name: 'UE 5.7 Migration Fixture (Deprecated)',
      scientificName: 'PresetLoader -> Output (5.7 Legacy)',
      category: 'Canopy Trees',
      growthHabit: 'tree',
      targetHeightMeters: 5.0,
      isMegaplantsOfficial: false,
      isExampleGraph: true,
      sourceLabel: 'UE 5.7 Legacy Migration Fixture',
      description: 'Deprecated UE 5.7 PresetLoader + PVOutputSettings fixture. Emits 0 bones until migrated to UE 5.9 Grower + Export.',
      graph: legacyGraph,
    },
  ];
}

export const PVE_EXAMPLE_GRAPHS: TreePresetDefinition[] = buildExampleGraphs();

export function cloneGraph(graph: PVEGraph): PVEGraph {
  return JSON.parse(JSON.stringify(graph)) as PVEGraph;
}

export function getPresetById(id: string): TreePresetDefinition {
  return (
    PVE_PRESETS.find((p) => p.id === id) ??
    PVE_EXAMPLE_GRAPHS.find((e) => e.id === id) ??
    PVE_PRESETS[0]
  );
}

export function createPVENode(
  type: PVENode['type'],
  position: { x: number; y: number }
): PVENode {
  return createNodeByType(type, position);
}
