import test from 'node:test';
import assert from 'node:assert/strict';
import { PVE_PRESETS, cloneGraph } from '../pve/presets';
import { evaluatePVEGraph } from '../pve/evaluator';
import {
  buildPVECustomFile,
  parsePVEFile,
  serializePVEFile,
  toUE5PositionCm,
} from './pveExporter';

test('toUE5PositionCm converts Three.js Y-up meters to UE5 Z-up left-handed cm', () => {
  const ue = toUE5PositionCm({ x: 1.5, y: 3.2, z: -2.0 });
  assert.deepEqual(ue, { x: 150, y: 200, z: 320 });
});

test('.pve export/import round-trip preserves magic header, UE5 coordinates, and node graph', () => {
  const graph = cloneGraph(PVE_PRESETS[0].graph);
  const tree = evaluatePVEGraph(graph);
  const pveFile = buildPVECustomFile(tree);

  assert.equal(pveFile.magic, 'PVE_STUDIO_ASSET');
  assert.equal(pveFile.coordinateSystem, 'UE5_Z_UP_LEFT_HANDED_CM');
  assert.equal(pveFile.skeleton.bones.length, tree.stats.totalBones);
  assert.equal(pveFile.foliage.instances.length, tree.foliageInstances.length);
  assert.equal(
    pveFile.trunkMesh.positionsCmUE5.length,
    tree.branchMesh.vertexCount * 3
  );

  const json = serializePVEFile(tree);
  const parsedGraph = parsePVEFile(json);
  assert.equal(parsedGraph.presetId, graph.presetId);
  assert.equal(parsedGraph.nodes.length, graph.nodes.length);
  assert.equal(parsedGraph.connections.length, graph.connections.length);
});

test('parsePVEFile rejects invalid payloads', () => {
  assert.throws(() => parsePVEFile('{"magic":"WRONG"}'), /Invalid \.pve file/);
});
