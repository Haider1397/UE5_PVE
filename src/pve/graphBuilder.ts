import type {
  BoneReductionNodeParams,
  CarveNodeParams,
  FoliageDistributorNodeParams,
  FoliagePaletteNodeParams,
  GrafterNodeParams,
  GravityNodeParams,
  GrowerNodeParams,
  MeshBuilderNodeParams,
  OutputNodeParams,
  PresetNodeParams,
  PruneNodeParams,
  PVEConnection,
  PVEGraph,
  PVENode,
  PVENodeParams,
  PVENodeType,
  ScaleNodeParams,
  TwistNodeParams,
} from '../types/pve';
import { getNodeDefinition } from './nodeRegistry';

export interface PresetBuildConfig {
  id: string;
  name: string;
  scientificName: string;
  sourceLabel: string;
  description: string;
  preset: PresetNodeParams;
  grower: GrowerNodeParams;
  grafter: GrafterNodeParams;
  twist: TwistNodeParams;
  scale: ScaleNodeParams;
  gravity: GravityNodeParams;
  carve: CarveNodeParams;
  prune?: PruneNodeParams;
  boneReduction?: BoneReductionNodeParams;
  meshBuilder: MeshBuilderNodeParams;
  foliagePalette: FoliagePaletteNodeParams;
  foliageDistributor: FoliageDistributorNodeParams;
  output: OutputNodeParams;
}

export function buildStandardPVEGraph(cfg: PresetBuildConfig): PVEGraph {
  const nodes: PVENode[] = [
    {
      id: 'n_preset',
      type: 'preset',
      title: 'Megaplants Data',
      subtitle: cfg.name,
      category: 'Input',
      enabled: true,
      position: { x: 40, y: 180 },
      inputs: [],
      outputs: [{ id: 'out_recipe', label: 'Recipe', stream: 'recipe' }],
      params: cfg.preset,
    },
    {
      id: 'n_grower',
      type: 'grower',
      title: 'PVE Grower',
      subtitle: 'Botanical Skeleton',
      category: 'Growth',
      enabled: true,
      position: { x: 270, y: 170 },
      inputs: [
        { id: 'in_recipe', label: 'Recipe', stream: 'recipe', cardinality: 'single', required: false },
        { id: 'in_settings', label: 'Typed Settings', stream: 'settings', cardinality: 'multi', required: false },
      ],
      outputs: [
        { id: 'out_skel', label: 'Skeleton', stream: 'skeleton' },
        { id: 'out_params', label: 'Grower Params', stream: 'growerParams' },
      ],
      params: cfg.grower,
    },
    {
      id: 'n_grafter',
      type: 'grafter',
      title: 'Graft Distributor',
      subtitle: 'Secondary Shoots',
      category: 'Growth',
      enabled: true,
      position: { x: 500, y: 170 },
      inputs: [
        { id: 'in_skel', label: 'Host', stream: 'skeleton', cardinality: 'single', required: true },
        { id: 'in_graft_pal', label: 'Graft Palette', stream: 'graftPalette', cardinality: 'single', required: false },
        { id: 'in_settings', label: 'Typed Settings', stream: 'settings', cardinality: 'multi', required: false },
      ],
      outputs: [{ id: 'out_skel', label: 'Skeleton', stream: 'skeleton' }],
      params: {
        mode: 'ParametricSettings',
        recomputeLight: true,
        ...cfg.grafter,
      },
    },
    {
      id: 'n_twist',
      type: 'twist',
      title: 'Twist & Noise',
      subtitle: 'Organic Torsion',
      category: 'Modifier',
      enabled: true,
      position: { x: 730, y: 90 },
      inputs: [{ id: 'in_skel', label: 'Skeleton', stream: 'skeleton', cardinality: 'single', required: true }],
      outputs: [{ id: 'out_skel', label: 'Skeleton', stream: 'skeleton' }],
      params: cfg.twist,
    },
    {
      id: 'n_scale',
      type: 'scale',
      title: 'PVE Scale',
      subtitle: 'Proportion & Taper',
      category: 'Modifier',
      enabled: true,
      position: { x: 960, y: 90 },
      inputs: [{ id: 'in_skel', label: 'Skeleton', stream: 'skeleton', cardinality: 'single', required: true }],
      outputs: [{ id: 'out_skel', label: 'Skeleton', stream: 'skeleton' }],
      params: cfg.scale,
    },
    {
      id: 'n_gravity',
      type: 'gravity',
      title: 'PVE Gravity',
      subtitle: 'Droop & Phototropism',
      category: 'Modifier',
      enabled: true,
      position: { x: 730, y: 260 },
      inputs: [{ id: 'in_skel', label: 'Skeleton', stream: 'skeleton', cardinality: 'single', required: true }],
      outputs: [{ id: 'out_skel', label: 'Skeleton', stream: 'skeleton' }],
      params: {
        mode: 'combined',
        direction: { x: 0, y: -1, z: 0 },
        ...cfg.gravity,
      },
    },
    {
      id: 'n_carve',
      type: 'carve',
      title: 'PVE Carve',
      subtitle: 'Canopy Volume Trim',
      category: 'Modifier',
      enabled: true,
      position: { x: 960, y: 260 },
      inputs: [{ id: 'in_skel', label: 'Skeleton', stream: 'skeleton', cardinality: 'single', required: true }],
      outputs: [{ id: 'out_skel', label: 'Skeleton', stream: 'skeleton' }],
      params: {
        carveAmount: 1.0,
        carveLengthLimit: cfg.carve.crownRadius,
        carveRadiusThreshold: 0.008,
        ...cfg.carve,
      },
    },
    {
      id: 'n_mesh',
      type: 'meshBuilder',
      title: 'Mesh Builder',
      subtitle: 'Swept Bark & Bones',
      category: 'Mesh',
      enabled: true,
      position: { x: 1200, y: 130 },
      inputs: [
        { id: 'in_skel', label: 'Skeleton', stream: 'skeleton', cardinality: 'single', required: true },
        { id: 'in_profile', label: 'Plant Profile', stream: 'plantProfile', cardinality: 'single', required: false },
        { id: 'in_tex', label: 'Trunk Texture', stream: 'trunkTexture', cardinality: 'single', required: false },
        { id: 'in_settings', label: 'Typed Settings', stream: 'settings', cardinality: 'multi', required: false },
      ],
      outputs: [
        { id: 'out_mesh', label: 'Mesh', stream: 'mesh' },
        { id: 'out_skel', label: 'Skeleton', stream: 'skeleton' },
      ],
      params: cfg.meshBuilder,
    },
    {
      id: 'n_palette',
      type: 'foliagePalette',
      title: 'Foliage Palette',
      subtitle: '3-Slot Botanical Kit',
      category: 'Foliage',
      enabled: true,
      position: { x: 960, y: 420 },
      inputs: [],
      outputs: [{ id: 'out_pal', label: 'Palette', stream: 'foliagePalette' }],
      params: cfg.foliagePalette,
    },
    {
      id: 'n_distributor',
      type: 'foliageDistributor',
      title: 'Foliage Distributor',
      subtitle: 'Chain-Masked Scatter',
      category: 'Foliage',
      enabled: true,
      position: { x: 1200, y: 340 },
      inputs: [
        { id: 'in_skel', label: 'Skeleton', stream: 'skeleton', cardinality: 'single', required: true },
        { id: 'in_pal', label: 'Palette', stream: 'foliagePalette', cardinality: 'single', required: true },
        { id: 'in_prev_foliage', label: 'Previous Foliage Pass', stream: 'foliageInstances', cardinality: 'single', required: false },
        { id: 'in_settings', label: 'Typed Settings', stream: 'settings', cardinality: 'multi', required: false },
      ],
      outputs: [
        { id: 'out_foliage', label: 'Foliage', stream: 'foliageInstances' },
      ],
      params: cfg.foliageDistributor,
    },
    {
      id: 'n_output',
      type: 'output',
      title: 'PVE Export',
      subtitle: 'UE 5.9 Nanite & Wind',
      category: 'Output',
      enabled: true,
      position: { x: 1450, y: 220 },
      inputs: [
        { id: 'in_mesh', label: 'Mesh', stream: 'mesh', cardinality: 'single', required: true },
        { id: 'in_foliage', label: 'Foliage', stream: 'foliageInstances', cardinality: 'single', required: false },
      ],
      outputs: [],
      params: {
        contentBrowserFolder: '/Game/PVEStudio/Generated',
        meshName: `PVE_${cfg.id}`,
        replacePolicy: 'Replace',
        exportMeshType: 'SkeletalMesh',
        naniteShapePreservation: 'Voxelize',
        bCollision: true,
        collisionGeneration: 'TrunkOnly',
        windSettingsAsset: 'DefaultWindSettings',
        dynamicWindEnabled: true,
        ...cfg.output,
      },
    },
  ];

  const connections: PVEConnection[] = [
    {
      id: 'c_preset_grower',
      fromNodeId: 'n_preset',
      fromPinId: 'out_recipe',
      toNodeId: 'n_grower',
      toPinId: 'in_recipe',
      stream: 'recipe',
    },
    {
      id: 'c_grower_grafter',
      fromNodeId: 'n_grower',
      fromPinId: 'out_skel',
      toNodeId: 'n_grafter',
      toPinId: 'in_skel',
      stream: 'skeleton',
    },
    {
      id: 'c_grafter_twist',
      fromNodeId: 'n_grafter',
      fromPinId: 'out_skel',
      toNodeId: 'n_twist',
      toPinId: 'in_skel',
      stream: 'skeleton',
    },
    {
      id: 'c_twist_scale',
      fromNodeId: 'n_twist',
      fromPinId: 'out_skel',
      toNodeId: 'n_scale',
      toPinId: 'in_skel',
      stream: 'skeleton',
    },
    {
      id: 'c_scale_gravity',
      fromNodeId: 'n_scale',
      fromPinId: 'out_skel',
      toNodeId: 'n_gravity',
      toPinId: 'in_skel',
      stream: 'skeleton',
    },
    {
      id: 'c_gravity_carve',
      fromNodeId: 'n_gravity',
      fromPinId: 'out_skel',
      toNodeId: 'n_carve',
      toPinId: 'in_skel',
      stream: 'skeleton',
    },
    {
      id: 'c_carve_mesh',
      fromNodeId: 'n_carve',
      fromPinId: 'out_skel',
      toNodeId: 'n_mesh',
      toPinId: 'in_skel',
      stream: 'skeleton',
    },
    {
      id: 'c_mesh_dist',
      fromNodeId: 'n_mesh',
      fromPinId: 'out_skel',
      toNodeId: 'n_distributor',
      toPinId: 'in_skel',
      stream: 'skeleton',
    },
    {
      id: 'c_pal_dist',
      fromNodeId: 'n_palette',
      fromPinId: 'out_pal',
      toNodeId: 'n_distributor',
      toPinId: 'in_pal',
      stream: 'foliagePalette',
    },
    {
      id: 'c_mesh_out',
      fromNodeId: 'n_mesh',
      fromPinId: 'out_mesh',
      toNodeId: 'n_output',
      toPinId: 'in_mesh',
      stream: 'mesh',
    },
    {
      id: 'c_dist_out',
      fromNodeId: 'n_distributor',
      fromPinId: 'out_foliage',
      toNodeId: 'n_output',
      toPinId: 'in_foliage',
      stream: 'foliageInstances',
    },
  ];

  return {
    id: `pve_graph_${cfg.id}`,
    name: `PVE_${cfg.name.replace(/\s+/g, '_')}`,
    presetId: cfg.id,
    schemaVersion: '2.0.0',
    nodes,
    connections,
  };
}

let nodeSpawnCounter = 100;

export function createNodeByType(
  type: PVENodeType,
  position: { x: number; y: number },
  templateGraph?: PVEGraph
): PVENode {
  nodeSpawnCounter += 1;
  const id = `n_${type}_${nodeSpawnCounter}_${Math.floor(100 + Math.random() * 899)}`;
  const pos = { x: Math.round(position.x), y: Math.round(position.y) };

  const def = getNodeDefinition(type);

  // If templateGraph contains a matching node (e.g. to inherit active species FoliagePalette/Grower settings), clone its params
  const matchingTemplate = templateGraph?.nodes.find((n) => n.type === type);

  return {
    id,
    type: def.studioType,
    title: def.displayName,
    subtitle: def.subtitle,
    category: def.category,
    enabled: true,
    position: pos,
    inputs: JSON.parse(JSON.stringify(def.inputs)),
    outputs: JSON.parse(JSON.stringify(def.outputs)),
    params: matchingTemplate
      ? (JSON.parse(JSON.stringify(matchingTemplate.params)) as PVENodeParams)
      : (JSON.parse(JSON.stringify(def.defaultParams)) as PVENodeParams),
  };
}
