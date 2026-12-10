import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import POPULARITY from '../../data/fixtures/opendota/item-popularity-hero-1.json' with { type: 'json' };
import TIMINGS from '../../data/fixtures/opendota/item-timings-hero-1.json' with { type: 'json' };
import FIXTURE_ITEMS from '../../data/fixtures/opendota/items.json' with { type: 'json' };
import { parseItems } from '../../data/items.ts';
import { parseItemPopularity, parseItemTimings } from './parse.ts';

const ITEMS = parseItems(FIXTURE_ITEMS);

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
