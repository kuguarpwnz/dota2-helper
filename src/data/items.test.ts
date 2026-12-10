import { after, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { ITEMS_URL, loadItems, parseItems } from './items.ts';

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

describe('parseItems', () => {
  test('keeps display names and costs, and builds icon URLs from the name with one icon for every recipe', () => {
    assert.deepEqual(parseItems(OPENDOTA_ITEMS), [
      { name: 'power_treads', displayName: 'Power Treads', cost: 1400, image: `${IMAGE_BASE}power_treads.png` },
      { name: 'recipe_ultimate_scepter', displayName: 'Recipe: Aghanim\'s Scepter', cost: 0, image: `${IMAGE_BASE}recipe.png` },
      { name: 'broom_handle', displayName: 'Broom Handle', cost: undefined, image: `${IMAGE_BASE}broom_handle.png` },
    ]);
  });

  test('skips malformed entries', () => {
    const items = parseItems({
      ...OPENDOTA_ITEMS,
      a: null,
      b: { cost: 50 },
      c: { dname: '' },
      'd/../x': { dname: 'Bad' },
      E: { dname: 'Upper' },
    });
    assert.deepEqual(items.map((item) => item.name), ['power_treads', 'recipe_ultimate_scepter', 'broom_handle']);
    assert.deepEqual(parseItems(['power_treads']), []);
  });
});

describe('loadItems', () => {
  test('fetches and saves the list, then reads it back from the cache while offline', async () => {
    const dir = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'dota2-helper-items-test-')), 'missing');
    dirs.push(path.dirname(dir));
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
