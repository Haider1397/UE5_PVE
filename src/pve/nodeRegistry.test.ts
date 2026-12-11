import test from 'node:test';
import assert from 'node:assert/strict';
import {
  getConcrete53ClassCount,
  getNodeDefinition,
  getNodeParameterSchemas,
  isPinStreamCompatible,
  PVE_59_AUDIT_FACTS,
  PVE_NODE_REGISTRY,
  queryNodePickerEntries,
} from './nodeRegistry';

test('PVE 5.9.0 node registry matches the verified 53 concrete PVE classes + 3 PCG families', () => {
  assert.equal(getConcrete53ClassCount(), 53);
  assert.equal(PVE_59_AUDIT_FACTS.concretePVEClassesMatched, 53);
  assert.equal(PVE_59_AUDIT_FACTS.reflectedDeclarationsMatched, 570);

  const concrete = PVE_NODE_REGISTRY.filter((n) => n.countsTowardConcrete53);
  const authoring = concrete.filter((n) => n.visibility === 'Authoring');
  const debugOnly = concrete.filter((n) => n.visibility === 'DebugOnly');
  const deprecated = concrete.filter((n) => n.visibility === 'Deprecated');
  const pcg = PVE_NODE_REGISTRY.filter((n) => n.inheritedFromPCG);

  assert.equal(authoring.length, 47);
  assert.equal(debugOnly.length, 4);
  assert.equal(deprecated.length, 2);
  assert.equal(pcg.length, 3);
});

test('isPinStreamCompatible bridges Studio skeleton and UE 5.9 growthData seamlessly', () => {
  assert.equal(isPinStreamCompatible('growthData', 'growthData'), true);
  assert.equal(isPinStreamCompatible('skeleton', 'growthData'), true);
  assert.equal(isPinStreamCompatible('growthData', 'skeleton'), true);
  assert.equal(isPinStreamCompatible('mesh', 'foliagePalette'), false);
  assert.equal(isPinStreamCompatible('settings', 'settings'), true);
});

test('queryNodePickerEntries filters DebugOnly, Deprecated, search text, and compatible pins', () => {
  const defaultList = queryNodePickerEntries();
  assert.equal(
    defaultList.some((e) => e.visibility === 'DebugOnly'),
    false
  );
  assert.equal(
    defaultList.some((e) => e.visibility === 'Deprecated'),
    false
  );

  const withAll = queryNodePickerEntries({
    includeDebug: true,
    includeDeprecated: true,
  });
  assert.equal(
    withAll.filter((e) => e.visibility === 'DebugOnly').length,
    4
  );
  assert.equal(
    withAll.filter((e) => e.visibility === 'Deprecated').length,
    2
  );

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

  const outputSchemas = getNodeParameterSchemas('output');
  assert.equal(outputSchemas.length, windSchemas.length);

  assert.equal(getNodeDefinition('grower').unrealClass, 'UPVGrowerSettings');
});
