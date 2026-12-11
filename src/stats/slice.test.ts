import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { filterByDataSource, type StatsSlice } from './slice.ts';

const slice = (id: string): StatsSlice => ({
  id,
  label: id,
  heroId: 1,
  patch: '7.42',
  fetchedAt: 0,
  position: undefined,
  brackets: undefined,
  counts: 'purchases',
  population: undefined,
  rows: [],
});

const slices = [slice('stratz/item-purchases'), slice('opendota/item-timings'), slice('opendota/item-popularity')];

describe('filterByDataSource', () => {
  test('auto keeps every slice', () => {
    assert.deepEqual(filterByDataSource(slices, 'auto'), slices);
  });

  test('a provider keeps only its own slices', () => {
    assert.deepEqual(
      filterByDataSource(slices, 'opendota').map((s) => s.id),
      ['opendota/item-timings', 'opendota/item-popularity'],
    );
    assert.deepEqual(
      filterByDataSource(slices, 'stratz').map((s) => s.id),
      ['stratz/item-purchases'],
    );
  });

  test('falls back to every slice when the chosen provider has none loaded', () => {
    const opendotaOnly = [slice('opendota/item-timings')];
    assert.deepEqual(filterByDataSource(opendotaOnly, 'stratz'), opendotaOnly);
  });
});
