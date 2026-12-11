import type { DataSource, Position } from '../match-setup/match-setup.ts';

export type Bracket = 'herald-guardian' | 'crusader-archon' | 'legend-ancient' | 'divine-immortal';

export type ClockWindow = { from: number | undefined; to: number | undefined };

export type ItemPurchaseRow = { item: string; window: ClockWindow; count: number; wins: number | undefined };

// id and label name the data for logs and credits in reasons. Algorithms pick slices by what they cover, never by these.
export type StatsSlice = {
  id: string;
  label: string;
  heroId: number;
  patch: string;
  fetchedAt: number;
  position: Position | undefined;
  // The rank groups the numbers come from. Undefined means every rank.
  brackets: Bracket[] | undefined;
  counts: 'matches' | 'purchases';
  population: number | undefined;
  rows: ItemPurchaseRow[];
};

// Restricts slices to one provider's own, by your explicit choice, not by what an algorithm would otherwise pick.
// "auto" returns every slice unchanged, so an algorithm's own selection still runs across all of them.
// A pick with nothing loaded for it falls back to every slice too, so losing a STRATZ token after pinning
// "stratz" degrades to the normal pick instead of silently emptying the build.
export function filterByDataSource(slices: StatsSlice[], dataSource: DataSource): StatsSlice[] {
  if (dataSource === 'auto') return slices;
  const chosen = slices.filter((slice) => slice.id.startsWith(dataSource + '/'));
  return chosen.length > 0 ? chosen : slices;
}
