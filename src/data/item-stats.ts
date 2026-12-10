import fs from 'node:fs';
import path from 'node:path';
import { isJsonObject } from '../gsi/snapshot.ts';
import type { Item } from './items.ts';

export type PopularityPhase = 'start' | 'early' | 'mid' | 'late';
export type ItemCount = { item: string; games: number };
export type ItemPopularity = Record<PopularityPhase, ItemCount[]>;
export type ItemTiming = { item: string; time: number; games: number; wins: number };

export type HeroItemStats = {
  heroId: number;
  patch: string;
  source: 'opendota';
  fetchedAt: number;
  popularity: ItemPopularity;
  timings: ItemTiming[];
};

export type StatsResult = { stats: HeroItemStats; fetched: boolean; refreshError?: string } | { error: string };

export type StatsSource = {
  dir: string;
  patch: string;
  items: Item[];
  fetchJson: (url: string) => Promise<unknown>;
  now: number;
};

export const popularityUrl = (heroId: number) => `https://api.opendota.com/api/heroes/${heroId}/itemPopularity`;
export const timingsUrl = (heroId: number) => `https://api.opendota.com/api/scenarios/itemTimings?hero_id=${heroId}`;

const SHORT_NAME = /^[a-z0-9_]+$/;
const FRESH_FOR_MS = 7 * 24 * 60 * 60 * 1000;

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
    timings.push({ item, time, games, wins });
  }
  return { timings: timings.sort((a, b) => a.time - b.time || b.games - a.games || a.item.localeCompare(b.item)) };
}

type RawStats = { fetchedAt: number; popularity: unknown; timings: unknown };

function parseStats(source: StatsSource, heroId: number, raw: RawStats): { stats: HeroItemStats } | { error: string } {
  const popularity = parseItemPopularity(raw.popularity, source.items);
  if ('error' in popularity) return { error: `${popularityUrl(heroId)} answered in an unexpected shape: ${popularity.error}.` };
  const timings = parseItemTimings(raw.timings);
  if ('error' in timings) return { error: `${timingsUrl(heroId)} answered in an unexpected shape: ${timings.error}.` };
  return {
    stats: {
      heroId,
      patch: source.patch,
      source: 'opendota',
      fetchedAt: raw.fetchedAt,
      popularity: popularity.popularity,
      timings: timings.timings,
    },
  };
}

export async function loadHeroItemStats(source: StatsSource, heroId: number): Promise<StatsResult> {
  const cachePath = path.join(source.dir, 'item-stats', 'opendota', source.patch, `${heroId}.json`);
  const cached = readCache(cachePath);
  const fromCache = cached === undefined ? undefined : parseStats(source, heroId, cached);
  const saved = fromCache !== undefined && 'stats' in fromCache ? fromCache.stats : undefined;
  if (saved !== undefined && source.now - saved.fetchedAt < FRESH_FOR_MS) return { stats: saved, fetched: false };
  const failed = (error: string): StatsResult =>
    saved === undefined ? { error } : { stats: saved, fetched: false, refreshError: error };

  let raw: RawStats;
  try {
    const [popularity, timings] = await Promise.all([source.fetchJson(popularityUrl(heroId)), source.fetchJson(timingsUrl(heroId))]);
    raw = { fetchedAt: source.now, popularity, timings };
  } catch (error) {
    return failed(error instanceof Error ? error.message : String(error));
  }
  const result = parseStats(source, heroId, raw);
  if ('error' in result) return failed(result.error);
  fs.mkdirSync(path.dirname(cachePath), { recursive: true });
  fs.writeFileSync(cachePath, JSON.stringify(raw));
  return { stats: result.stats, fetched: true };
}

function readCache(cachePath: string): RawStats | undefined {
  let cached: unknown;
  try {
    cached = JSON.parse(fs.readFileSync(cachePath, 'utf8'));
  } catch {
    return undefined;
  }
  return isJsonObject(cached) && typeof cached.fetchedAt === 'number'
    ? { fetchedAt: cached.fetchedAt, popularity: cached.popularity, timings: cached.timings }
    : undefined;
}

export type ItemStatsStore = {
  request(heroId: number): void;
  get(heroId: number): HeroItemStats | undefined;
  loaded(): HeroItemStats[];
  retryFailed(): void;
};

type HeroEntry = { kind: 'loading' } | { kind: 'loaded'; stats: HeroItemStats } | { kind: 'failed' };

export function createItemStatsStore(options: {
  source: Omit<StatsSource, 'now'>;
  heroName: (heroId: number) => string;
  log: (line: string) => void;
}): ItemStatsStore {
  const { source, heroName, log } = options;
  const heroes = new Map<number, HeroEntry>();
  return {
    request(heroId) {
      if (heroes.has(heroId)) return;
      heroes.set(heroId, { kind: 'loading' });
      void loadHeroItemStats({ ...source, now: Date.now() }, heroId)
        .catch((error: unknown): StatsResult => ({ error: error instanceof Error ? error.message : String(error) }))
        .then((result) => {
          if ('error' in result) {
            heroes.set(heroId, { kind: 'failed' });
            log(`Could not load item stats for ${heroName(heroId)} from OpenDota: ${result.error}`);
            return;
          }
          heroes.set(heroId, { kind: 'loaded', stats: result.stats });
          if (result.refreshError !== undefined) {
            log(`Could not refresh item stats for ${heroName(heroId)} from OpenDota, so the app uses the saved ones: ${result.refreshError}`);
          } else if (result.fetched) log(`Loaded item stats for ${heroName(heroId)} from OpenDota (patch ${source.patch}).`);
        });
    },
    get(heroId) {
      const entry = heroes.get(heroId);
      return entry?.kind === 'loaded' ? entry.stats : undefined;
    },
    loaded() {
      return [...heroes.values()].flatMap((entry) => (entry.kind === 'loaded' ? [entry.stats] : []));
    },
    retryFailed() {
      for (const [heroId, entry] of heroes) if (entry.kind === 'failed') heroes.delete(heroId);
    },
  };
}
