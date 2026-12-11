import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import {
  applySetupAction,
  EMPTY_SETUP,
  parseMatchSetup,
  parseSetupAction,
  setupForMatch,
  type MatchSetup,
  type SetupAction,
} from './match-setup.ts';

const context = { heroIds: new Set([1, 2, 3, 4, 5, 6, 7]), myHeroId: 7 };

function apply(setup: MatchSetup, ...actions: SetupAction[]): MatchSetup {
  return actions.reduce((current, action) => {
    const result = applySetupAction(current, action, context);
    if ('error' in result) assert.fail(`${action.kind} failed: ${result.error}`);
    return result.setup;
  }, setup);
}

const errorOf = (setup: MatchSetup, action: SetupAction) => {
  const result = applySetupAction(setup, action, context);
  return 'error' in result ? result.error : undefined;
};

const add = (heroId: number): SetupAction => ({ kind: 'add-enemy', heroId });
const place = (heroId: number, position: 1 | 2 | 3 | 4 | 5 | null): SetupAction => ({ kind: 'set-enemy-position', heroId, position });
const fiveEnemies = apply(EMPTY_SETUP, add(1), add(2), add(3), add(4), add(5));

describe('applySetupAction', () => {
  test('adds up to five enemies without positions and rejects a sixth', () => {
    assert.deepEqual(fiveEnemies.enemies, [1, 2, 3, 4, 5].map((heroId) => ({ heroId, position: null })));
    assert.equal(errorOf(fiveEnemies, add(6)), 'You already picked five enemies.');
  });

  test('rejects a duplicate enemy, an unknown hero id, and your own hero', () => {
    const one = apply(EMPTY_SETUP, add(1));
    assert.ok(errorOf(one, add(1)));
    assert.ok(errorOf(one, add(99)));
    assert.ok(errorOf(one, add(7)));
  });

  test('setting a position another enemy holds swaps the two', () => {
    const placed = apply(fiveEnemies, place(1, 1), place(2, 2), place(1, 2));
    assert.deepEqual(placed.enemies.slice(0, 2), [
      { heroId: 1, position: 2 },
      { heroId: 2, position: 1 },
    ]);
  });

  test('moving an enemy without a position onto a held one leaves the other without a position', () => {
    const placed = apply(fiveEnemies, place(1, 3), place(2, 3));
    assert.deepEqual(placed.enemies.slice(0, 2), [
      { heroId: 1, position: null },
      { heroId: 2, position: 3 },
    ]);
  });

  test('clearing an enemy position leaves the others alone', () => {
    const placed = apply(fiveEnemies, place(1, 1), place(2, 2), place(1, null));
    assert.deepEqual(placed.enemies.slice(0, 2), [
      { heroId: 1, position: null },
      { heroId: 2, position: 2 },
    ]);
  });

  test('setting the position of a hero that is not an enemy is an error', () => {
    assert.ok(errorOf(fiveEnemies, place(6, 1)));
  });

  test('removes an enemy, clears all enemies, and rejects removing a hero that is not an enemy', () => {
    assert.deepEqual(
      apply(fiveEnemies, { kind: 'remove-enemy', heroId: 3 }).enemies.map((enemy) => enemy.heroId),
      [1, 2, 4, 5],
    );
    assert.deepEqual(apply(fiveEnemies, { kind: 'clear-enemies' }).enemies, []);
    assert.ok(errorOf(fiveEnemies, { kind: 'remove-enemy', heroId: 6 }));
  });

  test('set-my-position sets and clears your position without touching enemy positions', () => {
    const placed = apply(fiveEnemies, place(1, 2));
    const mine = apply(placed, { kind: 'set-my-position', position: 2 });
    assert.equal(mine.myPosition, 2);
    assert.deepEqual(mine.enemies, placed.enemies);
    assert.equal(apply(mine, { kind: 'set-my-position', position: null }).myPosition, null);
  });
});

describe('setupForMatch', () => {
  const setup = apply({ ...EMPTY_SETUP, matchId: 'A' }, { kind: 'set-my-position', position: 4 }, add(1));

  test('a new match ID clears the enemies and keeps your position', () => {
    assert.deepEqual(setupForMatch(setup, 'B'), { matchId: 'B', myPosition: 4, enemies: [], dataSource: 'auto', algorithm: 'build-order', buildCount: 3, counterCount: 10 });
  });

  test('a new match ID keeps your data source too', () => {
    const withSource = apply(setup, { kind: 'set-data-source', dataSource: 'stratz' });
    assert.equal(setupForMatch(withSource, 'B').dataSource, 'stratz');
  });

  test('a new match ID keeps your chosen algorithm too', () => {
    const withAlgorithm = apply(setup, { kind: 'set-algorithm', algorithm: 'stats-and-counters' });
    assert.equal(setupForMatch(withAlgorithm, 'B').algorithm, 'stats-and-counters');
  });

  test('a new match ID keeps your chosen shown counts too', () => {
    const withCounts = apply(setup, { kind: 'set-build-count', count: 5 }, { kind: 'set-counter-count', count: 7 });
    const next = setupForMatch(withCounts, 'B');
    assert.equal(next.buildCount, 5);
    assert.equal(next.counterCount, 7);
  });

  test('the same match ID leaves the setup unchanged', () => {
    assert.deepEqual(setupForMatch(setup, 'A'), setup);
  });

  test('picks made before any match ID belong to the first match that starts', () => {
    const early = apply(EMPTY_SETUP, add(1), { kind: 'set-enemy-position', heroId: 1, position: 2 });
    assert.deepEqual(setupForMatch(early, 'A'), { ...early, matchId: 'A' });
  });
});

describe('parseSetupAction', () => {
  test('accepts each action kind', () => {
    assert.deepEqual(parseSetupAction({ kind: 'set-my-position', position: null }), { kind: 'set-my-position', position: null });
    assert.deepEqual(parseSetupAction({ kind: 'add-enemy', heroId: 1 }), { kind: 'add-enemy', heroId: 1 });
    assert.deepEqual(parseSetupAction({ kind: 'remove-enemy', heroId: 1 }), { kind: 'remove-enemy', heroId: 1 });
    assert.deepEqual(parseSetupAction({ kind: 'set-enemy-position', heroId: 1, position: 5 }), {
      kind: 'set-enemy-position',
      heroId: 1,
      position: 5,
    });
    assert.deepEqual(parseSetupAction({ kind: 'clear-enemies' }), { kind: 'clear-enemies' });
    assert.deepEqual(parseSetupAction({ kind: 'set-data-source', dataSource: 'stratz' }), { kind: 'set-data-source', dataSource: 'stratz' });
    assert.deepEqual(parseSetupAction({ kind: 'set-algorithm', algorithm: 'stats-and-counters' }), { kind: 'set-algorithm', algorithm: 'stats-and-counters' });
    assert.deepEqual(parseSetupAction({ kind: 'set-build-count', count: 5 }), { kind: 'set-build-count', count: 5 });
    assert.deepEqual(parseSetupAction({ kind: 'set-counter-count', count: 7 }), { kind: 'set-counter-count', count: 7 });
  });

  test('rejects an unknown data source', () => {
    for (const dataSource of ['STRATZ', 'opendata', '', undefined, null]) {
      assert.equal(parseSetupAction({ kind: 'set-data-source', dataSource }), undefined, String(dataSource));
    }
  });

  test('rejects an unknown algorithm', () => {
    for (const algorithm of ['popular-now', '', undefined, null]) {
      assert.equal(parseSetupAction({ kind: 'set-algorithm', algorithm }), undefined, String(algorithm));
    }
  });

  test('rejects a shown count outside 1 to 10', () => {
    for (const count of [0, -1, 11, 1.5, '3', undefined, null]) {
      assert.equal(parseSetupAction({ kind: 'set-build-count', count }), undefined, String(count));
      assert.equal(parseSetupAction({ kind: 'set-counter-count', count }), undefined, String(count));
    }
  });

  test('rejects unknown kinds and non-objects', () => {
    for (const raw of [{ kind: 'pick' }, { kind: 'ADD-ENEMY', heroId: 1 }, {}, null, 'add-enemy', [], 3]) {
      assert.equal(parseSetupAction(raw), undefined, JSON.stringify(raw));
    }
  });

  test('rejects positions 0, 6, "2", 2.5, and a missing position', () => {
    for (const position of [0, 6, '2', 2.5, undefined]) {
      assert.equal(parseSetupAction({ kind: 'set-my-position', position }), undefined, String(position));
      assert.equal(parseSetupAction({ kind: 'set-enemy-position', heroId: 1, position }), undefined, String(position));
    }
  });

  test('rejects hero ids that are not positive integers', () => {
    for (const heroId of [1.5, '1', 0, -1, null, undefined, Number.NaN]) {
      assert.equal(parseSetupAction({ kind: 'add-enemy', heroId }), undefined, String(heroId));
      assert.equal(parseSetupAction({ kind: 'remove-enemy', heroId }), undefined, String(heroId));
      assert.equal(parseSetupAction({ kind: 'set-enemy-position', heroId, position: 1 }), undefined, String(heroId));
    }
  });
});

describe('parseMatchSetup', () => {
  test('round-trips a saved setup', () => {
    const setup = apply({ ...EMPTY_SETUP, matchId: 'A' }, { kind: 'set-my-position', position: 1 }, add(1), add(2), place(2, 3));
    assert.deepEqual(parseMatchSetup(JSON.parse(JSON.stringify(setup))), setup);
  });

  test('drops broken picks, duplicates, and picks past five', () => {
    const raw = {
      matchId: 'A',
      myPosition: 9,
      enemies: [{ heroId: 1, position: 1 }, { heroId: 1 }, { heroId: 'x' }, 7, { heroId: 2, position: 2.5 }, ...[3, 4, 5, 6].map((heroId) => ({ heroId }))],
    };
    assert.deepEqual(parseMatchSetup(raw), {
      matchId: 'A',
      myPosition: null,
      enemies: [{ heroId: 1, position: 1 }, ...[2, 3, 4, 5].map((heroId) => ({ heroId, position: null }))],
      dataSource: 'auto',
      algorithm: 'build-order',
      buildCount: 3,
      counterCount: 10,
    });
    assert.deepEqual(parseMatchSetup('garbage'), EMPTY_SETUP);
  });

  test('rejects an unknown saved data source and falls back to auto', () => {
    assert.equal(parseMatchSetup({ matchId: 'A', dataSource: 'bogus' }).dataSource, 'auto');
    assert.equal(parseMatchSetup({ matchId: 'A', dataSource: 'stratz' }).dataSource, 'stratz');
  });

  test('rejects an unknown saved algorithm and falls back to build order', () => {
    assert.equal(parseMatchSetup({ matchId: 'A', algorithm: 'bogus' }).algorithm, 'build-order');
    assert.equal(parseMatchSetup({ matchId: 'A', algorithm: 'stats-and-counters' }).algorithm, 'stats-and-counters');
  });

  test('rejects a saved shown count outside 1 to 10 and falls back to the default', () => {
    assert.equal(parseMatchSetup({ matchId: 'A', buildCount: 0 }).buildCount, 3);
    assert.equal(parseMatchSetup({ matchId: 'A', buildCount: 7 }).buildCount, 7);
    assert.equal(parseMatchSetup({ matchId: 'A', counterCount: 99 }).counterCount, 10);
    assert.equal(parseMatchSetup({ matchId: 'A', counterCount: 4 }).counterCount, 4);
  });
});
