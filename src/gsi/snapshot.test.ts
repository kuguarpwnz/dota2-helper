import { test } from 'node:test';
import assert from 'node:assert/strict';
import { GsiParseError, parseGsiPost } from './snapshot.ts';

test('maps a full in-progress post', () => {
  const snapshot = parseGsiPost({
    provider: { name: 'Dota 2', appid: 570 },
    map: { matchid: '8123456789', clock_time: 754, game_state: 'DOTA_GAMERULES_STATE_GAME_IN_PROGRESS' },
    player: { accountid: '39734273', steamid: '76561198000000001', name: 'someone', team_name: 'dire', gold: 812, gpm: 455, net_worth: 6420,
      kills: 3, deaths: 5, assists: 9, last_hits: 140, denies: 12 },
    hero: { id: 1, name: 'npc_dota_hero_antimage', level: 11, alive: false, respawn_seconds: 23, buyback_cost: 1180,
      buyback_cooldown: 0, aghanims_scepter: false, aghanims_shard: true },
    items: {
      slot0: { name: 'item_power_treads' },
      slot1: { name: 'item_bfury' },
      slot2: { name: 'empty' },
      slot3: { name: 'item_magic_wand', charges: 12 },
      slot6: { name: 'item_branches' },
      stash1: { name: 'item_ward_observer', charges: 2 },
      neutral0: { name: 'item_broom_handle' },
    },
  });

  assert.deepEqual(snapshot, {
    phase: 'in-progress',
    matchId: '8123456789',
    clockTime: 754,
    accountId: '39734273',
    team: 'dire',
    hero: {
      id: 1,
      name: 'antimage',
      level: 11,
      alive: false,
      respawnSeconds: 23,
      buybackCost: 1180,
      buybackCooldown: 0,
      hasScepter: false,
      hasShard: true,
    },
    gold: 812,
    netWorth: 6420,
    gpm: 455,
    score: { kills: 3, deaths: 5, assists: 9, lastHits: 140, denies: 12 },
    items: {
      inventory: ['power_treads', 'bfury', null, 'magic_wand', null, null],
      backpack: ['branches', null, null],
      stash: [null, 'ward_observer', null, null, null, null],
      neutral: 'broom_handle',
    },
  });
});

test('a provider-only main-menu post is no-game with every other field undefined', () => {
  const snapshot = parseGsiPost({ provider: { name: 'Dota 2' }, auth: { token: 'x' } });

  assert.deepEqual(Object.entries(snapshot).filter(([, value]) => value !== undefined), [['phase', 'no-game']]);
});

test('hero selection without a hero block parses with no hero and no items', () => {
  const snapshot = parseGsiPost({
    map: { matchid: '8123456789', clock_time: -150, game_state: 'DOTA_GAMERULES_STATE_HERO_SELECTION' },
    player: { team_name: 'radiant', gold: 600 },
  });

  assert.equal(snapshot.phase, 'hero-selection');
  assert.equal(snapshot.clockTime, -150);
  assert.equal(snapshot.team, 'radiant');
  assert.equal(snapshot.hero, undefined);
  assert.equal(snapshot.items, undefined);
});

test('an unknown game_state and odd field types become undefined', () => {
  const snapshot = parseGsiPost({
    map: { matchid: 42, clock_time: '12', game_state: 'DOTA_GAMERULES_STATE_SOMETHING_NEW' },
    player: { gold: null, team_name: 'neutral', kills: '3', deaths: 0, assists: 0, last_hits: 0, denies: 0 },
    hero: { id: 1, name: 'antimage', level: 3, alive: true },
    items: 'nope',
  });

  assert.equal(snapshot.phase, undefined);
  assert.equal(snapshot.matchId, undefined);
  assert.equal(snapshot.clockTime, undefined);
  assert.equal(snapshot.gold, undefined);
  assert.equal(snapshot.team, undefined);
  assert.equal(snapshot.score, undefined);
  assert.equal(snapshot.hero, undefined);
  assert.equal(snapshot.items, undefined);
  assert.equal(parseGsiPost({ map: { game_state: 'constructor' } }).phase, undefined);
});

test('wrong types in the respawn, buyback, and Aghanim fields become undefined and keep the hero', () => {
  const { hero } = parseGsiPost({
    hero: { id: 1, name: 'npc_dota_hero_antimage', level: 4, alive: true, respawn_seconds: '12', buyback_cost: null,
      buyback_cooldown: '0', aghanims_scepter: 1, aghanims_shard: 'true' },
  });

  assert.deepEqual(hero, {
    id: 1,
    name: 'antimage',
    level: 4,
    alive: true,
    respawnSeconds: undefined,
    buybackCost: undefined,
    buybackCooldown: undefined,
    hasScepter: undefined,
    hasShard: undefined,
  });
});

test('a body that is not an object throws GsiParseError', () => {
  for (const body of [null, 'text', 5, [], undefined]) {
    assert.throws(() => parseGsiPost(body), GsiParseError);
  }
});
