import test from 'node:test';
import assert from 'node:assert/strict';
import { cloneGraph, createPVENode, PVE_EXAMPLE_GRAPHS, PVE_PRESETS } from './presets';
import { validatePVEGraph } from './validator';
import type { OutputNodeParams } from '../types/pve';

test('validatePVEGraph accepts clean UE 5.9 preset and allows multiple Typed Settings on in_settings', () => {
  const graph = cloneGraph(PVE_PRESETS[0].graph);
  const s1 = createPVENode('growerPhototropismSettings', { x: 40, y: 360 });
  const s2 = createPVENode('growerAuxinSettings', { x: 40, y: 480 });
  graph.nodes.push(s1, s2);
  graph.connections.push(
    {
      id: 'c_set1',
      fromNodeId: s1.id,
      fromPinId: 'out_settings',
      toNodeId: 'n_grower',
      toPinId: 'in_settings',
      stream: 'settings',
    },
    {
      id: 'c_set2',
      fromNodeId: s2.id,
      fromPinId: 'out_settings',
      toNodeId: 'n_grower',
      toPinId: 'in_settings',
      stream: 'settings',
    }
  );

  const res = validatePVEGraph(graph);
  assert.equal(res.valid, true, `Expected valid graph, got errors: ${res.errors.map((e) => e.message).join('; ')}`);
});

test('validatePVEGraph flags cycles, pin mismatches, duplicate single inputs, DebugOnly warnings, and StaticMesh Dynamic Wind error', () => {
  // 1. Cycle + pin mismatch (mesh -> growthData)
  const cycGraph = cloneGraph(PVE_EXAMPLE_GRAPHS[0].graph);
  cycGraph.connections.push({
    id: 'c_cycle',
    fromNodeId: 'ex1_mesh',
    fromPinId: 'out_mesh',
    toNodeId: 'ex1_grower',
    toPinId: 'in_seed',
    stream: 'mesh',
  });
  const cycRes = validatePVEGraph(cycGraph);
  assert.equal(cycRes.valid, false);
  assert.ok(cycRes.errors.some((e) => e.code === 'CYCLE_DETECTED'));
  assert.ok(cycRes.errors.some((e) => e.code === 'PIN_TYPE_MISMATCH'));

  // 2. Duplicate single input
  const dupGraph = cloneGraph(PVE_EXAMPLE_GRAPHS[0].graph);
  const g2 = createPVENode('grower', { x: 80, y: 320 });
  dupGraph.nodes.push(g2);
  dupGraph.connections.push({
    id: 'c_dup_in',
    fromNodeId: g2.id,
    fromPinId: 'out_skel',
    toNodeId: 'ex1_mesh',
    toPinId: 'in_skel',
    stream: 'growthData',
  });
  const dupRes = validatePVEGraph(dupGraph);
  assert.equal(dupRes.valid, false);
  assert.ok(dupRes.errors.some((e) => e.code === 'DUPLICATE_SINGLE_INPUT'));

  // 3. Dynamic Wind + StaticMesh
  const windErrGraph = cloneGraph(PVE_EXAMPLE_GRAPHS[0].graph);
  const exp = windErrGraph.nodes.find((n) => n.type === 'export')!;
  (exp.params as OutputNodeParams).exportMeshType = 'StaticMesh';
  (exp.params as OutputNodeParams).dynamicWindEnabled = true;
  const windRes = validatePVEGraph(windErrGraph);
  assert.equal(windRes.valid, false);
  assert.ok(windRes.errors.some((e) => e.code === 'DYNAMIC_WIND_REQUIRES_SKELETAL'));

  // 4. DebugOnly warning
  const dbgGraph = cloneGraph(PVE_EXAMPLE_GRAPHS[0].graph);
  dbgGraph.nodes.push(createPVENode('mockTreeImporter', { x: 40, y: 420 }));
  const dbgRes = validatePVEGraph(dbgGraph);
  assert.ok(dbgRes.warnings.some((w) => w.code === 'DEBUG_ONLY_NODE'));
});
