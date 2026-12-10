import { test } from 'node:test';
import assert from 'node:assert/strict';
import { scrubPost } from './recorder.ts';

const personal = { steamid: '76561198000000001', accountid: '39734273', name: 'someone' };

test('scrubPost removes auth and every personal player field, including in previously and added', () => {
  const raw = {
    auth: { token: 'secret' },
    map: { matchid: '8123456789', game_state: 'DOTA_GAMERULES_STATE_GAME_IN_PROGRESS' },
    player: { ...personal, gold: 600 },
    hero: { name: 'npc_dota_hero_antimage' },
    previously: { player: { ...personal, gold: 500 } },
    added: { player: { steamid: true, accountid: true, name: true } },
  };

  const text = JSON.stringify(scrubPost(raw, new Map()));

  for (const forbidden of ['auth', 'secret', 'steamid', 'accountid', '"name":true', 'someone', '39734273', '76561198000000001', '8123456789']) {
    assert.ok(!text.includes(forbidden), `scrubbed post still contains ${forbidden}: ${text}`);
  }
  assert.ok(text.includes('npc_dota_hero_antimage'), 'hero name is kept');
  assert.ok(text.includes('"gold":600'), 'non-personal player fields are kept');
  assert.deepEqual(raw.player, { ...personal, gold: 600 }, 'the input is not mutated');
});

test('scrubPost keeps match IDs distinct and stable, and keeps "0"', () => {
  const matchIds = new Map<string, string>();
  const matchIdOf = (matchid: string) => (scrubPost({ map: { matchid } }, matchIds) as { map: { matchid: string } }).map.matchid;

  assert.deepEqual(
    ['8123456789', '8123456789', '0', '8999999999', '8123456789'].map(matchIdOf),
    ['1000000001', '1000000001', '0', '1000000002', '1000000001'],
  );
  assert.deepEqual(
    scrubPost({ previously: { map: { matchid: '8999999999' } } }, matchIds),
    { previously: { map: { matchid: '1000000002' } } },
  );
});
