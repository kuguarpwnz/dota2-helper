import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { parseStatsRefreshHours, STATS_REFRESH_ENV } from './refresh.ts';

describe('parseStatsRefreshHours', () => {
  test('uses 24 hours when the variable is unset or empty, and accepts 1 to 720 hours', () => {
    assert.deepEqual(parseStatsRefreshHours(undefined), { hours: 24, warning: undefined });
    assert.deepEqual(parseStatsRefreshHours(' '), { hours: 24, warning: undefined });
    assert.deepEqual(parseStatsRefreshHours('1'), { hours: 1, warning: undefined });
    assert.deepEqual(parseStatsRefreshHours('1.5'), { hours: 1.5, warning: undefined });
    assert.deepEqual(parseStatsRefreshHours('720'), { hours: 720, warning: undefined });
  });

  test('ignores a value outside 1 to 720 hours and says so', () => {
    for (const value of ['abc', '0', '0.5', '721', '-1']) {
      const refresh = parseStatsRefreshHours(value);
      assert.equal(refresh.hours, 24, value);
      assert.match(refresh.warning ?? '', new RegExp(`^Ignored ${STATS_REFRESH_ENV}=".*"\\. Use a number of hours from 1 to 720\\.`), value);
    }
  });
});
