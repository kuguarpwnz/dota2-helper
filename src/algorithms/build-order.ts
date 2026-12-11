import type { Item } from '../data/items.ts';
import type { Position } from '../match-setup/match-setup.ts';
import type { StatsSlice } from '../stats/slice.ts';

export type BuildInput = {
  slices: StatsSlice[];
  position: Position | undefined;
  items: Item[];
  // Item names in your inventory, backpack, and stash now, one entry per copy.
  held: string[];
  // Every item seen in your slots this match, so an item you sold later is not suggested again.
  seen: string[];
  gold: number | undefined;
};

export type BuildStep = { item: string; share: number; minute: number | undefined; confident: boolean };

export type Suggestion = BuildStep & {
  cost: number | undefined;
  // Gold still needed for the item after the parts you hold. Parts used by an item above are not counted twice.
  goldNeeded: number | undefined;
  // How much gold you lack, counting only the gold left after buying the items above. Undefined without gold from the game.
  goldShort: number | undefined;
  buyNow: boolean | undefined;
  // The most expensive missing part you can afford with that gold, when the whole item is out of reach.
  affordablePart: string | undefined;
};

export type BuildSuggestions = { source: string; suggestions: Suggestion[] };

// A step at or above this share of the top item's count is shown as a confident pick, not a long shot.
export const CONFIDENT_SHARE = 0.4;
// Below this share of the top item's count, an item is noise, not a real pattern. An absolute count would
// work for a small sample but let through hundreds of one-off purchases once a hero has tens of thousands of games.
export const MIN_SHARE = 0.05;
export const SHOWN = 3;

// Bought again and again or used up, so owning one never means the build moved on.
const CONSUMABLES = new Set([
  'tango',
  'flask',
  'clarity',
  'enchanted_mango',
  'faerie_fire',
  'ward_observer',
  'ward_sentry',
  'ward_dispenser',
  'smoke_of_deceit',
  'dust',
  'tpscroll',
  'blood_grenade',
  'tome_of_knowledge',
  'cheese',
]);

const isStarting = (row: StatsSlice['rows'][number]) => row.window.from === undefined && row.window.to === 0;

function chooseSlice(slices: StatsSlice[], position: Position | undefined): StatsSlice | undefined {
  const total = (slice: StatsSlice) => slice.rows.reduce((sum, row) => sum + row.count, 0);
  const fits = (slice: StatsSlice) => (position !== undefined && slice.position === position ? 1 : 0);
  const usable = slices.filter((slice) => slice.counts === 'matches' && slice.rows.length > 0);
  return usable.toSorted((a, b) => fits(b) - fits(a) || total(b) - total(a))[0];
}

function weightedMedian(points: { minute: number; count: number }[]): number | undefined {
  const total = points.reduce((sum, point) => sum + point.count, 0);
  if (total === 0) return undefined;
  let running = 0;
  for (const point of points.toSorted((a, b) => a.minute - b.minute)) {
    running += point.count;
    if (running >= total / 2) return point.minute;
  }
  return undefined;
}

// Every item bought enough times to not be a fluke, in the order of their usual purchase minute.
// Confident steps are close to universal; the rest are long shots, worth naming but not following blindly.
export function buildOrder(slice: StatsSlice): BuildStep[] {
  const byItem = new Map<string, { count: number; points: { minute: number; count: number }[] }>();
  for (const row of slice.rows) {
    if (isStarting(row) || CONSUMABLES.has(row.item)) continue;
    const entry = byItem.get(row.item) ?? { count: 0, points: [] };
    entry.count += row.count;
    if (row.window.from !== undefined || row.window.to !== undefined) entry.points.push({ minute: Math.floor((row.window.from ?? 0) / 60), count: row.count });
    byItem.set(row.item, entry);
  }
  const top = Math.max(0, ...[...byItem.values()].map((entry) => entry.count));
  if (top === 0) return [];
  const steps = [...byItem]
    .map(([item, entry]) => ({ item, share: entry.count / top, minute: weightedMedian(entry.points), confident: entry.count / top >= CONFIDENT_SHARE }))
    .filter((step) => step.share >= MIN_SHARE);
  return steps.toSorted((a, b) => (a.minute ?? Infinity) - (b.minute ?? Infinity) || b.share - a.share);
}

function within(names: Iterable<string>, byName: Map<string, Item>): Set<string> {
  const found = new Set<string>();
  const visit = (name: string) => {
    if (found.has(name)) return;
    found.add(name);
    for (const component of byName.get(name)?.components ?? []) visit(component);
  };
  for (const name of names) visit(name);
  return found;
}

type Need = { gold: number; parts: { item: string; gold: number }[] };

// Gold still needed for an item, using up held copies of it or its parts. Each missing part is listed with its own gold.
function need(name: string, bag: Map<string, number>, byName: Map<string, Item>): Need {
  const held = bag.get(name) ?? 0;
  if (held > 0) {
    bag.set(name, held - 1);
    return { gold: 0, parts: [] };
  }
  const item = byName.get(name);
  const cost = item?.cost ?? 0;
  if (item === undefined || item.components.length === 0) return { gold: cost, parts: [{ item: name, gold: cost }] };
  const recipe = Math.max(0, cost - item.components.reduce((sum, component) => sum + (byName.get(component)?.cost ?? 0), 0));
  const children = item.components.map((component) => need(component, bag, byName));
  const gold = recipe + children.reduce((sum, child) => sum + child.gold, 0);
  return { gold, parts: [{ item: name, gold }, ...children.flatMap((child) => child.parts)] };
}

export function suggestBuild(input: BuildInput): BuildSuggestions | undefined {
  const slice = chooseSlice(input.slices, input.position);
  if (slice === undefined) return undefined;
  const byName = new Map(input.items.map((item) => [item.name, item]));
  const done = within([...input.held, ...input.seen], byName);
  const next = buildOrder(slice).filter((step) => !done.has(step.item)).slice(0, SHOWN);
  // The list is a plan: each item spends the parts and gold the items above it would use.
  const bag = new Map<string, number>();
  for (const name of input.held) bag.set(name, (bag.get(name) ?? 0) + 1);
  let left = input.gold;
  const suggestions = next.map((step): Suggestion => {
    const { gold, parts } = need(step.item, bag, byName);
    const cost = byName.get(step.item)?.cost;
    if (left === undefined) return { ...step, cost, goldNeeded: gold, goldShort: undefined, buyNow: undefined, affordablePart: undefined };
    const available = left;
    const buyNow = gold <= available;
    const affordable = buyNow ? [] : parts.filter((part) => part.item !== step.item && part.gold > 0 && part.gold <= available);
    const best = affordable.toSorted((a, b) => b.gold - a.gold)[0];
    left = Math.max(0, available - gold);
    return { ...step, cost, goldNeeded: gold, goldShort: Math.max(0, gold - available), buyNow, affordablePart: best?.item };
  });
  return { source: slice.label, suggestions };
}
