import test from 'node:test';
import assert from 'node:assert/strict';
import { PVE_PRESETS, cloneGraph, createPVENode } from './presets';
import { evaluatePVEGraph, topologicalSortNodes } from './evaluator';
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

test('all 6 Quixel Megaplants presets evaluate deterministically with valid geometry and foliage', () => {
  assert.equal(PVE_PRESETS.length, 6);

  for (const preset of PVE_PRESETS) {
    const t1 = evaluatePVEGraph(cloneGraph(preset.graph));
    const t2 = evaluatePVEGraph(cloneGraph(preset.graph));

    assert.ok(t1.bones.length > 20, `${preset.name} should generate > 20 bones`);
    assert.ok(t1.branchMesh.vertexCount > 100, `${preset.name} should generate vertices`);
    assert.ok(t1.branchMesh.triangleCount > 100, `${preset.name} should generate triangles`);
    assert.ok(t1.foliageInstances.length > 10, `${preset.name} should scatter foliage`);
    assert.ok(t1.stats.treeHeightMeters > 1.0, `${preset.name} should have realistic height`);

    // Determinism check
    assert.equal(t1.stats.totalBones, t2.stats.totalBones);
    assert.equal(t1.stats.totalTriangles, t2.stats.totalTriangles);
    assert.equal(t1.foliageInstances.length, t2.foliageInstances.length);
  }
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

test('Grower treeHeight parameter scales output tree height proportionally', () => {
  const graph = cloneGraph(PVE_PRESETS[2].graph);
  const grower = graph.nodes.find((n) => n.id === 'n_grower')!;
  (grower.params as GrowerNodeParams).treeHeight = 2.4;
  const shortTree = evaluatePVEGraph(cloneGraph(graph));

  (grower.params as GrowerNodeParams).treeHeight = 7.2;
  const tallTree = evaluatePVEGraph(cloneGraph(graph));

  assert.ok(tallTree.stats.treeHeightMeters > shortTree.stats.treeHeightMeters * 1.8);
});

test('Connection-driven evaluation respects disconnected wires and newly added nodes', () => {
  const graph = cloneGraph(PVE_PRESETS[0].graph);
  const baseline = evaluatePVEGraph(cloneGraph(graph));
  assert.ok(baseline.foliageInstances.length > 0);

  // Disconnect foliage output wire -> zero foliage instances
  const disconnectedGraph = cloneGraph(graph);
  disconnectedGraph.connections = disconnectedGraph.connections.filter(
    (c) => !(c.toNodeId === 'n_output' && c.toPinId === 'in_foliage')
  );
  const leafless = evaluatePVEGraph(disconnectedGraph);
  assert.equal(leafless.foliageInstances.length, 0);
  assert.ok(leafless.branchMesh.triangleCount > 0);

  // Spawn and splice an extra Twist node between Carve and MeshBuilder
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
