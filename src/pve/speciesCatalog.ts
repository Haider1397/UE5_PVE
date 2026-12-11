import type {
  BarkStyle,
  CarveMode,
  FoliageDistributionMethod,
  FoliagePaletteSlot,
  GrowthHabit,
  LeafShape,
  PhyllotaxyMode,
  SpeciesCategory,
  TreePresetDefinition,
} from '../types/pve';
import { buildStandardPVEGraph, type PresetBuildConfig } from './graphBuilder';

interface SpeciesBlueprint {
  id?: string;
  name: string;
  scientificName: string;
  category: SpeciesCategory;
  habit: GrowthHabit;
  heightM: number;
  bark: BarkStyle;
  leaf: LeafShape;
  barkColors: [string, string];
  leafColors: [string, string, string];
  isMegaplantsOfficial?: boolean;
  fabUrl?: string;
  description?: string;
  stemCount?: number;
  spread?: number;
  droop?: number;
  carveMode?: CarveMode;
  phyllotaxy?: PhyllotaxyMode;
  density?: number;
  seasonality?: number;
  leafless?: boolean;
  seed?: number;
}

function slugifyId(name: string): string {
  return name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '');
}

function deterministicSeed(str: string): number {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (Math.abs(h) % 90000) + 1000;
}

function buildConfigFromBlueprint(bp: SpeciesBlueprint): PresetBuildConfig {
  const id = bp.id ?? slugifyId(bp.name);
  const seed = bp.seed ?? deterministicSeed(id);
  const h = bp.heightM;
  const habit = bp.habit;
  const isMini = h < 0.8;
  const isGiant = h >= 15;

  // Proportional trunk radius based on height and growth habit
  let trunkRatio = 0.036;
  if (habit === 'herb') trunkRatio = 0.045;
  else if (habit === 'fern') trunkRatio = 0.025;
  else if (habit === 'reed') trunkRatio = 0.014;
  else if (habit === 'bamboo') trunkRatio = 0.011;
  else if (habit === 'shrub') trunkRatio = 0.028;
  else if (habit === 'sapling') trunkRatio = 0.024;
  else if (habit === 'palm') trunkRatio = 0.026;
  else if (habit === 'conifer') trunkRatio = isGiant ? 0.028 : 0.035;
  else if (habit === 'deadwood') trunkRatio = 0.042;
  else trunkRatio = isGiant ? 0.032 : 0.04;

  const trunkRadius = Math.max(0.0025, +(h * trunkRatio).toFixed(4));
  const generations =
    habit === 'bamboo'
      ? 2
      : habit === 'reed'
        ? 1
        : habit === 'palm'
          ? 2
          : habit === 'fern'
            ? 2
            : habit === 'herb'
              ? 2
              : habit === 'sapling'
                ? 2
                : 3;

  const segmentsPerBranch =
    habit === 'bamboo' || habit === 'reed'
      ? 8
      : isMini
        ? 4
        : isGiant
          ? 7
          : 6;

  const phyllotaxy: PhyllotaxyMode =
    bp.phyllotaxy ??
    (habit === 'conifer'
      ? 'whorled'
      : habit === 'bamboo' || habit === 'fern'
        ? 'opposite'
        : habit === 'herb' || habit === 'palm'
          ? 'whorled'
          : 'golden');

  const branchAngle =
    habit === 'conifer'
      ? 68
      : habit === 'palm'
        ? 72
        : habit === 'fern'
          ? 52
          : habit === 'bamboo'
            ? 34
            : habit === 'reed'
              ? 18
              : habit === 'shrub'
                ? 44
                : habit === 'herb'
                  ? 48
                  : 46;

  const branchDensity =
    habit === 'palm'
      ? 0.95
      : habit === 'reed'
        ? 0.32
        : habit === 'bamboo'
          ? 0.52
          : habit === 'conifer'
            ? 0.78
            : habit === 'deadwood'
              ? 0.56
              : 0.82;

  const lengthDecay =
    habit === 'palm'
      ? 0.34
      : habit === 'bamboo'
        ? 0.24
        : habit === 'reed'
          ? 0.25
          : habit === 'fern'
            ? 0.42
            : habit === 'conifer'
              ? 0.54
              : 0.66;

  const pruneThreshold =
    habit === 'palm'
      ? 0.85
      : habit === 'bamboo'
        ? 0.55
        : habit === 'reed'
          ? 0.65
          : habit === 'fern' || habit === 'herb' || habit === 'shrub'
            ? 0.1
            : habit === 'conifer'
              ? 0.22
              : 0.24;

  const spread =
    bp.spread ??
    (habit === 'conifer'
      ? 0.85
      : habit === 'bamboo' || habit === 'reed'
        ? 0.72
        : habit === 'shrub'
          ? 1.28
          : habit === 'fern'
            ? 1.35
            : 1.05);

  const droop =
    bp.droop ??
    (habit === 'fern'
      ? 0.48
      : habit === 'palm'
        ? 0.42
        : habit === 'conifer'
          ? 0.26
          : 0.18);

  const carveMode: CarveMode =
    bp.carveMode ??
    (habit === 'conifer'
      ? 'zPosition'
      : habit === 'shrub' || habit === 'herb'
        ? 'dome'
        : habit === 'deadwood'
          ? 'asymmetric'
          : isGiant
            ? 'clearance'
            : 'dome');

  const clearanceHeight =
    habit === 'shrub' || habit === 'herb' || habit === 'fern' || habit === 'reed'
      ? +(h * 0.08).toFixed(3)
      : habit === 'conifer'
        ? +(h * 0.18).toFixed(3)
        : +(h * 0.28).toFixed(3);

  const crownRadius = +(h * (habit === 'conifer' ? 0.34 : 0.48) * spread).toFixed(3);

  // Leaf scale proportional to plant height so 0.15m plants have delicate leaves and 28m trees have full clusters
  const baseLeafSize =
    habit === 'palm'
      ? Math.max(0.4, h * 0.14)
      : habit === 'fern'
        ? Math.max(0.08, h * 0.22)
        : habit === 'reed'
          ? Math.max(0.06, h * 0.12)
          : habit === 'herb'
            ? Math.max(0.025, h * 0.26)
            : habit === 'shrub'
              ? Math.max(0.06, Math.min(0.32, h * 0.16))
              : habit === 'bamboo'
                ? Math.max(0.18, Math.min(0.48, h * 0.055))
                : Math.max(0.14, Math.min(1.15, h * 0.052));

  const distMethod: FoliageDistributionMethod =
    habit === 'herb' || habit === 'fern' || habit === 'palm'
      ? 'rosette'
      : habit === 'bamboo' || habit === 'reed'
        ? 'culmNode'
        : habit === 'conifer'
          ? 'parametric'
          : 'botanical';

  // Target total foliage cluster count ~120–750 regardless of 0.15m or 30m height
  const targetDensityPerMeter =
    bp.density ??
    (bp.leafless
      ? 0
      : Math.max(
          2.2,
          Math.min(42, (isMini ? 22 : isGiant ? 3.2 : 8.8) * (habit === 'shrub' ? 1.3 : 1.0))
        ));

  const chainMaskRadius = +(
    Math.max(0.012, Math.min(0.45, h * (isMini ? 0.08 : 0.024)))
  ).toFixed(3);

  const slots: FoliagePaletteSlot[] = bp.leafless
    ? []
    : [
        {
          id: `${id}_primary`,
          name: `${bp.name} Primary Foliage`,
          leafShape: bp.leaf,
          baseColorHex: bp.leafColors[0],
          tipColorHex: bp.leafColors[1],
          autumnColorHex: bp.leafColors[2],
          leafSize: +baseLeafSize.toFixed(4),
          cardsPerCluster: habit === 'herb' ? 2 : 3,
          roughness: habit === 'conifer' ? 0.54 : 0.44,
          subsurfaceStrength: habit === 'herb' ? 0.78 : 0.62,
        },
        {
          id: `${id}_tips`,
          name: `${bp.name} Sunlit Crown`,
          leafShape: bp.leaf,
          baseColorHex: bp.leafColors[1],
          tipColorHex: bp.leafColors[1],
          autumnColorHex: bp.leafColors[2],
          leafSize: +(baseLeafSize * 0.78).toFixed(4),
          cardsPerCluster: 2,
          roughness: 0.36,
          subsurfaceStrength: 0.76,
        },
        {
          id: `${id}_inner`,
          name: `${bp.name} Inner Shade`,
          leafShape: bp.leaf,
          baseColorHex: bp.leafColors[0],
          tipColorHex: bp.leafColors[0],
          autumnColorHex: bp.leafColors[2],
          leafSize: +(baseLeafSize * 0.88).toFixed(4),
          cardsPerCluster: 2,
          roughness: 0.56,
          subsurfaceStrength: 0.42,
        },
      ];

  const sourceLabel = bp.isMegaplantsOfficial
    ? 'Quixel Megaplants (Fab)'
    : `PVE Global Flora (${bp.category})`;

  const desc =
    bp.description ??
    `${bp.name} (${bp.scientificName}) — ${bp.heightM.toFixed(bp.heightM < 1 ? 2 : 1)}m ${habit} species calibrated for UE 5.9.0 PVE.`;

  return {
    id,
    name: bp.name,
    scientificName: bp.scientificName,
    sourceLabel,
    description: desc,
    preset: {
      presetId: id,
      speciesName: bp.name,
      scientificName: bp.scientificName,
      barkStyle: bp.bark,
      growthHabit: habit,
      seed,
    },
    grower: {
      seed,
      treeHeight: h,
      trunkRadius,
      rootFlare: habit === 'bamboo' || habit === 'reed' || habit === 'herb' ? 1.15 : 1.52,
      generations,
      segmentsPerBranch,
      stemCount:
        bp.stemCount ??
        (habit === 'bamboo'
          ? 5
          : habit === 'reed'
            ? 9
            : habit === 'fern'
              ? 8
              : habit === 'shrub'
                ? 4
                : habit === 'herb'
                  ? 3
                  : 1),
      apicalDominance:
        habit === 'conifer'
          ? 0.88
          : habit === 'bamboo' || habit === 'reed'
            ? 0.92
            : habit === 'shrub' || habit === 'fern'
              ? 0.35
              : 0.68,
      phototropism: habit === 'fern' ? 0.08 : 0.28,
      gravitropism: habit === 'fern' ? 0.25 : -0.06,
      phyllotaxy,
      branchAngle,
      branchAngleVariance: 11,
      branchDensity,
      lengthDecay,
      radiusDecay: 0.56,
      taperExponent: habit === 'bamboo' ? 0.62 : 0.88,
      pruneThreshold,
    },
    grafter: {
      enabled: habit !== 'palm' && habit !== 'reed' && habit !== 'bamboo',
      minGeneration: 1,
      maxGeneration: Math.max(1, generations - 1),
      graftProbability: habit === 'deadwood' ? 0.28 : 0.5,
      graftSubBranches: habit === 'shrub' ? 3 : 2,
      graftScale: 0.58,
      graftSpreadAngle: 38,
      basalShoots: habit === 'shrub' ? 3 : 0,
    },
    twist: {
      trunkTwistTurns: habit === 'deadwood' ? 0.45 : habit === 'bamboo' ? 0.03 : 0.16,
      branchCurlStrength:
        habit === 'deadwood' ? 0.28 : habit === 'bamboo' ? 0.04 : 0.14,
      noiseFrequency: isMini ? 3.2 : isGiant ? 0.65 : 1.35,
      knotStrength: habit === 'deadwood' ? 0.42 : 0.2,
    },
    scale: {
      globalScale: 1.0,
      heightScale: 1.0,
      radiusScale: 1.0,
      crownSpreadScale: spread,
      twigScale: 1.0,
    },
    gravity: {
      mode: habit === 'herb' || habit === 'sapling' ? 'phototropic' : 'combined',
      gravityStrength: droop,
      branchFlexibility: habit === 'fern' || habit === 'shrub' ? 0.68 : 0.42,
      tipDroopBias: droop * 1.4,
      sunUpwardLift: habit === 'conifer' ? 0.26 : 0.22,
    },
    carve: {
      mode: carveMode,
      crownRadius,
      crownHeightOffset: +(h * 0.68).toFixed(3),
      clearanceHeight,
      carveLengthLimit: +(h * 0.95).toFixed(3),
      carveRadiusThreshold: +(trunkRadius * 0.08).toFixed(4),
      windShearDirectionDeg: 30,
      windShearStrength: habit === 'conifer' ? 0.16 : 0.05,
      carveHardness: 0.45,
      showGizmo: false,
    },
    meshBuilder: {
      radialSegmentsTrunk: isMini ? 6 : isGiant ? 12 : 10,
      radialSegmentsBranch: isMini ? 4 : 6,
      barkUVTileU: 2,
      barkUVTileV: 4,
      barkColorHex: bp.barkColors[0],
      barkSecondaryHex: bp.barkColors[1],
      barkRoughness: habit === 'bamboo' || habit === 'herb' ? 0.52 : 0.84,
      boneReductionRatio: 0.35,
      naniteDisplacementScale: isMini ? 0.004 : 0.016,
    },
    foliagePalette: {
      seasonality: bp.seasonality ?? 0.18,
      slots,
    },
    foliageDistributor: {
      distributionMethod: distMethod,
      minGeneration:
        habit === 'herb' || habit === 'fern' || habit === 'reed' ? 0 : 1,
      maxGeneration: generations,
      minNormalizedPos: habit === 'palm' || habit === 'reed' ? 0.7 : 0.22,
      maxNormalizedPos: 1.0,
      densityPerMeter: targetDensityPerMeter,
      sunExposureBias: 0.55,
      chainMaskRadius,
      orientationUpBias: habit === 'herb' || habit === 'conifer' ? 0.65 : 0.44,
      pitchJitterDeg: habit === 'conifer' ? 22 : 34,
      scaleVariance: 0.28,
    },
    output: {
      enableNaniteFoliage: true,
      enableVoxelFallback: true,
      windSpeed: isMini ? 1.45 : isGiant ? 0.85 : 1.15,
      windStrength: habit === 'deadwood' ? 0.08 : 0.42,
      windDirectionDeg: 35,
      lodCount: isMini ? 3 : 4,
    },
  };
}

// ---------------------------------------------------------------------------
// 1) OFFICIAL QUIXEL MEGAPLANTS FAB ASSETS (ALL 44 FAB LISTINGS)
// ---------------------------------------------------------------------------
const MEGAPLANTS_BLUEPRINTS: SpeciesBlueprint[] = [
  {
    name: 'Aleppo Pine',
    scientificName: 'Pinus halepensis',
    category: 'Conifers',
    habit: 'conifer',
    heightM: 14.5,
    bark: 'pine',
    leaf: 'pine',
    barkColors: ['#7d6250', '#45352b'],
    leafColors: ['#365e33', '#59874c', '#7a7d39'],
    isMegaplantsOfficial: true,
    fabUrl: 'https://www.fab.com/listings/a441387b-c3e0-4982-82c4-5f661ccca6dd',
    spread: 1.18,
  },
  {
    name: 'Baltic Pine',
    scientificName: 'Pinus sylvestris var. baltica',
    category: 'Conifers',
    habit: 'conifer',
    heightM: 22.0,
    bark: 'pine',
    leaf: 'pine',
    barkColors: ['#8c563a', '#3d2f28'],
    leafColors: ['#295233', '#457848', '#6a6e38'],
    isMegaplantsOfficial: true,
    fabUrl: 'https://www.fab.com/listings/a2b04e81-5075-479f-a9d2-4940022f330a',
  },
  {
    name: 'Baltic Pine Saplings',
    scientificName: 'Pinus sylvestris (Juvenile)',
    category: 'Saplings',
    habit: 'sapling',
    heightM: 1.75,
    bark: 'pine',
    leaf: 'pine',
    barkColors: ['#75533e', '#4d3629'],
    leafColors: ['#356b3d', '#5aa154', '#7e8f3c'],
    isMegaplantsOfficial: true,
    fabUrl: 'https://www.fab.com/listings/ae732b47-14db-422e-b11d-c93537cb5165',
  },
  {
    name: 'Beach Rose',
    scientificName: 'Rosa rugosa',
    category: 'Shrubs & Bushes',
    habit: 'shrub',
    heightM: 1.45,
    bark: 'hazel',
    leaf: 'flower',
    barkColors: ['#695a46', '#453a2d'],
    leafColors: ['#3e7535', '#d95b8c', '#c76e34'],
    stemCount: 6,
    isMegaplantsOfficial: true,
    fabUrl: 'https://www.fab.com/listings/d70e1181-f58e-4e8d-b22a-e6c1864770e8',
  },
  {
    name: 'Bilberry',
    scientificName: 'Vaccinium myrtillus',
    category: 'Ferns, Herbs & Flowers',
    habit: 'herb',
    heightM: 0.34,
    bark: 'herb',
    leaf: 'heather',
    barkColors: ['#4a6b35', '#344726'],
    leafColors: ['#497d34', '#7ab048', '#b83c28'],
    stemCount: 5,
    isMegaplantsOfficial: true,
    fabUrl: 'https://www.fab.com/listings/5ed2fbb3-9da1-4718-847e-5b02dd2beedc',
  },
  {
    name: 'Black Alder',
    scientificName: 'Alnus glutinosa',
    category: 'Canopy Trees',
    habit: 'tree',
    heightM: 16.5,
    bark: 'alder',
    leaf: 'alder',
    barkColors: ['#574e45', '#342e28'],
    leafColors: ['#34692f', '#579647', '#8f7d32'],
    isMegaplantsOfficial: true,
    fabUrl: 'https://www.fab.com/listings/9257b627-e37a-4112-82c7-4a99c1a8aec6',
  },
  {
    name: 'Black Poplar',
    scientificName: 'Populus nigra',
    category: 'Canopy Trees',
    habit: 'tree',
    heightM: 25.0,
    bark: 'maple',
    leaf: 'aspen',
    barkColors: ['#57524b', '#33302b'],
    leafColors: ['#488233', '#71b346', '#e0b12b'],
    isMegaplantsOfficial: true,
    fabUrl: 'https://www.fab.com/listings/6b22075c-53b6-4973-a6a5-9f4ccd6a72a8',
  },
  {
    name: 'Bracken Fern',
    scientificName: 'Pteridium aquilinum',
    category: 'Ferns, Herbs & Flowers',
    habit: 'fern',
    heightM: 1.15,
    bark: 'herb',
    leaf: 'fern',
    barkColors: ['#566e33', '#3d4d24'],
    leafColors: ['#3c752b', '#69a644', '#b8852b'],
    stemCount: 9,
    isMegaplantsOfficial: true,
    fabUrl: 'https://www.fab.com/listings/4d60e635-7a49-4f19-818c-d018046be39f',
  },
  {
    name: 'Common Bulrush',
    scientificName: 'Typha latifolia',
    category: 'Bamboo & Reeds',
    habit: 'reed',
    heightM: 1.95,
    bark: 'herb',
    leaf: 'reed',
    barkColors: ['#697843', '#49522e'],
    leafColors: ['#557a37', '#614228', '#a68d46'],
    stemCount: 11,
    isMegaplantsOfficial: true,
    fabUrl: 'https://www.fab.com/listings/764be2a2-72e0-4fb8-8108-532a4a3dc046',
  },
  {
    name: 'Common Dandelion',
    scientificName: 'Taraxacum officinale',
    category: 'Ferns, Herbs & Flowers',
    habit: 'herb',
    heightM: 0.24,
    bark: 'herb',
    leaf: 'flower',
    barkColors: ['#587a38', '#3c5426'],
    leafColors: ['#478030', '#f5cb24', '#ebe5d1'],
    stemCount: 4,
    isMegaplantsOfficial: true,
    fabUrl: 'https://www.fab.com/listings/720ef8df-a878-4675-a4ab-abc63dcdd5b2',
  },
  {
    name: 'Common Hazel',
    scientificName: 'Corylus avellana',
    category: 'Shrubs & Bushes',
    habit: 'shrub',
    heightM: 4.5,
    bark: 'hazel',
    leaf: 'hazel',
    barkColors: ['#70604e', '#473c30'],
    leafColors: ['#41752e', '#69a642', '#cfa628'],
    stemCount: 4,
    isMegaplantsOfficial: true,
    fabUrl: 'https://www.fab.com/listings/27ded0d2-8bb2-4e44-a795-3a35725af218',
  },
  {
    name: 'Common Heather',
    scientificName: 'Calluna vulgaris',
    category: 'Ferns, Herbs & Flowers',
    habit: 'herb',
    heightM: 0.44,
    bark: 'hazel',
    leaf: 'heather',
    barkColors: ['#5e4a3d', '#3b2e26'],
    leafColors: ['#4b693b', '#9e5ea8', '#7d4d66'],
    stemCount: 7,
    isMegaplantsOfficial: true,
    fabUrl: 'https://www.fab.com/listings/5d88b60a-524c-4774-a9d7-7e1cd4510be6',
  },
  {
    name: 'Dead Pine',
    scientificName: 'Pinus sylvestris (Snag)',
    category: 'Deadwood',
    habit: 'deadwood',
    heightM: 11.5,
    bark: 'deadwood',
    leaf: 'deadwood',
    barkColors: ['#827c75', '#4f4a45'],
    leafColors: ['#706a63', '#8c857d', '#5e5953'],
    leafless: true,
    isMegaplantsOfficial: true,
    fabUrl: 'https://www.fab.com/listings/bc9e4e89-fcf4-4be6-b0f0-8b37395a72de',
  },
  {
    name: 'Dry Common Reed',
    scientificName: 'Phragmites australis',
    category: 'Bamboo & Reeds',
    habit: 'reed',
    heightM: 2.35,
    bark: 'bamboo',
    leaf: 'reed',
    barkColors: ['#b59c6b', '#87724a'],
    leafColors: ['#bfa773', '#dbc89c', '#9e8859'],
    stemCount: 14,
    seasonality: 0.75,
    isMegaplantsOfficial: true,
    fabUrl: 'https://www.fab.com/listings/00299cb6-8602-4736-8565-4b19b41f5686',
  },
  {
    name: 'Elder',
    scientificName: 'Sambucus nigra',
    category: 'Shrubs & Bushes',
    habit: 'shrub',
    heightM: 5.4,
    bark: 'alder',
    leaf: 'hazel',
    barkColors: ['#706659', '#4a433a'],
    leafColors: ['#417331', '#e8e6c8', '#a89438'],
    stemCount: 4,
    isMegaplantsOfficial: true,
    fabUrl: 'https://www.fab.com/listings/fe7a58b3-19fe-4249-b496-2214b32650b3',
  },
  {
    name: 'English Oak',
    scientificName: 'Quercus robur',
    category: 'Canopy Trees',
    habit: 'tree',
    heightM: 22.5,
    bark: 'maple',
    leaf: 'oak',
    barkColors: ['#5c5147', '#38302a'],
    leafColors: ['#36692b', '#5d9941', '#bd6d26'],
    spread: 1.32,
    isMegaplantsOfficial: true,
    fabUrl: 'https://www.fab.com/listings/83642c38-7661-4df1-8629-0422e1898d26',
  },
  {
    name: 'European Aspen',
    scientificName: 'Populus tremula',
    category: 'Canopy Trees',
    habit: 'tree',
    heightM: 21.5,
    bark: 'aspen',
    leaf: 'aspen',
    barkColors: ['#aba898', '#525046'],
    leafColors: ['#4d8c33', '#7ec449', '#ebba2f'],
    isMegaplantsOfficial: true,
    fabUrl: 'https://www.fab.com/listings/ffa90e1a-e420-43d6-ade3-daa4bc189a0a',
  },
  {
    name: 'European Aspen Saplings',
    scientificName: 'Populus tremula (Juvenile)',
    category: 'Saplings',
    habit: 'sapling',
    heightM: 2.1,
    bark: 'aspen',
    leaf: 'aspen',
    barkColors: ['#b5b3a3', '#5c5b50'],
    leafColors: ['#57943b', '#8cd156', '#f0bf35'],
    isMegaplantsOfficial: true,
    fabUrl: 'https://www.fab.com/listings/ee68054a-7a06-454f-adda-ba90bbcbd333',
  },
  {
    name: 'European Beech',
    scientificName: 'Fagus sylvatica',
    category: 'Canopy Trees',
    habit: 'tree',
    heightM: 24.0,
    bark: 'beech',
    leaf: 'beech',
    barkColors: ['#7d7a72', '#524f49'],
    leafColors: ['#3b752d', '#68ab42', '#c96f24'],
    spread: 1.24,
    isMegaplantsOfficial: true,
    fabUrl: 'https://www.fab.com/listings/cefe5722-9c31-4aa2-9ee2-e5426610d5e6',
  },
  {
    name: 'European Beech Saplings',
    scientificName: 'Fagus sylvatica (Juvenile)',
    category: 'Saplings',
    habit: 'sapling',
    heightM: 1.85,
    bark: 'beech',
    leaf: 'beech',
    barkColors: ['#827e75', '#5c5851'],
    leafColors: ['#468536', '#76bf4b', '#cc7a2b'],
    isMegaplantsOfficial: true,
    fabUrl: 'https://www.fab.com/listings/6867d008-fc3a-404e-9e53-087eccdcd722',
  },
  {
    name: 'European Hornbeam',
    scientificName: 'Carpinus betulus',
    category: 'Canopy Trees',
    habit: 'tree',
    heightM: 18.5,
    bark: 'beech',
    leaf: 'beech',
    barkColors: ['#72716b', '#4d4c47'],
    leafColors: ['#3e7831', '#68ab43', '#d6a42e'],
    isMegaplantsOfficial: true,
    fabUrl: 'https://www.fab.com/listings/43679e75-6ed0-4b03-9288-9e2bc49376d2',
  },
  {
    name: 'European Spindle',
    scientificName: 'Euonymus europaeus',
    category: 'Shrubs & Bushes',
    habit: 'shrub',
    heightM: 3.1,
    bark: 'hazel',
    leaf: 'alder',
    barkColors: ['#63694f', '#424534'],
    leafColors: ['#4b7a38', '#cf4462', '#d4313e'],
    stemCount: 4,
    seasonality: 0.35,
    isMegaplantsOfficial: true,
    fabUrl: 'https://www.fab.com/listings/f32d5cdc-de95-4ec1-a0b1-fc501ea5e0c5',
  },
  {
    name: 'Fragrant White Sand Verbena',
    scientificName: 'Abronia elliptica',
    category: 'Ferns, Herbs & Flowers',
    habit: 'herb',
    heightM: 0.28,
    bark: 'herb',
    leaf: 'flower',
    barkColors: ['#6c8056', '#4b593c'],
    leafColors: ['#5c8c58', '#f5f4ed', '#d9d0b8'],
    stemCount: 6,
    isMegaplantsOfficial: true,
    fabUrl: 'https://www.fab.com/listings/e1411506-3dc3-4c35-b7e1-72b5360f89eb',
  },
  {
    name: 'Giant Bamboo',
    scientificName: 'Dendrocalamus giganteus',
    category: 'Bamboo & Reeds',
    habit: 'bamboo',
    heightM: 18.0,
    bark: 'bamboo',
    leaf: 'bamboo',
    barkColors: ['#63853c', '#3c5423'],
    leafColors: ['#437d32', '#6eb046', '#b8b04b'],
    stemCount: 6,
    isMegaplantsOfficial: true,
    fabUrl: 'https://www.fab.com/listings/73f94dc9-9642-4c44-9f8e-c37eebe3205c',
  },
  {
    name: 'Ginkgo',
    scientificName: 'Ginkgo biloba',
    category: 'Canopy Trees',
    habit: 'tree',
    heightM: 21.0,
    bark: 'maple',
    leaf: 'ginkgo',
    barkColors: ['#70665c', '#453e37'],
    leafColors: ['#5f9938', '#f2cf29', '#f7be1e'],
    seasonality: 0.45,
    isMegaplantsOfficial: true,
    fabUrl: 'https://www.fab.com/listings/53f033c3-00ec-425b-b44e-65c04fdbd2b0',
  },
  {
    name: 'Goat Willow',
    scientificName: 'Salix caprea',
    category: 'Canopy Trees',
    habit: 'tree',
    heightM: 8.5,
    bark: 'willow',
    leaf: 'willow',
    barkColors: ['#6e6559', '#453f37'],
    leafColors: ['#4b7a3c', '#7aab5a', '#c9a638'],
    droop: 0.28,
    isMegaplantsOfficial: true,
    fabUrl: 'https://www.fab.com/listings/7186b73d-7bca-4095-b195-15f050262c64',
  },
  {
    name: 'Greasewood',
    scientificName: 'Sarcobatus vermiculatus',
    category: 'Shrubs & Bushes',
    habit: 'shrub',
    heightM: 1.6,
    bark: 'deadwood',
    leaf: 'heather',
    barkColors: ['#9c9487', '#635c52'],
    leafColors: ['#758a48', '#9eb362', '#ad9955'],
    stemCount: 5,
    isMegaplantsOfficial: true,
    fabUrl: 'https://www.fab.com/listings/1b8d0a76-276f-406e-9536-330243bb42cf',
  },
  {
    name: 'Himalayan Cedar',
    scientificName: 'Cedrus deodara',
    category: 'Conifers',
    habit: 'conifer',
    heightM: 28.0,
    bark: 'cedar',
    leaf: 'cedar',
    barkColors: ['#574b43', '#332b26'],
    leafColors: ['#2c5941', '#48805d', '#6e7342'],
    droop: 0.34,
    spread: 1.15,
    isMegaplantsOfficial: true,
    fabUrl: 'https://www.fab.com/listings/ed8a12ee-431d-47d6-bdfd-60756ae25753',
  },
  {
    name: 'Huckleberry Oak',
    scientificName: 'Quercus vacciniifolia',
    category: 'Shrubs & Bushes',
    habit: 'shrub',
    heightM: 1.35,
    bark: 'hazel',
    leaf: 'oak',
    barkColors: ['#786c5f', '#4f463d'],
    leafColors: ['#4a6b3d', '#6b9154', '#9e7e3c'],
    stemCount: 5,
    isMegaplantsOfficial: true,
    fabUrl: 'https://www.fab.com/listings/ccd9583a-c459-458c-af11-b48138c2bdcc',
  },
  {
    name: 'Japanese Cypress',
    scientificName: 'Chamaecyparis obtusa',
    category: 'Conifers',
    habit: 'conifer',
    heightM: 16.0,
    bark: 'cedar',
    leaf: 'cedar',
    barkColors: ['#6e4d3a', '#422d21'],
    leafColors: ['#2a5c30', '#488749', '#6e7835'],
    isMegaplantsOfficial: true,
    fabUrl: 'https://www.fab.com/listings/0843f3cf-41c1-4980-b46a-3df5742ddaef',
  },
  {
    name: 'Japanese Knotweed',
    scientificName: 'Reynoutria japonica',
    category: 'Bamboo & Reeds',
    habit: 'bamboo',
    heightM: 2.2,
    bark: 'bamboo',
    leaf: 'hazel',
    barkColors: ['#6f8042', '#733b3b'],
    leafColors: ['#4b8736', '#72b54c', '#b89435'],
    stemCount: 7,
    isMegaplantsOfficial: true,
    fabUrl: 'https://www.fab.com/listings/0e591865-17f2-419d-8cd6-589809eed5df',
  },
  {
    name: 'Japanese Medlar',
    scientificName: 'Eriobotrya japonica',
    category: 'Canopy Trees',
    habit: 'tree',
    heightM: 5.8,
    bark: 'alder',
    leaf: 'beech',
    barkColors: ['#665c52', '#423a33'],
    leafColors: ['#2a5e2d', '#498541', '#c78c28'],
    isMegaplantsOfficial: true,
    fabUrl: 'https://www.fab.com/listings/cda29265-b74d-4210-82e0-b5e9ed28809d',
  },
  {
    name: 'Lingonberry',
    scientificName: 'Vaccinium vitis-idaea',
    category: 'Ferns, Herbs & Flowers',
    habit: 'herb',
    heightM: 0.22,
    bark: 'herb',
    leaf: 'heather',
    barkColors: ['#576639', '#3b4227'],
    leafColors: ['#2d5e2e', '#cc353d', '#9e262c'],
    stemCount: 5,
    isMegaplantsOfficial: true,
    fabUrl: 'https://www.fab.com/listings/9c7557e5-2104-424e-902c-fccd9adbeb59',
  },
  {
    name: 'Norway Maple Forest',
    scientificName: 'Acer platanoides (Canopy)',
    category: 'Canopy Trees',
    habit: 'tree',
    heightM: 21.0,
    bark: 'maple',
    leaf: 'maple',
    barkColors: ['#574b40', '#332b24'],
    leafColors: ['#366927', '#5c9c38', '#db661d'],
    phyllotaxy: 'opposite',
    isMegaplantsOfficial: true,
    fabUrl: 'https://www.fab.com/listings/e789ad04-cf79-4973-adb0-85c794d77144',
  },
  {
    name: 'Norway Maple Saplings',
    scientificName: 'Acer platanoides (Juvenile)',
    category: 'Saplings',
    habit: 'sapling',
    heightM: 1.95,
    bark: 'maple',
    leaf: 'maple',
    barkColors: ['#695c4e', '#453c32'],
    leafColors: ['#447d30', '#70b844', '#e37e24'],
    phyllotaxy: 'opposite',
    isMegaplantsOfficial: true,
    fabUrl: 'https://www.fab.com/listings/e79a64ce-2291-4505-ba8e-d2fdf20791e8',
  },
  {
    name: 'Norway Spruce',
    scientificName: 'Picea abies',
    category: 'Conifers',
    habit: 'conifer',
    heightM: 27.0,
    bark: 'spruce',
    leaf: 'spruce',
    barkColors: ['#5e453b', '#362620'],
    leafColors: ['#1e4228', '#316339', '#52572e'],
    droop: 0.32,
    isMegaplantsOfficial: true,
    fabUrl: 'https://www.fab.com/listings/f87364c9-10a2-4834-8566-a0291c717758',
  },
  {
    name: 'Rowan Saplings',
    scientificName: 'Sorbus aucuparia (Juvenile)',
    category: 'Saplings',
    habit: 'sapling',
    heightM: 2.05,
    bark: 'cherry',
    leaf: 'fern',
    barkColors: ['#6e6156', '#473e36'],
    leafColors: ['#447835', '#73ad4b', '#d95326'],
    isMegaplantsOfficial: true,
    fabUrl: 'https://www.fab.com/listings/af446386-b634-4879-9323-365ea8ba7272',
  },
  {
    name: 'Rowan Tree',
    scientificName: 'Sorbus aucuparia',
    category: 'Canopy Trees',
    habit: 'tree',
    heightM: 10.5,
    bark: 'cherry',
    leaf: 'fern',
    barkColors: ['#6b6159', '#453d37'],
    leafColors: ['#3e7031', '#db3e26', '#e05a28'],
    seasonality: 0.32,
    isMegaplantsOfficial: true,
    fabUrl: 'https://www.fab.com/listings/aa1a2a69-9440-4c95-a143-706d247bc717',
  },
  {
    name: 'Silver Birch',
    scientificName: 'Betula pendula',
    category: 'Canopy Trees',
    habit: 'tree',
    heightM: 15.5,
    bark: 'birch',
    leaf: 'birch',
    barkColors: ['#e3dfd8', '#2b2927'],
    leafColors: ['#56913a', '#87c454', '#ebb92a'],
    droop: 0.38,
    isMegaplantsOfficial: true,
    fabUrl: 'https://www.fab.com/listings/94262633-61ed-4f4b-993e-dbc24af3e6ba',
  },
  {
    name: 'Small Balsam',
    scientificName: 'Impatiens parviflora',
    category: 'Ferns, Herbs & Flowers',
    habit: 'herb',
    heightM: 0.38,
    bark: 'herb',
    leaf: 'flower',
    barkColors: ['#668740', '#485e2d'],
    leafColors: ['#55943c', '#ede353', '#b8b048'],
    stemCount: 3,
    isMegaplantsOfficial: true,
    fabUrl: 'https://www.fab.com/listings/c9ceb7a5-a730-4bc8-8f36-677a47c4ba10',
  },
  {
    name: 'Stinging Nettle',
    scientificName: 'Urtica dioica',
    category: 'Ferns, Herbs & Flowers',
    habit: 'herb',
    heightM: 1.05,
    bark: 'herb',
    leaf: 'hazel',
    barkColors: ['#4d6b34', '#334722'],
    leafColors: ['#39692b', '#55913c', '#7a7532'],
    stemCount: 5,
    isMegaplantsOfficial: true,
    fabUrl: 'https://www.fab.com/listings/7b5e8db0-e9fa-499b-a16f-3bb3e130e92e',
  },
  {
    name: 'Utah Juniper',
    scientificName: 'Juniperus osteosperma',
    category: 'Conifers',
    habit: 'shrub',
    heightM: 5.5,
    bark: 'deadwood',
    leaf: 'cedar',
    barkColors: ['#8c7d70', '#544a42'],
    leafColors: ['#4c6e4b', '#6d9164', '#8a8252'],
    stemCount: 3,
    isMegaplantsOfficial: true,
    fabUrl: 'https://www.fab.com/listings/a61404da-1613-47ec-b76f-ad1a9bf0e202',
  },
  {
    name: 'Wood Anemone',
    scientificName: 'Anemone nemorosa',
    category: 'Ferns, Herbs & Flowers',
    habit: 'herb',
    heightM: 0.16,
    bark: 'herb',
    leaf: 'flower',
    barkColors: ['#5e7d3c', '#3d5426'],
    leafColors: ['#4a8238', '#f7f5eb', '#dfd8c3'],
    stemCount: 4,
    isMegaplantsOfficial: true,
    fabUrl: 'https://www.fab.com/listings/636348cc-22c5-49ea-b93c-ff60af8384c7',
  },
  {
    name: 'Yoshino Cherry',
    scientificName: 'Prunus × yedoensis',
    category: 'Canopy Trees',
    habit: 'tree',
    heightM: 11.0,
    bark: 'cherry',
    leaf: 'cherry',
    barkColors: ['#5e4542', '#382725'],
    leafColors: ['#f7cbd9', '#ffebf1', '#f2a2bc'],
    spread: 1.25,
    droop: 0.24,
    isMegaplantsOfficial: true,
    fabUrl: 'https://www.fab.com/listings/97f6cdb0-810d-470d-9e3a-3c9f059e6763',
  },
];

// ---------------------------------------------------------------------------
// 2) CURATED GLOBAL BOTANICAL FLORA (220+ SPECIES FROM 0.10m TO 30m+)
// ---------------------------------------------------------------------------
type CompactSpeciesRow = [
  name: string,
  scientificName: string,
  heightM: number,
  category: SpeciesCategory,
  habit: GrowthHabit,
  bark: BarkStyle,
  leaf: LeafShape,
  b1: string,
  b2: string,
  l1: string,
  l2: string,
  l3: string,
];

const EXTRA_SPECIES_ROWS: CompactSpeciesRow[] = [
  // === 0.10m - 0.50m MINIATURES, WILDFLOWERS, MOSSES & GROUNDCOVER ===
  ['Arctic Moss Campion', 'Silene acaulis', 0.10, 'Ferns, Herbs & Flowers', 'herb', 'herb', 'flower', '#4c6634', '#314222', '#4c7a36', '#f075ab', '#c75888'],
  ['Wild Thyme Cushion', 'Thymus polytrichus', 0.12, 'Ferns, Herbs & Flowers', 'herb', 'herb', 'heather', '#595240', '#3b3629', '#496e3b', '#c873cf', '#8c528f'],
  ['Alpine Forget-Me-Not', 'Myosotis alpestris', 0.14, 'Ferns, Herbs & Flowers', 'herb', 'herb', 'flower', '#4f6e38', '#334a24', '#427834', '#5caeff', '#4284cc'],
  ['Wood Sorrel', 'Oxalis acetosella', 0.13, 'Ferns, Herbs & Flowers', 'herb', 'herb', 'flower', '#5d7a3c', '#3c5227', '#4e8a38', '#f5f2e6', '#d9d3c3'],
  ['White Clover', 'Trifolium repens', 0.16, 'Ferns, Herbs & Flowers', 'herb', 'herb', 'flower', '#547835', '#365222', '#448231', '#f7f5ed', '#b8b09c'],
  ['Wild Strawberry', 'Fragaria vesca', 0.18, 'Ferns, Herbs & Flowers', 'herb', 'herb', 'flower', '#587539', '#3b4f26', '#457a31', '#f5f5f0', '#d63333'],
  ['Sweet Violet', 'Viola odorata', 0.15, 'Ferns, Herbs & Flowers', 'herb', 'herb', 'flower', '#4c6b34', '#324722', '#3d702d', '#7c45bf', '#5c3194'],
  ['Spring Crocus', 'Crocus vernus', 0.14, 'Ferns, Herbs & Flowers', 'herb', 'herb', 'flower', '#4f7337', '#354f24', '#4d8236', '#9b59d9', '#f2b724'],
  ['Snowdrop', 'Galanthus nivalis', 0.16, 'Ferns, Herbs & Flowers', 'herb', 'herb', 'flower', '#4f7545', '#344f2e', '#4e8050', '#f7f9f7', '#dae3da'],
  ['English Daisy', 'Bellis perennis', 0.14, 'Ferns, Herbs & Flowers', 'herb', 'herb', 'flower', '#527836', '#355223', '#498033', '#ffffff', '#edd245'],
  ['Creeping Buttercup', 'Ranunculus repens', 0.24, 'Ferns, Herbs & Flowers', 'herb', 'herb', 'flower', '#5a7d39', '#3a5425', '#477d31', '#f7cc20', '#cf9c1d'],
  ['Lily of the Valley', 'Convallaria majalis', 0.22, 'Ferns, Herbs & Flowers', 'herb', 'herb', 'flower', '#467034', '#2e4d22', '#3f7831', '#fafaf5', '#d9d4c1'],
  ['Bluebell Clump', 'Hyacinthoides non-scripta', 0.32, 'Ferns, Herbs & Flowers', 'herb', 'herb', 'flower', '#486e37', '#2f4a24', '#437336', '#5664e3', '#3f4ab8'],
  ['Wild Garlic', 'Allium ursinum', 0.28, 'Ferns, Herbs & Flowers', 'herb', 'herb', 'flower', '#4e7d37', '#335424', '#4b8a36', '#f7f7f0', '#cfd6b4'],
  ['Common Primrose', 'Primula vulgaris', 0.19, 'Ferns, Herbs & Flowers', 'herb', 'herb', 'flower', '#55783a', '#385226', '#467834', '#f7eb79', '#d9ba3b'],
  ['Arctic Bearberry', 'Arctostaphylos uva-ursi', 0.20, 'Shrubs & Bushes', 'herb', 'hazel', 'heather', '#6b5342', '#45352a', '#3d6e35', '#5d8f44', '#c93838'],
  ['Cranberry Bog Mat', 'Vaccinium oxycoccos', 0.17, 'Ferns, Herbs & Flowers', 'herb', 'herb', 'heather', '#59483b', '#382d25', '#3a6633', '#b82839', '#8c222e'],
  ['Iceland Poppy', 'Papaver nudicaule', 0.34, 'Ferns, Herbs & Flowers', 'herb', 'herb', 'flower', '#5d7a47', '#3d522f', '#527844', '#f78f28', '#e3641c'],
  ['Edelweiss Tuft', 'Leontopodium nivale', 0.18, 'Ferns, Herbs & Flowers', 'herb', 'herb', 'flower', '#78876d', '#545e4c', '#74876c', '#f2f2ea', '#d6d4c5'],
  ['German Chamomile', 'Matricaria chamomilla', 0.38, 'Ferns, Herbs & Flowers', 'herb', 'herb', 'flower', '#5c823a', '#3c5726', '#4e8238', '#fcfbf5', '#ebc22a'],
  ['Lady Fern Dwarf', 'Athyrium filix-femina', 0.48, 'Ferns, Herbs & Flowers', 'fern', 'herb', 'fern', '#4a6b31', '#314720', '#488732', '#73b349', '#b89435'],
  ['Maidenhair Fern', 'Adiantum pedatum', 0.42, 'Ferns, Herbs & Flowers', 'fern', 'herb', 'fern', '#2b2421', '#1a1513', '#468236', '#72b052', '#a88f38'],
  ['Hartstongue Fern', 'Asplenium scolopendrium', 0.45, 'Ferns, Herbs & Flowers', 'fern', 'herb', 'fern', '#465e2e', '#2d3d1d', '#3a752a', '#61a343', '#998233'],
  ['Mountain Avens', 'Dryas octopetala', 0.15, 'Ferns, Herbs & Flowers', 'herb', 'hazel', 'flower', '#635344', '#40352b', '#416e35', '#f7f6ef', '#d6c360'],
  ['Common Yarrow', 'Achillea millefolium', 0.46, 'Ferns, Herbs & Flowers', 'herb', 'herb', 'flower', '#58783e', '#3a5229', '#497337', '#f5f2ea', '#dfd2ba'],
  ['Purple Saxifrage', 'Saxifraga oppositifolia', 0.12, 'Ferns, Herbs & Flowers', 'herb', 'herb', 'flower', '#4c5c39', '#313d25', '#446936', '#c94da6', '#943579'],
  ['Sea Thrift', 'Armeria maritima', 0.25, 'Ferns, Herbs & Flowers', 'herb', 'herb', 'flower', '#55733b', '#384d27', '#427036', '#eb73aa', '#b84f7f'],
  ['Alpine Pasqueflower', 'Pulsatilla vernalis', 0.21, 'Ferns, Herbs & Flowers', 'herb', 'herb', 'flower', '#5e7348', '#3e4d2f', '#527345', '#d9ccf2', '#a68fd9'],
  ['Marsh Marigold', 'Caltha palustris', 0.35, 'Ferns, Herbs & Flowers', 'herb', 'herb', 'flower', '#4e7535', '#324f22', '#3f732c', '#fad019', '#cf9c12'],
  ['Desert Sand Verbena', 'Abronia villosa', 0.26, 'Ferns, Herbs & Flowers', 'herb', 'herb', 'flower', '#788055', '#52573a', '#648550', '#db5cb5', '#a83e87'],
  ['Miniature Bonsai Pine', 'Pinus thunbergii (Shohin)', 0.36, 'Conifers', 'conifer', 'pine', 'pine', '#70513d', '#3d2c21', '#2b5933', '#498249', '#6e733b'],

  // === 0.50m - 3.50m FERNS, REEDS, SHRUBS & SAPLINGS ===
  ['Ostrich Fern', 'Matteuccia struthiopteris', 1.35, 'Ferns, Herbs & Flowers', 'fern', 'herb', 'fern', '#4b6630', '#31421f', '#3d7a2b', '#6cb044', '#b08e35'],
  ['Royal Fern', 'Osmunda regalis', 1.55, 'Ferns, Herbs & Flowers', 'fern', 'herb', 'fern', '#566935', '#384522', '#478034', '#7ab852', '#c78a2c'],
  ['Sword Fern', 'Polystichum munitum', 1.05, 'Ferns, Herbs & Flowers', 'fern', 'herb', 'fern', '#4a5c2f', '#2f3b1e', '#2f6627', '#50913d', '#8c7a30'],
  ['Male Fern', 'Dryopteris filix-mas', 0.95, 'Ferns, Herbs & Flowers', 'fern', 'herb', 'fern', '#4c6332', '#324221', '#3b732b', '#62a142', '#9e8332'],
  ['Tree Fern Juvenile', 'Dicksonia antarctica', 2.40, 'Ferns, Herbs & Flowers', 'fern', 'palm', 'fern', '#523b2c', '#33241b', '#346e2a', '#5da145', '#917f31'],
  ['Foxglove', 'Digitalis purpurea', 1.25, 'Ferns, Herbs & Flowers', 'herb', 'herb', 'flower', '#57783c', '#394f27', '#4a7a38', '#cf4ca4', '#9e347a'],
  ['Rosebay Willowherb', 'Chamaenerion angustifolium', 1.40, 'Ferns, Herbs & Flowers', 'herb', 'herb', 'flower', '#6e5c4a', '#4a3d31', '#4b7a38', '#e34fa5', '#ad367a'],
  ['Cow Parsley', 'Anthriscus sylvestris', 1.15, 'Ferns, Herbs & Flowers', 'herb', 'herb', 'flower', '#5d803d', '#3d5428', '#4d8238', '#f5f5ed', '#cfcfbd'],
  ['Meadowsweet', 'Filipendula ulmaria', 1.10, 'Ferns, Herbs & Flowers', 'herb', 'herb', 'flower', '#637842', '#424f2c', '#497834', '#f5f0db', '#cfc49f'],
  ['Great Mullein', 'Verbascum thapsus', 1.65, 'Ferns, Herbs & Flowers', 'herb', 'herb', 'flower', '#788565', '#4f5942', '#70825b', '#f2cf33', '#c29f27'],
  ['Common Lavender', 'Lavandula angustifolia', 0.72, 'Shrubs & Bushes', 'shrub', 'hazel', 'heather', '#756e62', '#4d4840', '#637a65', '#8764d4', '#694da6'],
  ['Rosemary Bush', 'Salvia rosmarinus', 1.10, 'Shrubs & Bushes', 'shrub', 'hazel', 'spruce', '#6e6052', '#473e35', '#436942', '#648f5c', '#7a8052'],
  ['Common Sagebrush', 'Artemisia tridentata', 1.25, 'Shrubs & Bushes', 'shrub', 'deadwood', 'heather', '#877f73', '#575149', '#778f79', '#9ab098', '#8f896b'],
  ['Creosote Bush', 'Larrea tridentata', 1.75, 'Shrubs & Bushes', 'shrub', 'hazel', 'heather', '#695b49', '#42392d', '#587035', '#829c46', '#ad8f39'],
  ['Blackthorn', 'Prunus spinosa', 2.85, 'Shrubs & Bushes', 'shrub', 'cherry', 'cherry', '#4d413b', '#2e2623', '#3f6e33', '#f5f3ed', '#d48d3b'],
  ['Hawthorn Shrub', 'Crataegus monogyna', 3.40, 'Shrubs & Bushes', 'shrub', 'alder', 'oak', '#5e5347', '#3d352d', '#3e732f', '#f7f4eb', '#c7362e'],
  ['Dog Rose', 'Rosa canina', 2.40, 'Shrubs & Bushes', 'shrub', 'hazel', 'flower', '#5d6e3f', '#3d4729', '#467a35', '#f5bfd4', '#cf3832'],
  ['Common Gorse', 'Ulex europaeus', 1.90, 'Shrubs & Bushes', 'shrub', 'hazel', 'spruce', '#615e43', '#3f3d2b', '#385e2a', '#f7ca1e', '#cc9c18'],
  ['Scotch Broom', 'Cytisus scoparius', 2.10, 'Shrubs & Bushes', 'shrub', 'herb', 'heather', '#4f6e34', '#334722', '#477030', '#fad21e', '#c99b18'],
  ['European Holly Bush', 'Ilex aquifolium', 3.20, 'Shrubs & Bushes', 'shrub', 'beech', 'oak', '#6e6c63', '#474540', '#214d24', '#386e38', '#cc2b2b'],
  ['Common Juniper', 'Juniperus communis', 2.60, 'Conifers', 'shrub', 'cedar', 'spruce', '#6b5748', '#45382e', '#2f593c', '#4d8258', '#686e44'],
  ['Dwarf Mountain Pine', 'Pinus mugo', 1.85, 'Conifers', 'shrub', 'pine', 'pine', '#6e5240', '#453328', '#2a5730', '#488248', '#666b3a'],
  ['Arctic Dwarf Birch', 'Betula nana', 0.85, 'Shrubs & Bushes', 'shrub', 'birch', 'birch', '#85776b', '#4d433b', '#477832', '#c94c26', '#d48e24'],
  ['Boxwood Shrub', 'Buxus sempervirens', 2.10, 'Shrubs & Bushes', 'shrub', 'hazel', 'beech', '#756c5e', '#4d473d', '#34692c', '#589444', '#7a7538'],
  ['Wild Privet', 'Ligustrum vulgare', 2.75, 'Shrubs & Bushes', 'shrub', 'hazel', 'willow', '#6e685c', '#47433b', '#3d7033', '#5c9649', '#8a7a36'],
  ['Wayfaring Tree', 'Viburnum lantana', 3.30, 'Shrubs & Bushes', 'shrub', 'alder', 'hazel', '#706558', '#474038', '#4c753a', '#7aa356', '#b83c32'],
  ['Guelder Rose', 'Viburnum opulus', 3.10, 'Shrubs & Bushes', 'shrub', 'hazel', 'maple', '#6b6052', '#453d34', '#467a34', '#f7f5ed', '#cc3138'],
  ['Sea Buckthorn', 'Hippophae rhamnoides', 2.90, 'Shrubs & Bushes', 'shrub', 'willow', 'willow', '#75685a', '#4d433a', '#698561', '#eb7a20', '#c75f18'],
  ['Hydrangea Macrophylla', 'Hydrangea macrophylla', 1.50, 'Shrubs & Bushes', 'shrub', 'hazel', 'flower', '#786c5c', '#4d453b', '#3f7831', '#698ef5', '#b868cf'],
  ['Rhododendron Ponticum', 'Rhododendron ponticum', 3.20, 'Shrubs & Bushes', 'shrub', 'alder', 'beech', '#635548', '#3f352d', '#285729', '#b556bd', '#8f3f96'],
  ['Alpine Rose', 'Rhododendron ferrugineum', 0.95, 'Shrubs & Bushes', 'shrub', 'hazel', 'heather', '#665445', '#42362c', '#356130', '#de4980', '#b03462'],
  ['Bog Myrtle', 'Myrica gale', 1.15, 'Shrubs & Bushes', 'shrub', 'hazel', 'alder', '#5c453a', '#3b2c25', '#4f733f', '#739958', '#b58732'],
  ['Pampas Grass', 'Cortaderia selloana', 2.60, 'Bamboo & Reeds', 'reed', 'bamboo', 'reed', '#a89668', '#786b4a', '#597d3b', '#f2ebdc', '#c7b897'],
  ['Giant Reed', 'Arundo donax', 3.45, 'Bamboo & Reeds', 'reed', 'bamboo', 'bamboo', '#8fa35a', '#5e6b3b', '#52873d', '#82b55c', '#c9b265'],
  ['Soft Rush', 'Juncus effusus', 0.95, 'Bamboo & Reeds', 'reed', 'herb', 'reed', '#4d7334', '#314a21', '#487533', '#759c4d', '#b39546'],
  ['Papyrus Sedge', 'Cyperus papyrus', 2.85, 'Bamboo & Reeds', 'reed', 'bamboo', 'fern', '#5e853c', '#3d5727', '#4f8a36', '#82bd54', '#b8a54f'],
  ['Golden Bamboo Hedge', 'Phyllostachys aurea', 3.40, 'Bamboo & Reeds', 'bamboo', 'bamboo', 'bamboo', '#b8ab4d', '#7d7334', '#4e8536', '#7ec252', '#c7b552'],
  ['Dwarf Green Bamboo', 'Pleioblastus pygmaeus', 0.65, 'Bamboo & Reeds', 'bamboo', 'bamboo', 'bamboo', '#5d823b', '#3b5425', '#458034', '#74b54d', '#9ea649'],
  ['English Oak Sapling', 'Quercus robur (Juvenile)', 1.80, 'Saplings', 'sapling', 'maple', 'oak', '#695b4c', '#453b31', '#427a34', '#6eb04d', '#c77a2b'],
  ['Silver Birch Sapling', 'Betula pendula (Juvenile)', 2.15, 'Saplings', 'sapling', 'birch', 'birch', '#c9c2b8', '#4a433d', '#5aa13e', '#8cd45b', '#e8ba2e'],
  ['Norway Spruce Sapling', 'Picea abies (Juvenile)', 1.65, 'Saplings', 'sapling', 'spruce', 'spruce', '#6b4d3e', '#453127', '#295732', '#468247', '#666b38'],
  ['Black Alder Sapling', 'Alnus glutinosa (Juvenile)', 1.90, 'Saplings', 'sapling', 'alder', 'alder', '#574e45', '#38322c', '#3a7536', '#61a64e', '#998234'],
  ['Japanese Maple Sapling', 'Acer palmatum (Juvenile)', 1.55, 'Saplings', 'sapling', 'maple', 'maple', '#6e5c52', '#473b34', '#b83228', '#e64d2e', '#f27724'],
  ['Himalayan Cedar Sapling', 'Cedrus deodara (Juvenile)', 2.25, 'Saplings', 'sapling', 'cedar', 'cedar', '#66574c', '#423831', '#35694b', '#56946b', '#757845'],
  ['Ginkgo Sapling', 'Ginkgo biloba (Juvenile)', 1.80, 'Saplings', 'sapling', 'maple', 'ginkgo', '#786e63', '#4d463e', '#65a13d', '#f2cf2e', '#f7bf1e'],
  ['Yoshino Cherry Sapling', 'Prunus × yedoensis (Juvenile)', 2.05, 'Saplings', 'sapling', 'cherry', 'cherry', '#694c48', '#422e2b', '#f7cbd9', '#ffebf1', '#f29bb8'],
  ['Prickly Pear Cactus', 'Opuntia ficus-indica', 2.20, 'Palms & Arid', 'shrub', 'herb', 'heather', '#4c733d', '#314a27', '#558042', '#ebad24', '#d97e24'],
  ['Barrel Cactus Cluster', 'Echinocactus grusonii', 0.65, 'Palms & Arid', 'herb', 'herb', 'spruce', '#567a42', '#384f2b', '#5a8243', '#ebd246', '#bfa534'],
  ['Agave Americana', 'Agave americana', 1.75, 'Palms & Arid', 'fern', 'herb', 'reed', '#5e7d6c', '#3d5247', '#688a76', '#8eb09b', '#a8a074'],
  ['Desert Yucca', 'Yucca schidigera', 2.45, 'Palms & Arid', 'palm', 'palm', 'reed', '#6b5a4b', '#453a30', '#587846', '#7fa364', '#b5a86b'],
  ['Sago Palm Cycad', 'Cycas revoluta', 1.85, 'Palms & Arid', 'palm', 'palm', 'palm', '#5e4838', '#3b2d23', '#2d632c', '#4d9142', '#8c8035'],
  ['Dwarf Palmetto', 'Sabal minor', 1.60, 'Palms & Arid', 'palm', 'palm', 'palm', '#635345', '#3f352c', '#386b33', '#5c994c', '#8f843a'],

  // === 4m - 14m WOODLAND, ORCHARD, ARID & MEDIUM TREES ===
  ['Japanese Maple', 'Acer palmatum', 6.5, 'Canopy Trees', 'tree', 'maple', 'maple', '#6b5f55', '#453d36', '#a82924', '#e04224', '#f0671d'],
  ['Amur Maple', 'Acer tataricum ginnala', 6.2, 'Canopy Trees', 'tree', 'maple', 'maple', '#6e6459', '#474039', '#477d34', '#d94526', '#e66320'],
  ['Crabapple Tree', 'Malus sylvestris', 7.5, 'Canopy Trees', 'tree', 'cherry', 'apple' as never, '#635449', '#3f352e', '#467a33', '#f7cad8', '#d44232'],
  ['Wild Cherry', 'Prunus avium', 14.0, 'Canopy Trees', 'tree', 'cherry', 'cherry', '#5c413c', '#382623', '#447832', '#f7eef2', '#d9582b'],
  ['Weeping Cherry', 'Prunus pendula', 7.2, 'Canopy Trees', 'tree', 'cherry', 'cherry', '#614641', '#3b2926', '#f2b8cb', '#fae1e9', '#e37e9f'],
  ['European Olive', 'Olea europaea', 8.5, 'Canopy Trees', 'tree', 'deadwood', 'willow', '#7a7368', '#4f4a42', '#5b7556', '#8aa382', '#6b785c'],
  ['Common Fig', 'Ficus carica', 6.8, 'Canopy Trees', 'tree', 'beech', 'maple', '#8c887f', '#5c5851', '#3d7330', '#63a349', '#c4962d'],
  ['Pomegranate Tree', 'Punica granatum', 4.8, 'Canopy Trees', 'shrub', 'hazel', 'alder', '#706354', '#473e35', '#467832', '#db3f27', '#ebb228'],
  ['Mediterranean Cypress', 'Cupressus sempervirens', 14.0, 'Conifers', 'conifer', 'cedar', 'cedar', '#66594f', '#423932', '#264f2a', '#3d733f', '#575e33'],
  ['Eastern Red Cedar', 'Juniperus virginiana', 13.5, 'Conifers', 'conifer', 'cedar', 'cedar', '#755342', '#4a3429', '#315938', '#4f8252', '#7d5a3b'],
  ['Stone Pine', 'Pinus pinea', 14.5, 'Conifers', 'conifer', 'pine', 'pine', '#8c5a3f', '#473328', '#2c5933', '#4a854b', '#6e733b'],
  ['Mountain Hemlock', 'Tsuga mertensiana', 14.0, 'Conifers', 'conifer', 'spruce', 'spruce', '#614d43', '#3d302a', '#2c5941', '#48825e', '#696e43'],
  ['Bristlecone Pine', 'Pinus longaeva', 9.5, 'Conifers', 'conifer', 'deadwood', 'pine', '#8c694d', '#4f3b2b', '#2d5932', '#4c804a', '#706b39'],
  ['Joshua Tree', 'Yucca brevifolia', 9.0, 'Palms & Arid', 'palm', 'palm', 'reed', '#756454', '#4a3e34', '#567542', '#7ba159', '#b5a361'],
  ['Saguaro Cactus', 'Carnegiea gigantea', 11.5, 'Palms & Arid', 'bamboo', 'herb', 'spruce', '#4c733e', '#314a27', '#588246', '#ebe6d1', '#b5ab84'],
  ['Dragon Blood Tree', 'Dracaena cinnabari', 9.5, 'Palms & Arid', 'palm', 'beech', 'reed', '#8c7e70', '#594f46', '#3e6939', '#639453', '#8c7e42'],
  ['Desert Acacia', 'Vachellia tortilis', 7.5, 'Canopy Trees', 'tree', 'alder', 'fern', '#6e5c4e', '#453930', '#58783a', '#82a653', '#b89444'],
  ['Baobab Young', 'Adansonia digitata', 13.5, 'Canopy Trees', 'tree', 'beech', 'hazel', '#8f7d70', '#5c4f46', '#4c7d38', '#78ad4e', '#b5923c'],
  ['Quiver Tree', 'Aloidendron dichotomum', 6.5, 'Palms & Arid', 'palm', 'bamboo', 'reed', '#b89f6b', '#756342', '#5f824e', '#88ad6c', '#b8a156'],
  ['Windmill Palm', 'Trachycarpus fortunei', 8.5, 'Palms & Arid', 'palm', 'palm', 'palm', '#4a3a30', '#2b211b', '#2e632b', '#4d8f42', '#8c8035'],
  ['Canary Island Date Palm', 'Phoenix canariensis', 13.5, 'Palms & Arid', 'palm', 'palm', 'palm', '#6b5642', '#423428', '#34692e', '#569648', '#9c8c38'],
  ['Mediterranean Fan Palm', 'Chamaerops humilis', 4.2, 'Palms & Arid', 'palm', 'palm', 'palm', '#635140', '#3d3126', '#3d6e35', '#619c4e', '#94863a'],
  ['Weeping Willow', 'Salix babylonica', 13.5, 'Canopy Trees', 'tree', 'willow', 'willow', '#665a4c', '#3d352d', '#4e8538', '#80bd52', '#cfa632'],
  ['Crack Willow', 'Salix fragilis', 14.5, 'Canopy Trees', 'tree', 'willow', 'willow', '#5e5346', '#383129', '#457a36', '#72ab52', '#bfa132'],
  ['White Willow', 'Salix alba', 14.0, 'Canopy Trees', 'tree', 'willow', 'willow', '#695e52', '#423b33', '#5c8754', '#8fb87f', '#c9ae42'],
  ['Hawthorn Tree', 'Crataegus laevigata', 7.5, 'Canopy Trees', 'tree', 'alder', 'oak', '#615447', '#3d342c', '#3e732f', '#f5f2ea', '#c7362e'],
  ['Common Dogwood', 'Cornus sanguinea', 4.5, 'Shrubs & Bushes', 'shrub', 'hazel', 'beech', '#7d3832', '#4f221e', '#467a32', '#c9342e', '#9e2622'],
  ['Flowering Dogwood', 'Cornus florida', 7.2, 'Canopy Trees', 'tree', 'maple', 'flower', '#615249', '#3d332d', '#497d34', '#f7ecf0', '#c93a38'],
  ['Southern Magnolia', 'Magnolia grandiflora', 13.0, 'Canopy Trees', 'tree', 'beech', 'beech', '#6e655c', '#453f39', '#255427', '#f7f4eb', '#6e6132'],
  ['Saucer Magnolia', 'Magnolia × soulangeana', 6.8, 'Canopy Trees', 'tree', 'beech', 'flower', '#787168', '#4d4842', '#487a34', '#f2b8d4', '#d482ab'],
  ['Redbud Tree', 'Cercis canadensis', 7.8, 'Canopy Trees', 'tree', 'alder', 'flower', '#5c4e46', '#382f2a', '#4c8035', '#d957ab', '#d6b332'],
  ['Crape Myrtle', 'Lagerstroemia indica', 6.2, 'Canopy Trees', 'tree', 'beech', 'flower', '#9c8675', '#635348', '#467832', '#e85b9e', '#d9582b'],
  ['Golden Rain Tree', 'Koelreuteria paniculata', 9.5, 'Canopy Trees', 'tree', 'maple', 'fern', '#6e6256', '#453d35', '#4a7d34', '#f2c824', '#d69c24'],
  ['Mimosa Silk Tree', 'Albizia julibrissin', 8.5, 'Canopy Trees', 'tree', 'beech', 'fern', '#756e65', '#4a453f', '#4f8539', '#f588b8', '#bda642'],
  ['Jacaranda', 'Jacaranda mimosifolia', 12.5, 'Canopy Trees', 'tree', 'alder', 'fern', '#786e62', '#4d463e', '#4c823b', '#876be6', '#694fb8'],
  ['Red Frangipani', 'Plumeria rubra', 5.5, 'Canopy Trees', 'tree', 'beech', 'flower', '#8c8376', '#59534a', '#3d7332', '#f26888', '#ebb238'],
  ['Banyan Juvenile', 'Ficus benghalensis', 13.5, 'Canopy Trees', 'tree', 'beech', 'beech', '#827769', '#524a41', '#2e632c', '#529446', '#7d7a36'],
  ['Japanese Snowbell', 'Styrax japonicus', 7.5, 'Canopy Trees', 'tree', 'beech', 'beech', '#6e665c', '#454039', '#457834', '#f7f6f0', '#cfa838'],
  ['Kousa Dogwood', 'Cornus kousa', 6.8, 'Canopy Trees', 'tree', 'beech', 'flower', '#786c5e', '#4d453b', '#447832', '#f5f2e9', '#bf3737'],
  ['Paperbark Maple', 'Acer griseum', 8.5, 'Canopy Trees', 'tree', 'cherry', 'maple', '#9c4b32', '#5e2b1c', '#447832', '#d94b27', '#e66e22'],
  ['Amur Corktree', 'Phellodendron amurense', 11.5, 'Canopy Trees', 'tree', 'maple', 'fern', '#756b5d', '#4a433a', '#487a33', '#e3c32e', '#ba9b24'],
  ['Persian Ironwood', 'Parrotia persica', 9.0, 'Canopy Trees', 'tree', 'beech', 'beech', '#857768', '#544a40', '#447533', '#e04f26', '#eba824'],
  ['Sweetbay Magnolia', 'Magnolia virginiana', 10.5, 'Canopy Trees', 'tree', 'beech', 'beech', '#757068', '#4a4742', '#34692f', '#f7f5ed', '#b59a3a'],
  ['Desert Mesquite', 'Prosopis velutina', 8.2, 'Canopy Trees', 'tree', 'deadwood', 'fern', '#635344', '#3d3329', '#56783a', '#7da652', '#a89242'],
  ['Palo Verde', 'Parkinsonia florida', 7.4, 'Canopy Trees', 'tree', 'bamboo', 'fern', '#698544', '#44572c', '#5e8740', '#f7d024', '#c9a420'],
  ['Mangrove Red', 'Rhizophora mangle', 8.5, 'Canopy Trees', 'tree', 'alder', 'beech', '#69594b', '#42372e', '#2d5e2b', '#4d8a42', '#8a7a32'],
  ['Moso Bamboo', 'Phyllostachys edulis', 14.5, 'Bamboo & Reeds', 'bamboo', 'bamboo', 'bamboo', '#63823d', '#3e5425', '#447d32', '#70b349', '#b5ad4b'],
  ['Black Bamboo', 'Phyllostachys nigra', 7.5, 'Bamboo & Reeds', 'bamboo', 'bamboo', 'bamboo', '#2b2624', '#171413', '#427a32', '#6ca848', '#a89f48'],
  ['Dead Birch Snag', 'Betula pendula (Snag)', 8.0, 'Deadwood', 'deadwood', 'birch', 'deadwood', '#d1ccc4', '#3b3733', '#706a62', '#8c857b', '#5c564f'],
  ['Charred Forest Snag', 'Wildfire Snag', 12.0, 'Deadwood', 'deadwood', 'deadwood', 'deadwood', '#2e2b29', '#141312', '#2e2b29', '#3d3936', '#1f1d1b'],
  ['Fallen Swamp Stump', 'Taxodium Snag', 3.2, 'Deadwood', 'deadwood', 'deadwood', 'deadwood', '#706558', '#423a32', '#706558', '#85796b', '#544c42'],
  ['Driftwood Timber Snag', 'Coastal Snag', 4.5, 'Deadwood', 'deadwood', 'deadwood', 'deadwood', '#aba396', '#6e685f', '#aba396', '#bfbaa8', '#7d776d'],

  // === 15m - 30m+ CANOPY GIANTS, RAINFOREST & MEGA-CONIFERS ===
  ['Giant Sequoia', 'Sequoiadendron giganteum', 30.5, 'Conifers', 'conifer', 'cedar', 'cedar', '#8c492d', '#4a2516', '#254d2b', '#3d733f', '#575e33'],
  ['Coast Redwood', 'Sequoia sempervirens', 30.0, 'Conifers', 'conifer', 'cedar', 'spruce', '#7d442b', '#422215', '#224a28', '#386e3c', '#545931'],
  ['Douglas Fir', 'Pseudotsuga menziesii', 29.5, 'Conifers', 'conifer', 'pine', 'spruce', '#5e4538', '#36261e', '#244d2a', '#3c7340', '#5e6134'],
  ['Sitka Spruce', 'Picea sitchensis', 28.5, 'Conifers', 'conifer', 'spruce', 'spruce', '#635349', '#3b302a', '#265234', '#417a4e', '#616638'],
  ['Sugar Pine', 'Pinus lambertiana', 28.0, 'Conifers', 'conifer', 'pine', 'pine', '#734d39', '#422b1f', '#285230', '#457a49', '#6b6e39'],
  ['Ponderosa Pine', 'Pinus ponderosa', 26.5, 'Conifers', 'conifer', 'pine', 'pine', '#9c6238', '#4f331e', '#2d5932', '#4c8549', '#73753b'],
  ['Western Red Cedar', 'Thuja plicata', 27.5, 'Conifers', 'conifer', 'cedar', 'cedar', '#754e3c', '#452c21', '#28542d', '#457d46', '#6b6633'],
  ['Noble Fir', 'Abies procera', 26.0, 'Conifers', 'conifer', 'spruce', 'spruce', '#695b52', '#3d342e', '#2b5944', '#478263', '#666b43'],
  ['Silver Fir', 'Abies alba', 25.5, 'Conifers', 'conifer', 'beech', 'spruce', '#6e6a63', '#423f3a', '#214a29', '#38703f', '#595e34'],
  ['European Larch', 'Larix decidua', 23.0, 'Conifers', 'conifer', 'pine', 'pine', '#6e5242', '#423026', '#488538', '#e6b822', '#cc8c1d'],
  ['Western Hemlock', 'Tsuga heterophylla', 25.0, 'Conifers', 'conifer', 'spruce', 'spruce', '#634f45', '#3b2e28', '#275231', '#427a48', '#636636'],
  ['Norfolk Island Pine', 'Araucaria heterophylla', 24.0, 'Conifers', 'conifer', 'pine', 'spruce', '#69584d', '#3d332c', '#2e6331', '#4d8f4a', '#6e733b'],
  ['Kauri Tree', 'Agathis australis', 27.0, 'Conifers', 'conifer', 'beech', 'beech', '#8c8378', '#544e47', '#2c592e', '#4b8248', '#75733b'],
  ['Monkey Puzzle', 'Araucaria araucana', 21.0, 'Conifers', 'conifer', 'pine', 'spruce', '#5e564f', '#38332e', '#2b542b', '#457842', '#666939'],
  ['Bald Cypress', 'Taxodium distichum', 24.5, 'Conifers', 'conifer', 'cedar', 'spruce', '#78685a', '#4a3f36', '#468036', '#cc6b28', '#a84f1d'],
  ['Dawn Redwood', 'Metasequoia glyptostroboides', 25.0, 'Conifers', 'conifer', 'cedar', 'spruce', '#7d533d', '#4a3023', '#4a8538', '#d97a26', '#b85a1c'],
  ['Eastern White Pine', 'Pinus strobus', 26.0, 'Conifers', 'conifer', 'pine', 'pine', '#5e5249', '#38302a', '#2d5c38', '#4d8753', '#6e733f'],
  ['Lodgepole Pine', 'Pinus contorta', 19.5, 'Conifers', 'conifer', 'pine', 'pine', '#665345', '#3d3128', '#2d5730', '#4a8048', '#6e6e39'],
  ['Scots Pine Giant', 'Pinus sylvestris (Old Growth)', 24.0, 'Conifers', 'conifer', 'pine', 'pine', '#945a3c', '#3d2e26', '#285233', '#447848', '#696e38'],
  ['Maritime Pine', 'Pinus pinaster', 21.5, 'Conifers', 'conifer', 'pine', 'pine', '#7a4b38', '#472a1f', '#2b5730', '#487d48', '#6b6e39'],
  ['Chinar Oriental Plane', 'Platanus orientalis', 26.5, 'Canopy Trees', 'tree', 'beech', 'maple', '#b5aa98', '#635c51', '#3f782f', '#69ab44', '#cf892b'],
  ['London Plane', 'Platanus × acerifolia', 25.0, 'Canopy Trees', 'tree', 'beech', 'maple', '#bdb4a2', '#6e6659', '#427a31', '#6ead47', '#c78c2e'],
  ['American Sycamore', 'Platanus occidentalis', 27.0, 'Canopy Trees', 'tree', 'birch', 'maple', '#d6cfc2', '#6e6255', '#427a32', '#6bad48', '#c78f2e'],
  ['Tulip Tree', 'Liriodendron tulipifera', 28.0, 'Canopy Trees', 'tree', 'maple', 'maple', '#6b645c', '#423d38', '#4c8738', '#f0c82e', '#d69c24'],
  ['White Oak', 'Quercus alba', 24.0, 'Canopy Trees', 'tree', 'maple', 'oak', '#857d73', '#524c45', '#386b2d', '#8c352e', '#b54d2b'],
  ['Red Oak', 'Quercus rubra', 23.5, 'Canopy Trees', 'tree', 'maple', 'oak', '#5e554d', '#38322d', '#396e2c', '#c93828', '#9e2b1f'],
  ['Live Oak', 'Quercus virginiana', 18.5, 'Canopy Trees', 'tree', 'maple', 'oak', '#594e45', '#362f29', '#2b5928', '#48823e', '#757536'],
  ['Bur Oak', 'Quercus macrocarpa', 22.0, 'Canopy Trees', 'tree', 'maple', 'oak', '#63564b', '#3d342d', '#386b2c', '#5c9642', '#bfa132'],
  ['Holm Oak', 'Quercus ilex', 17.5, 'Canopy Trees', 'tree', 'alder', 'oak', '#544d46', '#332e29', '#274f28', '#42733c', '#6b6935'],
  ['Cork Oak', 'Quercus suber', 16.0, 'Canopy Trees', 'tree', 'deadwood', 'oak', '#826a55', '#4f3e30', '#315e2d', '#508744', '#7d7a39'],
  ['Sugar Maple', 'Acer saccharum', 24.5, 'Canopy Trees', 'tree', 'maple', 'maple', '#63594e', '#3d362f', '#3d732c', '#f05a24', '#d92e24'],
  ['Red Maple', 'Acer rubrum', 21.0, 'Canopy Trees', 'tree', 'beech', 'maple', '#6e685f', '#45413b', '#447a32', '#e02d26', '#b8221d'],
  ['Bigleaf Maple', 'Acer macrophyllum', 25.0, 'Canopy Trees', 'tree', 'maple', 'maple', '#5c5548', '#38332b', '#3d752e', '#e3b829', '#ba8524'],
  ['European Ash', 'Fraxinus excelsior', 24.0, 'Canopy Trees', 'tree', 'alder', 'fern', '#6e6a61', '#45423c', '#457a34', '#6ead47', '#b8ab35'],
  ['Small-Leaved Lime', 'Tilia cordata', 22.0, 'Canopy Trees', 'tree', 'alder', 'hazel', '#665d54', '#403a34', '#427a32', '#ebd02e', '#c9a324'],
  ['Large-Leaved Lime', 'Tilia platyphyllos', 24.0, 'Canopy Trees', 'tree', 'beech', 'hazel', '#6b635a', '#423d37', '#457d34', '#e8ca2e', '#c49d24'],
  ['Horse Chestnut', 'Aesculus hippocastanum', 22.5, 'Canopy Trees', 'tree', 'maple', 'maple', '#615449', '#3b332c', '#3b6e2c', '#e68c28', '#b85c1f'],
  ['Sweet Chestnut', 'Castanea sativa', 24.0, 'Canopy Trees', 'tree', 'maple', 'beech', '#635344', '#3d3329', '#3d702e', '#d69b24', '#ad6c1d'],
  ['Black Walnut', 'Juglans nigra', 23.0, 'Canopy Trees', 'tree', 'maple', 'fern', '#4f463e', '#2e2924', '#457831', '#e0bd2b', '#b89422'],
  ['Shagbark Hickory', 'Carya ovata', 22.0, 'Canopy Trees', 'tree', 'deadwood', 'fern', '#786e63', '#4a433c', '#467a33', '#ebbf28', '#bf8c20'],
  ['American Elm', 'Ulmus americana', 23.5, 'Canopy Trees', 'tree', 'maple', 'beech', '#6b6157', '#423b34', '#427831', '#e6c229', '#bd9522'],
  ['Wych Elm', 'Ulmus glabra', 22.0, 'Canopy Trees', 'tree', 'alder', 'hazel', '#63594f', '#3d3630', '#3f7330', '#dec02b', '#b59222'],
  ['White Poplar', 'Populus alba', 21.0, 'Canopy Trees', 'tree', 'birch', 'maple', '#d9d5cc', '#47423c', '#498038', '#d6d4c9', '#ebc434'],
  ['Lombardy Poplar', 'Populus nigra Italica', 25.0, 'Canopy Trees', 'conifer', 'maple', 'aspen', '#5c564e', '#36322d', '#4a8534', '#edc12b', '#c79722'],
  ['Eastern Cottonwood', 'Populus deltoides', 26.5, 'Canopy Trees', 'tree', 'maple', 'aspen', '#6e655b', '#423c36', '#4c8536', '#f2cc2e', '#c99b24'],
  ['Rainbow Eucalyptus', 'Eucalyptus deglupta', 27.5, 'Canopy Trees', 'tree', 'cherry', 'willow', '#548c6b', '#b85c38', '#3c7838', '#5fa653', '#8a823c'],
  ['Mountain Ash Eucalyptus', 'Eucalyptus regnans', 30.0, 'Canopy Trees', 'tree', 'beech', 'willow', '#a89f91', '#544e46', '#3d7042', '#5ea15f', '#827e42'],
  ['Kapok Canopy Giant', 'Ceiba pentandra', 29.5, 'Canopy Trees', 'tree', 'beech', 'maple', '#8c8376', '#544e46', '#356e2d', '#589948', '#8c7e35'],
  ['Brazil Nut Tree', 'Bertholletia excelsa', 29.0, 'Canopy Trees', 'tree', 'maple', 'beech', '#6e5c4e', '#42372e', '#2d5e29', '#4f8f44', '#7a7533'],
  ['Royal Palm', 'Roystonea regia', 22.0, 'Palms & Arid', 'palm', 'beech', 'palm', '#b8b3a7', '#757168', '#326e2d', '#549c46', '#8a8238'],
  ['Coconut Palm', 'Cocos nucifera', 19.5, 'Palms & Arid', 'palm', 'palm', 'palm', '#7a6c5d', '#4d4339', '#387530', '#5ca64c', '#a3913b'],
  ['California Fan Palm', 'Washingtonia filifera', 18.0, 'Palms & Arid', 'palm', 'palm', 'palm', '#756657', '#4a3f36', '#3f6e36', '#639c52', '#9e8d42'],
  ['African Mahogany', 'Khaya senegalensis', 24.0, 'Canopy Trees', 'tree', 'alder', 'fern', '#6e594a', '#42352c', '#2d5e2b', '#4c8c42', '#7a7335'],
  ['Indian Rosewood', 'Dalbergia sissoo', 20.0, 'Canopy Trees', 'tree', 'maple', 'aspen', '#66584b', '#3d342c', '#457a34', '#6ead4e', '#b59c38'],
  ['Banyan Ancient Giant', 'Ficus benghalensis (Old)', 24.0, 'Canopy Trees', 'tree', 'beech', 'beech', '#827769', '#4f4840', '#2b5e29', '#4c8c42', '#757333'],
  ['Sacred Bodhi Fig', 'Ficus religiosa', 21.0, 'Canopy Trees', 'tree', 'beech', 'aspen', '#9c9284', '#5c564d', '#427d32', '#73b54c', '#c9a638'],
  ['Neem Tree', 'Azadirachta indica', 17.5, 'Canopy Trees', 'tree', 'maple', 'fern', '#63564b', '#3d342d', '#3a702f', '#5ea148', '#968736'],
  ['Mango Canopy', 'Mangifera indica', 18.5, 'Canopy Trees', 'tree', 'alder', 'willow', '#5e5248', '#38302a', '#295729', '#488240', '#8f5228'],
  ['Tamarind Tree', 'Tamarindus indica', 19.0, 'Canopy Trees', 'tree', 'maple', 'fern', '#615449', '#3b332c', '#3d7031', '#63a14c', '#998736'],
  ['Rain Tree Samanea', 'Samanea saman', 22.0, 'Canopy Trees', 'tree', 'alder', 'fern', '#665b50', '#3d362f', '#386e2e', '#5ca148', '#8f8238'],
  ['Teak Tree', 'Tectona grandis', 25.5, 'Canopy Trees', 'tree', 'maple', 'hazel', '#786c5c', '#4a4238', '#3d702c', '#639e46', '#ad8532'],
  ['Sal Tree', 'Shorea robusta', 24.0, 'Canopy Trees', 'tree', 'maple', 'beech', '#5c4e43', '#382f28', '#33632a', '#569142', '#947e32'],
  ['Katsura Tree', 'Cercidiphyllum japonicum', 18.0, 'Canopy Trees', 'tree', 'maple', 'hazel', '#6e6459', '#453e37', '#457a34', '#f2a238', '#e36434'],
  ['Japanese Zelkova', 'Zelkova serrata', 20.5, 'Canopy Trees', 'tree', 'beech', 'beech', '#756b61', '#4a433c', '#3f732e', '#cc5624', '#d98a26'],
  ['Kentucky Coffeetree', 'Gymnocladus dioicus', 19.5, 'Canopy Trees', 'tree', 'maple', 'fern', '#695f55', '#403a34', '#467a32', '#e8c229', '#b89422'],
  ['Honey Locust', 'Gleditsia triacanthos', 18.5, 'Canopy Trees', 'tree', 'alder', 'fern', '#5e544b', '#38322c', '#4f8538', '#f2cf2e', '#c79f24'],
  ['Black Locust', 'Robinia pseudoacacia', 20.0, 'Canopy Trees', 'tree', 'maple', 'fern', '#61564b', '#3b342d', '#467a34', '#e3c32e', '#b59422'],
  ['European Hackberry', 'Celtis australis', 17.0, 'Canopy Trees', 'tree', 'beech', 'beech', '#757168', '#4a4741', '#3b6b2e', '#619946', '#c9a632'],
  ['Dead Giant Oak Snag', 'Quercus robur (Snag)', 18.0, 'Deadwood', 'deadwood', 'deadwood', 'deadwood', '#6e6459', '#3d3731', '#6e6459', '#85796b', '#4d453d'],
  ['Alpine Timberline Snag', 'Larix Snag', 14.5, 'Deadwood', 'deadwood', 'deadwood', 'deadwood', '#8f8478', '#524b43', '#8f8478', '#a69a8d', '#696057'],
  ['Giant Redwood Snag', 'Sequoia Snag', 24.0, 'Deadwood', 'deadwood', 'cedar', 'deadwood', '#6e4e3d', '#3b291f', '#6e4e3d', '#85604c', '#4a3428'],

  // === ADDITIONAL WORLD FLORA TO EXCEED 260+ SPECIES ===
  ['Hornbeam Sapling', 'Carpinus betulus (Juvenile)', 1.75, 'Saplings', 'sapling', 'beech', 'beech', '#75736c', '#4d4c47', '#447d34', '#70b048', '#d6a42e'],
  ['English Oak Ancient', 'Quercus robur (Veteran)', 19.5, 'Canopy Trees', 'tree', 'maple', 'oak', '#544a40', '#2e2822', '#326128', '#568f3d', '#b86824'],
  ['Paper Birch', 'Betula papyrifera', 17.5, 'Canopy Trees', 'tree', 'birch', 'birch', '#edeae4', '#2b2826', '#4d8735', '#7ebf4b', '#edb928'],
  ['River Birch', 'Betula nigra', 16.5, 'Canopy Trees', 'tree', 'cherry', 'birch', '#b87e5c', '#5e3c28', '#447a32', '#6ead47', '#d9a428'],
  ['Yellow Birch', 'Betula alleghaniensis', 19.0, 'Canopy Trees', 'tree', 'cherry', 'birch', '#bfa262', '#6e5a31', '#427831', '#6ea846', '#e6b828'],
  ['Quaking Aspen Grove', 'Populus tremuloides', 16.0, 'Canopy Trees', 'tree', 'aspen', 'aspen', '#cfccc0', '#4f4d45', '#528f38', '#85c750', '#f0bf28'],
  ['Trembling Aspen Sapling', 'Populus tremuloides (Juvenile)', 2.10, 'Saplings', 'sapling', 'aspen', 'aspen', '#d1cec2', '#525048', '#57963c', '#8cd156', '#f2c735'],
  ['Austrian Black Pine', 'Pinus nigra', 20.5, 'Conifers', 'conifer', 'pine', 'pine', '#5c4d45', '#332924', '#224a28', '#3c733f', '#5e6333'],
  ['Swiss Stone Pine', 'Pinus cembra', 17.5, 'Conifers', 'conifer', 'pine', 'pine', '#6e5749', '#3d2e26', '#285432', '#447d4a', '#666b38'],
  ['Japanese Black Pine', 'Pinus thunbergii', 13.5, 'Conifers', 'conifer', 'pine', 'pine', '#54463e', '#2e2621', '#244d2a', '#3d733f', '#5c6133'],
  ['Japanese Red Pine', 'Pinus densiflora', 16.5, 'Conifers', 'conifer', 'pine', 'pine', '#965438', '#4f2c1c', '#2d5932', '#4c8549', '#6e7039'],
  ['Korean Fir', 'Abies koreana', 9.5, 'Conifers', 'conifer', 'spruce', 'spruce', '#6e655e', '#423c37', '#265436', '#447d54', '#666b43'],
  ['Colorado Blue Spruce', 'Picea pungens', 18.0, 'Conifers', 'conifer', 'spruce', 'spruce', '#695c54', '#3d342f', '#3d696e', '#5e969e', '#637568'],
  ['Serbian Spruce', 'Picea omorika', 21.0, 'Conifers', 'conifer', 'spruce', 'spruce', '#634d42', '#3b2d26', '#224a2c', '#3d7046', '#5c6138'],
  ['White Spruce', 'Picea glauca', 20.0, 'Conifers', 'conifer', 'spruce', 'spruce', '#6e6258', '#423933', '#2d5c42', '#4c8563', '#666e46'],
  ['Black Spruce', 'Picea mariana', 15.5, 'Conifers', 'conifer', 'spruce', 'spruce', '#574d45', '#332c27', '#21452b', '#366642', '#525936'],
  ['Hinoki Cypress Dwarf', 'Chamaecyparis obtusa Nana', 1.25, 'Conifers', 'shrub', 'cedar', 'cedar', '#755340', '#473125', '#2e6333', '#4e914f', '#737a3b'],
  ['Sawara Cypress', 'Chamaecyparis pisifera', 17.0, 'Conifers', 'conifer', 'cedar', 'cedar', '#705242', '#422f25', '#2f6138', '#528f56', '#757842'],
  ['Atlas Cedar', 'Cedrus atlantica', 24.0, 'Conifers', 'conifer', 'cedar', 'cedar', '#665c54', '#3d3631', '#386357', '#588f7e', '#6e734e'],
  ['Cedar of Lebanon', 'Cedrus libani', 25.0, 'Conifers', 'conifer', 'cedar', 'cedar', '#5e534a', '#38302b', '#285432', '#447d4a', '#696b3d'],
  ['Incense Cedar', 'Calocedrus decurrens', 24.5, 'Conifers', 'conifer', 'cedar', 'cedar', '#854e34', '#4d2b1c', '#2a592d', '#498245', '#6e6b36'],
  ['Lawson Cypress', 'Chamaecyparis lawsoniana', 23.0, 'Conifers', 'conifer', 'cedar', 'cedar', '#73513e', '#452f23', '#285936', '#468254', '#696e43'],
  ['English Yew', 'Taxus baccata', 12.5, 'Conifers', 'conifer', 'cherry', 'spruce', '#6e493b', '#3d271f', '#1d4021', '#315e32', '#9e2b2b'],
  ['Common Hazel Coppice', 'Corylus avellana (Tall)', 5.2, 'Shrubs & Bushes', 'shrub', 'hazel', 'hazel', '#786653', '#4d4134', '#467a32', '#6ead47', '#cfa828'],
  ['Witch Hazel', 'Hamamelis virginiana', 3.8, 'Shrubs & Bushes', 'shrub', 'hazel', 'hazel', '#706558', '#474038', '#447831', '#edd02e', '#d48224'],
  ['Red Elderberry', 'Sambucus racemosa', 3.6, 'Shrubs & Bushes', 'shrub', 'alder', 'fern', '#6b6052', '#423b32', '#467a32', '#d63329', '#b8852b'],
  ['Blackberry Bramble', 'Rubus fruticosus', 1.4, 'Shrubs & Bushes', 'shrub', 'hazel', 'hazel', '#59483b', '#382d25', '#3d7031', '#f5f2ed', '#8c3148'],
  ['Wild Raspberry', 'Rubus idaeus', 1.5, 'Shrubs & Bushes', 'shrub', 'hazel', 'hazel', '#6e5242', '#473429', '#498038', '#c9343b', '#a87d2e'],
  ['Bog Bilberry', 'Vaccinium uliginosum', 0.55, 'Shrubs & Bushes', 'shrub', 'hazel', 'heather', '#615244', '#3d332a', '#447041', '#c73a34', '#9e2c28'],
  ['Bell Heather', 'Erica cinerea', 0.45, 'Ferns, Herbs & Flowers', 'herb', 'hazel', 'heather', '#59483b', '#382d25', '#3d6334', '#a83cb5', '#7d2c87'],
  ['Cross-Leaved Heath', 'Erica tetralix', 0.40, 'Ferns, Herbs & Flowers', 'herb', 'herb', 'heather', '#574a3e', '#362e26', '#4a6e44', '#e882b8', '#b85c8d'],
  ['Meadow Crane\'s-bill', 'Geranium pratense', 0.65, 'Ferns, Herbs & Flowers', 'herb', 'herb', 'flower', '#557539', '#384d25', '#447531', '#6b72eb', '#4d52b8'],
  ['Oxeye Daisy', 'Leucanthemum vulgare', 0.58, 'Ferns, Herbs & Flowers', 'herb', 'herb', 'flower', '#527836', '#354f23', '#457a33', '#ffffff', '#edd028'],
  ['Red Clover', 'Trifolium pratense', 0.42, 'Ferns, Herbs & Flowers', 'herb', 'herb', 'flower', '#527337', '#354b24', '#447832', '#cf4488', '#9c3266'],
  ['Common Poppy', 'Papaver rhoeas', 0.52, 'Ferns, Herbs & Flowers', 'herb', 'herb', 'flower', '#56783d', '#384f28', '#497837', '#e62c25', '#ad211c'],
  ['Cornflower', 'Centaurea cyanus', 0.55, 'Ferns, Herbs & Flowers', 'herb', 'herb', 'flower', '#5e784c', '#3d4f31', '#547846', '#336ef5', '#2550b8'],
  ['Wild Lupine', 'Lupinus perennis', 0.78, 'Ferns, Herbs & Flowers', 'herb', 'herb', 'flower', '#55783a', '#384f26', '#487a35', '#7b5ce6', '#5841ad'],
  ['Common Cattail Dwarf', 'Typha angustifolia', 1.45, 'Bamboo & Reeds', 'reed', 'herb', 'reed', '#637340', '#424d2b', '#4d7334', '#593b23', '#9e8846'],
  ['Great Reedmace', 'Typha domingensis', 2.65, 'Bamboo & Reeds', 'reed', 'bamboo', 'reed', '#6b7a44', '#47522d', '#547839', '#614228', '#a88f4a'],
  ['Water Iris', 'Iris pseudacorus', 1.10, 'Bamboo & Reeds', 'reed', 'herb', 'flower', '#547839', '#364f25', '#487d36', '#f7d024', '#c9a31e'],
  ['Sweet Flag', 'Acorus calamus', 0.90, 'Bamboo & Reeds', 'reed', 'herb', 'reed', '#597d3b', '#3a5226', '#4c8536', '#77b34d', '#a69c46'],
  ['Horsetail Reed', 'Equisetum hyemale', 1.05, 'Bamboo & Reeds', 'reed', 'bamboo', 'reed', '#466e32', '#2d4720', '#426b2f', '#5d8a42', '#7d7a42'],
  ['Arctic Willow Dwarf', 'Salix arctica', 0.25, 'Shrubs & Bushes', 'herb', 'willow', 'willow', '#695c50', '#423932', '#4c7344', '#709662', '#cca82e'],
  ['Mountain Laurel', 'Kalmia latifolia', 2.40, 'Shrubs & Bushes', 'shrub', 'hazel', 'flower', '#6e5c4d', '#473b31', '#2c5e2c', '#f5c4d8', '#cf8ea8'],
  ['Azalea Wild', 'Rhododendron luteum', 1.95, 'Shrubs & Bushes', 'shrub', 'hazel', 'flower', '#6b5b4c', '#453b31', '#447832', '#f7c924', '#d94826'],
  ['Buttonbush', 'Cephalanthus occidentalis', 2.60, 'Shrubs & Bushes', 'shrub', 'alder', 'beech', '#63584b', '#3f3830', '#427832', '#f5f2e6', '#c9a438'],
  ['Ninebark Shrub', 'Physocarpus opulifolius', 2.25, 'Shrubs & Bushes', 'shrub', 'cherry', 'hazel', '#7a5c47', '#4d392c', '#4c7a36', '#f5eef0', '#c46a33'],
  ['Serviceberry', 'Amelanchier lamarckii', 6.5, 'Canopy Trees', 'tree', 'beech', 'beech', '#757068', '#4a4742', '#467a34', '#f7f5f0', '#db4628'],
  ['Alder Buckthorn', 'Frangula alnus', 4.2, 'Shrubs & Bushes', 'shrub', 'alder', 'alder', '#574e46', '#36302b', '#447832', '#6ead47', '#d9a428'],
  ['Field Maple', 'Acer campestre', 12.5, 'Canopy Trees', 'tree', 'maple', 'maple', '#6b5e50', '#453c33', '#3e732d', '#639e44', '#e0b828'],
  ['Sycamore Maple', 'Acer pseudoplatanus', 23.0, 'Canopy Trees', 'tree', 'beech', 'maple', '#7d756b', '#4d4842', '#3a6e2c', '#5ea142', '#d48f26'],
  ['Silver Lime', 'Tilia tomentosa', 21.5, 'Canopy Trees', 'tree', 'beech', 'hazel', '#7a756c', '#4d4a44', '#497d3c', '#8ab37a', '#dec22e'],
  ['Turkish Hazel', 'Corylus colurna', 17.5, 'Canopy Trees', 'tree', 'maple', 'hazel', '#786c5e', '#4a4239', '#427531', '#6ea347', '#cfb02e'],
  ['Whitebeam', 'Sorbus aria', 11.5, 'Canopy Trees', 'tree', 'beech', 'beech', '#757068', '#4a4742', '#4c7844', '#85ab78', '#d47e28'],
  ['Wild Service Tree', 'Sorbus torminalis', 16.5, 'Canopy Trees', 'tree', 'maple', 'maple', '#665b50', '#403932', '#427331', '#c74d28', '#d98c24'],
  ['Italian Alder', 'Alnus cordata', 16.0, 'Canopy Trees', 'tree', 'alder', 'alder', '#635c54', '#3d3934', '#2f6b2e', '#529944', '#948534'],
  ['Grey Alder', 'Alnus incana', 13.5, 'Canopy Trees', 'tree', 'beech', 'alder', '#7a7770', '#4f4d48', '#3e7036', '#61994e', '#9c8c38'],
  ['Aspen Hybrid', 'Populus × canescens', 22.0, 'Canopy Trees', 'tree', 'aspen', 'aspen', '#b8b5a6', '#4a4840', '#4c8536', '#7dc24e', '#ebb82a'],
  ['Sessile Oak', 'Quercus petraea', 23.0, 'Canopy Trees', 'tree', 'maple', 'oak', '#5e5347', '#38312a', '#35692a', '#599440', '#c46c24'],
  ['Turkey Oak', 'Quercus cerris', 24.5, 'Canopy Trees', 'tree', 'maple', 'oak', '#544a42', '#332c27', '#35662b', '#57913e', '#b86e24'],
  ['Downy Oak', 'Quercus pubescens', 14.0, 'Canopy Trees', 'tree', 'maple', 'oak', '#63584c', '#3d362e', '#3e6e31', '#639447', '#ba7e28'],
  ['Red Alder', 'Alnus rubra', 21.0, 'Canopy Trees', 'tree', 'beech', 'alder', '#858077', '#524f49', '#387032', '#5ca149', '#a68e32'],
  ['Pacific Madrone', 'Arbutus menziesii', 16.5, 'Canopy Trees', 'tree', 'cherry', 'beech', '#a84d32', '#632c1c', '#2e632e', '#4d8f44', '#9e622b'],
  ['California Laurel', 'Umbellularia californica', 19.0, 'Canopy Trees', 'tree', 'alder', 'willow', '#61584d', '#3b362f', '#2d5e2c', '#4c8742', '#827a34'],
  ['Oregon White Oak', 'Quercus garryana', 17.5, 'Canopy Trees', 'tree', 'maple', 'oak', '#756b5e', '#474139', '#38692c', '#5c9442', '#ba7e26'],
  ['Canyon Live Oak', 'Quercus chrysolepis', 16.0, 'Canopy Trees', 'tree', 'beech', 'oak', '#787166', '#4a463f', '#2e5c2c', '#4d8242', '#7a7335'],
  ['Tanoak', 'Notholithocarpus densiflorus', 19.5, 'Canopy Trees', 'tree', 'maple', 'beech', '#63594f', '#3d3630', '#31612e', '#528a44', '#857834'],
  ['Vine Maple', 'Acer circinatum', 5.8, 'Shrubs & Bushes', 'shrub', 'hazel', 'maple', '#667549', '#424d2f', '#427a31', '#e04224', '#f0751e'],
  ['Blue Elderberry', 'Sambucus cerulea', 5.5, 'Shrubs & Bushes', 'shrub', 'alder', 'fern', '#6e6457', '#453e36', '#497d38', '#78ad52', '#c9a432'],
  ['Snowberry', 'Symphoricarpos albus', 1.4, 'Shrubs & Bushes', 'shrub', 'hazel', 'heather', '#75685a', '#4a4138', '#4d783e', '#f7f7f2', '#d9d6cc'],
  ['Salal Shrub', 'Gaultheria shallon', 1.2, 'Shrubs & Bushes', 'shrub', 'hazel', 'beech', '#664a3e', '#402e26', '#2e632b', '#4d8a42', '#7a5233'],
  ['Oregon Grape', 'Mahonia aquifolium', 1.6, 'Shrubs & Bushes', 'shrub', 'hazel', 'oak', '#695c4d', '#423930', '#2d592a', '#f2cf24', '#9e2c38'],
  ['Red Flowering Currant', 'Ribes sanguineum', 2.1, 'Shrubs & Bushes', 'shrub', 'hazel', 'maple', '#665346', '#40332b', '#467a34', '#e84d82', '#bd3865'],
  ['Thimbleberry', 'Rubus parviflorus', 1.7, 'Shrubs & Bushes', 'shrub', 'hazel', 'maple', '#756654', '#4a4035', '#4f8538', '#f7f5ee', '#cf9c32'],
  ['Salmonberry', 'Rubus spectabilis', 2.2, 'Shrubs & Bushes', 'shrub', 'cherry', 'hazel', '#785a42', '#4a3728', '#467a32', '#db4b88', '#e37e24'],
  ['Devil\'s Club', 'Oplopanax horridus', 2.4, 'Shrubs & Bushes', 'shrub', 'alder', 'maple', '#786b54', '#4d4435', '#4c8534', '#c9382c', '#d9a428'],
  ['Western Azalea', 'Rhododendron occidentale', 2.6, 'Shrubs & Bushes', 'shrub', 'hazel', 'flower', '#6e6052', '#453c33', '#427532', '#f7ecf2', '#d96b28'],
  ['Mountain Mahogany', 'Cercocarpus ledifolius', 4.5, 'Shrubs & Bushes', 'shrub', 'deadwood', 'heather', '#75685c', '#4a4139', '#3b5e35', '#5a824e', '#827a46'],
  ['Rabbitbrush', 'Ericameria nauseosa', 1.3, 'Shrubs & Bushes', 'shrub', 'deadwood', 'heather', '#8f8778', '#59544b', '#6d8259', '#f2cf24', '#bfa120'],
  ['Bitterbrush', 'Purshia tridentata', 1.5, 'Shrubs & Bushes', 'shrub', 'deadwood', 'heather', '#756a5e', '#4a423a', '#4f6e42', '#f0cf46', '#9c8c42'],
  ['Mormon Tea', 'Ephedra viridis', 1.1, 'Shrubs & Bushes', 'reed', 'herb', 'reed', '#5e783d', '#3b4d26', '#698744', '#8ca85e', '#b59c46'],
  ['Apache Plume', 'Fallugia paradoxa', 1.5, 'Shrubs & Bushes', 'shrub', 'deadwood', 'flower', '#857b6e', '#544d45', '#597848', '#f5c2d4', '#d9b5c2'],
  ['Ocotillo', 'Fouquieria splendens', 4.8, 'Palms & Arid', 'bamboo', 'deadwood', 'flower', '#6b6359', '#423d37', '#4f7a38', '#e83c24', '#b82c1a'],
  ['Palo Brea', 'Parkinsonia praecox', 6.8, 'Canopy Trees', 'tree', 'bamboo', 'fern', '#5e803b', '#3b5225', '#56803c', '#f5ce24', '#c79e1e'],
  ['Ironwood Desert', 'Olneya tesota', 8.5, 'Canopy Trees', 'tree', 'deadwood', 'fern', '#786e63', '#4a443d', '#547348', '#d99be6', '#a875b5'],
  ['Blue Gum Eucalyptus', 'Eucalyptus globulus', 28.0, 'Canopy Trees', 'tree', 'birch', 'willow', '#b8ae9e', '#5e564d', '#447558', '#689c78', '#8c8549'],
  ['Ghost Gum', 'Corymbia aparrerinja', 16.5, 'Canopy Trees', 'tree', 'birch', 'willow', '#f0ede6', '#b8b2a6', '#4a7a42', '#6fa35e', '#948a46'],
  ['Snow Gum', 'Eucalyptus pauciflora', 11.5, 'Canopy Trees', 'tree', 'cherry', 'willow', '#d6cfc2', '#6e5c52', '#3d6e44', '#5c945c', '#857e46'],
  ['Bottlebrush Tree', 'Melaleuca citrina', 5.2, 'Shrubs & Bushes', 'shrub', 'cedar', 'flower', '#786b5c', '#4a4239', '#447536', '#e02828', '#ad1d1d'],
  ['Golden Wattle', 'Acacia pycnantha', 6.8, 'Canopy Trees', 'tree', 'alder', 'willow', '#5c5146', '#38312a', '#4a783a', '#f7cf19', '#c9a116'],
  ['Banksia Tree', 'Banksia integrifolia', 10.5, 'Canopy Trees', 'tree', 'maple', 'oak', '#6e6459', '#453e37', '#356630', '#ebd25e', '#bda140'],
  ['Southern Beech', 'Nothofagus antarctica', 14.5, 'Canopy Trees', 'tree', 'beech', 'beech', '#635c54', '#3d3833', '#3e732f', '#e06324', '#c93822'],
  ['Monkey Ladder Vine Tree', 'Bauhinia', 11.0, 'Canopy Trees', 'tree', 'alder', 'hazel', '#6b5b4d', '#42382f', '#3d7531', '#e868ab', '#b84b84'],
  ['Royal Poinciana', 'Delonix regia', 13.5, 'Canopy Trees', 'tree', 'beech', 'fern', '#786e63', '#4a443d', '#457d34', '#f24124', '#cc2e18'],
  ['African Tulip Tree', 'Spathodea campanulata', 18.0, 'Canopy Trees', 'tree', 'alder', 'fern', '#6e6357', '#453e36', '#33692c', '#f24e24', '#c73618'],
  ['Balsam Fir', 'Abies balsamea', 19.0, 'Conifers', 'conifer', 'spruce', 'spruce', '#6b6259', '#423c36', '#224a2b', '#3b7342', '#595e36'],
  ['Jack Pine', 'Pinus banksiana', 15.0, 'Conifers', 'conifer', 'pine', 'pine', '#5e4b40', '#382c25', '#2d5932', '#4c8048', '#6e6e39'],
  ['Tamarack Larch', 'Larix laricina', 17.5, 'Conifers', 'conifer', 'pine', 'pine', '#6e5445', '#423229', '#4a8538', '#f0be24', '#cc941d'],
  ['Red Pine', 'Pinus resinosa', 23.0, 'Conifers', 'conifer', 'pine', 'pine', '#964c38', '#4f271c', '#26522e', '#447a46', '#666b38'],
  ['Pitch Pine', 'Pinus rigida', 16.5, 'Conifers', 'conifer', 'pine', 'pine', '#6b4f3d', '#402e23', '#2d5930', '#4a8248', '#6b6e39'],
  ['Northern White Cedar', 'Thuja occidentalis', 14.5, 'Conifers', 'conifer', 'cedar', 'cedar', '#756455', '#473c33', '#2d5c32', '#4d874d', '#6e703d'],
  ['Eastern Hemlock', 'Tsuga canadensis', 24.0, 'Conifers', 'conifer', 'spruce', 'spruce', '#614d43', '#3b2e28', '#224d2b', '#3b7342', '#595e36'],
  ['Butternut Tree', 'Juglans cinerea', 18.0, 'Canopy Trees', 'tree', 'maple', 'fern', '#756c62', '#4a443d', '#497d34', '#deb82b', '#b59222'],
  ['Bitternut Hickory', 'Carya cordiformis', 21.0, 'Canopy Trees', 'tree', 'alder', 'fern', '#6e655b', '#453f38', '#467a33', '#ebc328', '#bf9620'],
  ['Green Ash', 'Fraxinus pennsylvanica', 19.5, 'Canopy Trees', 'tree', 'maple', 'fern', '#696056', '#423c35', '#427831', '#e8c42b', '#bd9622'],
  ['Silver Maple', 'Acer saccharinum', 23.5, 'Canopy Trees', 'tree', 'maple', 'maple', '#787168', '#4a453f', '#467d36', '#e3bf34', '#c48f26'],
  ['Boxelder Maple', 'Acer negundo', 14.5, 'Canopy Trees', 'tree', 'alder', 'maple', '#6e6556', '#453f35', '#4c8538', '#e6c22e', '#bd9624'],
  ['Slippery Elm', 'Ulmus rubra', 19.0, 'Canopy Trees', 'tree', 'maple', 'beech', '#635449', '#3d342c', '#407530', '#e3bd29', '#b89220'],
  ['Hackberry Common', 'Celtis occidentalis', 19.5, 'Canopy Trees', 'tree', 'maple', 'beech', '#757068', '#4a4641', '#427832', '#e8c732', '#bfa126'],
  ['Osage Orange', 'Maclura pomifera', 13.5, 'Canopy Trees', 'tree', 'deadwood', 'beech', '#7d5c38', '#4a3620', '#3d782e', '#63a642', '#e0ba28'],
  ['Sassafras Tree', 'Sassafras albidum', 15.0, 'Canopy Trees', 'tree', 'maple', 'oak', '#6e523e', '#423125', '#427a32', '#eb5e28', '#d93d24'],
  ['American Chestnut', 'Castanea dentata', 22.0, 'Canopy Trees', 'tree', 'maple', 'beech', '#66594c', '#3d352d', '#3e732f', '#d99e26', '#b0721e'],
  ['Pecan Tree', 'Carya illinoinensis', 26.0, 'Canopy Trees', 'tree', 'maple', 'fern', '#6b5e51', '#423a32', '#427531', '#deb82b', '#b58d20'],
  ['Persimmon Tree', 'Diospyros virginiana', 15.5, 'Canopy Trees', 'tree', 'maple', 'beech', '#4a433d', '#2b2723', '#366b2b', '#e67524', '#c44d1d'],
  ['Pawpaw Understory', 'Asimina triloba', 7.5, 'Canopy Trees', 'tree', 'beech', 'beech', '#6e655b', '#453f38', '#427a31', '#ebd02e', '#bfa122'],
  ['Sourwood Tree', 'Oxydendrum arboreum', 12.0, 'Canopy Trees', 'tree', 'maple', 'beech', '#665b50', '#403932', '#3d7330', '#d92828', '#a81e1e'],
  ['Tupelo Black Gum', 'Nyssa sylvatica', 20.5, 'Canopy Trees', 'tree', 'maple', 'beech', '#5e564e', '#38332e', '#386e2c', '#e03626', '#ad211c'],
  ['Sweetgum Tree', 'Liquidambar styraciflua', 24.0, 'Canopy Trees', 'tree', 'maple', 'maple', '#6b6156', '#423b34', '#427831', '#d9382c', '#a3285e'],
  ['Chinkapin Oak', 'Quercus muehlenbergii', 21.0, 'Canopy Trees', 'tree', 'beech', 'oak', '#857d73', '#524d47', '#3a6e2e', '#c78826', '#9e5c1f'],
  ['Pin Oak', 'Quercus palustris', 21.5, 'Canopy Trees', 'tree', 'alder', 'oak', '#5e554d', '#38322d', '#386b2b', '#c94326', '#9e2e1d'],
  ['Chestnut Oak', 'Quercus montana', 22.0, 'Canopy Trees', 'tree', 'maple', 'oak', '#544a42', '#332c27', '#38692c', '#c78c28', '#9c631e'],
  ['Swamp White Oak', 'Quercus bicolor', 21.0, 'Canopy Trees', 'tree', 'maple', 'oak', '#756b5e', '#474139', '#386b2d', '#b8852b', '#965d1f'],
  ['Willow Oak', 'Quercus phellos', 22.5, 'Canopy Trees', 'tree', 'alder', 'willow', '#5e564e', '#38332e', '#3d7330', '#d9a428', '#b07820'],
  ['Scarlet Oak', 'Quercus coccinea', 22.0, 'Canopy Trees', 'tree', 'maple', 'oak', '#5c544b', '#36312c', '#386b2b', '#d92e24', '#a32018'],
  ['Overcup Oak', 'Quercus lyrata', 20.0, 'Canopy Trees', 'tree', 'maple', 'oak', '#756b5e', '#474139', '#38692c', '#b5842a', '#8c5c1e'],
  ['Ponderosa Snag', 'Pinus ponderosa (Snag)', 19.0, 'Deadwood', 'deadwood', 'pine', 'deadwood', '#856046', '#453124', '#856046', '#9c7356', '#5e4432'],
  ['Silver Birch Clump', 'Betula pendula (Multi-Stem)', 11.5, 'Canopy Trees', 'tree', 'birch', 'birch', '#e6e2db', '#292725', '#528f38', '#82c250', '#ebb82a'],
  ['Alpine Alder', 'Alnus alnobetula', 3.4, 'Shrubs & Bushes', 'shrub', 'alder', 'alder', '#635a52', '#3d3732', '#3d7033', '#5ea14a', '#9c8a36'],
  ['Mountain Ash Rowan Dwarf', 'Sorbus chamaemespilus', 1.8, 'Shrubs & Bushes', 'shrub', 'cherry', 'beech', '#6e6156', '#453d36', '#427532', '#d94832', '#b03224'],
  ['Dwarf Willow', 'Salix herbacea', 0.11, 'Ferns, Herbs & Flowers', 'herb', 'willow', 'willow', '#63564b', '#3d352e', '#497538', '#6ea352', '#d6b02e'],
  ['Cloudberry', 'Rubus chamaemorus', 0.22, 'Ferns, Herbs & Flowers', 'herb', 'herb', 'flower', '#5a733b', '#384a25', '#467a32', '#f7f4eb', '#eb9c24'],
  ['Bog Asphodel', 'Narthecium ossifragum', 0.26, 'Ferns, Herbs & Flowers', 'herb', 'herb', 'flower', '#597a3b', '#384f25', '#4b8238', '#f5b81d', '#d97a1c'],
  ['Cotton Grass', 'Eriophorum angustifolium', 0.45, 'Bamboo & Reeds', 'reed', 'herb', 'flower', '#56753b', '#364a25', '#4d7a36', '#faf9f5', '#e3dfd3'],
  ['Marsh Violet', 'Viola palustris', 0.15, 'Ferns, Herbs & Flowers', 'herb', 'herb', 'flower', '#4f7337', '#324a22', '#447832', '#b394eb', '#886bc2'],
  ['Woodland Sage', 'Salvia nemorosa', 0.55, 'Ferns, Herbs & Flowers', 'herb', 'herb', 'flower', '#58753e', '#384d27', '#467536', '#6944bf', '#4b2f8f'],
  ['Foxtail Barley', 'Hordeum jubatum', 0.62, 'Bamboo & Reeds', 'reed', 'herb', 'reed', '#6c8248', '#45542e', '#5d8744', '#d9cfba', '#b3a388'],
  ['Blue Fescue Grass', 'Festuca glauca', 0.32, 'Bamboo & Reeds', 'reed', 'herb', 'reed', '#54736c', '#364a45', '#58827a', '#7aa89f', '#9ca89e'],
  ['Tufted Hairgrass', 'Deschampsia cespitosa', 0.88, 'Bamboo & Reeds', 'reed', 'herb', 'reed', '#5e783d', '#3b4d26', '#4c7a36', '#c9b87a', '#a3915a'],
  ['Purple Moor Grass', 'Molinia caerulea', 1.15, 'Bamboo & Reeds', 'reed', 'herb', 'reed', '#63783d', '#3f4d26', '#4f7a38', '#856b8c', '#b89b52'],
  ['Sawgrass', 'Cladium mariscus', 1.75, 'Bamboo & Reeds', 'reed', 'bamboo', 'reed', '#56753d', '#364a26', '#467834', '#8ca658', '#b8a156'],
  ['Cinnamon Fern', 'Osmundastrum cinnamomeum', 1.25, 'Ferns, Herbs & Flowers', 'fern', 'herb', 'fern', '#5e5638', '#3d3724', '#427a30', '#6cb044', '#b86e28'],
  ['Sensitive Fern', 'Onoclea sensibilis', 0.68, 'Ferns, Herbs & Flowers', 'fern', 'herb', 'fern', '#56783a', '#364d24', '#52913a', '#7fc452', '#b89435'],
  ['Polypody Rock Fern', 'Polypodium vulgare', 0.34, 'Ferns, Herbs & Flowers', 'fern', 'herb', 'fern', '#4a6332', '#2f4020', '#386e2c', '#5ca144', '#8f7d32'],
  ['Hart\'s-Tongue Miniature', 'Asplenium trichomanes', 0.20, 'Ferns, Herbs & Flowers', 'fern', 'herb', 'fern', '#2e2421', '#1a1412', '#34662a', '#528f40', '#7a6e2e'],
  ['Common Ivy Bush', 'Hedera helix', 1.85, 'Shrubs & Bushes', 'shrub', 'hazel', 'maple', '#5c5247', '#38322b', '#265226', '#3d7838', '#5e5c2e'],
  ['Spindle Sapling', 'Euonymus europaeus (Juvenile)', 0.95, 'Saplings', 'sapling', 'hazel', 'alder', '#63694f', '#424534', '#4b7a38', '#d44462', '#cf3438'],
  ['Goat Willow Sapling', 'Salix caprea (Juvenile)', 1.65, 'Saplings', 'sapling', 'willow', 'willow', '#6e6559', '#453f37', '#4b7a3c', '#7aab5a', '#c9a638'],
  ['English Holly Sapling', 'Ilex aquifolium (Juvenile)', 0.90, 'Saplings', 'sapling', 'beech', 'oak', '#6e6c63', '#474540', '#245227', '#3c753c', '#cc2b2b'],
  ['Douglas Fir Sapling', 'Pseudotsuga menziesii (Juvenile)', 1.85, 'Saplings', 'sapling', 'pine', 'spruce', '#634b3d', '#3d2d25', '#295732', '#44804a', '#636b38'],
  ['Redwood Sapling', 'Sequoia sempervirens (Juvenile)', 2.20, 'Saplings', 'sapling', 'cedar', 'spruce', '#7d442b', '#422215', '#26522c', '#3f7a44', '#596134'],
  ['Dawn Redwood Sapling', 'Metasequoia (Juvenile)', 1.90, 'Saplings', 'sapling', 'cedar', 'spruce', '#7d533d', '#4a3023', '#4e8a3b', '#d97a26', '#b85a1c'],
  ['Japanese Cypress Sapling', 'Chamaecyparis obtusa (Juvenile)', 1.45, 'Saplings', 'sapling', 'cedar', 'cedar', '#704f3c', '#452f23', '#2e6334', '#4d8f4e', '#707838'],
  ['Aleppo Pine Sapling', 'Pinus halepensis (Juvenile)', 1.50, 'Saplings', 'sapling', 'pine', 'pine', '#7d6250', '#45352b', '#3a6637', '#5c8f50', '#7a7d3b'],
  ['Black Poplar Sapling', 'Populus nigra (Juvenile)', 2.15, 'Saplings', 'sapling', 'maple', 'aspen', '#5c564f', '#36332e', '#4c8736', '#75b84a', '#e0b12b'],
  ['European Hornbeam Sapling', 'Carpinus betulus (Juvenile)', 1.70, 'Saplings', 'sapling', 'beech', 'beech', '#75746e', '#4d4c47', '#427d34', '#6ead47', '#d6a42e'],
  ['Elder Sapling', 'Sambucus nigra (Juvenile)', 1.35, 'Saplings', 'sapling', 'alder', 'hazel', '#706659', '#4a433a', '#447834', '#70ab49', '#a89438'],
  ['Medlar Sapling', 'Eriobotrya japonica (Juvenile)', 1.25, 'Saplings', 'sapling', 'alder', 'beech', '#695f55', '#423a33', '#2e6631', '#4d8a46', '#c78c28'],
  ['Huckleberry Oak Sapling', 'Quercus vacciniifolia (Juvenile)', 0.55, 'Saplings', 'sapling', 'hazel', 'oak', '#786c5f', '#4f463d', '#4a6b3d', '#6b9154', '#9e7e3c'],
  ['Utah Juniper Sapling', 'Juniperus osteosperma (Juvenile)', 0.85, 'Saplings', 'sapling', 'deadwood', 'cedar', '#8c7d70', '#544a42', '#4c6e4b', '#6d9164', '#8a8252'],
  ['Giant Sequoia Sapling', 'Sequoiadendron (Juvenile)', 2.30, 'Saplings', 'sapling', 'cedar', 'cedar', '#8c492d', '#4a2516', '#2a5731', '#448046', '#5e6336'],
  ['Sitka Spruce Sapling', 'Picea sitchensis (Juvenile)', 1.75, 'Saplings', 'sapling', 'spruce', 'spruce', '#66554b', '#3d322c', '#295736', '#468252', '#666b3a'],
  ['Sweet Chestnut Sapling', 'Castanea sativa (Juvenile)', 1.65, 'Saplings', 'sapling', 'maple', 'beech', '#665647', '#3f352b', '#407531', '#69a646', '#d69b24'],
  ['Whitebeam Sapling', 'Sorbus aria (Juvenile)', 1.55, 'Saplings', 'sapling', 'beech', 'beech', '#78736b', '#4d4a44', '#4e7d46', '#85ab78', '#d47e28'],
  ['Mediterranean Pine', 'Pinus brutia', 16.5, 'Conifers', 'conifer', 'pine', 'pine', '#82563d', '#472f21', '#2e5c31', '#4c8549', '#6e7039'],
  ['Deodar Cedar Old Growth', 'Cedrus deodara (Veteran)', 30.0, 'Conifers', 'conifer', 'cedar', 'cedar', '#544840', '#312924', '#28523c', '#437856', '#686e40'],
  ['Kauri Sapling', 'Agathis australis (Juvenile)', 2.40, 'Saplings', 'sapling', 'beech', 'beech', '#8c8378', '#544e47', '#326334', '#528c4e', '#75733b'],
  ['Olive Bush Dwarf', 'Olea europaea Nana', 1.65, 'Shrubs & Bushes', 'shrub', 'deadwood', 'willow', '#7d766b', '#4f4a42', '#5b7556', '#8aa382', '#6b785c'],
  ['Oleander Shrub', 'Nerium oleander', 3.20, 'Shrubs & Bushes', 'shrub', 'alder', 'willow', '#756e64', '#4a453e', '#356632', '#f05e94', '#c94072'],
  ['Hibiscus Bush', 'Hibiscus rosa-sinensis', 2.45, 'Shrubs & Bushes', 'shrub', 'hazel', 'flower', '#70685c', '#47423a', '#386e2e', '#f23548', '#bf2434'],
  ['Bougainvillea Mound', 'Bougainvillea spectabilis', 2.80, 'Shrubs & Bushes', 'shrub', 'hazel', 'flower', '#6e5c4e', '#453930', '#3d7033', '#d9288f', '#a61c6c'],
  ['Camellia Bush', 'Camellia japonica', 3.10, 'Shrubs & Bushes', 'shrub', 'beech', 'flower', '#6e685f', '#45413b', '#265428', '#e84366', '#ba2f4d'],
  ['Forsythia Bush', 'Forsythia × intermedia', 2.50, 'Shrubs & Bushes', 'shrub', 'hazel', 'flower', '#7d6e56', '#4f4536', '#467832', '#fae01e', '#d6b318'],
  ['Lilac Shrub', 'Syringa vulgaris', 3.60, 'Shrubs & Bushes', 'shrub', 'alder', 'hazel', '#6e655c', '#453f39', '#3d7031', '#a67de8', '#7e59ba'],
  ['Butterfly Bush', 'Buddleja davidii', 2.75, 'Shrubs & Bushes', 'shrub', 'alder', 'flower', '#6e655b', '#453f39', '#497542', '#8f59d9', '#6b3fa8'],
  ['Pampas Dwarf Reed', 'Cortaderia Pumila', 1.35, 'Bamboo & Reeds', 'reed', 'bamboo', 'reed', '#a89668', '#786b4a', '#597d3b', '#f2ebdc', '#c7b897'],
  ['Sugarcane Clump', 'Saccharum officinarum', 3.50, 'Bamboo & Reeds', 'bamboo', 'bamboo', 'reed', '#7a8a48', '#4d572d', '#4c8536', '#78b54f', '#bfb056'],
  ['Corn Stalk Patch', 'Zea mays', 2.40, 'Bamboo & Reeds', 'bamboo', 'herb', 'reed', '#698542', '#425429', '#4e8736', '#d9c252', '#b39a3b'],
  ['Sorghum Tall Grass', 'Sorghum bicolor', 2.15, 'Bamboo & Reeds', 'reed', 'herb', 'reed', '#738544', '#49542b', '#528038', '#a65c2e', '#854621'],
  ['Saw Palmetto', 'Serenoa repens', 1.95, 'Palms & Arid', 'palm', 'palm', 'palm', '#665342', '#403429', '#3b6b33', '#5c964c', '#8f843a'],
  ['Pygmy Date Palm', 'Phoenix roebelenii', 2.80, 'Palms & Arid', 'palm', 'palm', 'palm', '#695340', '#423428', '#336b2c', '#549646', '#8c8035'],
  ['Areca Palm Cluster', 'Dypsis lutescens', 6.50, 'Palms & Arid', 'palm', 'bamboo', 'palm', '#7d9452', '#4f5e34', '#428236', '#69b052', '#a89c42'],
  ['Bismarck Palm', 'Bismarckia nobilis', 14.5, 'Palms & Arid', 'palm', 'palm', 'palm', '#857c73', '#544e48', '#5c7873', '#7ea39c', '#9ca89c'],
  ['Foxtail Palm', 'Wodyetia bifurcata', 10.5, 'Palms & Arid', 'palm', 'beech', 'palm', '#a8a296', '#69655d', '#3b7a32', '#61ab4e', '#998e3a'],
  ['Needle Palm', 'Rhapidophyllum hystrix', 1.55, 'Palms & Arid', 'palm', 'palm', 'palm', '#4a3a30', '#2b211b', '#2b5928', '#46823f', '#757033'],
  ['Pinyon Pine', 'Pinus edulis', 8.5, 'Conifers', 'conifer', 'pine', 'pine', '#6e5645', '#423329', '#315936', '#4f804e', '#75733e'],
  ['Monterey Cypress', 'Hesperocyparis macrocarpa', 17.5, 'Conifers', 'conifer', 'deadwood', 'cedar', '#82776b', '#4d463e', '#26542b', '#427d43', '#696b38'],
  ['Monterey Pine', 'Pinus radiata', 24.0, 'Conifers', 'conifer', 'pine', 'pine', '#5c4b41', '#362c26', '#28572e', '#448046', '#666b38'],
  ['Corkscrew Willow', 'Salix matsudana Tortuosa', 9.5, 'Canopy Trees', 'tree', 'willow', 'willow', '#756856', '#473f34', '#4c8236', '#7bb84e', '#d6b02e'],
  ['Pussy Willow', 'Salix discolor', 4.5, 'Shrubs & Bushes', 'shrub', 'willow', 'willow', '#6e5c4e', '#453930', '#487a36', '#e8e5dc', '#c9a638'],
  ['Crabapple Malus Dwarf', 'Malus Sargentii', 2.4, 'Shrubs & Bushes', 'shrub', 'cherry', 'flower', '#635449', '#3f352e', '#467a33', '#ffffff', '#d44232'],
  ['Winterberry Holly', 'Ilex verticillata', 2.8, 'Shrubs & Bushes', 'shrub', 'alder', 'beech', '#635c54', '#3d3934', '#3d7031', '#db2a2a', '#ab1d1d'],
  ['Arctic Meadowsweet', 'Spiraea betulifolia', 0.85, 'Shrubs & Bushes', 'shrub', 'hazel', 'flower', '#6e5a49', '#45382e', '#457534', '#f7f5f0', '#cf5c32'],
  ['Bearberry Cotoneaster', 'Cotoneaster dammeri', 0.30, 'Shrubs & Bushes', 'herb', 'hazel', 'heather', '#695344', '#42342a', '#31612d', '#db352c', '#ab241d'],
  ['Creeping Juniper', 'Juniperus horizontalis', 0.35, 'Conifers', 'herb', 'cedar', 'spruce', '#6e5848', '#45372d', '#3b665c', '#5b8f82', '#757863'],
  ['Japanese Spurge', 'Pachysandra terminalis', 0.25, 'Ferns, Herbs & Flowers', 'herb', 'herb', 'beech', '#4f7337', '#334a23', '#2e632b', '#4d8c42', '#707536'],
  ['Sweet Woodruff', 'Galium odoratum', 0.22, 'Ferns, Herbs & Flowers', 'herb', 'herb', 'flower', '#567a3a', '#364f25', '#498236', '#ffffff', '#d9d6c5'],
  ['Foamflower', 'Tiarella cordifolia', 0.28, 'Ferns, Herbs & Flowers', 'herb', 'herb', 'flower', '#59783e', '#384d27', '#497d36', '#faf2f5', '#c96b38'],
  ['Wild Ginger', 'Asarum caudatum', 0.20, 'Ferns, Herbs & Flowers', 'herb', 'herb', 'hazel', '#4d6b34', '#314521', '#2f5e2b', '#753138', '#4f2126'],
  ['Bloodroot Wildflower', 'Sanguinaria canadensis', 0.21, 'Ferns, Herbs & Flowers', 'herb', 'herb', 'flower', '#5c7545', '#3b4d2c', '#4d7a42', '#ffffff', '#e0ddd3'],
  ['Trillium White', 'Trillium grandiflorum', 0.32, 'Ferns, Herbs & Flowers', 'herb', 'herb', 'flower', '#54733c', '#364a27', '#447533', '#ffffff', '#e6b8cc'],
  ['Hepatica Sharp-Lobed', 'Hepatica acutiloba', 0.16, 'Ferns, Herbs & Flowers', 'herb', 'herb', 'flower', '#5e4c44', '#3b302b', '#3d6336', '#b8a8eb', '#8c7ab8'],
  ['Dutchman\'s Breeches', 'Dicentra cucullaria', 0.24, 'Ferns, Herbs & Flowers', 'herb', 'herb', 'flower', '#5c7849', '#3b4d2f', '#4e7a48', '#f7f5f0', '#ebd060'],
  ['Shooting Star', 'Primula meadia', 0.34, 'Ferns, Herbs & Flowers', 'herb', 'herb', 'flower', '#52733a', '#354a26', '#467834', '#e37cc9', '#f2cf2e'],
  ['Wild Bergamot', 'Monarda fistulosa', 0.92, 'Ferns, Herbs & Flowers', 'herb', 'herb', 'flower', '#59753c', '#384a26', '#487536', '#c97de8', '#995cb3'],
  ['Purple Coneflower', 'Echinacea purpurea', 0.85, 'Ferns, Herbs & Flowers', 'herb', 'herb', 'flower', '#547338', '#364a24', '#447032', '#cf4ca4', '#9e5424'],
  ['Black-Eyed Susan', 'Rudbeckia hirta', 0.72, 'Ferns, Herbs & Flowers', 'herb', 'herb', 'flower', '#567539', '#384c25', '#467332', '#f7ba19', '#3b2416'],
  ['Goldenrod Tall', 'Solidago canadensis', 1.25, 'Ferns, Herbs & Flowers', 'herb', 'herb', 'flower', '#5d7a3c', '#3b4f26', '#497834', '#f7cf1e', '#c99e18'],
  ['Joe Pye Weed', 'Eutrochium purpureum', 1.75, 'Ferns, Herbs & Flowers', 'herb', 'herb', 'flower', '#6e4d52', '#473134', '#467532', '#d47ab5', '#a35b8a'],
  ['Cardinal Flower', 'Lobelia cardinalis', 0.95, 'Ferns, Herbs & Flowers', 'herb', 'herb', 'flower', '#56733b', '#384a26', '#427031', '#e62228', '#b0181d'],
  ['Wild Columbine', 'Aquilegia canadensis', 0.52, 'Ferns, Herbs & Flowers', 'herb', 'herb', 'flower', '#5e7844', '#3b4d2b', '#49783b', '#e6422e', '#f2ca35'],
  ['Swamp Milkweed', 'Asclepias incarnata', 1.15, 'Ferns, Herbs & Flowers', 'herb', 'herb', 'flower', '#5c783e', '#3b4d28', '#467534', '#eb7ac4', '#b85c98'],
  ['Fireweed Tall', 'Epilobium angustifolium', 1.45, 'Ferns, Herbs & Flowers', 'herb', 'herb', 'flower', '#6b5649', '#45372f', '#467534', '#de49a2', '#ab357b'],
  ['Silverweed Herb', 'Argentina anserina', 0.18, 'Ferns, Herbs & Flowers', 'herb', 'herb', 'flower', '#66754e', '#424d33', '#5c7a52', '#fae028', '#c9ae20'],
  ['Lady\'s Mantle', 'Alchemilla mollis', 0.38, 'Ferns, Herbs & Flowers', 'herb', 'herb', 'flower', '#58783e', '#384d27', '#568c44', '#cfe048', '#a6b339'],
  ['Comfrey Wild', 'Symphytum officinale', 0.85, 'Ferns, Herbs & Flowers', 'herb', 'herb', 'flower', '#59783c', '#384d26', '#3f702e', '#b587de', '#8762ab'],
  ['Borage Herb', 'Borago officinalis', 0.58, 'Ferns, Herbs & Flowers', 'herb', 'herb', 'flower', '#5e7d42', '#3d522b', '#487836', '#4a85f5', '#3463bd'],
  ['Yew Dwarf Bush', 'Taxus cuspidata Nana', 1.15, 'Conifers', 'shrub', 'cherry', 'spruce', '#6e493b', '#3d271f', '#214525', '#386b3a', '#cc2e2e'],
  ['Mugo Dwarf Compact', 'Pinus mugo Pumilio', 0.85, 'Conifers', 'shrub', 'pine', 'pine', '#6e5240', '#453328', '#2a5730', '#488248', '#666b3a'],
  ['Japanese Cedar', 'Cryptomeria japonica', 28.0, 'Conifers', 'conifer', 'cedar', 'spruce', '#784e3b', '#452c21', '#26522d', '#427a44', '#6b5c34'],
  ['Chinese Elm', 'Ulmus parvifolia', 15.5, 'Canopy Trees', 'tree', 'beech', 'beech', '#8c7d6b', '#544a3f', '#3d7330', '#619e46', '#c9a12c'],
  ['Japanese Pagoda Tree', 'Styphnolobium japonicum', 19.5, 'Canopy Trees', 'tree', 'maple', 'fern', '#6e6559', '#453f37', '#447a32', '#f2eed8', '#cfa832'],
  ['Tree of Heaven', 'Ailanthus altissima', 21.0, 'Canopy Trees', 'tree', 'beech', 'fern', '#78736a', '#4a4741', '#487a34', '#d97e28', '#c74824'],
  ['Empress Paulownia', 'Paulownia tomentosa', 18.0, 'Canopy Trees', 'tree', 'alder', 'hazel', '#756b5e', '#4a433b', '#4c8236', '#9e7ce8', '#7559b3'],
  ['Silk Floss Tree', 'Ceiba speciosa', 17.5, 'Canopy Trees', 'tree', 'beech', 'maple', '#737d5c', '#474f39', '#447a32', '#f272a8', '#c75284'],
  ['Flame Tree Brachychiton', 'Brachychiton acerifolius', 20.0, 'Canopy Trees', 'tree', 'beech', 'maple', '#787166', '#4a463f', '#3d7330', '#f02b24', '#bd1d18'],
  ['Moreton Bay Fig', 'Ficus macrophylla', 25.5, 'Canopy Trees', 'tree', 'beech', 'beech', '#7d756b', '#4f4942', '#265428', '#448240', '#706e33'],
  ['Monkey Pod Tree', 'Albizia saman', 23.0, 'Canopy Trees', 'tree', 'alder', 'fern', '#695d51', '#403831', '#386e2e', '#f282b8', '#8f8238'],
  ['Balsa Rainforest', 'Ochroma pyramidale', 22.0, 'Canopy Trees', 'tree', 'beech', 'hazel', '#948e82', '#59554e', '#498234', '#f5eed8', '#b89f42'],
  ['Dead Mangrove Snag', 'Rhizophora (Snag)', 5.5, 'Deadwood', 'deadwood', 'deadwood', 'deadwood', '#82786c', '#4d463e', '#82786c', '#998e80', '#5e564d'],
  ['Lightning-Struck Pine', 'Pinus (Shattered Snag)', 16.0, 'Deadwood', 'deadwood', 'pine', 'deadwood', '#75533e', '#261e1a', '#75533e', '#8c6952', '#4a3528'],
  // === SOUTH ASIAN, HIMALAYAN, MEDITERRANEAN & BOREAL ADDITIONS ===
  ['Chir Pine', 'Pinus roxburghii', 24.5, 'Conifers', 'conifer', 'pine', 'pine', '#8c5339', '#4a291a', '#2e6132', '#4c8c48', '#75753b'],
  ['Himalayan Blue Pine (Kail)', 'Pinus wallichiana', 27.5, 'Conifers', 'conifer', 'pine', 'pine', '#5e5752', '#36322f', '#356654', '#56947a', '#6e7552'],
  ['Chilgoza Pine', 'Pinus gerardiana', 18.0, 'Conifers', 'conifer', 'birch', 'pine', '#b89f8c', '#5e4b3d', '#316138', '#4f8a52', '#707342'],
  ['West Himalayan Fir', 'Abies pindrow', 29.0, 'Conifers', 'conifer', 'spruce', 'spruce', '#635952', '#38322e', '#1f4726', '#366e3c', '#545932'],
  ['Morinda Himalayan Spruce', 'Picea smithiana', 28.0, 'Conifers', 'conifer', 'spruce', 'spruce', '#6b5e54', '#3d352f', '#244f2c', '#3d7846', '#5e6338'],
  ['Himalayan Pencil Juniper', 'Juniperus polycarpos', 11.5, 'Conifers', 'conifer', 'deadwood', 'cedar', '#786657', '#473c33', '#355e3b', '#528556', '#757345'],
  ['Phulai Acacia', 'Senegalia modesta', 7.5, 'Canopy Trees', 'tree', 'deadwood', 'fern', '#6e5e4e', '#42382e', '#4c7538', '#75a152', '#ad9442'],
  ['Kikar Gum Arabic', 'Vachellia nilotica', 11.0, 'Canopy Trees', 'tree', 'maple', 'fern', '#4a423c', '#2b2622', '#447032', '#f5cb24', '#9e8536'],
  ['Kahu Wild Olive', 'Olea ferruginea', 9.0, 'Canopy Trees', 'tree', 'deadwood', 'willow', '#756e64', '#4a453e', '#506e4d', '#82a37a', '#6b7558'],
  ['Ber Jujube Tree', 'Ziziphus mauritiana', 8.5, 'Canopy Trees', 'tree', 'alder', 'beech', '#695b4e', '#40372f', '#467a32', '#70a648', '#c48f2e'],
  ['Bakain Chinaberry', 'Melia azedarach', 13.5, 'Canopy Trees', 'tree', 'maple', 'fern', '#6e6054', '#423a32', '#427831', '#c78fe8', '#d4b82e'],
  ['Mulberry White', 'Morus alba', 12.0, 'Canopy Trees', 'tree', 'maple', 'hazel', '#7d6b56', '#4a3f32', '#447d32', '#70b348', '#d9b528'],
  ['Amaltas Golden Shower', 'Cassia fistula', 11.5, 'Canopy Trees', 'tree', 'beech', 'fern', '#8c8378', '#544e47', '#467a34', '#fae019', '#c9a618'],
  ['Gulmohar Flame Canopy', 'Delonix regia (Mature)', 15.0, 'Canopy Trees', 'tree', 'beech', 'fern', '#7d7368', '#4d463f', '#457d34', '#f53b20', '#bd2613'],
  ['Kachnar Orchid Tree', 'Bauhinia variegata', 9.5, 'Canopy Trees', 'tree', 'alder', 'hazel', '#70665c', '#453e38', '#427532', '#f287c4', '#c9629b'],
  ['Siris Lebbeck Tree', 'Albizia lebbeck', 18.0, 'Canopy Trees', 'tree', 'maple', 'fern', '#786e63', '#47413a', '#487a34', '#d9f078', '#b5a846'],
  ['Jaman Java Plum', 'Syzygium cumini', 16.5, 'Canopy Trees', 'tree', 'alder', 'beech', '#756e66', '#47423d', '#2b5929', '#488240', '#5e2e54'],
  ['Indus Poplar', 'Populus euphratica', 13.0, 'Canopy Trees', 'tree', 'willow', 'aspen', '#857869', '#52493f', '#4f8538', '#f0c42e', '#c79424'],
  ['Himalayan Horse Chestnut', 'Aesculus indica', 21.0, 'Canopy Trees', 'tree', 'beech', 'maple', '#70685e', '#454039', '#3d702f', '#f5e8ee', '#d48228'],
  ['Himalayan Walnut', 'Juglans regia', 22.0, 'Canopy Trees', 'tree', 'beech', 'fern', '#857e75', '#524d47', '#427531', '#d6b22c', '#ad8522'],
  ['Wild Almond', 'Prunus dulcis (Wild)', 6.5, 'Canopy Trees', 'tree', 'cherry', 'willow', '#5e4c44', '#382d28', '#4c7a38', '#f7dce6', '#c99c38'],
  ['Apricot Mountain Tree', 'Prunus armeniaca', 8.5, 'Canopy Trees', 'tree', 'cherry', 'hazel', '#634f45', '#3b2f29', '#497d34', '#f7e6ec', '#eb8a24'],
  ['Wild Pomegranate Bush', 'Punica granatum (Feral)', 3.2, 'Shrubs & Bushes', 'shrub', 'hazel', 'alder', '#706354', '#473e35', '#467832', '#e83c24', '#ebb228'],
  ['Tamarix Salt Cedar', 'Tamarix aphylla', 9.5, 'Canopy Trees', 'tree', 'cedar', 'heather', '#75685c', '#4a4139', '#527548', '#f2b8d4', '#8c8a56'],
  ['Date Palm Oasis', 'Phoenix dactylifera', 19.0, 'Palms & Arid', 'palm', 'palm', 'palm', '#6e5842', '#423426', '#3a6e33', '#5c9c4c', '#a89642'],
  ['Mazari Dwarf Palm', 'Nannorrhops ritchieana', 2.4, 'Palms & Arid', 'palm', 'palm', 'palm', '#756652', '#4a4033', '#527858', '#759e78', '#9e9c6b'],
  ['Kans Grass Reed', 'Saccharum spontaneum', 2.8, 'Bamboo & Reeds', 'reed', 'bamboo', 'reed', '#9e9670', '#69634a', '#59823c', '#f5f5f2', '#cfc8b0'],
  ['Sarkanda Munj Reed', 'Tripidium bengalense', 3.4, 'Bamboo & Reeds', 'reed', 'bamboo', 'reed', '#a89668', '#706445', '#547a38', '#ebe3cf', '#bfae84'],
  ['Himalayan Ringal Bamboo', 'Drepanostachyum falcatum', 4.5, 'Bamboo & Reeds', 'bamboo', 'bamboo', 'bamboo', '#637d3d', '#3e4f26', '#467d34', '#70b04b', '#a89f48'],
  ['Aconite Alpine Monkshood', 'Aconitum heterophyllum', 0.65, 'Ferns, Herbs & Flowers', 'herb', 'herb', 'flower', '#527337', '#334a22', '#427331', '#4d66eb', '#374ab3'],
  ['Himalayan Blue Poppy', 'Meconopsis aculeata', 0.48, 'Ferns, Herbs & Flowers', 'herb', 'herb', 'flower', '#5a7842', '#384d28', '#4b783e', '#4da6ff', '#3678bd'],
  ['Kashmir Saffron Crocus', 'Crocus sativus', 0.16, 'Ferns, Herbs & Flowers', 'herb', 'herb', 'flower', '#4f7337', '#334a22', '#497d36', '#9e5ce6', '#d93828'],
  ['Alpine Gentian Blue', 'Gentiana verna', 0.11, 'Ferns, Herbs & Flowers', 'herb', 'herb', 'flower', '#4a6b33', '#2e451f', '#3d6e2e', '#1e6ef5', '#154eb0'],
  ['Cushion Moss Polster', 'Leucobryum glaucum', 0.10, 'Ferns, Herbs & Flowers', 'herb', 'herb', 'heather', '#4e7338', '#314a22', '#52803a', '#7eb056', '#69783b'],
  ['Wild Tulip Mountain', 'Tulipa sylvestris', 0.28, 'Ferns, Herbs & Flowers', 'herb', 'herb', 'flower', '#567a3d', '#364f26', '#4a7d3c', '#f5cf1e', '#cc9e16'],
  ['Snow Lotus Alpine', 'Saussurea obvallata', 0.36, 'Ferns, Herbs & Flowers', 'herb', 'herb', 'flower', '#5c754a', '#3b4d2f', '#527844', '#e8edd5', '#b8bfa0'],
  ['Boreal Cloud Spruce', 'Picea obovata', 24.0, 'Conifers', 'conifer', 'spruce', 'spruce', '#5c463b', '#362821', '#1e4229', '#31633b', '#525730'],
  ['Siberian Larch', 'Larix sibirica', 26.0, 'Conifers', 'conifer', 'pine', 'pine', '#6e5343', '#423127', '#488238', '#ebb922', '#c48d1d'],
  ['Siberian Pine Cedar', 'Pinus sibirica', 27.0, 'Conifers', 'conifer', 'pine', 'pine', '#665043', '#3b2e26', '#265230', '#427847', '#666b38'],
  ['Nordic Birch Forest', 'Betula pubescens', 16.5, 'Canopy Trees', 'tree', 'birch', 'birch', '#dcd8d0', '#33302d', '#4d8736', '#7cc24c', '#e6b528'],
  ['Mediterranean Holm Scrub', 'Quercus coccifera', 2.1, 'Shrubs & Bushes', 'shrub', 'alder', 'oak', '#5e564d', '#3b3630', '#2b542a', '#467a3e', '#6e6b36'],
  ['Strawberry Tree Arbutus', 'Arbutus unedo', 7.5, 'Canopy Trees', 'tree', 'cherry', 'beech', '#8c4734', '#54291d', '#2d5e2c', '#f5f2e9', '#d93828'],
  ['Atlas Pistachio', 'Pistacia atlantica', 11.5, 'Canopy Trees', 'tree', 'maple', 'fern', '#6e6459', '#453e37', '#447832', '#6ea348', '#c74d2c'],
  ['Carob Tree', 'Ceratonia siliqua', 12.0, 'Canopy Trees', 'tree', 'alder', 'beech', '#63584e', '#3d3630', '#2b5928', '#467d3d', '#6e6632'],
];

const EXTRA_BLUEPRINTS: SpeciesBlueprint[] = EXTRA_SPECIES_ROWS.map((row) => {
  const [name, scientificName, heightM, category, habit, bark, leaf, b1, b2, l1, l2, l3] = row;
  // Normalize fallback leaf shapes if needed
  const validLeaf: LeafShape =
    (leaf as string) === 'apple' ? 'cherry' : leaf;
  return {
    name,
    scientificName,
    heightM,
    category,
    habit,
    bark,
    leaf: validLeaf,
    barkColors: [b1, b2],
    leafColors: [l1, l2, l3],
    leafless: habit === 'deadwood',
  };
});

export function buildSpeciesPresetsFromCatalog(): TreePresetDefinition[] {
  const allBlueprints = [...MEGAPLANTS_BLUEPRINTS, ...EXTRA_BLUEPRINTS];
  return allBlueprints.map((bp) => {
    const cfg = buildConfigFromBlueprint(bp);
    return {
      id: cfg.id,
      name: cfg.name,
      scientificName: cfg.scientificName,
      category: bp.category,
      growthHabit: bp.habit,
      targetHeightMeters: bp.heightM,
      isMegaplantsOfficial: bp.isMegaplantsOfficial ?? false,
      fabUrl: bp.fabUrl,
      sourceLabel: cfg.sourceLabel,
      description: cfg.description,
      graph: buildStandardPVEGraph(cfg),
    };
  });
}
