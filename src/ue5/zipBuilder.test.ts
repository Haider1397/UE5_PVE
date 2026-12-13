import test from 'node:test';
import assert from 'node:assert/strict';
import { buildZipBytes, crc32 } from './zipBuilder';
import { generateUE5PluginFiles } from './pluginGenerator';

test('crc32 matches standard IEEE 802.3 checksum for "123456789"', () => {
  const bytes = new TextEncoder().encode('123456789');
  assert.equal(crc32(bytes), 0xcbf43926);
});

test('generateUE5PluginFiles emits Zero-Compile UE 5.9.0 Python Editor Plugin + OptionalCppSource without 5.7/5.8 legacy code', () => {
  const files = generateUE5PluginFiles();
  const paths = files.map((f) => f.path);

  assert.equal(files.length, 14);
  assert.ok(paths.includes('PVEStudioImporter/PVEStudioImporter.uplugin'));
  assert.ok(paths.includes('PVEStudioImporter/Content/Python/init_unreal.py'));
  assert.ok(paths.includes('PVEStudioImporter/Content/Python/import_pve_to_ue5.py'));
  assert.ok(paths.includes('PVEStudioImporter/Scripts/BuildWin64Plugin.bat'));
  assert.ok(
    paths.includes(
      'PVEStudioImporter/OptionalCppSource/PVEStudioImporter/PVEStudioImporter.Build.cs'
    )
  );
  assert.ok(
    paths.includes(
      'PVEStudioImporter/OptionalCppSource/PVEStudioImporter/Private/PVEGraphBuilder.cpp'
    )
  );

  const upluginFile = files.find((f) => f.path.endsWith('PVEStudioImporter.uplugin'))!;
  const upluginJson = JSON.parse(upluginFile.content);
  assert.equal(upluginJson.EngineVersion, '5.9.0');
  assert.equal(upluginJson.EnabledByDefault, true);
  assert.equal(upluginJson.Modules, undefined);
  const pluginNames = (upluginJson.Plugins as Array<{ Name: string }>).map((p) => p.Name);
  assert.ok(pluginNames.includes('ProceduralVegetationEditor'));
  assert.ok(pluginNames.includes('PythonScriptPlugin'));
  assert.ok(pluginNames.includes('EditorScriptingUtilities'));
  assert.equal(pluginNames.includes('ProceduralVegetation'), false);

  const initPy = files.find((f) => f.path.endsWith('init_unreal.py'))!;
  assert.ok(initPy.content.includes('LevelEditor.MainMenu.Tools'));
  assert.ok(initPy.content.includes('ImportPVENative'));

  const importerPy = files.find((f) => f.path.endsWith('import_pve_to_ue5.py'))!;
  assert.ok(importerPy.content.includes('ProceduralVegetationEditorSubsystem'));
  assert.ok(importerPy.content.includes('PVWindSettings'));
  assert.ok(importerPy.content.includes('validate_pve_payload'));
  assert.ok(importerPy.content.includes('UPCGSubgraphSettings'));
  assert.ok(importerPy.content.includes('UPCGCreateAttributeSetSettings'));
  assert.ok(importerPy.content.includes('UPCGMetadataMathsSettings'));
  assert.ok(importerPy.content.includes('_apply_struct_dict_recursive'));
  assert.ok(importerPy.content.includes('list_node_types'));
  assert.equal(importerPy.content.includes('presetLoader'), false);
  assert.equal(importerPy.content.includes('5.7'), false);

  const graphBuilderCpp = files.find((f) => f.path.endsWith('PVEGraphBuilder.cpp'))!;
  assert.equal(graphBuilderCpp.content.includes('bBuildSimpleCollision'), false);
  assert.equal(graphBuilderCpp.content.includes('Memzero(&FnName'), false);
  assert.equal(graphBuilderCpp.content.includes('presetLoader'), false);
  assert.ok(graphBuilderCpp.content.includes('UPCGSubgraphSettings'));

  const typesH = files.find((f) => f.path.endsWith('PVEStudioTypes.h'))!;
  assert.equal(typesH.content.includes('ApproximatedCount'), false);

  const bat = files.find((f) => f.path.endsWith('BuildWin64Plugin.bat'))!;
  assert.ok(bat.content.includes('\r\n'));
  assert.ok(bat.content.includes('Zero-Compile Python Editor mode'));

  const zip = buildZipBytes(
    files.map((f) => ({ path: f.path, content: f.content }))
  );
  assert.equal(zip[0], 0x50);
  assert.equal(zip[1], 0x4b);
  assert.equal(zip[2], 0x03);
  assert.equal(zip[3], 0x04);
  const eocdOffset = zip.length - 22;
  assert.equal(zip[eocdOffset], 0x50);
  assert.equal(zip[eocdOffset + 1], 0x4b);
  assert.equal(zip[eocdOffset + 2], 0x05);
  assert.equal(zip[eocdOffset + 3], 0x06);
});
