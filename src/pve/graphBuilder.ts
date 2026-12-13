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
import { buildUE59SettingsObject, getNodeDefinition } from './nodeRegistry';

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

function makeUE59Node(
  id: string,
  type: PVENodeType,
  position: { x: number; y: number },
  params: Record<string, unknown>,
  overrides?: { title?: string; subtitle?: string }
): PVENode {
  const def = getNodeDefinition(type);
  const clonedParams = JSON.parse(JSON.stringify(params)) as Record<string, unknown>;
  return {
    id,
    type: def.studioType,
    unrealClass: def.unrealClass,
    title: overrides?.title ?? def.displayName,
    subtitle: overrides?.subtitle ?? def.subtitle,
    category: def.category,
    enabled: true,
    position,
    inputs: JSON.parse(JSON.stringify(def.inputs)),
    outputs: JSON.parse(JSON.stringify(def.outputs)),
    params: clonedParams as PVENodeParams,
    ue59Settings: buildUE59SettingsObject(def.studioType, clonedParams),
  };
}

export function buildStandardPVEGraph(cfg: PresetBuildConfig): PVEGraph {
  const growerParams: GrowerNodeParams = {
    ...cfg.grower,
    seed: cfg.grower.seed ?? cfg.preset.seed,
  };

  const graftParams: GrafterNodeParams = {
    mode: 'ParametricSettings',
    recomputeLight: true,
    ...cfg.grafter,
  };

  const gravityParams: GravityNodeParams = {
    mode: 'combined',
    direction: { x: 0, y: -1, z: 0 },
    ...cfg.gravity,
  };

  const carveParams: CarveNodeParams = {
    carveAmount: 1.0,
    carveLengthLimit: cfg.carve.crownRadius,
    carveRadiusThreshold: 0.008,
    ...cfg.carve,
  };

  const distParams: FoliageDistributorNodeParams = {
    ...cfg.foliageDistributor,
    distributionMethod: cfg.foliageDistributor.distributionMethod ?? 'hormoneBased',
  };

  const exportParams: OutputNodeParams = {
    contentBrowserFolder: '/Game/PVEStudio/Generated',
    meshName: `PVE_${cfg.id}`,
    replacePolicy: 'Replace',
    exportMeshType: 'SkeletalMesh',
    naniteShapePreservation: 'Voxelize',
    bCollision: true,
    collisionGeneration: 'TrunkOnly',
    windSettingsAsset: '/ProceduralVegetation/Wind/DA_PVE_DefaultWind',
    dynamicWindEnabled: true,
    ...cfg.output,
  };

  const nodes: PVENode[] = [
    makeUE59Node(
      'n_grower',
      'grower',
      { x: 60, y: 170 },
      growerParams as unknown as Record<string, unknown>,
      { subtitle: cfg.name }
    ),
    makeUE59Node(
      'n_graft',
      'graftDistributor',
      { x: 310, y: 170 },
      graftParams as unknown as Record<string, unknown>
    ),
    makeUE59Node(
      'n_scale',
      'scale',
      { x: 560, y: 90 },
      cfg.scale as unknown as Record<string, unknown>
    ),
    makeUE59Node(
      'n_gravity',
      'gravity',
      { x: 560, y: 270 },
      gravityParams as unknown as Record<string, unknown>
    ),
    makeUE59Node(
      'n_carve',
      'carve',
      { x: 810, y: 170 },
      carveParams as unknown as Record<string, unknown>
    ),
    makeUE59Node(
      'n_mesh',
      'meshBuilder',
      { x: 1060, y: 130 },
      cfg.meshBuilder as unknown as Record<string, unknown>
    ),
    makeUE59Node(
      'n_palette',
      'foliagePalette',
      { x: 1060, y: 360 },
      cfg.foliagePalette as unknown as Record<string, unknown>
    ),
    makeUE59Node(
      'n_distributor',
      'foliageDistributor',
      { x: 1330, y: 210 },
      distParams as unknown as Record<string, unknown>
    ),
    makeUE59Node(
      'n_export',
      'export',
      { x: 1600, y: 210 },
      exportParams as unknown as Record<string, unknown>
    ),
  ];

  const connections: PVEConnection[] = [
    {
      id: 'c_grower_graft',
      fromNodeId: 'n_grower',
      fromPinId: 'out_skel',
      toNodeId: 'n_graft',
      toPinId: 'in_skel',
      stream: 'growthData',
    },
    {
      id: 'c_graft_scale',
      fromNodeId: 'n_graft',
      fromPinId: 'out_skel',
      toNodeId: 'n_scale',
      toPinId: 'in_skel',
      stream: 'growthData',
    },
    {
      id: 'c_scale_gravity',
      fromNodeId: 'n_scale',
      fromPinId: 'out_skel',
      toNodeId: 'n_gravity',
      toPinId: 'in_skel',
      stream: 'growthData',
    },
    {
      id: 'c_gravity_carve',
      fromNodeId: 'n_gravity',
      fromPinId: 'out_skel',
      toNodeId: 'n_carve',
      toPinId: 'in_skel',
      stream: 'growthData',
    },
    {
      id: 'c_carve_mesh',
      fromNodeId: 'n_carve',
      fromPinId: 'out_skel',
      toNodeId: 'n_mesh',
      toPinId: 'in_skel',
      stream: 'growthData',
    },
    {
      id: 'c_mesh_dist',
      fromNodeId: 'n_mesh',
      fromPinId: 'out_mesh',
      toNodeId: 'n_distributor',
      toPinId: 'in_mesh',
      stream: 'mesh',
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
      id: 'c_dist_export',
      fromNodeId: 'n_distributor',
      fromPinId: 'out_mesh',
      toNodeId: 'n_export',
      toPinId: 'in_mesh',
      stream: 'mesh',
    },
  ];

  return {
    id: `pve_graph_${cfg.id}`,
    name: `PVE_${cfg.name.replace(/\s+/g, '_')}`,
    presetId: cfg.id,
    speciesMeta: JSON.parse(JSON.stringify(cfg.preset)) as PresetNodeParams,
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
  const matchingTemplate = templateGraph?.nodes.find((n) => n.type === type);
  const paramsObj = matchingTemplate
    ? (JSON.parse(JSON.stringify(matchingTemplate.params)) as Record<string, unknown>)
    : (JSON.parse(JSON.stringify(def.defaultParams)) as Record<string, unknown>);

  return {
    id,
    type: def.studioType,
    unrealClass: def.unrealClass,
    title: def.displayName,
    subtitle: def.subtitle,
    category: def.category,
    enabled: true,
    position: pos,
    inputs: JSON.parse(JSON.stringify(def.inputs)),
    outputs: JSON.parse(JSON.stringify(def.outputs)),
    params: paramsObj as PVENodeParams,
    ue59Settings: buildUE59SettingsObject(def.studioType, paramsObj),
  };
}
