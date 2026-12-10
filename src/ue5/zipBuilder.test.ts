import test from 'node:test';
import assert from 'node:assert/strict';
import { buildZipBytes, crc32 } from './zipBuilder';
import { generateUE5PluginFiles } from './pluginGenerator';

test('crc32 matches standard IEEE 802.3 checksum for "123456789"', () => {
  const bytes = new TextEncoder().encode('123456789');
  assert.equal(crc32(bytes), 0xcbf43926);
});

test('generateUE5PluginFiles emits complete C++ and Python plugin package', () => {
  const files = generateUE5PluginFiles();
  const paths = files.map((f) => f.path);

  assert.ok(paths.includes('PVEStudioImporter/PVEStudioImporter.uplugin'));
  assert.ok(
    paths.includes(
      'PVEStudioImporter/Source/PVEStudioImporter/PVEStudioImporter.Build.cs'
    )
  );
  assert.ok(
    paths.includes(
      'PVEStudioImporter/Source/PVEStudioImporter/Private/PVEStudioAssetFactory.cpp'
    )
  );
  assert.ok(
    paths.includes(
      'PVEStudioImporter/Source/PVEStudioImporter/Private/PVEGraphBuilder.cpp'
    )
  );
  assert.ok(
    paths.includes('PVEStudioImporter/Content/Python/import_pve_to_ue5.py')
  );

  const buildCs = files.find((f) => f.path.endsWith('PVEStudioImporter.Build.cs'))!;
  assert.ok(buildCs.content.includes('PVE_UE5_8_OR_NEWER'));

  const graphBuilderCpp = files.find((f) => f.path.endsWith('PVEGraphBuilder.cpp'))!;
  assert.ok(graphBuilderCpp.content.includes('GetNaniteSettings()'));
  assert.ok(graphBuilderCpp.content.includes('AddLODInfo()'));

  const uplugin = files.find((f) => f.path.endsWith('PVEStudioImporter.uplugin'))!;
  assert.ok(uplugin.content.includes('5.8'));

  const zip = buildZipBytes(
    files.map((f) => ({ path: f.path, content: f.content }))
  );
  // Local file header magic PK\x03\x04
  assert.equal(zip[0], 0x50);
  assert.equal(zip[1], 0x4b);
  assert.equal(zip[2], 0x03);
  assert.equal(zip[3], 0x04);
  // EOCD magic PK\x05\x06 at end
  const eocdOffset = zip.length - 22;
  assert.equal(zip[eocdOffset], 0x50);
  assert.equal(zip[eocdOffset + 1], 0x4b);
  assert.equal(zip[eocdOffset + 2], 0x05);
  assert.equal(zip[eocdOffset + 3], 0x06);
});
