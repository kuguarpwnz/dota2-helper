export type Phase = 'no-game' | 'hero-selection' | 'strategy-time' | 'pre-game' | 'in-progress' | 'post-game';

export type ItemSlots = {
  inventory: (string | null)[];
  backpack: (string | null)[];
  stash: (string | null)[];
  neutral: string | null;
};

export type SnapshotHero = {
  id: number;
  name: string;
  level: number;
  alive: boolean;
  respawnSeconds: number | undefined;
  buybackCost: number | undefined;
  buybackCooldown: number | undefined;
  hasScepter: boolean | undefined;
  hasShard: boolean | undefined;
};

export type Score = { kills: number; deaths: number; assists: number; lastHits: number; denies: number };

export type GsiSnapshot = {
  phase: Phase | undefined;
  matchId: string | undefined;
  clockTime: number | undefined;
  accountId: string | undefined;
  team: 'radiant' | 'dire' | undefined;
  hero: SnapshotHero | undefined;
  gold: number | undefined;
  netWorth: number | undefined;
  gpm: number | undefined;
  score: Score | undefined;
  items: ItemSlots | undefined;
};

export class GsiParseError extends Error {}

type JsonObject = Record<string, unknown>;

const PHASE_BY_GAME_STATE: Record<string, Phase> = {
  DOTA_GAMERULES_STATE_INIT: 'hero-selection',
  DOTA_GAMERULES_STATE_WAIT_FOR_PLAYERS_TO_LOAD: 'hero-selection',
  DOTA_GAMERULES_STATE_CUSTOM_GAME_SETUP: 'hero-selection',
  DOTA_GAMERULES_STATE_PLAYER_DRAFT: 'hero-selection',
  DOTA_GAMERULES_STATE_HERO_SELECTION: 'hero-selection',
  DOTA_GAMERULES_STATE_STRATEGY_TIME: 'strategy-time',
  DOTA_GAMERULES_STATE_TEAM_SHOWCASE: 'strategy-time',
  DOTA_GAMERULES_STATE_WAIT_FOR_MAP_TO_LOAD: 'strategy-time',
  DOTA_GAMERULES_STATE_PRE_GAME: 'pre-game',
  DOTA_GAMERULES_STATE_GAME_IN_PROGRESS: 'in-progress',
  DOTA_GAMERULES_STATE_POST_GAME: 'post-game',
  DOTA_GAMERULES_STATE_DISCONNECT: 'post-game',
};

const HERO_PREFIX = 'npc_dota_hero_';
const ITEM_PREFIX = 'item_';

export function isJsonObject(value: unknown): value is JsonObject {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function parseGsiPost(body: unknown): GsiSnapshot {
  if (!isJsonObject(body)) throw new GsiParseError('A GSI post must be a JSON object.');
  const map = asObject(body.map);
  const player = asObject(body.player);
  return {
    phase: map === undefined ? 'no-game' : phaseOf(map.game_state),
    matchId: asString(map?.matchid),
    clockTime: asNumber(map?.clock_time),
    accountId: asString(player?.accountid),
    team: player?.team_name === 'radiant' || player?.team_name === 'dire' ? player.team_name : undefined,
    hero: parseHero(asObject(body.hero)),
    gold: asNumber(player?.gold),
    netWorth: asNumber(player?.net_worth),
    gpm: asNumber(player?.gpm),
    score: parseScore(player),
    items: parseItems(asObject(body.items)),
  };
}

function phaseOf(gameState: unknown): Phase | undefined {
  return typeof gameState === 'string' && Object.hasOwn(PHASE_BY_GAME_STATE, gameState)
    ? PHASE_BY_GAME_STATE[gameState]
    : undefined;
}

function parseScore(player: JsonObject | undefined): Score | undefined {
  const kills = asNumber(player?.kills);
  const deaths = asNumber(player?.deaths);
  const assists = asNumber(player?.assists);
  const lastHits = asNumber(player?.last_hits);
  const denies = asNumber(player?.denies);
  if (kills === undefined || deaths === undefined || assists === undefined || lastHits === undefined || denies === undefined) {
    return undefined;
  }
  return { kills, deaths, assists, lastHits, denies };
}

function parseHero(hero: JsonObject | undefined): SnapshotHero | undefined {
  const id = asNumber(hero?.id);
  const name = withoutPrefix(hero?.name, HERO_PREFIX);
  const level = asNumber(hero?.level);
  const alive = hero?.alive;
  if (id === undefined || id <= 0 || name === undefined || level === undefined || typeof alive !== 'boolean') {
    return undefined;
  }
  return {
    id,
    name,
    level,
    alive,
    respawnSeconds: asNumber(hero?.respawn_seconds),
    buybackCost: asNumber(hero?.buyback_cost),
    buybackCooldown: asNumber(hero?.buyback_cooldown),
    hasScepter: asBoolean(hero?.aghanims_scepter),
    hasShard: asBoolean(hero?.aghanims_shard),
  };
}

function parseItems(items: JsonObject | undefined): ItemSlots | undefined {
  if (items === undefined) return undefined;
  const item = (key: string) => withoutPrefix(asObject(items[key])?.name, ITEM_PREFIX) ?? null;
  const range = (prefix: string, from: number, to: number) =>
    Array.from({ length: to - from }, (_, i) => item(`${prefix}${from + i}`));
  return {
    inventory: range('slot', 0, 6),
    backpack: range('slot', 6, 9),
    stash: range('stash', 0, 6),
    neutral: item('neutral0'),
  };
}

function asObject(value: unknown): JsonObject | undefined {
  return isJsonObject(value) ? value : undefined;
}

function asString(value: unknown): string | undefined {
  return typeof value === 'string' && value !== '' ? value : undefined;
}

function asNumber(value: unknown): number | undefined {
  return typeof value === 'number' && Number.isFinite(value) ? value : undefined;
}

function asBoolean(value: unknown): boolean | undefined {
  return typeof value === 'boolean' ? value : undefined;
}

function withoutPrefix(value: unknown, prefix: string): string | undefined {
  return typeof value === 'string' && value.startsWith(prefix) && value.length > prefix.length
    ? value.slice(prefix.length)
    : undefined;
}
