import { isJsonObject } from '../gsi/snapshot.ts';

export type Position = 1 | 2 | 3 | 4 | 5;
export type EnemyPick = { heroId: number; position: Position | null };
export type MatchSetup = { matchId: string | undefined; myPosition: Position | null; enemies: EnemyPick[] };
export type SetupAction =
  | { kind: 'set-my-position'; position: Position | null }
  | { kind: 'add-enemy'; heroId: number }
  | { kind: 'remove-enemy'; heroId: number }
  | { kind: 'set-enemy-position'; heroId: number; position: Position | null }
  | { kind: 'clear-enemies' };
export type SetupContext = { heroIds: Set<number>; myHeroId: number | undefined };

export const EMPTY_SETUP: MatchSetup = { matchId: undefined, myPosition: null, enemies: [] };

const MAX_ENEMIES = 5;

const isHeroId = (value: unknown): value is number => Number.isInteger(value) && (value as number) > 0;
const isPosition = (value: unknown): value is Position => Number.isInteger(value) && (value as number) >= 1 && (value as number) <= 5;
const isPositionOrNull = (value: unknown): value is Position | null => value === null || isPosition(value);

export function parseSetupAction(raw: unknown): SetupAction | undefined {
  if (!isJsonObject(raw)) return undefined;
  const { kind, heroId, position } = raw;
  switch (kind) {
    case 'set-my-position':
      return isPositionOrNull(position) ? { kind, position } : undefined;
    case 'add-enemy':
    case 'remove-enemy':
      return isHeroId(heroId) ? { kind, heroId } : undefined;
    case 'set-enemy-position':
      return isHeroId(heroId) && isPositionOrNull(position) ? { kind, heroId, position } : undefined;
    case 'clear-enemies':
      return { kind };
    default:
      return undefined;
  }
}

export function applySetupAction(
  setup: MatchSetup,
  action: SetupAction,
  context: SetupContext,
): { setup: MatchSetup } | { error: string } {
  const { enemies } = setup;
  const isEnemy = (heroId: number) => enemies.some((enemy) => enemy.heroId === heroId);
  switch (action.kind) {
    case 'set-my-position':
      return { setup: { ...setup, myPosition: action.position } };
    case 'add-enemy':
      if (!context.heroIds.has(action.heroId)) return { error: 'That hero is not in the hero list.' };
      if (isEnemy(action.heroId)) return { error: 'That hero is already an enemy.' };
      if (action.heroId === context.myHeroId) return { error: 'You are playing that hero, so it cannot be an enemy.' };
      if (enemies.length >= MAX_ENEMIES) return { error: 'You already picked five enemies.' };
      return { setup: { ...setup, enemies: [...enemies, { heroId: action.heroId, position: null }] } };
    case 'remove-enemy':
      if (!isEnemy(action.heroId)) return { error: 'That hero is not one of the enemies.' };
      return { setup: { ...setup, enemies: enemies.filter((enemy) => enemy.heroId !== action.heroId) } };
    case 'set-enemy-position': {
      const moved = enemies.find((enemy) => enemy.heroId === action.heroId);
      if (moved === undefined) return { error: 'That hero is not one of the enemies.' };
      const positionOf = (enemy: EnemyPick): Position | null => {
        if (enemy === moved) return action.position;
        if (action.position !== null && enemy.position === action.position) return moved.position;
        return enemy.position;
      };
      return { setup: { ...setup, enemies: enemies.map((enemy) => ({ ...enemy, position: positionOf(enemy) })) } };
    }
    case 'clear-enemies':
      return { setup: { ...setup, enemies: [] } };
  }
}

export function setupForMatch(setup: MatchSetup, matchId: string | undefined): MatchSetup {
  if (matchId === setup.matchId) return setup;
  if (setup.matchId === undefined) return { ...setup, matchId };
  return { matchId, myPosition: setup.myPosition, enemies: [] };
}

export function parseMatchSetup(raw: unknown): MatchSetup {
  if (!isJsonObject(raw)) return EMPTY_SETUP;
  let setup: MatchSetup = {
    matchId: typeof raw.matchId === 'string' ? raw.matchId : undefined,
    myPosition: isPosition(raw.myPosition) ? raw.myPosition : null,
    enemies: [],
  };
  const picks = Array.isArray(raw.enemies) ? raw.enemies.filter(isJsonObject) : [];
  const context = { heroIds: new Set(picks.map((pick) => pick.heroId).filter(isHeroId)), myHeroId: undefined };
  for (const pick of picks) {
    for (const kind of ['add-enemy', 'set-enemy-position']) {
      const action = parseSetupAction({ ...pick, kind });
      const next = action === undefined ? undefined : applySetupAction(setup, action, context);
      if (next !== undefined && 'setup' in next) setup = next.setup;
    }
  }
  return setup;
}
