import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import type { Item } from '../data/items.ts';
import type { EnemyPick } from '../match-setup/match-setup.ts';
import type { ItemPurchaseRow, StatsSlice } from '../stats/slice.ts';
import { suggestCounters, type CounterInput } from './stats-and-counters.ts';

const PHANTOM_ASSASSIN = 44; // evasion, physical_burst
const NAGA_SIREN = 89; // evasion
const BRISTLEBACK = 99; // untagged: no threat the generator's rules recognize

const item = (name: string, cost: number): Item => ({ id: name.length, name, displayName: name, cost, image: '', components: [] });

const ITEMS: Item[] = [
  item('magic_wand', 450),
  item('monkey_king_bar', 4700),
  item('assault', 4550),
  item('black_king_bar', 4050),
];

const at = (name: string, minute: number, count: number): ItemPurchaseRow => ({ item: name, window: { from: minute * 60, to: (minute + 1) * 60 }, count, wins: undefined });

// This hero's data buys Magic Wand in every game and Monkey King Bar in a real but small share
// of them (a situational pick, not a core item), and never buys Assault Cuirass at all.
const slice = (overrides: Partial<StatsSlice> = {}): StatsSlice => ({
  id: 'test/purchases',
  label: 'Test purchases, Divine–Immortal',
  heroId: 1,
  patch: '7.42',
  fetchedAt: 0,
  position: 1,
  brackets: ['divine-immortal'],
  counts: 'matches',
  population: undefined,
  rows: [at('magic_wand', 3, 1000), at('monkey_king_bar', 20, 100)],
  ...overrides,
});

const enemy = (heroId: number, position: EnemyPick['position'] = null): EnemyPick => ({ heroId, position });

const input = (overrides: Partial<CounterInput> = {}): CounterInput => ({
  slices: [slice()],
  position: 1,
  items: ITEMS,
  held: [],
  seen: [],
  gold: undefined,
  enemies: [],
  shown: 10,
  ...overrides,
});

const names = (overrides: Partial<CounterInput>) => suggestCounters(input(overrides))?.suggestions.map((s) => s.item);

describe('suggestCounters', () => {
  test('lists an evasion counter the enemy calls for and your hero buys, naming who it answers', () => {
    const result = suggestCounters(input({ enemies: [enemy(PHANTOM_ASSASSIN)] }));
    assert.deepEqual(result?.suggestions.find((s) => s.item === 'monkey_king_bar')?.counters, [PHANTOM_ASSASSIN]);
  });

  test('drops a counter item your hero and position do not buy, even when an enemy calls for it', () => {
    // This hero's own slice never buys Assault Cuirass, so it stays off the list even
    // though Phantom Assassin's physical burst threat would otherwise suggest it.
    assert.ok(!names({ enemies: [enemy(PHANTOM_ASSASSIN)] })?.includes('assault'));
  });

  test('never suggests a plain build-order item on its own account, only an item an enemy calls for', () => {
    // Magic Wand is this hero's single most-bought item, but no enemy's threat maps to it,
    // so it never appears here; this algorithm answers only "what counters the enemy draft".
    assert.ok(!names({ enemies: [enemy(PHANTOM_ASSASSIN)] })?.includes('magic_wand'));
  });

  test('two enemies with the same threat score higher than either alone', () => {
    const one = suggestCounters(input({ enemies: [enemy(PHANTOM_ASSASSIN)] }));
    const two = suggestCounters(input({ enemies: [enemy(PHANTOM_ASSASSIN), enemy(NAGA_SIREN)] }));

    const oneScore = one?.suggestions.find((s) => s.item === 'monkey_king_bar')?.share;
    const twoScore = two?.suggestions.find((s) => s.item === 'monkey_king_bar')?.share;
    assert.ok(oneScore !== undefined && twoScore !== undefined && twoScore > oneScore);
  });

  test('a position 1 enemy counts more than the same enemy at position 5', () => {
    const core = suggestCounters(input({ enemies: [enemy(PHANTOM_ASSASSIN, 1)] }));
    const support = suggestCounters(input({ enemies: [enemy(PHANTOM_ASSASSIN, 5)] }));

    const coreScore = core?.suggestions.find((s) => s.item === 'monkey_king_bar')?.share;
    const supportScore = support?.suggestions.find((s) => s.item === 'monkey_king_bar')?.share;
    assert.ok(coreScore !== undefined && supportScore !== undefined && coreScore > supportScore);
  });

  test('without enemies it suggests nothing, even though the build order has plenty of items', () => {
    assert.deepEqual(names({}), []);
  });

  test('an enemy with no tagged threats suggests no counter items', () => {
    assert.deepEqual(names({ enemies: [enemy(BRISTLEBACK)] }), []);
  });

  test('drops an item you already hold, even when an enemy still calls for it', () => {
    assert.ok(!names({ held: ['monkey_king_bar'], enemies: [enemy(PHANTOM_ASSASSIN)] })?.includes('monkey_king_bar'));
  });

  test('gives nothing without a slice that counts matches', () => {
    assert.equal(suggestCounters(input({ slices: [] })), undefined);
  });
});
