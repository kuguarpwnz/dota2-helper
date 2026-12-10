import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import FIXTURE_ITEMS from '../../data/fixtures/opendota/items.json' with { type: 'json' };
import { parseItems } from '../../data/items.ts';
import { ANTI_MAGE_CARRY } from './fixture.ts';
import { parseItemPurchases, type ItemPurchase } from './parse.ts';

const ITEMS = parseItems(FIXTURE_ITEMS);

function purchases(): ItemPurchase[] {
  const parsed = parseItemPurchases(ANTI_MAGE_CARRY, ITEMS);
  assert.ok('purchases' in parsed, 'error' in parsed ? parsed.error : '');
  return parsed.purchases;
}

const withHeroStats = (heroStats: Record<string, unknown>) => ({ data: { heroStats: { ...ANTI_MAGE_CARRY.data.heroStats, ...heroStats } } });

describe('parseItemPurchases', () => {
  test('reads starting items, full items by minute, and boots by average minute from the real answer', () => {
    const all = purchases();
    const find = (kind: string, item: string, minute?: number) =>
      all.filter((purchase) => purchase.kind === kind && purchase.item === item && purchase.minute === minute);

    assert.deepEqual(find('starting', 'quelling_blade'), [{ kind: 'starting', item: 'quelling_blade', minute: undefined, matches: 68301, wins: 31896 }]);
    assert.deepEqual(find('full', 'bfury', 14), [{ kind: 'full', item: 'bfury', minute: 14, matches: 13502, wins: 7007 }]);
    assert.deepEqual(find('boots', 'power_treads', 8), [{ kind: 'boots', item: 'power_treads', minute: 8, matches: 73251, wins: 34264 }]);
  });

  test('keeps only the first copy the player bought, so no item appears twice at the same time', () => {
    const all = purchases();
    const keys = all.map((purchase) => `${purchase.kind} ${purchase.item} ${purchase.minute}`);

    assert.equal(new Set(keys).size, keys.length);
    assert.deepEqual(
      all.filter((purchase) => purchase.item === 'branches').map((purchase) => purchase.matches),
      [63434],
      'the given and extra branches are left out',
    );
  });

  test('leaves out items the item list does not know', () => {
    const known = new Set(ITEMS.map((item) => item.name));

    assert.ok(purchases().every((purchase) => known.has(purchase.item)));
    assert.ok(ANTI_MAGE_CARRY.data.heroStats.itemBootPurchase.some((row) => !ITEMS.some((item) => item.id === row.itemId)));
  });

  test('an empty list is fine, because STRATZ has no full items for rare heroes in rare ranks', () => {
    const parsed = parseItemPurchases(withHeroStats({ itemFullPurchase: [] }), ITEMS);

    assert.ok('purchases' in parsed);
    assert.equal(parsed.purchases.filter((purchase) => purchase.kind === 'full').length, 0);
  });

  test('an answer in an unexpected shape fails with a message that names the problem', () => {
    const row = ANTI_MAGE_CARRY.data.heroStats.itemFullPurchase[0];

    assert.deepEqual(parseItemPurchases({ errors: [] }, ITEMS), { error: 'data.heroStats is missing or not an object' });
    assert.deepEqual(parseItemPurchases(withHeroStats({ itemBootPurchase: null }), ITEMS), { error: 'itemBootPurchase is not a list' });
    assert.deepEqual(parseItemPurchases(withHeroStats({ itemFullPurchase: [{ ...row, time: undefined }] }), ITEMS), {
      error: 'itemFullPurchase row 0 is not { itemId, instance, matchCount, winCount, time }',
    });
    assert.deepEqual(parseItemPurchases(withHeroStats({ itemStartingPurchase: [{ ...row, winCount: row.matchCount + 1 }] }), ITEMS), {
      error: 'itemStartingPurchase row 0 is not { itemId, instance, matchCount, winCount }',
    });
  });
});
