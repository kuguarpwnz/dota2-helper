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
import type { ProviderResult, StatsProvider } from './provider.ts';
import type { StatsSlice } from './slice.ts';
import { createStatsStore } from './store.ts';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'dota2-helper-stats-store-test-'));
after(() => fs.rmSync(dir, { recursive: true, force: true }));

const DAY = 24 * 60 * 60 * 1000;

const slice = (fetchedAt: number): StatsSlice => ({
  id: 'test/slice',
  label: 'Test',
  heroId: 1,
  patch: '7.42',
  fetchedAt,
  position: undefined,
  brackets: undefined,
  counts: 'matches',
  population: undefined,
  rows: [],
});

const UNUSED_CONTEXT = {
  dir,
  items: [],
  fetchJson: () => Promise.reject(new Error('unused')),
  postJson: () => Promise.reject(new Error('unused')),
  refreshAfterMs: DAY,
};

const ANSWERS = new Map<string, unknown>([
  [popularityUrl(1), POPULARITY],
  [timingsUrl(1), TIMINGS],
]);

describe('createStatsStore', () => {
  test('a provider that always fails does not drop OpenDota slices, and a re-check downloads nothing while saved stats are fresh', async () => {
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
      context: {
        dir,
        items: parseItems(FIXTURE_ITEMS),
        fetchJson: (url) => (fetched.push(url), Promise.resolve(ANSWERS.get(url))),
        postJson: () => Promise.reject(new Error('unused')),
        refreshAfterMs: DAY,
      },
      heroName: () => 'Anti-Mage',
      log: (line) => lines.push(line),
    });

    await Promise.all([store.request(1, undefined), store.request(1, undefined)]);
    store.recheck();
    await store.request(1, undefined);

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

  test('a re-check keeps the old slices visible until the provider answers', async () => {
    const answers: ((result: ProviderResult) => void)[] = [];
    const slow: StatsProvider = { id: 'slow', name: 'Slow', load: () => new Promise((resolve) => answers.push(resolve)) };
    const store = createStatsStore({
      providers: [slow],
      patch: '7.42',
      context: UNUSED_CONTEXT,
      heroName: () => 'Anti-Mage',
      log: () => {},
    });

    const first = store.request(1, undefined);
    answers[0]?.({ slices: [slice(1)], fetched: true });
    await first;
    await store.request(1, undefined);
    store.recheck();
    const second = store.request(1, undefined);

    assert.equal(answers.length, 2);
    assert.deepEqual(store.slices(1), [slice(1)]);
    answers[1]?.({ slices: [slice(2)], fetched: true });
    await second;
    assert.deepEqual(store.slices(1), [slice(2)]);
  });

  test('a provider loads again for a new position, and only once the load in flight has answered', async () => {
    const answers: ((result: ProviderResult) => void)[] = [];
    const asked: (number | undefined)[] = [];
    const byPosition: StatsProvider = {
      id: 'by-position',
      name: 'By position',
      load: ({ position }) => (asked.push(position), new Promise((resolve) => answers.push(resolve))),
    };
    const store = createStatsStore({ providers: [byPosition], patch: '7.42', context: UNUSED_CONTEXT, heroName: () => 'Anti-Mage', log: () => {} });

    const first = store.request(1, undefined);
    const whileLoading = store.request(1, 1);
    answers[0]?.({ slices: [slice(1)], fetched: true });
    await Promise.all([first, whileLoading]);
    const second = store.request(1, 1);
    await store.request(1, 1);
    answers[1]?.({ slices: [slice(2)], fetched: true });
    await second;
    await store.request(1, 1);

    assert.deepEqual(asked, [undefined, 1]);
    assert.deepEqual(store.slices(1), [slice(2)]);
  });
});
