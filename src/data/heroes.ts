import { isJsonObject } from '../gsi/snapshot.ts';
import { loadCachedList, type ListSource } from './cached-list.ts';

export type Hero = { id: number; name: string; displayName: string; aliases: string[]; image: string };

export const HEROES_URL = 'https://api.opendota.com/api/constants/heroes';
export const VALVE_HEROES_URL = 'https://www.dota2.com/datafeed/herolist?language=english';
const IMAGE_BASE = 'https://cdn.cloudflare.steamstatic.com/apps/dota2/images/dota_react/heroes/';
const HERO_PREFIX = 'npc_dota_hero_';
const SHORT_NAME = /^[a-z0-9_]+$/;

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

type ValveName = { id: number; displayName: string };

function parseValveHeroNames(raw: unknown): ValveName[] {
  const result = isJsonObject(raw) && isJsonObject(raw.result) ? raw.result : undefined;
  const heroes = isJsonObject(result?.data) ? result.data.heroes : undefined;
  if (!Array.isArray(heroes)) return [];
  return heroes.flatMap((entry): ValveName[] => {
    if (!isJsonObject(entry)) return [];
    const { id, name_loc: displayName } = entry;
    return typeof id === 'number' && Number.isInteger(id) && id > 0 && typeof displayName === 'string' && displayName !== ''
      ? [{ id, displayName }]
      : [];
  });
}

export async function loadHeroes(source: ListSource): Promise<Hero[]> {
  const [heroes, valveNames] = await Promise.all([
    loadCachedList(source, {
      file: 'heroes.json',
      url: HEROES_URL,
      parse: parseHeroes,
      staleLine: 'Could not refresh the hero list from OpenDota, so the app uses the saved one.',
      missingLine: 'Could not load the hero list from OpenDota. Restart the app when you are online to pick enemy heroes.',
    }),
    loadCachedList(source, { file: 'hero-names.json', url: VALVE_HEROES_URL, parse: parseValveHeroNames }),
  ]);
  const officialName = new Map(valveNames.map(({ id, displayName }) => [id, displayName]));
  return heroes
    .map((hero) => {
      const displayName = officialName.get(hero.id) ?? hero.displayName;
      return displayName === hero.displayName ? hero : { ...hero, displayName, aliases: [...hero.aliases, hero.displayName] };
    })
    .sort((a, b) => a.displayName.localeCompare(b.displayName));
}
