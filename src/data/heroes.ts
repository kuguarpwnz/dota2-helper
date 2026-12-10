import fs from 'node:fs';
import path from 'node:path';
import { isJsonObject } from '../gsi/snapshot.ts';

export type Hero = { id: number; name: string; displayName: string; aliases: string[]; image: string };

export const HEROES_URL = 'https://api.opendota.com/api/constants/heroes';
const IMAGE_BASE = 'https://cdn.cloudflare.steamstatic.com/apps/dota2/images/dota_react/heroes/';
const HERO_PREFIX = 'npc_dota_hero_';
const SHORT_NAME = /^[a-z0-9_]+$/;
const FRESH_FOR_MS = 7 * 24 * 60 * 60 * 1000;
const CACHE_FILE = 'heroes.json';

export function parseHeroes(raw: unknown): Hero[] {
  if (!isJsonObject(raw)) return [];
  const heroes: Hero[] = [];
  for (const entry of Object.values(raw)) {
    if (!isJsonObject(entry)) continue;
    const { id, name, localized_name: displayName, aliases } = entry;
    if (!Number.isInteger(id) || (id as number) <= 0) continue;
    if (typeof name !== 'string' || !name.startsWith(HERO_PREFIX)) continue;
    const shortName = name.slice(HERO_PREFIX.length);
    if (!SHORT_NAME.test(shortName) || typeof displayName !== 'string' || displayName === '') continue;
    heroes.push({
      id: id as number,
      name: shortName,
      displayName,
      aliases: Array.isArray(aliases) ? aliases.filter((alias): alias is string => typeof alias === 'string') : [],
      image: `${IMAGE_BASE}${shortName}.png`,
    });
  }
  return heroes.sort((a, b) => a.displayName.localeCompare(b.displayName));
}

export async function loadHeroes(options: {
  dir: string;
  fetchJson: (url: string) => Promise<unknown>;
  now: number;
  log: (line: string) => void;
}): Promise<Hero[]> {
  const { dir, fetchJson, now, log } = options;
  const cachePath = path.join(dir, CACHE_FILE);
  const cache = readCache(cachePath);
  if (cache !== undefined && now - cache.fetchedAt < FRESH_FOR_MS) return cache.heroes;

  const raw = await fetchJson(HEROES_URL).catch(() => undefined);
  const heroes = parseHeroes(raw);
  if (heroes.length > 0) {
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(cachePath, JSON.stringify({ fetchedAt: now, heroes: raw }));
    return heroes;
  }
  if (cache !== undefined) {
    log('Could not refresh the hero list from OpenDota, so the app uses the saved one.');
    return cache.heroes;
  }
  log('Could not load the hero list from OpenDota. Restart the app when you are online to pick enemy heroes.');
  return [];
}

function readCache(cachePath: string): { fetchedAt: number; heroes: Hero[] } | undefined {
  let raw: unknown;
  try {
    raw = JSON.parse(fs.readFileSync(cachePath, 'utf8'));
  } catch {
    return undefined;
  }
  if (!isJsonObject(raw) || typeof raw.fetchedAt !== 'number') return undefined;
  const heroes = parseHeroes(raw.heroes);
  return heroes.length === 0 ? undefined : { fetchedAt: raw.fetchedAt, heroes };
}
