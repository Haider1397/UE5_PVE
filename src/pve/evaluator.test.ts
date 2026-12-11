import test from 'node:test';
import assert from 'node:assert/strict';
import {
  PVE_EXAMPLE_GRAPHS,
  PVE_PRESETS,
  cloneGraph,
  createPVENode,
} from './presets';
import { evaluatePVEGraph, topologicalSortNodes } from './evaluator';
import { migrateLegacy57PresetGraph } from './migration';
import type {
  CarveNodeParams,
  FoliageDistributorNodeParams,
  GrowerNodeParams,
  TwistNodeParams,
} from '../types/pve';

test('topologicalSortNodes orders upstream nodes before Output', () => {
  const graph = cloneGraph(PVE_PRESETS[0].graph);
  const ordered = topologicalSortNodes(graph);
  const idxPreset = ordered.findIndex((n) => n.id === 'n_preset');
  const idxGrower = ordered.findIndex((n) => n.id === 'n_grower');
  const idxMesh = ordered.findIndex((n) => n.id === 'n_mesh');
  const idxDist = ordered.findIndex((n) => n.id === 'n_distributor');
  const idxOut = ordered.findIndex((n) => n.id === 'n_output');

  assert.ok(idxPreset < idxGrower);
  assert.ok(idxGrower < idxMesh);
  assert.ok(idxGrower < idxDist);
  assert.ok(idxMesh < idxOut);
  assert.ok(idxDist < idxOut);
});

test('first 8 curated species presets evaluate deterministically with valid geometry and foliage', () => {
  assert.ok(PVE_PRESETS.length >= 250);

  for (const preset of PVE_PRESETS.slice(0, 8)) {
    const t1 = evaluatePVEGraph(cloneGraph(preset.graph));
    const t2 = evaluatePVEGraph(cloneGraph(preset.graph));

    assert.ok(t1.bones.length > 10, `${preset.name} should generate bones`);
    assert.ok(t1.branchMesh.vertexCount > 60, `${preset.name} should generate vertices`);
    assert.ok(t1.branchMesh.triangleCount > 60, `${preset.name} should generate triangles`);
    assert.ok(t1.foliageInstances.length > 0, `${preset.name} should scatter foliage`);

    assert.equal(t1.stats.totalBones, t2.stats.totalBones);
    assert.equal(t1.stats.totalTriangles, t2.stats.totalTriangles);
    assert.equal(t1.foliageInstances.length, t2.foliageInstances.length);
  }
});

test('all 5 UE 5.9 Example Graphs & Migration Fixture execute with expected graph behavior', () => {
  // 1. Basic direct Grower tree (no Preset node)
  const basic = PVE_EXAMPLE_GRAPHS.find((e) => e.id === 'example_ue59_basic_tree')!;
  const basicTree = evaluatePVEGraph(cloneGraph(basic.graph));
  assert.ok(basicTree.bones.length > 15);
  assert.ok(basicTree.foliageInstances.length > 10);

  // 2. Multi-Seed Cluster
  const multi = PVE_EXAMPLE_GRAPHS.find((e) => e.id === 'example_ue59_multi_seed')!;
  const multiTree = evaluatePVEGraph(cloneGraph(multi.graph));
  const roots = multiTree.bones.filter((b) => b.parentId === -1);
  assert.equal(roots.length, 4, 'Multi-seed cluster should grow 4 distinct root stems');
  assert.equal(multiTree.nodeInspections?.ex2_scatter?.counts.pcgPoints, 4);

  // 3. Host + Donor Grafting
  const graft = PVE_EXAMPLE_GRAPHS.find((e) => e.id === 'example_ue59_host_donor_graft')!;
  const graftTree = evaluatePVEGraph(cloneGraph(graft.graph));
  assert.ok(
    graftTree.bones.some((b) => b.grafted),
    'Host + Donor grafting example must contain grafted branches'
  );

  // 4. Two-Pass Foliage (Flowers + Leaves)
  const twoPass = PVE_EXAMPLE_GRAPHS.find((e) => e.id === 'example_ue59_two_pass_foliage')!;
  const twoPassTree = evaluatePVEGraph(cloneGraph(twoPass.graph));
  assert.ok(twoPassTree.paletteParams.slots.length >= 2);
  assert.ok(
    twoPassTree.foliageInstances.some((f) => f.slotIndex === 0) &&
      twoPassTree.foliageInstances.some((f) => f.slotIndex === 1),
    'Two-pass foliage should preserve instances from both palettes'
  );

  // 5. Legacy UE 5.7 PresetLoader fixture emits 0 bones before migration and full tree after
  const legacy = PVE_EXAMPLE_GRAPHS.find((e) => e.id === 'example_ue57_legacy_migration')!;
  const unmigratedTree = evaluatePVEGraph(cloneGraph(legacy.graph));
  assert.equal(unmigratedTree.bones.length, 0);

  const migrated = migrateLegacy57PresetGraph(cloneGraph(legacy.graph));
  const migratedTree = evaluatePVEGraph(migrated.graph);
  assert.ok(migratedTree.bones.length > 15);
  assert.ok(migratedTree.branchMesh.triangleCount > 100);
});

test('Typed Settings node wired to Grower.in_settings overrides Grower target length', () => {
  const basic = cloneGraph(
    PVE_EXAMPLE_GRAPHS.find((e) => e.id === 'example_ue59_basic_tree')!.graph
  );
  const baseline = evaluatePVEGraph(cloneGraph(basic));

  const trunkSettings = createPVENode('growerTrunkGrowthSettings', { x: 80, y: 340 });
  (trunkSettings.params as Record<string, unknown>).treeHeight = 14.5;
  basic.nodes.push(trunkSettings);
  basic.connections.push({
    id: 'c_override_trunk',
    fromNodeId: trunkSettings.id,
    fromPinId: 'out_settings',
    toNodeId: 'ex1_grower',
    toPinId: 'in_settings',
    stream: 'settings',
  });

  const overridden = evaluatePVEGraph(basic);
  assert.ok(overridden.stats.treeHeightMeters > baseline.stats.treeHeightMeters * 2.0);
});

test('PVE Carve node prunes branches above clearance or outside dome', () => {
  const graph = cloneGraph(PVE_PRESETS[0].graph);
  const carveNode = graph.nodes.find((n) => n.id === 'n_carve')!;
  const carveParams = carveNode.params as CarveNodeParams;
  carveParams.mode = 'dome';
  carveParams.crownRadius = 0.7;
  carveParams.carveHardness = 1.0;

  const tightCarve = evaluatePVEGraph(cloneGraph(graph));

  carveNode.enabled = false;
  const uncarved = evaluatePVEGraph(cloneGraph(graph));

  assert.ok(
    tightCarve.stats.prunedBranches > 0,
    'tight dome carve should prune outer branches'
  );
  assert.ok(
    tightCarve.stats.totalBones < uncarved.stats.totalBones,
    'carved skeleton should have fewer active bones than uncarved'
  );
});

test('Chain masking reduces overlapping foliage when radius increases', () => {
  const graph = cloneGraph(PVE_PRESETS[1].graph);
  const distNode = graph.nodes.find((n) => n.id === 'n_distributor')!;
  const distParams = distNode.params as FoliageDistributorNodeParams;
  distParams.distributionMethod = 'botanical';
  distParams.chainMaskRadius = 0.05;
  const dense = evaluatePVEGraph(cloneGraph(graph));

  distParams.chainMaskRadius = 0.42;
  const masked = evaluatePVEGraph(cloneGraph(graph));

  assert.ok(
    masked.foliageInstances.length < dense.foliageInstances.length,
    'larger chainMaskRadius should cull nearby interior clusters'
  );
});

test('Grower treeHeight supports uncapped numeric heights (2.4m -> 42m)', () => {
  const graph = cloneGraph(PVE_PRESETS[2].graph);
  const grower = graph.nodes.find((n) => n.id === 'n_grower')!;
  (grower.params as GrowerNodeParams).treeHeight = 2.4;
  const shortTree = evaluatePVEGraph(cloneGraph(graph));

  (grower.params as GrowerNodeParams).treeHeight = 42.0;
  const megaTree = evaluatePVEGraph(cloneGraph(graph));

  assert.ok(megaTree.stats.treeHeightMeters > 30.0);
  assert.ok(megaTree.stats.treeHeightMeters > shortTree.stats.treeHeightMeters * 10);
});

test('Connection-driven evaluation respects disconnected wires and newly added nodes', () => {
  const graph = cloneGraph(PVE_PRESETS[0].graph);
  const baseline = evaluatePVEGraph(cloneGraph(graph));
  assert.ok(baseline.foliageInstances.length > 0);

  const disconnectedGraph = cloneGraph(graph);
  disconnectedGraph.connections = disconnectedGraph.connections.filter(
    (c) => !(c.toNodeId === 'n_output' && c.toPinId === 'in_foliage')
  );
  const leafless = evaluatePVEGraph(disconnectedGraph);
  assert.equal(leafless.foliageInstances.length, 0);
  assert.ok(leafless.branchMesh.triangleCount > 0);

  const extraTwist = createPVENode('twist', { x: 850, y: 260 });
  (extraTwist.params as TwistNodeParams).trunkTwistTurns = 1.25;
  (extraTwist.params as TwistNodeParams).branchCurlStrength = 0.45;

  const chainedGraph = cloneGraph(graph);
  chainedGraph.nodes.push(extraTwist);
  chainedGraph.connections = chainedGraph.connections.filter(
    (c) => !(c.fromNodeId === 'n_carve' && c.toNodeId === 'n_mesh')
  );
  chainedGraph.connections.push(
    {
      id: 'c_to_extra_twist',
      fromNodeId: 'n_carve',
      fromPinId: 'out_skel',
      toNodeId: extraTwist.id,
      toPinId: 'in_skel',
      stream: 'skeleton',
    },
    {
      id: 'c_extra_twist_mesh',
      fromNodeId: extraTwist.id,
      fromPinId: 'out_skel',
      toNodeId: 'n_mesh',
      toPinId: 'in_skel',
      stream: 'skeleton',
    }
  );
  const twisted = evaluatePVEGraph(chainedGraph);
  assert.equal(twisted.stats.nodeMetrics[extraTwist.id], '1.25 turns');
  assert.notEqual(
    twisted.bones[Math.min(5, twisted.bones.length - 1)].end.x,
    baseline.bones[Math.min(5, baseline.bones.length - 1)].end.x
  );
});
