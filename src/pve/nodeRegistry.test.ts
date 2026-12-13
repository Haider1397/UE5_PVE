import test from 'node:test';
import assert from 'node:assert/strict';
import {
  getConcrete51ClassCount,
  getNodeDefinition,
  getNodeParameterSchemas,
  isPinStreamCompatible,
  PVE_59_AUDIT_FACTS,
  PVE_NODE_REGISTRY,
  queryNodePickerEntries,
} from './nodeRegistry';

test('PVE 5.9.0 node registry matches the verified 51 concrete PVE classes + 3 PCG families', () => {
  assert.equal(getConcrete51ClassCount(), 51);
  assert.equal(PVE_59_AUDIT_FACTS.concretePVEClassesMatched, 51);
  assert.equal(PVE_59_AUDIT_FACTS.reflectedDeclarationsMatched, 570);

  const concrete = PVE_NODE_REGISTRY.filter((n) => n.countsTowardConcrete51);
  const authoring = concrete.filter((n) => n.visibility === 'Authoring');
  const debugOnly = concrete.filter((n) => n.visibility === 'DebugOnly');
  const pcg = PVE_NODE_REGISTRY.filter((n) => n.inheritedFromPCG);

  assert.equal(authoring.length, 47);
  assert.equal(debugOnly.length, 4);
  assert.equal(pcg.length, 3);
  assert.equal(PVE_NODE_REGISTRY.length, 54);
});

test('isPinStreamCompatible enforces exact UE 5.9 stream parity across pins', () => {
  assert.equal(isPinStreamCompatible('growthData', 'growthData'), true);
  assert.equal(isPinStreamCompatible('mesh', 'mesh'), true);
  assert.equal(isPinStreamCompatible('foliagePalette', 'foliagePalette'), true);
  assert.equal(isPinStreamCompatible('mesh', 'foliagePalette'), false);
  assert.equal(isPinStreamCompatible('growthData', 'mesh'), false);
  assert.equal(isPinStreamCompatible('settings', 'settings'), true);

  // Verify Foliage Distributor outputs Mesh Data (#03eaea) just like UE 5.9.0
  const distDef = getNodeDefinition('foliageDistributor');
  assert.equal(distDef.inputs.find((p) => p.id === 'in_mesh')?.stream, 'mesh');
  assert.equal(distDef.inputs.find((p) => p.id === 'in_pal')?.stream, 'foliagePalette');
  assert.equal(distDef.outputs[0]?.stream, 'mesh');

  const exportDef = getNodeDefinition('export');
  assert.equal(exportDef.inputs.find((p) => p.id === 'in_mesh')?.stream, 'mesh');
});

test('queryNodePickerEntries filters DebugOnly, search text, compatible pins, and PCG classes', () => {
  const defaultList = queryNodePickerEntries();
  assert.equal(
    defaultList.some((e) => e.visibility === 'DebugOnly'),
    false
  );
  assert.equal(defaultList.length, 50);

  const withDebug = queryNodePickerEntries({ includeDebug: true });
  assert.equal(
    withDebug.filter((e) => e.visibility === 'DebugOnly').length,
    4
  );
  assert.equal(withDebug.length, 54);

  const growthReceivers = queryNodePickerEntries({
    filterCompatibleWithStream: 'growthData',
    filterDirection: 'fromOutput',
  });
  assert.ok(growthReceivers.some((e) => e.studioType === 'gravity'));
  assert.ok(growthReceivers.some((e) => e.studioType === 'meshBuilder'));
  assert.equal(
    growthReceivers.some((e) => e.studioType === 'foliagePalette'),
    false
  );

  const windSchemas = getNodeParameterSchemas('export');
  assert.ok(windSchemas.some((s) => s.key === 'exportMeshType'));
  assert.ok(windSchemas.some((s) => s.key === 'dynamicWindEnabled'));

  assert.equal(getNodeDefinition('grower').unrealClass, 'UPVGrowerSettings');
  assert.equal(getNodeDefinition('pointScatter').unrealClass, 'UPCGSubgraphSettings');
  assert.equal(getNodeDefinition('createConstant').unrealClass, 'UPCGCreateAttributeSetSettings');
  assert.equal(getNodeDefinition('attributeMaths').unrealClass, 'UPCGMetadataMathsSettings');
  assert.equal(getNodeDefinition('multiSelect').unrealClass, 'UPCGMultiSelectSettings');
});
