import { after, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import POPULARITY from './fixtures/opendota/item-popularity-hero-1.json' with { type: 'json' };
import TIMINGS from './fixtures/opendota/item-timings-hero-1.json' with { type: 'json' };
import FIXTURE_ITEMS from './fixtures/opendota/items.json' with { type: 'json' };
import {
  loadHeroItemStats,
  parseItemPopularity,
  parseItemTimings,
  popularityUrl,
  timingsUrl,
  type StatsSource,
} from './item-stats.ts';
import { parseItems } from './items.ts';

const ITEMS = parseItems(FIXTURE_ITEMS);
const now = 1_800_000_000_000;
const dirs: string[] = [];
after(() => {
  for (const dir of dirs) fs.rmSync(dir, { recursive: true, force: true });
});

function tempDir(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'dota2-helper-item-stats-test-'));
  dirs.push(dir);
  return dir;
}

function opendota(answers: Map<string, unknown>, fetched: string[]): StatsSource['fetchJson'] {
  return (url) => {
    fetched.push(url);
    return answers.has(url) ? Promise.resolve(answers.get(url)) : Promise.reject(new Error(`${url} answered 404.`));
  };
}

const HERO_1 = new Map<string, unknown>([
  [popularityUrl(1), POPULARITY],
  [timingsUrl(1), TIMINGS],
]);

describe('parseItemPopularity', () => {
  test('names each item by its id, drops ids missing from the item list, and sorts each phase by games', () => {
    const result = parseItemPopularity(POPULARITY, ITEMS);

    assert.deepEqual(result, {
      popularity: {
        start: [
          { item: 'branches', games: 210 },
          { item: 'circlet', games: 136 },
          { item: 'tango', games: 91 },
          { item: 'quelling_blade', games: 52 },
        ],
        early: [
          { item: 'boots', games: 101 },
          { item: 'power_treads', games: 99 },
          { item: 'ring_of_health', games: 98 },
          { item: 'pers', games: 32 },
        ],
        mid: [
          { item: 'broadsword', games: 131 },
          { item: 'bfury', games: 100 },
          { item: 'yasha', games: 100 },
          { item: 'manta', games: 94 },
        ],
        late: [
          { item: 'ultimate_orb', games: 105 },
          { item: 'skadi', games: 63 },
          { item: 'black_king_bar', games: 54 },
          { item: 'butterfly', games: 44 },
        ],
      },
    });
  });
});

describe('parseItemTimings', () => {
  test('turns string counts into numbers and sorts by time, then by games', () => {
    assert.deepEqual(parseItemTimings(TIMINGS), {
      timings: [
        { item: 'power_treads', time: 450, games: 748, wins: 373 },
        { item: 'bfury', time: 450, games: 10, wins: 6 },
        { item: 'bfury', time: 900, games: 540, wins: 289 },
        { item: 'manta', time: 1200, games: 289, wins: 206 },
        { item: 'black_king_bar', time: 1800, games: 35, wins: 18 },
      ],
    });
  });
});

describe('loadHeroItemStats', () => {
  const source = (dir: string, patch: string, fetchJson: StatsSource['fetchJson']): StatsSource => ({
    dir,
    patch,
    items: ITEMS,
    fetchJson,
    now,
  });

  test('downloads both endpoints once, then reads the hero from the cache for the same patch', async () => {
    const dir = tempDir();
    const fetched: string[] = [];

    const first = await loadHeroItemStats(source(dir, '7.42', opendota(HERO_1, fetched)), 1);
    const again = await loadHeroItemStats({ ...source(dir, '7.42', opendota(new Map(), fetched)), now: now + 1000 }, 1);

    assert.ok('stats' in first && 'stats' in again);
    assert.equal(first.fetched, true);
    assert.equal(again.fetched, false);
    assert.deepEqual(again.stats, first.stats);
    assert.deepEqual(
      { heroId: first.stats.heroId, patch: first.stats.patch, source: first.stats.source, fetchedAt: first.stats.fetchedAt },
      { heroId: 1, patch: '7.42', source: 'opendota', fetchedAt: now },
    );
    assert.equal(first.stats.popularity.mid[1].item, 'bfury');
    assert.equal(first.stats.timings.length, 5);
    assert.deepEqual(fetched.sort(), [popularityUrl(1), timingsUrl(1)].sort());
    assert.ok(fs.existsSync(path.join(dir, 'item-stats', 'opendota', '7.42', '1.json')));
  });

  test('a new patch or another hero downloads again', async () => {
    const dir = tempDir();
    const fetched: string[] = [];
    const answers = new Map<string, unknown>([...HERO_1, [popularityUrl(2), POPULARITY], [timingsUrl(2), TIMINGS]]);

    await loadHeroItemStats(source(dir, '7.42', opendota(answers, fetched)), 1);
    await loadHeroItemStats(source(dir, '7.42', opendota(answers, fetched)), 2);
    const newPatch = await loadHeroItemStats(source(dir, '7.43', opendota(answers, fetched)), 1);

    assert.ok('stats' in newPatch);
    assert.equal(newPatch.fetched, true);
    assert.equal(newPatch.stats.patch, '7.43');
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
    ];

    for (const [answers, message] of cases) {
      const result = await loadHeroItemStats(source(dir, '7.42', opendota(answers, [])), 1);
      assert.ok('error' in result, `expected an error for ${String(message)}`);
      assert.match(result.error, message);
      assert.ok(result.error.startsWith('https://api.opendota.com/api/'));
    }
    assert.equal(fs.existsSync(path.join(dir, 'item-stats')), false);
  });

  test('a week-old hero downloads again, and keeps the saved stats when that download fails', async () => {
    const dir = tempDir();
    const weekLater = now + 7 * 24 * 60 * 60 * 1000;
    await loadHeroItemStats(source(dir, '7.42', opendota(HERO_1, [])), 1);

    const offline = await loadHeroItemStats({ ...source(dir, '7.42', opendota(new Map(), [])), now: weekLater }, 1);
    const refreshed = await loadHeroItemStats({ ...source(dir, '7.42', opendota(HERO_1, [])), now: weekLater }, 1);

    assert.ok('stats' in offline && 'stats' in refreshed);
    assert.deepEqual([offline.fetched, offline.stats.fetchedAt], [false, now]);
    assert.match(offline.refreshError ?? '', /answered 404/);
    assert.deepEqual([refreshed.fetched, refreshed.stats.fetchedAt, refreshed.refreshError], [true, weekLater, undefined]);
  });

  test('a failed download is an error, not empty stats', async () => {
    const result = await loadHeroItemStats(source(tempDir(), '7.42', opendota(new Map(), [])), 1);

    assert.ok('error' in result);
    assert.match(result.error, /answered 404/);
  });
});
