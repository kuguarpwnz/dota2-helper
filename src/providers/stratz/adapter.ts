import type { Position } from '../../match-setup/match-setup.ts';
import type { Bracket, ClockWindow, StatsSlice } from '../../stats/slice.ts';
import type { ItemPurchase } from './parse.ts';

export type StratzAnswers = {
  heroId: number;
  patch: string;
  fetchedAt: number;
  position: Position | undefined;
  brackets: Bracket[] | undefined;
  purchases: ItemPurchase[];
};

const LOWEST_MEDAL: Record<Bracket, string> = {
  'herald-guardian': 'Herald',
  'crusader-archon': 'Crusader',
  'legend-ancient': 'Legend',
  'divine-immortal': 'Divine',
};

// Rank groups always widen down from Divine–Immortal, so the lowest group names the range, such as "Legend–Immortal".
function rankLabel(brackets: Bracket[] | undefined): string {
  const lowest = brackets?.at(-1);
  return lowest === undefined ? 'all ranks' : `${LOWEST_MEDAL[lowest]}–Immortal`;
}

function windowOf({ kind, minute }: ItemPurchase): ClockWindow {
  if (kind === 'starting') return { from: undefined, to: 0 };
  // STRATZ gives boots only an average purchase time, so a boots row sits in its average minute, or covers the whole game without one.
  if (minute === undefined) return { from: undefined, to: undefined };
  return { from: minute * 60, to: (minute + 1) * 60 };
}

export function toSlices({ heroId, patch, fetchedAt, position, brackets, purchases }: StratzAnswers): StatsSlice[] {
  return [
    {
      id: 'stratz/item-purchases',
      label: `STRATZ item purchases, ${rankLabel(brackets)}`,
      heroId,
      patch,
      fetchedAt,
      position,
      brackets,
      counts: 'matches',
      population: undefined,
      rows: purchases.map((purchase) => ({ item: purchase.item, window: windowOf(purchase), count: purchase.matches, wins: purchase.wins })),
    },
  ];
}
