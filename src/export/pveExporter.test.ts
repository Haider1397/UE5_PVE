import test from 'node:test';
import assert from 'node:assert/strict';
import { PVE_PRESETS, cloneGraph, createPVENode } from '../pve/presets';
import { evaluatePVEGraph } from '../pve/evaluator';
import {
  buildPVECustomFile,
  generatePreImportMappingReport,
  parsePVEFile,
  serializePVEFile,
  toUE5PositionCm,
} from './pveExporter';

test('toUE5PositionCm converts Three.js Y-up meters to UE5 Z-up left-handed cm', () => {
  const ue = toUE5PositionCm({ x: 1.5, y: 3.2, z: -2.0 });
  assert.deepEqual(ue, { x: 150, y: 200, z: 320 });
});

test('.pve v2.0.0 export/import round-trip preserves UE 5.9 metadata, ue59Settings, Dynamic Wind settings, and mappingReport', () => {
  const graph = cloneGraph(PVE_PRESETS[0].graph);
  const tree = evaluatePVEGraph(graph);
  const pveFile = buildPVECustomFile(tree);

  assert.equal(pveFile.magic, 'PVE_STUDIO_ASSET');
  assert.equal(pveFile.formatVersion, '2.0.0');
  assert.equal(pveFile.targetUnrealVersion, '5.9.0');
  assert.equal(pveFile.coordinateSystem, 'UE5_Z_UP_LEFT_HANDED_CM');
  assert.equal(pveFile.naniteAndWind.exportMeshType, 'SkeletalMesh');
  assert.equal(pveFile.naniteAndWind.dynamicWindEnabled, true);
  assert.equal(pveFile.mappingReport?.canImportNativeGraph, true);
  assert.equal((pveFile.mappingReport as unknown as Record<string, unknown>)?.approximatedCount, undefined);
  assert.ok(pveFile.graph.nodes.every((n) => n.unrealClass && n.ue59Settings));
  assert.equal(pveFile.skeleton.bones.length, tree.stats.totalBones);
  assert.equal(pveFile.foliage.instances.length, tree.foliageInstances.length);
  assert.equal(
    pveFile.trunkMesh.positionsCmUE5.length,
    tree.branchMesh.vertexCount * 3
  );

  const json = serializePVEFile(tree);
  const parsedGraph = parsePVEFile(json);
  assert.equal(parsedGraph.presetId, graph.presetId);
  assert.equal(parsedGraph.schemaVersion, '2.0.0');
  assert.equal(parsedGraph.nodes.length, graph.nodes.length);
  assert.equal(parsedGraph.connections.length, graph.connections.length);
});

test('parsePVEFile rejects malformed geometry, out-of-range triangles, invalid bone parentId, and negative radii', () => {
  assert.throws(() => parsePVEFile('{"magic":"WRONG"}'), /Invalid \.pve file/);

  const tree = evaluatePVEGraph(cloneGraph(PVE_PRESETS[0].graph));

  // Non-finite position
  const badPos = buildPVECustomFile(tree);
  badPos.trunkMesh.positionsCmUE5[0] = Number.NaN;
  assert.throws(() => parsePVEFile(JSON.stringify(badPos)));

  // Out-of-range triangle index
  const badTri = buildPVECustomFile(tree);
  badTri.trunkMesh.indices[0] = badTri.trunkMesh.vertexCount + 100;
  assert.throws(() => parsePVEFile(JSON.stringify(badTri)), /out of vertex bounds/);

  // Invalid parentId
  const badBoneParent = buildPVECustomFile(tree);
  badBoneParent.skeleton.bones[0].parentId = 99999;
  assert.throws(() => parsePVEFile(JSON.stringify(badBoneParent)), /parentId/);

  // Negative radius
  const badRadius = buildPVECustomFile(tree);
  badRadius.skeleton.bones[0].radiusStartCm = -5;
  assert.throws(() => parsePVEFile(JSON.stringify(badRadius)), /radius/);
});

test('generatePreImportMappingReport blocks DebugOnly nodes wired upstream and passes after disabling them', () => {
  const graph = cloneGraph(PVE_PRESETS[0].graph);
  const dbg = createPVENode('mockTreeImporter', { x: 40, y: 380 });
  graph.nodes.push(dbg);
  graph.connections = graph.connections.map((c) =>
    c.toNodeId === 'n_carve' ? { ...c, fromNodeId: dbg.id, fromPinId: 'out_skel' } : c
  );

  const blocked = generatePreImportMappingReport(graph);
  assert.equal(blocked.canImportNativeGraph, false);
  assert.equal(blocked.hasBlockers, true);
  assert.ok(blocked.items.some((i) => i.status === 'unsupported'));

  dbg.enabled = false;
  const restored = cloneGraph(PVE_PRESETS[0].graph);
  const cleared = generatePreImportMappingReport(restored);
  assert.equal(cleared.canImportNativeGraph, true);
  assert.equal(cleared.hasBlockers, false);
});
