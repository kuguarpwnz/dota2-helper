import fs from 'node:fs';
import path from 'node:path';
import { isJsonObject } from '../gsi/snapshot.ts';

export type ListSource = {
  dir: string;
  fetchJson: (url: string) => Promise<unknown>;
  now: number;
  log: (line: string) => void;
};

const FRESH_FOR_MS = 7 * 24 * 60 * 60 * 1000;

export async function loadCachedList<T>(
  source: ListSource,
  list: { file: string; url: string; parse: (raw: unknown) => T[]; staleLine?: string; missingLine?: string },
): Promise<T[]> {
  const { dir, fetchJson, now, log } = source;
  const cachePath = path.join(dir, list.file);
  const cache = readCache(cachePath, list.parse);
  if (cache !== undefined && now - cache.fetchedAt < FRESH_FOR_MS) return cache.entries;

  const raw = await fetchJson(list.url).catch(() => undefined);
  const entries = list.parse(raw);
  if (entries.length > 0) {
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(cachePath, JSON.stringify({ fetchedAt: now, raw }));
    return entries;
  }
  const line = cache === undefined ? list.missingLine : list.staleLine;
  if (line !== undefined) log(line);
  return cache?.entries ?? [];
}

function readCache<T>(cachePath: string, parse: (raw: unknown) => T[]): { fetchedAt: number; entries: T[] } | undefined {
  let cached: unknown;
  try {
    cached = JSON.parse(fs.readFileSync(cachePath, 'utf8'));
  } catch {
    return undefined;
  }
  if (!isJsonObject(cached) || typeof cached.fetchedAt !== 'number') return undefined;
  const entries = parse(cached.raw);
  return entries.length === 0 ? undefined : { fetchedAt: cached.fetchedAt, entries };
}
