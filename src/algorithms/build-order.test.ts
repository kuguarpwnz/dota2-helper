import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import type { Item } from '../data/items.ts';
import type { ItemPurchaseRow, StatsSlice } from '../stats/slice.ts';
import { buildOrder, suggestBuild, type BuildInput } from './build-order.ts';

const item = (name: string, cost: number, components: string[] = []): Item => ({
  id: name.length,
  name,
  displayName: name,
  cost,
  image: '',
  components,
});

const ITEMS: Item[] = [
  item('tango', 90),
  item('branches', 50),
  item('magic_stick', 200),
  item('magic_wand', 450, ['magic_stick', 'branches', 'branches']),
  item('boots', 500),
  item('gloves', 450),
  item('belt_of_strength', 450),
  item('power_treads', 1400, ['boots', 'gloves', 'belt_of_strength']),
  item('ring_of_health', 700),
  item('void_stone', 825),
  item('pers', 1700, ['ring_of_health', 'void_stone']),
  item('claymore', 1350),
  item('broadsword', 1000),
  item('bfury', 4100, ['pers', 'claymore', 'broadsword']),
  item('blade_of_alacrity', 1000),
  item('band_of_elvenskin', 450),
  item('yasha', 2050, ['blade_of_alacrity', 'band_of_elvenskin']),
  item('ultimate_orb', 2050),
  item('manta', 4650, ['yasha', 'ultimate_orb']),
  item('radiance', 4700),
];

const at = (name: string, minute: number, count: number): ItemPurchaseRow => ({
  item: name,
  window: { from: minute * 60, to: (minute + 1) * 60 },
  count,
  wins: undefined,
});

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
  rows: [
    { item: 'tango', window: { from: undefined, to: 0 }, count: 1000, wins: undefined },
    at('tango', 5, 300),
    at('magic_wand', 3, 600),
    at('power_treads', 8, 980),
    at('pers', 12, 950),
    at('bfury', 14, 900),
    at('bfury', 30, 50),
    at('yasha', 18, 900),
    at('manta', 21, 880),
    at('radiance', 25, 100),
    at('claymore', 26, 1),
  ],
  ...overrides,
});

const input = (overrides: Partial<BuildInput> = {}): BuildInput => ({
  slices: [slice()],
  position: 1,
  items: ITEMS,
  held: [],
  seen: [],
  gold: undefined,
  shown: 3,
  ...overrides,
});

const names = (overrides: Partial<BuildInput>) => suggestBuild(input(overrides))?.suggestions.map((s) => s.item);

describe('buildOrder', () => {
  test('lists every item bought enough times to not be a fluke, by usual minute, without starting items or consumables', () => {
    assert.deepEqual(
      buildOrder(slice()).map(({ item, minute }) => [item, minute]),
      [
        ['magic_wand', 3],
        ['power_treads', 8],
        ['pers', 12],
        ['bfury', 14],
        ['yasha', 18],
        ['manta', 21],
        ['radiance', 25],
      ],
    );
    assert.equal(buildOrder(slice())[3].share, 950 / 980);
  });

  test('drops an item bought too few times to be a real pattern', () => {
    assert.ok(!buildOrder(slice()).some((step) => step.item === 'claymore'));
  });

  test('marks an item bought by close to everyone as confident, and a long shot as not', () => {
    const steps = new Map(buildOrder(slice()).map((step) => [step.item, step.confident]));
    assert.equal(steps.get('power_treads'), true);
    assert.equal(steps.get('radiance'), false);
  });
});

describe('suggestBuild', () => {
  test('shows the first three build items you do not own', () => {
    assert.deepEqual(names({}), ['magic_wand', 'power_treads', 'pers']);
  });

  test('without Battle Fury it lists Battle Fury first, whatever the clock, counting the Perseverance you hold', () => {
    const result = suggestBuild(input({ held: ['magic_wand', 'power_treads', 'pers'], seen: ['magic_wand', 'power_treads', 'pers'] }));

    assert.deepEqual(result?.suggestions.map((s) => s.item), ['bfury', 'yasha', 'manta']);
    assert.equal(result?.suggestions[0].goldNeeded, 4100 - 1700);
  });

  test('with Battle Fury and Yasha it lists Manta Style first, and Yasha counts toward its gold', () => {
    const result = suggestBuild(input({ held: ['magic_wand', 'power_treads', 'bfury', 'yasha'] }));

    assert.equal(result?.suggestions[0].item, 'manta');
    assert.equal(result?.suggestions[0].goldNeeded, 4650 - 2050);
  });

  test('an item built into a bigger one counts as owned', () => {
    assert.deepEqual(names({ held: ['bfury'] }), ['magic_wand', 'power_treads', 'yasha']);
  });

  test('an item you sold earlier this match is not suggested again', () => {
    assert.deepEqual(names({ held: [], seen: ['magic_wand'] }), ['power_treads', 'pers', 'bfury']);
  });

  test('each held copy counts once toward the gold needed', () => {
    const one = suggestBuild(input({ held: ['branches'] }));
    const two = suggestBuild(input({ held: ['branches', 'branches'] }));

    assert.equal(one?.suggestions[0].goldNeeded, 450 - 50);
    assert.equal(two?.suggestions[0].goldNeeded, 450 - 100);
  });

  test('marks an affordable item buy now', () => {
    const result = suggestBuild(input({ held: ['magic_wand', 'power_treads', 'pers'], gold: 2400 }));

    assert.equal(result?.suggestions[0].buyNow, true);
    assert.equal(result?.suggestions[0].affordablePart, undefined);
  });

  test('when the item is out of reach it names the most expensive missing part you can afford', () => {
    const result = suggestBuild(input({ held: ['magic_wand', 'power_treads', 'pers'], gold: 1500 }));

    assert.equal(result?.suggestions[0].buyNow, false);
    assert.equal(result?.suggestions[0].goldShort, 2400 - 1500);
    assert.equal(result?.suggestions[0].affordablePart, 'claymore');
  });

  test('an item counts only the gold left after the items above it', () => {
    const [bfury, yasha, manta] = suggestBuild(input({ held: ['magic_wand', 'power_treads', 'pers'], gold: 2600 }))?.suggestions ?? [];

    assert.deepEqual([bfury.buyNow, bfury.goldShort], [true, 0]);
    assert.deepEqual([yasha.buyNow, yasha.goldShort, yasha.affordablePart], [false, 2050 - 200, undefined]);
    assert.deepEqual([manta.buyNow, manta.goldShort], [false, 4650]);
  });

  test('a held part counts toward the first item that uses it, not again further down', () => {
    const [yasha, manta] = suggestBuild(input({ held: ['magic_wand', 'power_treads', 'bfury', 'blade_of_alacrity'] }))?.suggestions ?? [];

    assert.equal(yasha.goldNeeded, 2050 - 1000);
    assert.equal(manta.goldNeeded, 4650);
  });

  test('with no part affordable it names none', () => {
    const result = suggestBuild(input({ held: ['magic_wand', 'power_treads', 'pers'], gold: 100 }));

    assert.equal(result?.suggestions[0].affordablePart, undefined);
  });

  test('without gold from the game it gives the gold needed but no buy advice', () => {
    const first = suggestBuild(input())?.suggestions[0];

    assert.equal(first?.goldNeeded, 450);
    assert.equal(first?.buyNow, undefined);
  });

  test('prefers the slice for your position, then the larger one', () => {
    const anyPosition = slice({ label: 'any position', position: undefined, rows: [at('radiance', 20, 9000)] });

    assert.equal(suggestBuild(input({ slices: [anyPosition, slice()] }))?.source, 'Test purchases, Divine–Immortal');
    assert.equal(suggestBuild(input({ slices: [slice(), anyPosition], position: undefined }))?.source, 'any position');
  });

  test('gives nothing without a slice that counts matches', () => {
    assert.equal(suggestBuild(input({ slices: [] })), undefined);
    assert.equal(suggestBuild(input({ slices: [slice({ counts: 'purchases' })] })), undefined);
  });

  test('once you own the core build, it still suggests a long shot instead of going empty', () => {
    assert.deepEqual(names({ held: ['magic_wand', 'power_treads', 'bfury', 'manta'] }), ['radiance']);
  });

  test('gives an empty list once you own every item with enough samples', () => {
    assert.deepEqual(names({ held: ['magic_wand', 'power_treads', 'bfury', 'manta', 'radiance'] }), []);
  });
});
