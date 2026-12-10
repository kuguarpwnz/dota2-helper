import { after, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import POPULARITY from '../data/fixtures/opendota/item-popularity-hero-1.json' with { type: 'json' };
import TIMINGS from '../data/fixtures/opendota/item-timings-hero-1.json' with { type: 'json' };
import FIXTURE_ITEMS from '../data/fixtures/opendota/items.json' with { type: 'json' };
import { parseItems } from '../data/items.ts';
import { opendota, popularityUrl, timingsUrl } from '../providers/opendota/provider.ts';
import type { StatsProvider } from './provider.ts';
import { createStatsStore } from './store.ts';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'dota2-helper-stats-store-test-'));
after(() => fs.rmSync(dir, { recursive: true, force: true }));

const ANSWERS = new Map<string, unknown>([
  [popularityUrl(1), POPULARITY],
  [timingsUrl(1), TIMINGS],
]);

describe('createStatsStore', () => {
  test('a provider that always fails does not drop OpenDota slices, and only the failed provider retries', async () => {
    const brokenLoads: number[] = [];
    const broken: StatsProvider = {
      id: 'broken',
      name: 'Broken',
      load: ({ heroId }) => (brokenLoads.push(heroId), Promise.resolve({ error: 'it always fails' })),
    };
    const fetched: string[] = [];
    const lines: string[] = [];
    const store = createStatsStore({
      providers: [opendota, broken],
      patch: '7.42',
      context: { dir, items: parseItems(FIXTURE_ITEMS), fetchJson: (url) => (fetched.push(url), Promise.resolve(ANSWERS.get(url))) },
      heroName: () => 'Anti-Mage',
      log: (line) => lines.push(line),
    });

    await Promise.all([store.request(1), store.request(1)]);
    store.retryFailed();
    await store.request(1);

    assert.deepEqual(store.slices(1).map((slice) => slice.id), ['opendota/item-timings', 'opendota/item-popularity']);
    assert.deepEqual(store.loaded(), store.slices(1));
    assert.deepEqual(store.slices(2), []);
    assert.deepEqual(brokenLoads, [1, 1]);
    assert.equal(fetched.length, 2);
    assert.deepEqual(lines.toSorted(), [
      'Could not load item stats for Anti-Mage from Broken: it always fails',
      'Could not load item stats for Anti-Mage from Broken: it always fails',
      'Loaded item stats for Anti-Mage from OpenDota (patch 7.42).',
    ]);
  });
});
