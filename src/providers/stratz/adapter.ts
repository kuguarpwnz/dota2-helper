import type { Position } from '../../match-setup/match-setup.ts';
import type { ClockWindow, StatsSlice } from '../../stats/slice.ts';
import type { ItemPurchase } from './parse.ts';

export type StratzAnswers = { heroId: number; patch: string; fetchedAt: number; position: Position | undefined; purchases: ItemPurchase[] };

function windowOf({ kind, minute }: ItemPurchase): ClockWindow {
  if (kind === 'starting') return { from: undefined, to: 0 };
  // STRATZ gives boots only an average purchase time, so a boots row covers the whole game.
  if (minute === undefined) return { from: undefined, to: undefined };
  return { from: minute * 60, to: (minute + 1) * 60 };
}

export function toSlices({ heroId, patch, fetchedAt, position, purchases }: StratzAnswers): StatsSlice[] {
  return [
    {
      id: 'stratz/item-purchases',
      label: 'STRATZ item purchases',
      heroId,
      patch,
      fetchedAt,
      position,
      bracket: undefined,
      counts: 'matches',
      population: undefined,
      rows: purchases.map((purchase) => ({ item: purchase.item, window: windowOf(purchase), count: purchase.matches, wins: purchase.wins })),
    },
  ];
}
