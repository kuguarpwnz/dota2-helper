import fs from 'node:fs';
import path from 'node:path';
import { isJsonObject } from '../../gsi/snapshot.ts';
import type { ProviderContext, ProviderResult, StatsProvider, StatsRequest } from '../../stats/provider.ts';
import type { StatsSlice } from '../../stats/slice.ts';
import { toSlices } from './adapter.ts';
import { parseItemPopularity, parseItemTimings } from './parse.ts';

export const popularityUrl = (heroId: number) => `https://api.opendota.com/api/heroes/${heroId}/itemPopularity`;
export const timingsUrl = (heroId: number) => `https://api.opendota.com/api/scenarios/itemTimings?hero_id=${heroId}`;

const FRESH_FOR_MS = 7 * 24 * 60 * 60 * 1000;

type RawAnswers = { fetchedAt: number; popularity: unknown; timings: unknown };
type Parsed = { slices: StatsSlice[]; fetchedAt: number };

function parseAnswers(context: ProviderContext, heroId: number, patch: string, raw: RawAnswers): Parsed | { error: string } {
  const popularity = parseItemPopularity(raw.popularity, context.items);
  if ('error' in popularity) return { error: `${popularityUrl(heroId)} answered in an unexpected shape: ${popularity.error}.` };
  const timings = parseItemTimings(raw.timings);
  if ('error' in timings) return { error: `${timingsUrl(heroId)} answered in an unexpected shape: ${timings.error}.` };
  const { fetchedAt } = raw;
  return { fetchedAt, slices: toSlices({ heroId, patch, fetchedAt, popularity: popularity.popularity, timings: timings.timings }) };
}

async function load({ heroId, patch }: StatsRequest, context: ProviderContext): Promise<ProviderResult> {
  const cachePath = path.join(context.dir, 'item-stats', 'opendota', patch, `${heroId}.json`);
  const cached = readCache(cachePath);
  const fromCache = cached === undefined ? undefined : parseAnswers(context, heroId, patch, cached);
  const saved = fromCache !== undefined && 'slices' in fromCache ? fromCache : undefined;
  if (saved !== undefined && context.now - saved.fetchedAt < FRESH_FOR_MS) return { slices: saved.slices, fetched: false };
  const failed = (error: string): ProviderResult =>
    saved === undefined ? { error } : { slices: saved.slices, fetched: false, refreshError: error };

  let raw: RawAnswers;
  try {
    const [popularity, timings] = await Promise.all([context.fetchJson(popularityUrl(heroId)), context.fetchJson(timingsUrl(heroId))]);
    raw = { fetchedAt: context.now, popularity, timings };
  } catch (error) {
    return failed(error instanceof Error ? error.message : String(error));
  }
  const result = parseAnswers(context, heroId, patch, raw);
  if ('error' in result) return failed(result.error);
  fs.mkdirSync(path.dirname(cachePath), { recursive: true });
  fs.writeFileSync(cachePath, JSON.stringify(raw));
  return { slices: result.slices, fetched: true };
}

function readCache(cachePath: string): RawAnswers | undefined {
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

export const opendota: StatsProvider = { id: 'opendota', name: 'OpenDota', load };
