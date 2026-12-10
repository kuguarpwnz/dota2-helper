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

export type BuildStep = { item: string; share: number; minute: number | undefined };

export type Suggestion = BuildStep & {
  cost: number | undefined;
  goldNeeded: number | undefined;
  buyNow: boolean | undefined;
  // The most expensive missing part you can afford now, when the whole item is out of reach.
  affordablePart: string | undefined;
};

export type BuildSuggestions = { source: string; suggestions: Suggestion[] };

export const CORE_SHARE = 0.5;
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

// The items bought in at least half as many games as the most bought item, in the order of their usual purchase minute.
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
    .filter(([, entry]) => entry.count >= top * CORE_SHARE)
    .map(([item, entry]) => ({ item, share: entry.count / top, minute: weightedMedian(entry.points) }));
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
  const suggestions = next.map((step): Suggestion => {
    const bag = new Map<string, number>();
    for (const name of input.held) bag.set(name, (bag.get(name) ?? 0) + 1);
    const { gold, parts } = need(step.item, bag, byName);
    const cost = byName.get(step.item)?.cost;
    if (input.gold === undefined) return { ...step, cost, goldNeeded: gold, buyNow: undefined, affordablePart: undefined };
    const buyNow = gold <= input.gold;
    const affordable = buyNow ? [] : parts.filter((part) => part.item !== step.item && part.gold > 0 && part.gold <= (input.gold ?? 0));
    const best = affordable.toSorted((a, b) => b.gold - a.gold)[0];
    return { ...step, cost, goldNeeded: gold, buyNow, affordablePart: best?.item };
  });
  return { source: slice.label, suggestions };
}
