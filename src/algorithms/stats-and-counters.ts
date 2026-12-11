import type { Item } from '../data/items.ts';
import type { EnemyPick, Position } from '../match-setup/match-setup.ts';
import type { StatsSlice } from '../stats/slice.ts';
import { buildOrder, chooseSlice, SHOWN as BUILD_SHOWN, type BuildStep, type Suggestion } from './build-order.ts';
import { COUNTER_ITEMS, positionWeight } from './shared/counter-item-map.ts';
import { annotateGold } from './shared/gold.ts';
import { HERO_THREATS } from './shared/hero-threats.ts';
import { within } from './shared/ownership.ts';

export type CounterInput = {
  slices: StatsSlice[];
  position: Position | undefined;
  items: Item[];
  held: string[];
  seen: string[];
  gold: number | undefined;
  enemies: EnemyPick[];
};

export type CounterSuggestions = { source: string; suggestions: Suggestion[] };

const SHOWN = 10;

// Rule 1, build order: the next build items, in their usual order, always come first.
// Rule 2, counters: every enemy's threats vote, weighted by position, for their counter items.
// An item countering several enemies' threats outscores one that only one enemy calls for.
// Rule 3, fit: a counter item is kept only if players of your hero and position buy it often
// enough on its own, the same bar the build order itself uses.
export function suggestCounters(input: CounterInput): CounterSuggestions | undefined {
  const slice = chooseSlice(input.slices, input.position);
  if (slice === undefined) return undefined;
  const byName = new Map(input.items.map((item) => [item.name, item]));
  const done = within([...input.held, ...input.seen], byName);

  // Rule 3's fit bar covers the whole build; Rule 1's own slots cover only the next few,
  // same as the build-order algorithm, leaving room for a counter item to earn its place.
  const order = buildOrder(slice);
  const fit = new Set(order.map((step) => step.item));
  const buildSteps = order.filter((step) => !done.has(step.item)).slice(0, BUILD_SHOWN);
  const built = new Set(buildSteps.map((step) => step.item));

  const scores = new Map<string, number>();
  for (const enemy of input.enemies) {
    const weight = positionWeight(enemy.position);
    for (const threat of HERO_THREATS[enemy.heroId] ?? []) {
      for (const item of COUNTER_ITEMS[threat]) scores.set(item, (scores.get(item) ?? 0) + weight);
    }
  }
  const counterSteps: BuildStep[] = [...scores]
    .filter(([item, score]) => score > 0 && fit.has(item) && !done.has(item) && !built.has(item))
    .toSorted((a, b) => b[1] - a[1])
    .map(([item, score]) => ({ item, share: score, minute: undefined, confident: false }));

  const steps = [...buildSteps, ...counterSteps].slice(0, SHOWN);
  return { source: slice.label, suggestions: annotateGold(steps, input.items, input.held, input.gold) };
}
