export const STATS_REFRESH_ENV = 'DOTA2_HELPER_STATS_REFRESH_HOURS';
export const DEFAULT_STATS_REFRESH_HOURS = 24;
const MIN_STATS_REFRESH_HOURS = 1;
const MAX_STATS_REFRESH_HOURS = 720;

export const hoursToMs = (hours: number) => hours * 60 * 60 * 1000;

export function parseStatsRefreshHours(value: string | undefined): { hours: number; warning: string | undefined } {
  if (value === undefined || value.trim() === '') return { hours: DEFAULT_STATS_REFRESH_HOURS, warning: undefined };
  const hours = Number(value);
  if (Number.isFinite(hours) && hours >= MIN_STATS_REFRESH_HOURS && hours <= MAX_STATS_REFRESH_HOURS) return { hours, warning: undefined };
  return {
    hours: DEFAULT_STATS_REFRESH_HOURS,
    warning: `Ignored ${STATS_REFRESH_ENV}=${JSON.stringify(value)}. Use a number of hours from ${MIN_STATS_REFRESH_HOURS} to ${MAX_STATS_REFRESH_HOURS}. Item stats refresh every ${DEFAULT_STATS_REFRESH_HOURS} hours.`,
  };
}
