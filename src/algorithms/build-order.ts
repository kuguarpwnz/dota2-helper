import type { Item } from '../data/items.ts';
import type { Position } from '../match-setup/match-setup.ts';
import type { StatsSlice } from '../stats/slice.ts';
import { annotateGold, type GoldFields } from './shared/gold.ts';
import { within } from './shared/ownership.ts';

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

export type Suggestion = BuildStep & GoldFields;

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

export function chooseSlice(slices: StatsSlice[], position: Position | undefined): StatsSlice | undefined {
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

export function suggestBuild(input: BuildInput): BuildSuggestions | undefined {
  const slice = chooseSlice(input.slices, input.position);
  if (slice === undefined) return undefined;
  const byName = new Map(input.items.map((item) => [item.name, item]));
  const done = within([...input.held, ...input.seen], byName);
  const next = buildOrder(slice).filter((step) => !done.has(step.item)).slice(0, SHOWN);
  // The list is a plan: each item spends the parts and gold the items above it would use.
  const suggestions = annotateGold(next, input.items, input.held, input.gold);
  return { source: slice.label, suggestions };
}
