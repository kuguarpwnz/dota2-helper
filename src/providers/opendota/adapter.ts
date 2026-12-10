import type { ClockWindow, StatsSlice } from '../../stats/slice.ts';
import { TIMING_BUCKET_ENDS, type ItemPopularity, type ItemTiming, type PopularityPhase } from './parse.ts';

export type OpenDotaAnswers = { heroId: number; patch: string; fetchedAt: number; popularity: ItemPopularity; timings: ItemTiming[] };

const POPULARITY_MATCHES = 100;

// OpenDota counts a purchase at exactly 0:00 as start, not early, so start's window owns t = 0 despite ending there.
const PHASE_WINDOWS: Record<PopularityPhase, ClockWindow> = {
  start: { from: undefined, to: 0 },
  early: { from: 0, to: 600 },
  mid: { from: 600, to: 1500 },
  late: { from: 1500, to: undefined },
};

const PHASES: PopularityPhase[] = ['start', 'early', 'mid', 'late'];

function timingWindow(time: number): ClockWindow {
  const index = TIMING_BUCKET_ENDS.indexOf(time);
  return { from: index === 0 ? undefined : TIMING_BUCKET_ENDS[index - 1], to: time };
}

export function toSlices(answers: OpenDotaAnswers): StatsSlice[] {
  const { heroId, patch, fetchedAt } = answers;
  const common = { provider: 'opendota', heroId, patch, fetchedAt, position: undefined, bracket: undefined };
  return [
    {
      ...common,
      id: 'opendota/item-timings',
      label: 'OpenDota item timings',
      counts: 'matches',
      population: undefined,
      rows: answers.timings.map(({ item, time, games, wins }) => ({ item, window: timingWindow(time), count: games, wins })),
    },
    {
      ...common,
      id: 'opendota/item-popularity',
      label: 'OpenDota item popularity',
      counts: 'purchases',
      population: POPULARITY_MATCHES,
      rows: PHASES.flatMap((phase) =>
        answers.popularity[phase].map(({ item, games }) => ({ item, window: { ...PHASE_WINDOWS[phase] }, count: games, wins: undefined })),
      ),
    },
  ];
}
