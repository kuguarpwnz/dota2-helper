import fs from 'node:fs';
import path from 'node:path';
import { isJsonObject } from '../gsi/snapshot.ts';

export type ListSource = {
  dir: string;
  fetchJson: (url: string) => Promise<unknown>;
  now: number;
  log: (line: string) => void;
  patch?: string;
};

const WEEK_MS = 7 * 24 * 60 * 60 * 1000;

export async function loadCachedList<T>(
  source: ListSource,
  list: {
    file: string;
    url: string;
    parse: (raw: unknown) => T[];
    freshForMs?: number;
    staleLine?: string;
    missingLine?: string;
  },
): Promise<T[]> {
  const { dir, fetchJson, now, log, patch } = source;
  const cachePath = path.join(dir, list.file);
  const cache = readCache(cachePath, list.parse);
  if (cache !== undefined && cache.patch === patch && now - cache.fetchedAt < (list.freshForMs ?? WEEK_MS)) {
    return cache.entries;
  }

  const raw = await fetchJson(list.url).catch(() => undefined);
  const entries = list.parse(raw);
  if (entries.length > 0) {
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(cachePath, JSON.stringify({ fetchedAt: now, patch, raw }));
    return entries;
  }
  const line = cache === undefined ? list.missingLine : list.staleLine;
  if (line !== undefined) log(line);
  return cache?.entries ?? [];
}

type Cache<T> = { fetchedAt: number; patch: string | undefined; entries: T[] };

function readCache<T>(cachePath: string, parse: (raw: unknown) => T[]): Cache<T> | undefined {
  let cached: unknown;
  try {
    cached = JSON.parse(fs.readFileSync(cachePath, 'utf8'));
  } catch {
    return undefined;
  }
  if (!isJsonObject(cached) || typeof cached.fetchedAt !== 'number') return undefined;
  const entries = parse(cached.raw);
  const patch = typeof cached.patch === 'string' ? cached.patch : undefined;
  return entries.length === 0 ? undefined : { fetchedAt: cached.fetchedAt, patch, entries };
}
