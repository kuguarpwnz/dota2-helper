import { after, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { HEROES_URL, loadHeroes, parseHeroes, VALVE_HEROES_URL, type Hero } from './heroes.ts';

const DAY_MS = 24 * 60 * 60 * 1000;
const IMAGE_BASE = 'https://cdn.cloudflare.steamstatic.com/apps/dota2/images/dota_react/heroes/';
const NO_HEROES_LINE = 'Could not load the hero list from OpenDota. Restart the app when you are online to pick enemy heroes.';

const OPENDOTA_HEROES = {
  '1': { id: 1, name: 'npc_dota_hero_antimage', localized_name: 'Anti-Mage', aliases: ['am', 'wei'], img: '/apps/x.png' },
  '2': { id: 2, name: 'npc_dota_hero_axe', localized_name: 'Axe', aliases: [] },
  '5': { id: 5, name: 'npc_dota_hero_crystal_maiden', localized_name: 'Crystal Maiden', aliases: ['cm', 7] },
};
const ANTI_MAGE: Hero = { id: 1, name: 'antimage', displayName: 'Anti-Mage', aliases: ['am', 'wei'], image: `${IMAGE_BASE}antimage.png` };
const OTHER_HEROES = { '3': { id: 3, name: 'npc_dota_hero_bane', localized_name: 'Bane', aliases: [] } };

const offline = () => Promise.reject(new Error('offline'));
const dirs: string[] = [];
after(() => {
  for (const dir of dirs) fs.rmSync(dir, { recursive: true, force: true });
});

function tempDir(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'dota2-helper-heroes-test-'));
  dirs.push(dir);
  return dir;
}

function writeCache(dir: string, fetchedAt: number, heroes: unknown): void {
  fs.writeFileSync(path.join(dir, 'heroes.json'), JSON.stringify({ fetchedAt, raw: heroes }));
}

async function load(
  dir: string,
  now: number,
  fetchJson: (url: string) => Promise<unknown>,
  valve: () => Promise<unknown> = offline,
) {
  const fetched: string[] = [];
  const lines: string[] = [];
  const heroes = await loadHeroes({
    dir,
    now,
    log: (line) => lines.push(line),
    fetchJson: (url) => {
      if (url === VALVE_HEROES_URL) return valve();
      fetched.push(url);
      return fetchJson(url);
    },
  });
  return { heroes, fetched, lines };
}

const names = (heroes: Hero[]) => heroes.map((hero) => hero.displayName);

describe('parseHeroes', () => {
  test('strips the hero prefix, builds the portrait URL, and sorts by display name', () => {
    const heroes = parseHeroes({ '5': OPENDOTA_HEROES['5'], '2': OPENDOTA_HEROES['2'], '1': OPENDOTA_HEROES['1'] });
    assert.deepEqual(heroes[0], ANTI_MAGE);
    assert.deepEqual(names(heroes), ['Anti-Mage', 'Axe', 'Crystal Maiden']);
    assert.deepEqual(heroes[2].aliases, ['cm']);
    assert.equal(heroes[2].image, `${IMAGE_BASE}crystal_maiden.png`);
  });

  test('skips malformed entries', () => {
    const heroes = parseHeroes({
      ...OPENDOTA_HEROES,
      a: null,
      b: { id: '9', name: 'npc_dota_hero_lina', localized_name: 'Lina' },
      c: { id: 10, name: 'lina', localized_name: 'Lina' },
      d: { id: 11, name: 'npc_dota_hero_lion' },
      e: { id: 12, name: 'npc_dota_hero_../x', localized_name: 'Bad' },
      f: { id: 0, name: 'npc_dota_hero_sven', localized_name: 'Sven' },
    });
    assert.deepEqual(names(heroes), ['Anti-Mage', 'Axe', 'Crystal Maiden']);
    assert.deepEqual(parseHeroes('not heroes'), []);
  });
});

describe('loadHeroes', () => {
  const now = 1_800_000_000_000;

  test('uses a fresh cache without fetching', async () => {
    const dir = tempDir();
    writeCache(dir, now - 6 * DAY_MS, OPENDOTA_HEROES);

    const { heroes, fetched } = await load(dir, now, () => Promise.resolve(OTHER_HEROES));

    assert.deepEqual(names(heroes), ['Anti-Mage', 'Axe', 'Crystal Maiden']);
    assert.deepEqual(fetched, []);
  });

  test('refreshes a stale cache from OpenDota and rewrites the file', async () => {
    const dir = tempDir();
    writeCache(dir, now - 8 * DAY_MS, OPENDOTA_HEROES);

    const { heroes, fetched } = await load(dir, now, () => Promise.resolve(OTHER_HEROES));
    const again = await load(dir, now + DAY_MS, offline);

    assert.deepEqual(fetched, [HEROES_URL]);
    assert.deepEqual(names(heroes), ['Bane']);
    assert.deepEqual(names(again.heroes), ['Bane']);
    assert.deepEqual(again.fetched, []);
  });

  test('falls back to a stale cache when the fetch fails', async () => {
    const dir = tempDir();
    writeCache(dir, now - 30 * DAY_MS, OPENDOTA_HEROES);

    const { heroes, fetched, lines } = await load(dir, now, offline);

    assert.deepEqual(fetched, [HEROES_URL]);
    assert.deepEqual(names(heroes), ['Anti-Mage', 'Axe', 'Crystal Maiden']);
    assert.ok(!lines.includes(NO_HEROES_LINE));
  });

  test('with no cache and a failing fetch, returns no heroes and logs why', async () => {
    const dir = path.join(tempDir(), 'missing');

    const { heroes, lines } = await load(dir, now, offline);

    assert.deepEqual(heroes, []);
    assert.deepEqual(lines, [NO_HEROES_LINE]);
  });

  test('fetches and saves the list when there is no cache', async () => {
    const dir = path.join(tempDir(), 'missing');

    const { heroes } = await load(dir, now, () => Promise.resolve(OPENDOTA_HEROES));
    const again = await load(dir, now, offline);

    assert.deepEqual(heroes[0], ANTI_MAGE);
    assert.deepEqual(again.heroes, heroes);
    assert.deepEqual(again.fetched, []);
  });
});

describe('official hero names from Valve', () => {
  const now = 1_800_000_000_000;
  const OPENDOTA = {
    '1': OPENDOTA_HEROES['1'],
    '76': { id: 76, name: 'npc_dota_hero_obsidian_destroyer', localized_name: 'Outworld Devourer', aliases: ['od'] },
    '150': { id: 150, name: 'npc_dota_hero_bex', localized_name: 'Bex', aliases: [] },
  };
  const valveFeed = (heroes: unknown[]) => () => Promise.resolve({ result: { data: { heroes } } });
  const VALVE = valveFeed([
    { id: 1, name: 'npc_dota_hero_antimage', name_loc: 'Anti-Mage', image: 'https://evil.example/x.png' },
    { id: 76, name: 'npc_dota_hero_obsidian_destroyer', name_loc: 'Outworld Destroyer' },
    { id: 150, name: 'npc_dota_hero_bex', name_loc: 'Bex & Bogg' },
  ]);
  const byId = (heroes: Hero[], id: number) => heroes.find((hero) => hero.id === id);

  test('renames heroes to their Valve names, keeps the OpenDota name as a search alias, and keeps them after going offline', async () => {
    const dir = tempDir();

    const { heroes, lines } = await load(dir, now, () => Promise.resolve(OPENDOTA), VALVE);
    const again = await load(dir, now, offline);

    assert.deepEqual(names(heroes), ['Anti-Mage', 'Bex & Bogg', 'Outworld Destroyer']);
    assert.deepEqual(byId(heroes, 150)?.aliases, ['Bex']);
    assert.deepEqual(byId(heroes, 76)?.aliases, ['od', 'Outworld Devourer']);
    assert.deepEqual(byId(heroes, 1), ANTI_MAGE);
    assert.equal(byId(heroes, 150)?.image, `${IMAGE_BASE}bex.png`);
    assert.deepEqual(again.heroes, heroes);
    assert.deepEqual(lines, []);
  });

  test('a failed Valve fetch keeps the OpenDota names and logs nothing', async () => {
    const { heroes, lines } = await load(tempDir(), now, () => Promise.resolve(OPENDOTA), offline);

    assert.deepEqual(names(heroes), ['Anti-Mage', 'Bex', 'Outworld Devourer']);
    assert.deepEqual(byId(heroes, 150)?.aliases, []);
    assert.deepEqual(lines, []);
  });

  test('ignores malformed Valve entries', async () => {
    const malformed = valveFeed([
      null,
      { id: '150', name_loc: 'Bex & Bogg' },
      { id: 150.5, name_loc: 'Half' },
      { id: 76, name_loc: '' },
      { id: 76, name_loc: 7 },
      { id: 1, name_loc: 'Anti-Mage' },
    ]);

    const { heroes } = await load(tempDir(), now, () => Promise.resolve(OPENDOTA), malformed);
    const notAFeed = await load(tempDir(), now, () => Promise.resolve(OPENDOTA), () => Promise.resolve({ result: { data: { heroes: 'x' } } }));

    assert.deepEqual(names(heroes), ['Anti-Mage', 'Bex', 'Outworld Devourer']);
    assert.deepEqual(names(notAFeed.heroes), ['Anti-Mage', 'Bex', 'Outworld Devourer']);
  });
});
