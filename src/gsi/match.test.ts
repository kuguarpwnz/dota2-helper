import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { advanceMatch, INITIAL_MATCH, type MatchEvent, type MatchState } from './match.ts';
import { parseGsiPost, type GsiSnapshot } from './snapshot.ts';

const FIXTURE = path.join(import.meta.dirname, 'fixtures', 'synthetic-bot-match.jsonl');

function fixtureSnapshots(): GsiSnapshot[] {
  return fs
    .readFileSync(FIXTURE, 'utf8')
    .split('\n')
    .filter((line) => line.trim() !== '')
    .map((line) => parseGsiPost((JSON.parse(line) as { post: unknown }).post));
}

function run(snapshots: Partial<GsiSnapshot>[], from: MatchState = INITIAL_MATCH) {
  let state = from;
  const events: MatchEvent[] = [];
  for (const [i, partial] of snapshots.entries()) {
    const next = advanceMatch(state, { ...parseGsiPost({}), phase: undefined, ...partial }, i);
    state = next.state;
    events.push(...next.events);
  }
  return { state, events };
}

test('follows the phase sequence of the synthetic recording and starts the match once', () => {
  const { state, events } = run(fixtureSnapshots());

  assert.deepEqual(events, [
    { kind: 'match-started', matchId: '1000000001' },
    { kind: 'phase-changed', from: 'no-game', to: 'hero-selection' },
    { kind: 'phase-changed', from: 'hero-selection', to: 'strategy-time' },
    { kind: 'phase-changed', from: 'strategy-time', to: 'pre-game' },
    { kind: 'phase-changed', from: 'pre-game', to: 'in-progress' },
    { kind: 'phase-changed', from: 'in-progress', to: 'post-game' },
    { kind: 'phase-changed', from: 'post-game', to: 'no-game' },
  ]);
  assert.equal(state.phase, 'no-game');
  assert.equal(state.matchId, '1000000001');
});

test('the hero dies and respawns in the synthetic recording', () => {
  const alive = fixtureSnapshots().flatMap((snapshot) => (snapshot.hero ? [snapshot.hero.alive] : []));

  assert.deepEqual(alive.slice(alive.indexOf(false) - 1, alive.indexOf(false) + 2), [true, false, true]);
});

test('reconnecting to the same match fires nothing and a new match ID fires match-started again', () => {
  const first = run([{ phase: 'in-progress', matchId: '1' }]);

  const reconnect = run([{ phase: 'no-game' }, { phase: 'in-progress', matchId: '1' }], first.state);
  const nextMatch = run([{ phase: 'hero-selection', matchId: '2' }], reconnect.state);

  assert.deepEqual(reconnect.events.filter((event) => event.kind === 'match-started'), []);
  assert.deepEqual(nextMatch.events, [
    { kind: 'match-started', matchId: '2' },
    { kind: 'phase-changed', from: 'in-progress', to: 'hero-selection' },
  ]);
});

test('a main-menu post keeps the match ID and an unknown phase keeps the previous phase', () => {
  const { state, events } = run([{ phase: 'pre-game', matchId: '1' }, { phase: 'no-game' }]);
  const unknown = advanceMatch(state, { ...state.snapshot!, phase: undefined }, 99);

  assert.equal(state.matchId, '1');
  assert.equal(state.phase, 'no-game');
  assert.equal(events.length, 3);
  assert.equal(unknown.state.phase, 'no-game');
  assert.deepEqual(unknown.events, []);
  assert.equal(unknown.state.lastPostAt, 99);
});
