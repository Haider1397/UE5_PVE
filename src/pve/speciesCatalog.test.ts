import test from 'node:test';
import assert from 'node:assert/strict';
import { PVE_EXAMPLE_GRAPHS, PVE_PRESETS, cloneGraph } from './presets';
import { evaluatePVEGraph } from './evaluator';
import { validatePVEGraph } from './validator';

const OFFICIAL_MEGAPLANTS_44 = [
  'Aleppo Pine',
  'Baltic Pine',
  'Baltic Pine Saplings',
  'Beach Rose',
  'Bilberry',
  'Black Alder',
  'Black Poplar',
  'Bracken Fern',
  'Common Bulrush',
  'Common Dandelion',
  'Common Hazel',
  'Common Heather',
  'Dead Pine',
  'Dry Common Reed',
  'Elder',
  'English Oak',
  'European Aspen',
  'European Aspen Saplings',
  'European Beech',
  'European Beech Saplings',
  'European Hornbeam',
  'European Spindle',
  'Fragrant White Sand Verbena',
  'Giant Bamboo',
  'Ginkgo',
  'Goat Willow',
  'Greasewood',
  'Himalayan Cedar',
  'Huckleberry Oak',
  'Japanese Cypress',
  'Japanese Knotweed',
  'Japanese Medlar',
  'Lingonberry',
  'Norway Maple Forest',
  'Norway Maple Saplings',
  'Norway Spruce',
  'Rowan Saplings',
  'Rowan Tree',
  'Silver Birch',
  'Small Balsam',
  'Stinging Nettle',
  'Utah Juniper',
  'Wood Anemone',
  'Yoshino Cherry',
];

test('Species catalog provides 250+ unique presets spanning 0.15m to 30m+', () => {
  assert.ok(
    PVE_PRESETS.length >= 250,
    `Expected at least 250 curated species, found ${PVE_PRESETS.length}`
  );

  const ids = new Set<string>();
  let minH = Infinity;
  let maxH = -Infinity;

  for (const p of PVE_PRESETS) {
    assert.ok(!ids.has(p.id), `Duplicate preset id: ${p.id}`);
    ids.add(p.id);
    if (p.targetHeightMeters !== undefined) {
      if (p.targetHeightMeters < minH) minH = p.targetHeightMeters;
      if (p.targetHeightMeters > maxH) maxH = p.targetHeightMeters;
    }
  }

  assert.ok(minH <= 0.18, `Expected ground flora <= 0.18m, min was ${minH}m`);
  assert.ok(maxH >= 30.0, `Expected mega-trees >= 30m, max was ${maxH}m`);
});

test('All 44 official Quixel Megaplants Fab assets are present with Fab URLs and evaluate cleanly', () => {
  const byName = new Map(PVE_PRESETS.map((p) => [p.name, p]));

  for (const name of OFFICIAL_MEGAPLANTS_44) {
    const preset = byName.get(name);
    assert.ok(preset, `Missing official Megaplants species: ${name}`);
    assert.equal(preset.isMegaplantsOfficial, true, `${name} should be flagged isMegaplantsOfficial`);
    assert.ok(
      preset.fabUrl?.startsWith('https://www.fab.com/listings/'),
      `${name} should include official Fab listing URL`
    );

    const tree = evaluatePVEGraph(cloneGraph(preset.graph));
    assert.ok(tree.bones.length >= 3, `${name} should evaluate bones`);
    assert.ok(tree.branchMesh.triangleCount > 0, `${name} should evaluate branch mesh`);
  }
});

test('All 4 non-legacy UE 5.9 example graphs validate and evaluate cleanly', () => {
  const activeExamples = PVE_EXAMPLE_GRAPHS.filter(
    (e) => e.id !== 'example_ue57_legacy_migration'
  );
  assert.equal(activeExamples.length, 4);
  for (const ex of activeExamples) {
    const g = cloneGraph(ex.graph);
    const val = validatePVEGraph(g);
    assert.equal(
      val.valid,
      true,
      `${ex.name} validation failed: ${val.errors.map((e) => e.message).join('; ')}`
    );
    const tree = evaluatePVEGraph(g);
    assert.ok(tree.bones.length >= 3, `${ex.name} should evaluate bones`);
    assert.ok(tree.branchMesh.triangleCount > 0, `${ex.name} should evaluate branch mesh`);
  }
});
