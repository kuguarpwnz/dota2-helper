import { isJsonObject } from '../gsi/snapshot.ts';
import { loadCachedList, type ListSource } from './cached-list.ts';

export const PATCH_URL = 'https://api.opendota.com/api/constants/patch';
const PATCH_NAME = /^[0-9]+\.[0-9]+[a-z]?$/;
const HOUR_MS = 60 * 60 * 1000;

export function parsePatches(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  return raw.flatMap((entry) => (isJsonObject(entry) && typeof entry.name === 'string' && PATCH_NAME.test(entry.name) ? [entry.name] : []));
}

export async function loadPatch(source: ListSource): Promise<string | undefined> {
  const patches = await loadCachedList(source, {
    file: 'patch.json',
    url: PATCH_URL,
    parse: parsePatches,
    freshForMs: HOUR_MS,
    missingLine: 'Could not load the current patch from OpenDota. Item statistics load after you restart the app online.',
  });
  return patches.at(-1);
}
