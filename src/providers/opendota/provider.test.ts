import { after, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import POPULARITY from '../../data/fixtures/opendota/item-popularity-hero-1.json' with { type: 'json' };
import TIMINGS from '../../data/fixtures/opendota/item-timings-hero-1.json' with { type: 'json' };
import FIXTURE_ITEMS from '../../data/fixtures/opendota/items.json' with { type: 'json' };
import { parseItems } from '../../data/items.ts';
import type { ProviderContext } from '../../stats/provider.ts';
import { opendota, popularityUrl, timingsUrl } from './provider.ts';

const ITEMS = parseItems(FIXTURE_ITEMS);
const now = 1_800_000_000_000;
const dirs: string[] = [];
after(() => {
  for (const dir of dirs) fs.rmSync(dir, { recursive: true, force: true });
});

function tempDir(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'dota2-helper-opendota-test-'));
  dirs.push(dir);
  return dir;
}

function api(answers: Map<string, unknown>, fetched: string[]): ProviderContext['fetchJson'] {
  return (url) => {
    fetched.push(url);
    return answers.has(url) ? Promise.resolve(answers.get(url)) : Promise.reject(new Error(`${url} answered 404.`));
  };
}

const HERO_1 = new Map<string, unknown>([
  [popularityUrl(1), POPULARITY],
  [timingsUrl(1), TIMINGS],
]);

const SIX_HOURS = 6 * 60 * 60 * 1000;

const context = (dir: string, fetchJson: ProviderContext['fetchJson'], at = now): ProviderContext => ({
  dir,
  items: ITEMS,
  fetchJson,
  postJson: () => Promise.reject(new Error('OpenDota never posts')),
  now: at,
  refreshAfterMs: SIX_HOURS,
});

describe('opendota.load', () => {
  test('downloads both endpoints once, then reads the hero from the cache for the same patch', async () => {
    const dir = tempDir();
    const fetched: string[] = [];

    const first = await opendota.load({ heroId: 1, patch: '7.42' }, context(dir, api(HERO_1, fetched)));
    const again = await opendota.load({ heroId: 1, patch: '7.42' }, context(dir, api(new Map(), fetched), now + 1000));

    assert.ok('slices' in first && 'slices' in again);
    assert.equal(first.fetched, true);
    assert.equal(again.fetched, false);
    assert.deepEqual(again.slices, first.slices);
    assert.deepEqual(
      first.slices.map(({ id, heroId, patch, fetchedAt, rows }) => ({ id, heroId, patch, fetchedAt, rows: rows.length })),
      [
        { id: 'opendota/item-timings', heroId: 1, patch: '7.42', fetchedAt: now, rows: 5 },
        { id: 'opendota/item-popularity', heroId: 1, patch: '7.42', fetchedAt: now, rows: 16 },
      ],
    );
    assert.deepEqual(fetched.sort(), [popularityUrl(1), timingsUrl(1)].sort());
    assert.ok(fs.existsSync(path.join(dir, 'item-stats', 'opendota', '7.42', '1.json')));
  });

  test('a new patch or another hero downloads again', async () => {
    const dir = tempDir();
    const fetched: string[] = [];
    const answers = new Map<string, unknown>([...HERO_1, [popularityUrl(2), POPULARITY], [timingsUrl(2), TIMINGS]]);

    await opendota.load({ heroId: 1, patch: '7.42' }, context(dir, api(answers, fetched)));
    await opendota.load({ heroId: 2, patch: '7.42' }, context(dir, api(answers, fetched)));
    const newPatch = await opendota.load({ heroId: 1, patch: '7.43' }, context(dir, api(answers, fetched)));

    assert.ok('slices' in newPatch);
    assert.equal(newPatch.fetched, true);
    assert.deepEqual(newPatch.slices.map((slice) => slice.patch), ['7.43', '7.43']);
    assert.equal(fetched.length, 6);
  });

  test('an answer in an unexpected shape fails with the endpoint and the problem, and caches nothing', async () => {
    const dir = tempDir();
    const noLate: Record<string, unknown> = { ...POPULARITY };
    delete noLate.late_game_items;
    const cases: [Map<string, unknown>, RegExp][] = [
      [new Map<string, unknown>([[popularityUrl(1), noLate], [timingsUrl(1), TIMINGS]]), /itemPopularity answered in an unexpected shape: late_game_items is missing/],
      [new Map<string, unknown>([[popularityUrl(1), { ...POPULARITY, mid_game_items: { 145: 'many' } }], [timingsUrl(1), TIMINGS]]), /itemPopularity .*mid_game_items\["145"\] is not a count/],
      [new Map<string, unknown>([[popularityUrl(1), POPULARITY], [timingsUrl(1), { rows: TIMINGS }]]), /itemTimings\?hero_id=1 answered in an unexpected shape: the answer is not a list/],
      [new Map<string, unknown>([[popularityUrl(1), POPULARITY], [timingsUrl(1), [...TIMINGS, { item: 'bfury', time: 450, games: 'ten', wins: '1' }]]]), /itemTimings\?hero_id=1 .*row 5 is not/],
      [new Map<string, unknown>([[popularityUrl(1), POPULARITY], [timingsUrl(1), [...TIMINGS, { item: 'bfury', time: 1000, games: '1', wins: '1' }]]]), /itemTimings\?hero_id=1 .*row 5 has time 1000, which is not a known bucket end/],
    ];

    for (const [answers, message] of cases) {
      const result = await opendota.load({ heroId: 1, patch: '7.42' }, context(dir, api(answers, [])));
      assert.ok('error' in result, `expected an error for ${String(message)}`);
      assert.match(result.error, message);
      assert.ok(result.error.startsWith('https://api.opendota.com/api/'));
    }
    assert.equal(fs.existsSync(path.join(dir, 'item-stats')), false);
  });

  test('saved stats older than the refresh interval download again, and stay when that download fails', async () => {
    const dir = tempDir();
    const sixHoursLater = now + SIX_HOURS;
    const fetched: string[] = [];
    await opendota.load({ heroId: 1, patch: '7.42' }, context(dir, api(HERO_1, [])));

    const early = await opendota.load({ heroId: 1, patch: '7.42' }, context(dir, api(HERO_1, fetched), sixHoursLater - 1));
    assert.ok('slices' in early);
    assert.deepEqual([early.fetched, fetched], [false, []]);
    const offline = await opendota.load({ heroId: 1, patch: '7.42' }, context(dir, api(new Map(), []), sixHoursLater));
    const refreshed = await opendota.load({ heroId: 1, patch: '7.42' }, context(dir, api(HERO_1, []), sixHoursLater));

    assert.ok('slices' in offline && 'slices' in refreshed);
    assert.deepEqual([offline.fetched, offline.slices.map((slice) => slice.fetchedAt)], [false, [now, now]]);
    assert.match(offline.refreshError ?? '', /answered 404/);
    assert.deepEqual(
      [refreshed.fetched, refreshed.slices.map((slice) => slice.fetchedAt), refreshed.refreshError],
      [true, [sixHoursLater, sixHoursLater], undefined],
    );
  });

  test('a failed download is an error, not empty slices', async () => {
    const result = await opendota.load({ heroId: 1, patch: '7.42' }, context(tempDir(), api(new Map(), [])));

    assert.ok('error' in result);
    assert.match(result.error, /answered 404/);
  });
});
