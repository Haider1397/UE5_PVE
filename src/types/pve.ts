export type PVENodeType =
  | 'preset'
  | 'grower'
  | 'grafter'
  | 'twist'
  | 'scale'
  | 'gravity'
  | 'carve'
  | 'meshBuilder'
  | 'foliagePalette'
  | 'foliageDistributor'
  | 'output';

export type PVEPinStreamType =
  | 'recipe'
  | 'skeleton'
  | 'mesh'
  | 'foliagePalette'
  | 'foliageInstances'
  | 'output';

export type PhyllotaxyMode = 'golden' | 'opposite' | 'whorled' | 'alternate';
export type CarveMode = 'dome' | 'clearance' | 'windShear' | 'asymmetric';
export type FoliageDistributionMethod = 'botanical' | 'parametric';
export type BarkStyle = 'beech' | 'maple' | 'alder' | 'hazel' | 'aspen' | 'pine';
export type LeafShape = 'beech' | 'maple' | 'alder' | 'hazel' | 'aspen' | 'pine';
export type ViewportRenderMode = 'pbr' | 'skeleton' | 'windWeights' | 'foliageMask';
export type StudioLightingMood = 'studio' | 'overcast' | 'golden' | 'autumn';

export interface Vec3 {
  x: number;
  y: number;
  z: number;
}

export interface Quat {
  x: number;
  y: number;
  z: number;
  w: number;
}

export interface PresetNodeParams {
  presetId: string;
  speciesName: string;
  scientificName: string;
  barkStyle: BarkStyle;
  seed: number;
}

export interface GrowerNodeParams {
  seed: number;
  treeHeight: number;
  trunkRadius: number;
  rootFlare: number;
  generations: number;
  segmentsPerBranch: number;
  apicalDominance: number;
  phototropism: number;
  gravitropism: number;
  phyllotaxy: PhyllotaxyMode;
  branchAngle: number;
  branchAngleVariance: number;
  branchDensity: number;
  lengthDecay: number;
  radiusDecay: number;
  taperExponent: number;
  pruneThreshold: number;
}

export interface GrafterNodeParams {
  enabled: boolean;
  minGeneration: number;
  maxGeneration: number;
  graftProbability: number;
  graftSubBranches: number;
  graftScale: number;
  graftSpreadAngle: number;
  basalShoots: number;
}

export interface TwistNodeParams {
  trunkTwistTurns: number;
  branchCurlStrength: number;
  noiseFrequency: number;
  knotStrength: number;
}

export interface ScaleNodeParams {
  globalScale: number;
  heightScale: number;
  radiusScale: number;
  crownSpreadScale: number;
  twigScale: number;
}

export interface GravityNodeParams {
  gravityStrength: number;
  branchFlexibility: number;
  tipDroopBias: number;
  sunUpwardLift: number;
}

export interface CarveNodeParams {
  mode: CarveMode;
  crownRadius: number;
  crownHeightOffset: number;
  clearanceHeight: number;
  windShearDirectionDeg: number;
  windShearStrength: number;
  carveHardness: number;
  showGizmo: boolean;
}

export interface MeshBuilderNodeParams {
  radialSegmentsTrunk: number;
  radialSegmentsBranch: number;
  barkUVTileU: number;
  barkUVTileV: number;
  barkColorHex: string;
  barkSecondaryHex: string;
  barkRoughness: number;
  boneReductionRatio: number;
  naniteDisplacementScale: number;
}

export interface FoliagePaletteSlot {
  id: string;
  name: string;
  leafShape: LeafShape;
  baseColorHex: string;
  tipColorHex: string;
  autumnColorHex: string;
  leafSize: number;
  cardsPerCluster: number;
  roughness: number;
  subsurfaceStrength: number;
}

export interface FoliagePaletteNodeParams {
  slots: FoliagePaletteSlot[];
  seasonality: number; // 0 = spring/lush, 0.5 = mature summer, 1 = autumn
}

export interface FoliageDistributorNodeParams {
  distributionMethod: FoliageDistributionMethod;
  minGeneration: number;
  maxGeneration: number;
  minNormalizedPos: number;
  maxNormalizedPos: number;
  densityPerMeter: number;
  sunExposureBias: number;
  chainMaskRadius: number;
  orientationUpBias: number;
  pitchJitterDeg: number;
  scaleVariance: number;
}

export interface OutputNodeParams {
  enableNaniteFoliage: boolean;
  enableVoxelFallback: boolean;
  windSpeed: number;
  windStrength: number;
  windDirectionDeg: number;
  lodCount: number;
}

export type PVENodeParams =
  | PresetNodeParams
  | GrowerNodeParams
  | GrafterNodeParams
  | TwistNodeParams
  | ScaleNodeParams
  | GravityNodeParams
  | CarveNodeParams
  | MeshBuilderNodeParams
  | FoliagePaletteNodeParams
  | FoliageDistributorNodeParams
  | OutputNodeParams;

export interface PVENode {
  id: string;
  type: PVENodeType;
  title: string;
  subtitle: string;
  category: 'Input' | 'Growth' | 'Modifier' | 'Mesh' | 'Foliage' | 'Output';
  enabled: boolean;
  position: { x: number; y: number };
  inputs: { id: string; label: string; stream: PVEPinStreamType }[];
  outputs: { id: string; label: string; stream: PVEPinStreamType }[];
  params: PVENodeParams;
}

export interface PVEConnection {
  id: string;
  fromNodeId: string;
  fromPinId: string;
  toNodeId: string;
  toPinId: string;
  stream: PVEPinStreamType;
}

export interface PVEGraph {
  id: string;
  name: string;
  presetId: string;
  nodes: PVENode[];
  connections: PVEConnection[];
}

export interface PVEBone {
  id: number;
  parentId: number; // -1 for root
  generation: number; // 0 = trunk, 1 = primary, 2 = secondary, 3 = tertiary
  chainIndex: number; // segment index along its branch chain
  chainLength: number; // total segments in this branch chain
  normalizedChainPos: number; // 0..1 along parent branch
  start: Vec3;
  end: Vec3;
  direction: Vec3;
  length: number;
  radiusStart: number;
  radiusEnd: number;
  sunExposure: number; // 0..1
  stiffness: number; // 0 (flexible tip) .. 1 (rigid trunk)
  phase: number; // 0..1 random per-branch wind phase
  isTip: boolean;
  grafted: boolean;
  prunedByCarve: boolean;
}

export interface PVEBranchSectionMesh {
  positions: Float32Array;
  normals: Float32Array;
  uvs: Float32Array;
  colors: Float32Array; // r=windFlexibility, g=windPhase, b=ao, a=tipFalloff
  boneIndices: Uint16Array;
  indices: Uint32Array;
  vertexCount: number;
  triangleCount: number;
}

export interface PVEFoliageInstance {
  id: number;
  slotIndex: number;
  boneId: number;
  position: Vec3;
  quaternion: Quat;
  scale: number;
  tintHex: string;
  windWeight: number;
  windPhase: number;
  chainMaskedLayer: number;
}

export interface PVEEvaluationStats {
  totalBones: number;
  reducedBones: number;
  activeTips: number;
  prunedBranches: number;
  trunkTriangles: number;
  foliageInstances: number;
  foliageTriangles: number;
  totalTriangles: number;
  naniteClusterEstimate: number;
  boundsMin: Vec3;
  boundsMax: Vec3;
  treeHeightMeters: number;
  canopyDiameterMeters: number;
  evaluationMs: number;
  nodeMetrics: Record<string, string>;
}

export interface PVEGeneratedTree {
  graph: PVEGraph;
  presetMeta: PresetNodeParams;
  meshParams: MeshBuilderNodeParams;
  paletteParams: FoliagePaletteNodeParams;
  carveParams: CarveNodeParams | null;
  outputParams: OutputNodeParams;
  bones: PVEBone[];
  branchMesh: PVEBranchSectionMesh;
  foliageInstances: PVEFoliageInstance[];
  stats: PVEEvaluationStats;
}

export interface TreePresetDefinition {
  id: string;
  name: string;
  scientificName: string;
  sourceLabel: string;
  description: string;
  graph: PVEGraph;
}

export interface PVECustomFileBone {
  id: number;
  parentId: number;
  name: string;
  generation: number;
  startCmUE5: Vec3; // UE5 Z-up centimeters
  endCmUE5: Vec3;
  radiusStartCm: number;
  radiusEndCm: number;
  stiffness: number;
  sunExposure: number;
  grafted: boolean;
}

export interface PVECustomFileFoliageInstance {
  slotIndex: number;
  boneId: number;
  positionCmUE5: Vec3;
  rotationQuatUE5: Quat;
  scale: number;
  tintHex: string;
  windWeight: number;
  windPhase: number;
}

export interface PVECustomFile {
  magic: 'PVE_STUDIO_ASSET';
  formatVersion: '1.0.0';
  exportedAt: string;
  coordinateSystem: 'UE5_Z_UP_LEFT_HANDED_CM';
  species: {
    presetId: string;
    speciesName: string;
    scientificName: string;
    barkStyle: BarkStyle;
    seed: number;
  };
  graph: PVEGraph;
  stats: PVEEvaluationStats;
  skeleton: {
    boneCount: number;
    reducedBoneCount: number;
    bones: PVECustomFileBone[];
  };
  trunkMesh: {
    vertexCount: number;
    triangleCount: number;
    positionsCmUE5: number[];
    normalsUE5: number[];
    uvs: number[];
    vertexColorsRGBA: number[];
    boneIndices: number[];
    indices: number[];
    material: {
      barkStyle: BarkStyle;
      primaryColorHex: string;
      secondaryColorHex: string;
      roughness: number;
      uvTileU: number;
      uvTileV: number;
    };
  };
  foliage: {
    palette: FoliagePaletteSlot[];
    seasonality: number;
    instanceCount: number;
    instances: PVECustomFileFoliageInstance[];
  };
  naniteAndWind: {
    enableNaniteFoliage: boolean;
    enableVoxelFallback: boolean;
    naniteClusterEstimate: number;
    windSpeed: number;
    windStrength: number;
    windDirectionDeg: number;
    lodCount: number;
  };
}
