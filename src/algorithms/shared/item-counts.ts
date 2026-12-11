import type { Position } from '../../match-setup/match-setup.ts';
import type { StatsSlice } from '../../stats/slice.ts';

// Below this share of the top item's count, an item is noise, not a real pattern. An absolute count would
// work for a small sample but let through hundreds of one-off purchases once a hero has tens of thousands of games.
export const MIN_SHARE = 0.05;

// Bought again and again or used up, so owning one never means a real item pick was made.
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

// Of every slice that actually counts matches, the one for your position if there is one,
// otherwise the one with the most games behind it.
export function chooseSlice(slices: StatsSlice[], position: Position | undefined): StatsSlice | undefined {
  const total = (slice: StatsSlice) => slice.rows.reduce((sum, row) => sum + row.count, 0);
  const fits = (slice: StatsSlice) => (position !== undefined && slice.position === position ? 1 : 0);
  const usable = slices.filter((slice) => slice.counts === 'matches' && slice.rows.length > 0);
  return usable.toSorted((a, b) => fits(b) - fits(a) || total(b) - total(a))[0];
}

export type ItemCounts = Map<string, { count: number; points: { minute: number; count: number }[] }>;

// How many times each item was bought in this slice, and when, excluding starting items and consumables.
export function countItems(slice: StatsSlice): ItemCounts {
  const byItem: ItemCounts = new Map();
  for (const row of slice.rows) {
    if (isStarting(row) || CONSUMABLES.has(row.item)) continue;
    const entry = byItem.get(row.item) ?? { count: 0, points: [] };
    entry.count += row.count;
    if (row.window.from !== undefined || row.window.to !== undefined) entry.points.push({ minute: Math.floor((row.window.from ?? 0) / 60), count: row.count });
    byItem.set(row.item, entry);
  }
  return byItem;
}

// This item's count as a share of the slice's single most-bought item; 0 if it was never bought.
export function shareOf(counts: ItemCounts, item: string): number {
  const top = Math.max(0, ...[...counts.values()].map((entry) => entry.count));
  return top === 0 ? 0 : (counts.get(item)?.count ?? 0) / top;
}
