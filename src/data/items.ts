import { isJsonObject } from '../gsi/snapshot.ts';
import { loadCachedList, type ListSource } from './cached-list.ts';

export type Item = { id: number; name: string; displayName: string; cost: number | undefined; image: string; components: string[] };

export const ITEMS_URL = 'https://api.opendota.com/api/constants/items';
export const ITEM_IMAGE_BASE = 'https://cdn.cloudflare.steamstatic.com/apps/dota2/images/dota_react/items/';
const SHORT_NAME = /^[a-z0-9_]+$/;

export function itemImage(name: string): string {
  return `${ITEM_IMAGE_BASE}${name.startsWith('recipe_') ? 'recipe' : name}.png`;
}

export function parseItems(raw: unknown): Item[] {
  if (!isJsonObject(raw)) return [];
  const items: Item[] = [];
  for (const [name, entry] of Object.entries(raw)) {
    if (!SHORT_NAME.test(name) || !isJsonObject(entry)) continue;
    const { id, dname: displayName, cost, components } = entry;
    if (typeof id !== 'number' || !Number.isInteger(id) || id <= 0 || typeof displayName !== 'string' || displayName === '') continue;
    items.push({
      id,
      name,
      displayName,
      cost: typeof cost === 'number' && Number.isFinite(cost) ? cost : undefined,
      image: itemImage(name),
      components: Array.isArray(components)
        ? components.filter((component): component is string => typeof component === 'string' && SHORT_NAME.test(component))
        : [],
    });
  }
  return items;
}

export function loadItems(source: ListSource): Promise<Item[]> {
  return loadCachedList(source, {
    file: 'items.json',
    url: ITEMS_URL,
    parse: parseItems,
    staleLine: 'Could not refresh the item list from OpenDota, so the app uses the saved one.',
    missingLine: 'Could not load the item list from OpenDota. Item names on the phone fall back to their short names.',
  });
}
