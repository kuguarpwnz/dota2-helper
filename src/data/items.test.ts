import { after, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { ITEMS_URL, loadItems, parseItems } from './items.ts';
import FIXTURE_ITEMS from './fixtures/opendota/items.json' with { type: 'json' };

const IMAGE_BASE = 'https://cdn.cloudflare.steamstatic.com/apps/dota2/images/dota_react/items/';

const OPENDOTA_ITEMS = {
  power_treads: { id: 63, dname: 'Power Treads', cost: 1400, img: '/apps/dota2/images/dota_react/items/power_treads.png?t=1' },
  recipe_ultimate_scepter: { id: 107, dname: 'Recipe: Aghanim\'s Scepter', cost: 0, img: '/apps/x/evil.png' },
  broom_handle: { id: 1586, dname: 'Broom Handle', cost: null },
};

const dirs: string[] = [];
after(() => {
  for (const dir of dirs) fs.rmSync(dir, { recursive: true, force: true });
});

function tempDir(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'dota2-helper-items-test-'));
  dirs.push(dir);
  return dir;
}

describe('parseItems', () => {
  test('keeps display names and costs, and builds icon URLs from the name with one icon for every recipe', () => {
    assert.deepEqual(parseItems(OPENDOTA_ITEMS), [
      { id: 63, name: 'power_treads', displayName: 'Power Treads', cost: 1400, image: `${IMAGE_BASE}power_treads.png`, components: [] },
      { id: 107, name: 'recipe_ultimate_scepter', displayName: 'Recipe: Aghanim\'s Scepter', cost: 0, image: `${IMAGE_BASE}recipe.png`, components: [] },
      { id: 1586, name: 'broom_handle', displayName: 'Broom Handle', cost: undefined, image: `${IMAGE_BASE}broom_handle.png`, components: [] },
    ]);
  });

  test('keeps the components an item is built from, and none for a basic item', () => {
    const items = new Map(parseItems(FIXTURE_ITEMS).map((item) => [item.name, item]));
    assert.deepEqual(items.get('bfury')?.components, ['pers', 'broadsword', 'broadsword', 'quelling_blade']);
    assert.equal(items.get('bfury')?.id, 145);
    assert.deepEqual(items.get('broadsword')?.components, []);
    assert.equal(items.get('recipe_bfury')?.cost, 400);
  });

  test('skips malformed entries', () => {
    const items = parseItems({
      ...OPENDOTA_ITEMS,
      a: null,
      b: { cost: 50 },
      c: { dname: '' },
      'd/../x': { dname: 'Bad' },
      E: { dname: 'Upper' },
      no_id: { dname: 'No Id' },
      bad_id: { id: '5', dname: 'Bad Id' },
    });
    assert.deepEqual(items.map((item) => item.name), ['power_treads', 'recipe_ultimate_scepter', 'broom_handle']);
    assert.deepEqual(parseItems(['power_treads']), []);
  });
});

describe('loadItems', () => {
  test('refetches a fresh list once OpenDota reports a new patch', async () => {
    const dir = tempDir();
    const fetched: string[] = [];
    const load = (patch: string) =>
      loadItems({ dir, now: 1_800_000_000_000, patch, log: () => undefined, fetchJson: (url) => (fetched.push(url), Promise.resolve(OPENDOTA_ITEMS)) });

    await load('7.41');
    await load('7.41');
    assert.deepEqual(fetched, [ITEMS_URL]);
    await load('7.42');
    assert.deepEqual(fetched, [ITEMS_URL, ITEMS_URL]);
  });

  test('fetches and saves the list, then reads it back from the cache while offline', async () => {
    const dir = path.join(tempDir(), 'missing');
    const fetched: string[] = [];
    const lines: string[] = [];
    const now = 1_800_000_000_000;
    const log = (line: string) => lines.push(line);

    const items = await loadItems({ dir, now, log, fetchJson: (url) => (fetched.push(url), Promise.resolve(OPENDOTA_ITEMS)) });
    const again = await loadItems({ dir, now, log, fetchJson: () => Promise.reject(new Error('offline')) });

    assert.deepEqual(fetched, [ITEMS_URL]);
    assert.deepEqual(items.map((item) => item.displayName), ['Power Treads', 'Recipe: Aghanim\'s Scepter', 'Broom Handle']);
    assert.deepEqual(again, items);
    assert.ok(fs.existsSync(path.join(dir, 'items.json')));
    assert.deepEqual(lines, []);
  });
});
