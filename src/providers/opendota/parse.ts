import type { Item } from '../../data/items.ts';
import { isJsonObject } from '../../gsi/snapshot.ts';

export type PopularityPhase = 'start' | 'early' | 'mid' | 'late';
export type ItemCount = { item: string; games: number };
export type ItemPopularity = Record<PopularityPhase, ItemCount[]>;
export type ItemTiming = { item: string; time: number; games: number; wins: number };

export const TIMING_BUCKET_ENDS = [450, 600, 720, 900, 1200, 1500, 1800];

const SHORT_NAME = /^[a-z0-9_]+$/;

class ShapeError extends Error {}

function toCount(value: unknown): number | undefined {
  const count = typeof value === 'string' && /^\d+$/.test(value) ? Number(value) : value;
  return typeof count === 'number' && Number.isSafeInteger(count) && count >= 0 ? count : undefined;
}

export function parseItemPopularity(raw: unknown, items: Item[]): { popularity: ItemPopularity } | { error: string } {
  if (!isJsonObject(raw)) return { error: 'the answer is not an object' };
  const nameById = new Map(items.map((item) => [item.id, item.name]));
  const phase = (name: PopularityPhase): ItemCount[] => {
    const key = `${name}_game_items`;
    const counts = raw[key];
    if (!isJsonObject(counts)) throw new ShapeError(`${key} is missing or not an object`);
    return Object.entries(counts)
      .flatMap(([id, value]) => {
        const games = toCount(value);
        if (games === undefined) throw new ShapeError(`${key}["${id}"] is not a count`);
        const item = nameById.get(Number(id));
        return item === undefined ? [] : [{ item, games }];
      })
      .sort((a, b) => b.games - a.games || a.item.localeCompare(b.item));
  };
  try {
    return { popularity: { start: phase('start'), early: phase('early'), mid: phase('mid'), late: phase('late') } };
  } catch (error) {
    if (error instanceof ShapeError) return { error: error.message };
    throw error;
  }
}

export function parseItemTimings(raw: unknown): { timings: ItemTiming[] } | { error: string } {
  if (!Array.isArray(raw)) return { error: 'the answer is not a list' };
  const timings: ItemTiming[] = [];
  for (const [index, row] of raw.entries()) {
    const item = isJsonObject(row) && typeof row.item === 'string' && SHORT_NAME.test(row.item) ? row.item : undefined;
    const time = isJsonObject(row) ? toCount(row.time) : undefined;
    const games = isJsonObject(row) ? toCount(row.games) : undefined;
    const wins = isJsonObject(row) ? toCount(row.wins) : undefined;
    if (item === undefined || time === undefined || games === undefined || wins === undefined) {
      return { error: `row ${index} is not { item, time, games, wins }` };
    }
    if (!TIMING_BUCKET_ENDS.includes(time)) return { error: `row ${index} has time ${time}, which is not a known bucket end` };
    timings.push({ item, time, games, wins });
  }
  return { timings: timings.sort((a, b) => a.time - b.time || b.games - a.games || a.item.localeCompare(b.item)) };
}
