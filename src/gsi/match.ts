import type { GsiSnapshot, Phase } from './snapshot.ts';

export type MatchState = {
  phase: Phase;
  matchId: string | undefined;
  snapshot: GsiSnapshot | undefined;
  lastPostAt: number | undefined;
};

export type MatchEvent = { kind: 'match-started'; matchId: string } | { kind: 'phase-changed'; from: Phase; to: Phase };

export const INITIAL_MATCH: MatchState = { phase: 'no-game', matchId: undefined, snapshot: undefined, lastPostAt: undefined };

export function advanceMatch(prev: MatchState, snapshot: GsiSnapshot, at: number): { state: MatchState; events: MatchEvent[] } {
  const phase = snapshot.phase ?? prev.phase;
  const events: MatchEvent[] = [];
  if (snapshot.matchId !== undefined && snapshot.matchId !== prev.matchId) {
    events.push({ kind: 'match-started', matchId: snapshot.matchId });
  }
  if (phase !== prev.phase) events.push({ kind: 'phase-changed', from: prev.phase, to: phase });
  return { state: { phase, matchId: snapshot.matchId ?? prev.matchId, snapshot, lastPostAt: at }, events };
}
