import type { Item } from '../data/items.ts';
import type { Position } from '../match-setup/match-setup.ts';
import type { StatsSlice } from '../stats/slice.ts';
import { annotateGold } from './shared/gold.ts';
import { chooseSlice, countItems, MIN_SHARE, shareOf } from './shared/item-counts.ts';
import { within } from './shared/ownership.ts';
import type { Step, Suggestion } from './shared/suggestion.ts';

export type BuildInput = {
  slices: StatsSlice[];
  position: Position | undefined;
  items: Item[];
  // Item names in your inventory, backpack, and stash now, one entry per copy.
  held: string[];
  // Every item seen in your slots this match, so an item you sold later is not suggested again.
  seen: string[];
  gold: number | undefined;
  // How many suggestions to return; the phone lets you pick this per tab.
  shown: number;
};

export type BuildSuggestions = { source: string; suggestions: Suggestion[] };

// A step at or above this share of the top item's count is shown as a confident pick, not a long shot.
export const CONFIDENT_SHARE = 0.4;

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
export function buildOrder(slice: StatsSlice): Step[] {
  const counts = countItems(slice);
  const steps = [...counts]
    .map(([item, entry]) => ({ item, share: shareOf(counts, item), minute: weightedMedian(entry.points), confident: shareOf(counts, item) >= CONFIDENT_SHARE }))
    .filter((step) => step.share >= MIN_SHARE);
  return steps.toSorted((a, b) => (a.minute ?? Infinity) - (b.minute ?? Infinity) || b.share - a.share);
}

export function suggestBuild(input: BuildInput): BuildSuggestions | undefined {
  const slice = chooseSlice(input.slices, input.position);
  if (slice === undefined) return undefined;
  const byName = new Map(input.items.map((item) => [item.name, item]));
  const done = within([...input.held, ...input.seen], byName);
  const next = buildOrder(slice).filter((step) => !done.has(step.item)).slice(0, input.shown);
  // The list is a plan: each item spends the parts and gold the items above it would use.
  const suggestions = annotateGold(next, input.items, input.held, input.gold);
  return { source: slice.label, suggestions };
}
