import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import POPULARITY from '../../data/fixtures/opendota/item-popularity-hero-1.json' with { type: 'json' };
import TIMINGS from '../../data/fixtures/opendota/item-timings-hero-1.json' with { type: 'json' };
import FIXTURE_ITEMS from '../../data/fixtures/opendota/items.json' with { type: 'json' };
import { parseItems } from '../../data/items.ts';
import type { StatsSlice } from '../../stats/slice.ts';
import { toSlices } from './adapter.ts';
import { parseItemPopularity, parseItemTimings } from './parse.ts';

function fixtureSlices(): { timings: StatsSlice; popularity: StatsSlice } {
  const popularity = parseItemPopularity(POPULARITY, parseItems(FIXTURE_ITEMS));
  const timings = parseItemTimings(TIMINGS);
  assert.ok('popularity' in popularity && 'timings' in timings);
  const slices = toSlices({ heroId: 1, patch: '7.42', fetchedAt: 1000, popularity: popularity.popularity, timings: timings.timings });
  assert.deepEqual(slices.map((slice) => slice.id), ['opendota/item-timings', 'opendota/item-popularity']);
  return { timings: slices[0], popularity: slices[1] };
}

const rowsOf = (slice: StatsSlice, item: string) => slice.rows.filter((row) => row.item === item);

describe('toSlices', () => {
  test('both slices name the hero, patch, and download time, and cover every position and bracket', () => {
    const { timings, popularity } = fixtureSlices();

    for (const slice of [timings, popularity]) {
      assert.deepEqual(
        { provider: slice.provider, heroId: slice.heroId, patch: slice.patch, fetchedAt: slice.fetchedAt, position: slice.position, bracket: slice.bracket },
        { provider: 'opendota', heroId: 1, patch: '7.42', fetchedAt: 1000, position: undefined, bracket: undefined },
      );
    }
    assert.deepEqual([timings.label, popularity.label], ['OpenDota item timings', 'OpenDota item popularity']);
  });

  test('timings count matches with wins, and each bucket becomes the window since the bucket before it', () => {
    const { timings } = fixtureSlices();

    assert.deepEqual([timings.counts, timings.population], ['matches', undefined]);
    assert.deepEqual(rowsOf(timings, 'bfury'), [
      { item: 'bfury', window: { from: undefined, to: 450 }, count: 10, wins: 6 },
      { item: 'bfury', window: { from: 720, to: 900 }, count: 540, wins: 289 },
    ]);
    assert.deepEqual(rowsOf(timings, 'manta'), [{ item: 'manta', window: { from: 900, to: 1200 }, count: 289, wins: 206 }]);
    assert.deepEqual(rowsOf(timings, 'black_king_bar'), [{ item: 'black_king_bar', window: { from: 1500, to: 1800 }, count: 35, wins: 18 }]);
  });

  test('popularity counts purchases in 100 matches with no wins, and each phase becomes its clock range', () => {
    const { popularity } = fixtureSlices();

    assert.deepEqual([popularity.counts, popularity.population], ['purchases', 100]);
    assert.ok(popularity.rows.every((row) => row.wins === undefined));
    assert.deepEqual(
      ['branches', 'boots', 'bfury', 'butterfly'].map((item) => rowsOf(popularity, item)),
      [
        [{ item: 'branches', window: { from: undefined, to: 0 }, count: 210, wins: undefined }],
        [{ item: 'boots', window: { from: 0, to: 600 }, count: 101, wins: undefined }],
        [{ item: 'bfury', window: { from: 600, to: 1500 }, count: 100, wins: undefined }],
        [{ item: 'butterfly', window: { from: 1500, to: undefined }, count: 44, wins: undefined }],
      ],
    );
  });
});
