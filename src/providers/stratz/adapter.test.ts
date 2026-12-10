import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import FIXTURE_ITEMS from '../../data/fixtures/opendota/items.json' with { type: 'json' };
import { parseItems } from '../../data/items.ts';
import type { StatsSlice } from '../../stats/slice.ts';
import { toSlices } from './adapter.ts';
import { ANTI_MAGE_CARRY } from './fixture.ts';
import { parseItemPurchases } from './parse.ts';

function fixtureSlice(position: 1 | undefined): StatsSlice {
  const parsed = parseItemPurchases(ANTI_MAGE_CARRY, parseItems(FIXTURE_ITEMS));
  assert.ok('purchases' in parsed);
  const slices = toSlices({ heroId: 1, patch: '7.42', fetchedAt: 1000, position, brackets: ['divine-immortal'], purchases: parsed.purchases });
  assert.equal(slices.length, 1);
  return slices[0];
}

describe('toSlices', () => {
  test('the slice counts matches for the position and bracket asked for', () => {
    const slice = fixtureSlice(1);

    assert.deepEqual(
      { id: slice.id, heroId: slice.heroId, patch: slice.patch, fetchedAt: slice.fetchedAt, position: slice.position, brackets: slice.brackets, counts: slice.counts },
      { id: 'stratz/item-purchases', heroId: 1, patch: '7.42', fetchedAt: 1000, position: 1, brackets: ['divine-immortal'], counts: 'matches' },
    );
    assert.equal(fixtureSlice(undefined).position, undefined);
  });

  test('starting items end at 0:00, a full item covers its minute, and boots cover the whole game', () => {
    const rows = fixtureSlice(1).rows;
    const row = (item: string, from?: number) => rows.find((r) => r.item === item && (from === undefined || r.window.from === from));

    assert.deepEqual(row('quelling_blade'), { item: 'quelling_blade', window: { from: undefined, to: 0 }, count: 68301, wins: 31896 });
    assert.deepEqual(row('bfury', 14 * 60), { item: 'bfury', window: { from: 840, to: 900 }, count: 13502, wins: 7007 });
    assert.deepEqual(row('power_treads'), { item: 'power_treads', window: { from: undefined, to: undefined }, count: 73251, wins: 34264 });
  });
});
