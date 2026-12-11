import type { Item } from '../data/items.ts';
import type { EnemyPick, Position } from '../match-setup/match-setup.ts';
import type { StatsSlice } from '../stats/slice.ts';
import { counterItemsFor, positionWeight } from './shared/counter-item-map.ts';
import { annotateGold } from './shared/gold.ts';
import { HERO_THREATS } from './shared/hero-threats.ts';
import { chooseSlice, countItems, MIN_SHARE, shareOf } from './shared/item-counts.ts';
import { within } from './shared/ownership.ts';
import type { Step, Suggestion } from './shared/suggestion.ts';

export type CounterInput = {
  slices: StatsSlice[];
  position: Position | undefined;
  items: Item[];
  held: string[];
  seen: string[];
  gold: number | undefined;
  enemies: EnemyPick[];
  // How many suggestions to return; the phone lets you pick this per tab.
  shown: number;
};

// counters names the enemy hero ids whose threats voted for this item, so the phone can say
// who it answers instead of a purchase percentage, which doesn't apply to a counter score.
export type CounterStep = Step & { counters: number[] };
export type CounterSuggestion = Suggestion & { counters: number[] };
export type CounterSuggestions = { source: string; suggestions: CounterSuggestion[] };

// Answers one question only: what to buy against this enemy draft. It does not know about the
// build-order algorithm or show its items; the phone's "Next items" tab already covers that.
//
// Every enemy's tagged threats vote, weighted by position, for their counter items: a position 1
// threat counts more than a position 5 one, an unknown position counts as a middling one. An item
// two enemies' threats both call for outscores one only one enemy calls for, since the votes add
// up. A counter item is kept only if players of your hero and position buy it often enough on
// their own, the same bar any item in their usual build has to clear, so an item that is a great
// answer on paper but not one your hero ever buys does not show up (no Monkey King Bar on a
// support just because the enemy has evasion).
export function suggestCounters(input: CounterInput): CounterSuggestions | undefined {
  const slice = chooseSlice(input.slices, input.position);
  if (slice === undefined) return undefined;
  const byName = new Map(input.items.map((item) => [item.name, item]));
  const done = within([...input.held, ...input.seen], byName);
  const counts = countItems(slice);

  const scores = new Map<string, number>();
  const contributors = new Map<string, Set<number>>();
  for (const enemy of input.enemies) {
    const weight = positionWeight(enemy.position);
    for (const threat of HERO_THREATS[enemy.heroId] ?? []) {
      for (const item of counterItemsFor(threat)) {
        scores.set(item, (scores.get(item) ?? 0) + weight);
        contributors.set(item, (contributors.get(item) ?? new Set()).add(enemy.heroId));
      }
    }
  }
  const steps: CounterStep[] = [...scores]
    .filter(([item, score]) => score > 0 && shareOf(counts, item) >= MIN_SHARE && !done.has(item))
    .toSorted((a, b) => b[1] - a[1])
    .slice(0, input.shown)
    .map(([item, score]) => ({
      item,
      share: score,
      minute: undefined,
      confident: false,
      counters: [...(contributors.get(item) ?? [])].sort((a, b) => a - b),
    }));

  return { source: slice.label, suggestions: annotateGold(steps, input.items, input.held, input.gold) };
}
