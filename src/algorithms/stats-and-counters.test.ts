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
  item('tango', 90),
  item('magic_wand', 450),
  item('quelling_blade', 200),
  item('ring_of_health', 700),
  item('boots', 500),
  item('monkey_king_bar', 4700),
  item('assault', 4550),
  item('black_king_bar', 4050),
];

const at = (name: string, minute: number, count: number): ItemPurchaseRow => ({ item: name, window: { from: minute * 60, to: (minute + 1) * 60 }, count, wins: undefined });

// Four items ahead of monkey_king_bar in the usual build, so it falls outside the next
// few build-order slots and only a counter score (or holding the earlier items) can
// still bring it into the list.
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
  rows: [at('magic_wand', 3, 1000), at('quelling_blade', 4, 900), at('ring_of_health', 6, 850), at('boots', 7, 800), at('monkey_king_bar', 20, 100)],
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
  ...overrides,
});

const names = (overrides: Partial<CounterInput>) => suggestCounters(input(overrides))?.suggestions.map((s) => s.item);

describe('suggestCounters', () => {
  test('lists an evasion counter the enemy calls for and your hero buys', () => {
    assert.ok(names({ enemies: [enemy(PHANTOM_ASSASSIN)] })?.includes('monkey_king_bar'));
  });

  test('a build-order item carries no counters, a counter item names who it answers', () => {
    const result = suggestCounters(input({ enemies: [enemy(PHANTOM_ASSASSIN)] }));

    assert.deepEqual(result?.suggestions.find((s) => s.item === 'magic_wand')?.counters, []);
    assert.deepEqual(result?.suggestions.find((s) => s.item === 'monkey_king_bar')?.counters, [PHANTOM_ASSASSIN]);
  });

  test('drops a counter item your hero and position do not buy, even when an enemy calls for it', () => {
    // This hero's own slice never buys Assault Cuirass, so it stays off the list even
    // though Phantom Assassin's physical burst threat would otherwise suggest it.
    const noAssault = slice({ rows: [at('magic_wand', 2, 900)] });
    assert.ok(!names({ slices: [noAssault], enemies: [enemy(PHANTOM_ASSASSIN)] })?.includes('assault'));
  });

  test('the next build items always come before any counter item', () => {
    assert.deepEqual(names({ enemies: [enemy(PHANTOM_ASSASSIN)] }), ['magic_wand', 'quelling_blade', 'ring_of_health', 'monkey_king_bar']);
  });

  test('two enemies with the same threat score higher than either alone', () => {
    const one = suggestCounters(input({ held: ['magic_wand'], enemies: [enemy(PHANTOM_ASSASSIN)] }));
    const two = suggestCounters(input({ held: ['magic_wand'], enemies: [enemy(PHANTOM_ASSASSIN), enemy(NAGA_SIREN)] }));

    const oneScore = one?.suggestions.find((s) => s.item === 'monkey_king_bar')?.share;
    const twoScore = two?.suggestions.find((s) => s.item === 'monkey_king_bar')?.share;
    assert.ok(oneScore !== undefined && twoScore !== undefined && twoScore > oneScore);
  });

  test('a position 1 enemy counts more than the same enemy at position 5', () => {
    const core = suggestCounters(input({ held: ['magic_wand'], enemies: [enemy(PHANTOM_ASSASSIN, 1)] }));
    const support = suggestCounters(input({ held: ['magic_wand'], enemies: [enemy(PHANTOM_ASSASSIN, 5)] }));

    const coreScore = core?.suggestions.find((s) => s.item === 'monkey_king_bar')?.share;
    const supportScore = support?.suggestions.find((s) => s.item === 'monkey_king_bar')?.share;
    assert.ok(coreScore !== undefined && supportScore !== undefined && coreScore > supportScore);
  });

  test('without enemies it still suggests the next build items, same as build-order alone', () => {
    assert.deepEqual(names({}), ['magic_wand', 'quelling_blade', 'ring_of_health']);
  });

  test('an enemy with no tagged threats suggests no counter items', () => {
    const held = ['magic_wand', 'quelling_blade', 'ring_of_health', 'boots', 'monkey_king_bar'];
    assert.deepEqual(names({ held, enemies: [enemy(BRISTLEBACK)] }), []);
  });

  test('gives nothing without a slice that counts matches', () => {
    assert.equal(suggestCounters(input({ slices: [] })), undefined);
  });
});
