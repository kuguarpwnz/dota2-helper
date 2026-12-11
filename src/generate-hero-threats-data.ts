// Dev tool, not part of the running app. Fetches every hero's non-hidden abilities from
// OpenDota's constants and writes their real text (name, description, behavior, damage type,
// whether it pierces Black King Bar), the tags that can be read off that data mechanically (no
// judgment call: `channeled`, `magic_burst`, `physical_burst`), and the tags already assigned by
// the committed table. The
// committed tags are the baseline, already derived from this same real data — this file is
// for a review pass that only adds or fixes what the baseline got wrong or missed, reading the
// real description text, not a from-scratch re-tagging. See .claude/commands/regenerate-hero-threats.md.
import fs from 'node:fs';
import path from 'node:path';
import { parseHeroes } from './data/heroes.ts';
import { isJsonObject } from './gsi/snapshot.ts';
import { HERO_THREATS } from './algorithms/shared/hero-threats.ts';

const OUT_FILE = path.join(import.meta.dirname, '..', 'generated', 'hero-ability-data.json');

type Ability = {
  dname?: string;
  desc?: string;
  behavior?: string | string[];
  dmg_type?: string;
  bkbpierce?: string;
};

// Tags a plain field check can prove, with no reading comprehension involved.
export type StructuralTag = 'channeled' | 'magic_burst' | 'physical_burst';

const MAGIC_BURST_BEHAVIORS = new Set(['Unit Target', 'AOE', 'Point Target', 'No Target']);
const PHYSICAL_BURST_BEHAVIORS = new Set(['Unit Target', 'AOE', 'Point Target']);

function behaviorsOf(ability: Ability): string[] {
  const { behavior } = ability;
  return Array.isArray(behavior) ? behavior : behavior === undefined ? [] : [behavior];
}

function structuralTagsOf(ability: Ability): StructuralTag[] {
  const behaviors = behaviorsOf(ability);
  const active = !behaviors.includes('Passive');
  const tags: StructuralTag[] = [];
  if (behaviors.includes('Channeled')) tags.push('channeled');
  if (active && ability.dmg_type === 'Magical' && behaviors.some((behavior) => MAGIC_BURST_BEHAVIORS.has(behavior))) tags.push('magic_burst');
  if (active && ability.dmg_type === 'Physical' && behaviors.some((behavior) => PHYSICAL_BURST_BEHAVIORS.has(behavior))) tags.push('physical_burst');
  return tags;
}

async function fetchJson(url: string): Promise<unknown> {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`${url}: HTTP ${response.status}`);
  return response.json();
}

const [heroesRaw, heroAbilitiesRaw, abilitiesRaw] = await Promise.all([
  fetchJson('https://api.opendota.com/api/constants/heroes'),
  fetchJson('https://api.opendota.com/api/constants/hero_abilities'),
  fetchJson('https://api.opendota.com/api/constants/abilities'),
]);

const heroes = parseHeroes(heroesRaw);
if (heroes.length === 0) throw new Error('No heroes parsed from OpenDota constants.');
if (!isJsonObject(heroAbilitiesRaw) || !isJsonObject(abilitiesRaw)) throw new Error('Unexpected OpenDota response shape.');

const rows = heroes
  .map((hero) => {
    const entry = heroAbilitiesRaw[`npc_dota_hero_${hero.name}`];
    const abilityNames = isJsonObject(entry) && Array.isArray(entry.abilities) ? entry.abilities : [];
    const abilities = abilityNames.flatMap((abilityName) => {
      if (typeof abilityName !== 'string' || abilityName === 'generic_hidden') return [];
      const ability = abilitiesRaw[abilityName];
      if (!isJsonObject(ability)) return [];
      return [{
        name: abilityName,
        dname: typeof ability.dname === 'string' ? ability.dname : undefined,
        desc: typeof ability.desc === 'string' ? ability.desc : undefined,
        behavior: behaviorsOf(ability),
        dmgType: typeof ability.dmg_type === 'string' ? ability.dmg_type : undefined,
        // Whether this ability pierces Black King Bar's spell immunity - missing or unset means
        // it doesn't (OpenDota only sets this field to flag the exceptions, e.g. Black Hole).
        bkbPierces: ability.bkbpierce === 'Yes',
        structuralTags: structuralTagsOf(ability),
      }];
    });
    return { id: hero.id, name: hero.name, displayName: hero.displayName, currentTags: HERO_THREATS[hero.id] ?? [], abilities };
  })
  .sort((a, b) => a.id - b.id);

fs.mkdirSync(path.dirname(OUT_FILE), { recursive: true });
fs.writeFileSync(OUT_FILE, `${JSON.stringify(rows, undefined, 2)}\n`);
console.log(`Wrote ${rows.length} heroes (${rows.reduce((sum, row) => sum + row.abilities.length, 0)} abilities) to ${path.relative(process.cwd(), OUT_FILE)}`);
