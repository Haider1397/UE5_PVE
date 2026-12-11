export type PVENodeType =
  // Core UE 5.9.0 Growth & Input
  | 'grower'
  | 'pointScatter'
  | 'seedGenerator'
  | 'extractFromImage'
  | 'extractFromMesh'
  | 'graftPalette'
  | 'graftDistributor'
  // UE 5.9.0 Growth Modifiers
  | 'objectInteraction'
  | 'manualEdit'
  | 'recomputePointScale'
  | 'rotateBranches'
  | 'simplify'
  | 'carve'
  | 'gravity'
  | 'slope'
  | 'scale'
  | 'removeBranches'
  // UE 5.9.0 Meshing, Foliage & Export
  | 'meshBuilder'
  | 'plantProfileLoader'
  | 'trunkTextureSetup'
  | 'foliagePalette'
  | 'foliageDistributor'
  | 'boneReduction'
  | 'export'
  // UE 5.9.0 Presets, Composition & PCG
  | 'saveGrowerPreset'
  | 'growthDataLoader'
  | 'subgraph'
  | 'createConstant'
  | 'attributeMaths'
  | 'multiSelect'
  // 20 Typed Settings Adapter Nodes (UE 5.9.0)
  | 'growerPhyllotaxySettings'
  | 'growerTrunkGrowthSettings'
  | 'growerPhototropismSettings'
  | 'growerGravitySettings'
  | 'growerBifurcationSettings'
  | 'growerDirectionalSettings'
  | 'growerFoliageSettings'
  | 'growerAuxinSettings'
  | 'growerLightSenescenceSettings'
  | 'growerAgeSenescenceSettings'
  | 'meshSkeletonShapingSettings'
  | 'meshBranchRadiusSettings'
  | 'meshProfileDetailSettings'
  | 'meshMeshDetailSettings'
  | 'meshMaterialDetailSettings'
  | 'meshDisplacementSettings'
  | 'distParametricSettings'
  | 'distHormoneBasedSettings'
  | 'distVectorSettings'
  | 'distConditionSettings'
  // 4 UE 5.9.0 Debug-Only Nodes
  | 'growthDataDiff'
  | 'growthDataJsonImporter'
  | 'mockTreeImporter'
  | 'recomputeGrowthDataAttributes';

export type PVEPinStreamType =
  | 'pcgPoints'
  | 'growthData'
  | 'graftPalette'
  | 'foliagePalette'
  | 'mesh'
  | 'plantProfile'
  | 'trunkTexture'
  | 'settings'
  | 'growerParams';

export type PhyllotaxyMode = 'golden' | 'opposite' | 'whorled' | 'alternate';
export type CarveMode =
  | 'dome'
  | 'clearance'
  | 'windShear'
  | 'asymmetric'
  | 'lengthFromRoot'
  | 'fromBottom'
  | 'zPosition'
  | 'radius';
export type GravityMode = 'gravity' | 'phototropic' | 'combined';
export type FoliageDistributionMethod =
  | 'botanical'
  | 'parametric'
  | 'hormoneBased'
  | 'vector'
  | 'condition'
  | 'rosette'
  | 'culmNode';
export type BarkStyle =
  | 'beech'
  | 'maple'
  | 'alder'
  | 'hazel'
  | 'aspen'
  | 'pine'
  | 'spruce'
  | 'cedar'
  | 'oak'
  | 'birch'
  | 'willow'
  | 'cherry'
  | 'palm'
  | 'bamboo'
  | 'herb'
  | 'deadwood';
export type LeafShape =
  | 'beech'
  | 'maple'
  | 'alder'
  | 'hazel'
  | 'aspen'
  | 'pine'
  | 'spruce'
  | 'cedar'
  | 'oak'
  | 'birch'
  | 'willow'
  | 'cherry'
  | 'ginkgo'
  | 'fern'
  | 'reed'
  | 'bamboo'
  | 'palm'
  | 'flower'
  | 'heather'
  | 'deadwood';
export type SpeciesCategory =
  | 'Canopy Trees'
  | 'Conifers'
  | 'Shrubs & Bushes'
  | 'Saplings'
  | 'Bamboo & Reeds'
  | 'Palms & Arid'
  | 'Ferns, Herbs & Flowers'
  | 'Deadwood';
export type GrowthHabit =
  | 'tree'
  | 'conifer'
  | 'shrub'
  | 'sapling'
  | 'bamboo'
  | 'reed'
  | 'palm'
  | 'fern'
  | 'herb'
  | 'deadwood';
export type ViewportRenderMode = 'pbr' | 'skeleton' | 'windWeights' | 'foliageMask';
export type StudioLightingMood = 'studio' | 'overcast' | 'golden' | 'autumn';

export type UE5ExportMeshType = 'StaticMesh' | 'SkeletalMesh';
export type UE5ReplacePolicy = 'Replace' | 'Append' | 'Ignore';
export type UE5CollisionGeneration = 'None' | 'TrunkOnly' | 'AllGenerations';
export type UE5NaniteShapePreservation = 'Voxelize' | 'None' | 'PreserveArea';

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
  growthHabit?: GrowthHabit;
  seed: number;
}

export interface GrowerNodeParams {
  seed: number;
  treeHeight: number;
  trunkRadius: number;
  rootFlare: number;
  generations: number;
  segmentsPerBranch: number;
  stemCount?: number;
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
  plantTargetLengthM?: number;
  longestSegmentLengthM?: number;
  noiseStrengthCm?: number;
}

export interface GrafterNodeParams {
  enabled: boolean;
  mode?: 'ParametricSettings' | 'HormoneBasedSettings' | 'VectorSettings' | 'ConditionSettings';
  recomputeLight?: boolean;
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
  mode?: GravityMode;
  gravityStrength: number;
  branchFlexibility: number;
  tipDroopBias: number;
  sunUpwardLift: number;
  direction?: Vec3;
  angleCorrection?: number;
}

export interface CarveNodeParams {
  mode: CarveMode;
  crownRadius: number;
  crownHeightOffset: number;
  clearanceHeight: number;
  carveLengthLimit?: number;
  carveRadiusThreshold?: number;
  carveAmount?: number;
  windShearDirectionDeg: number;
  windShearStrength: number;
  carveHardness: number;
  showGizmo: boolean;
}

export interface PruneNodeParams {
  basis?: 'Length' | 'Radius' | 'Light' | 'Age' | 'Generation';
  threshold?: number;
  minBranchLength: number;
  minBranchRadius: number;
  minSunExposure: number;
  maxGeneration: number;
  randomThinning: number;
}

export interface BoneReductionNodeParams {
  reductionRatio: number;
  minMergeLength: number;
  preserveTrunk: boolean;
  maxActiveBones: number;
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
  useAsMask?: boolean;
}

export interface FoliagePaletteNodeParams {
  slots: FoliagePaletteSlot[];
  seasonality: number;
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
  trunkOffset?: number;
  chainMaskDistance?: number;
}

export interface OutputNodeParams {
  enableNaniteFoliage: boolean;
  enableVoxelFallback: boolean;
  windSpeed: number;
  windStrength: number;
  windDirectionDeg: number;
  lodCount: number;
  // UE 5.9.0 FPVExportParams extensions (optional for v1.0.0 compatibility)
  contentBrowserFolder?: string;
  meshName?: string;
  replacePolicy?: UE5ReplacePolicy;
  exportMeshType?: UE5ExportMeshType;
  naniteShapePreservation?: UE5NaniteShapePreservation;
  bCollision?: boolean;
  collisionGeneration?: UE5CollisionGeneration;
  windSettingsAsset?: string;
  dynamicWindEnabled?: boolean;
}

export interface PointScatterNodeParams {
  pointCount: number;
  scatterRadiusM: number;
  minSpacingM: number;
  seed: number;
  jitterHeightM: number;
}

export interface SeedGeneratorNodeParams {
  convertMethod: 'FromPoints' | 'Grid' | 'Radial';
  baseScale: number;
  upVector: Vec3;
  scaleRandomness: number;
}

export interface GraftPaletteNodeParams {
  blendRadius: number;
  useAsMask: boolean;
  maxEntries: number;
}

export interface ObjectInteractionNodeParams {
  mode: 'AVOID' | 'TRIM_OUTSIDE' | 'TRIM_INSIDE';
  radiusM: number;
  center: Vec3;
  falloff: number;
}

export interface ManualEditNodeParams {
  editMode: 'TRS' | 'BranchRemoval';
  bendDeg: number;
  twistDeg: number;
  scaleFactor: number;
  targetGeneration: number;
}

export interface RecomputePointScaleNodeParams {
  userTrunkRadiusCm: number;
  useMaxScaleAsTrunkRadius: boolean;
  smoothTaper: boolean;
}

export interface RotateBranchesNodeParams {
  angleDeg: number;
  axis: 'Y' | 'X' | 'Z';
  minGeneration: number;
  randomness: number;
}

export interface SimplifyNodeParams {
  amount: number;
  preserveJunctions: boolean;
}

export interface SlopeNodeParams {
  slopeAngleDeg: number;
  slopeDirectionDeg: number;
  bendStrength: number;
  trunkPivotPoint: 'Origin' | 'Trunk';
}

export interface PlantProfileLoaderNodeParams {
  profileName: string;
  lobeCount: number;
  lobeDepth: number;
  sampleCount: number;
}

export interface TrunkTextureSetupNodeParams {
  mode: 'TextureCreate' | 'TextureLoad';
  resolution: 512 | 1024 | 2048 | 4096 | 8192 | 16384;
  tileU: number;
  tileV: number;
  materialSlot: string;
}

export interface CreateConstantNodeParams {
  attributeName: string;
  valueType: 'float' | 'int' | 'vec3';
  floatValue: number;
}

export interface AttributeMathsNodeParams {
  operation: 'Multiply' | 'Add' | 'Clamp' | 'Invert';
  attributeName: string;
  operand: number;
}

export interface MultiSelectNodeParams {
  selectedIndex: number;
  mode: 'Index' | 'SeedRandom';
}

export interface GenericUE5NodeParams {
  [key: string]: unknown;
}

export type PVENodeParams =
  | PresetNodeParams
  | GrowerNodeParams
  | GrafterNodeParams
  | TwistNodeParams
  | ScaleNodeParams
  | GravityNodeParams
  | CarveNodeParams
  | PruneNodeParams
  | BoneReductionNodeParams
  | MeshBuilderNodeParams
  | FoliagePaletteNodeParams
  | FoliageDistributorNodeParams
  | OutputNodeParams
  | PointScatterNodeParams
  | SeedGeneratorNodeParams
  | GraftPaletteNodeParams
  | ObjectInteractionNodeParams
  | ManualEditNodeParams
  | RecomputePointScaleNodeParams
  | RotateBranchesNodeParams
  | SimplifyNodeParams
  | SlopeNodeParams
  | PlantProfileLoaderNodeParams
  | TrunkTextureSetupNodeParams
  | CreateConstantNodeParams
  | AttributeMathsNodeParams
  | MultiSelectNodeParams
  | GenericUE5NodeParams;

export interface PVENodePin {
  id: string;
  label: string;
  stream: PVEPinStreamType;
  cardinality?: 'single' | 'multi';
  required?: boolean;
}

export type PVENodeCategory =
  | 'Input'
  | 'Growth'
  | 'Modifier'
  | 'Mesh'
  | 'Foliage'
  | 'Output'
  | 'Settings'
  | 'Utility'
  | 'Debug';

export interface PVENode {
  id: string;
  type: PVENodeType;
  unrealClass?: string;
  title: string;
  subtitle: string;
  category: PVENodeCategory;
  enabled: boolean;
  position: { x: number; y: number };
  inputs: PVENodePin[];
  outputs: PVENodePin[];
  params: PVENodeParams;
  ue59Settings?: Record<string, unknown>;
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
  speciesMeta?: PresetNodeParams;
  nodes: PVENode[];
  connections: PVEConnection[];
  schemaVersion?: '2.0.0';
  activeExportNodeId?: string;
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
  branchId?: number;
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
  passLabel?: string;
}

export interface PVENodeInspectionData {
  nodeId: string;
  nodeType: PVENodeType;
  status: 'ok' | 'bypassed' | 'warning' | 'error' | 'referenceOnly';
  summary: string;
  outputStreams: PVEPinStreamType[];
  counts: {
    pcgPoints?: number;
    bones?: number;
    activeBones?: number;
    branchesRemovedByRepair?: number;
    vertices?: number;
    triangles?: number;
    foliageInstances?: number;
    slots?: number;
  };
  sampleItems: string[];
  warnings: string[];
}

export interface PVEValidationIssue {
  id: string;
  severity: 'error' | 'warning';
  code:
    | 'PIN_TYPE_MISMATCH'
    | 'CYCLE_DETECTED'
    | 'MISSING_REQUIRED_INPUT'
    | 'DUPLICATE_SINGLE_INPUT'
    | 'DANGLING_ENDPOINT'
    | 'DEBUG_ONLY_NODE'
    | 'DISCONNECTED_EXPORT'
    | 'DYNAMIC_WIND_REQUIRES_SKELETAL'
    | 'REFERENCE_ONLY_NODE';
  message: string;
  nodeId?: string;
  connectionId?: string;
}

export interface PVEValidationResult {
  valid: boolean;
  errors: PVEValidationIssue[];
  warnings: PVEValidationIssue[];
  issues: PVEValidationIssue[];
}

export interface PVEEvaluationStats {
  totalBones: number;
  reducedBones: number;
  activeTips: number;
  prunedBranches: number;
  repairedBranches?: number;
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
  nodeInspections?: Record<string, PVENodeInspectionData>;
  validation?: PVEValidationResult;
}

export interface TreePresetDefinition {
  id: string;
  name: string;
  scientificName: string;
  category?: SpeciesCategory;
  growthHabit?: GrowthHabit;
  targetHeightMeters?: number;
  isMegaplantsOfficial?: boolean;
  fabUrl?: string;
  sourceLabel: string;
  description: string;
  isExampleGraph?: boolean;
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

export interface PVEMappingReportItem {
  nodeId: string;
  studioType: PVENodeType;
  unrealClass: string;
  status: 'exact' | 'missing_dependency' | 'unsupported';
  detail: string;
}

export interface PVEMappingReport {
  targetUnrealVersion: '5.9.0';
  canImportNativeGraph: boolean;
  hasBlockers: boolean;
  blockers: string[];
  exactCount: number;
  approximatedCount: number;
  unsupportedCount: number;
  missingDependencies: string[];
  items: PVEMappingReportItem[];
}

export interface PVECustomFile {
  magic: 'PVE_STUDIO_ASSET';
  formatVersion: '1.0.0' | '2.0.0';
  targetUnrealVersion?: '5.9.0';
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
    exportMeshType?: UE5ExportMeshType;
    naniteShapePreservation?: UE5NaniteShapePreservation;
    collisionGeneration?: UE5CollisionGeneration;
    dynamicWindEnabled?: boolean;
    windSettingsAsset?: string;
    contentBrowserFolder?: string;
    meshName?: string;
    replacePolicy?: UE5ReplacePolicy;
  };
  mappingReport?: PVEMappingReport;
}
