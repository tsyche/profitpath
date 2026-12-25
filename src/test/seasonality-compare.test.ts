import { describe, expect, it } from 'vitest';
import { flatSeasonality, overCapacityWarning, withoutFlatSeasonality } from '../calculations/seasonality';

describe('comparing snapshots with seasonal profiles', () => {
  // Workspaces compares a saved scenario with the draft to decide whether it has unsaved changes
  it('treats a flat profile as equal to a scenario saved without one', () => {
    expect(withoutFlatSeasonality({ mode: 'current', seasonality: flatSeasonality() })).toEqual({ mode: 'current' });
    expect(withoutFlatSeasonality({ mode: 'current' })).toEqual({ mode: 'current' });
  });

  it('keeps a seasonal profile in the comparison', () => {
    const seasonal = { mode: 'current', seasonality: [200, ...Array(11).fill(100)] };
    expect(withoutFlatSeasonality(seasonal)).toBe(seasonal);
  });
});

describe('over-capacity warning', () => {
  it('is empty without an over-capacity month and names the months otherwise', () => {
    expect(overCapacityWarning([])).toBe('');
    expect(overCapacityWarning([0, 11])).toContain('January, December');
    expect(overCapacityWarning([0], 'Room capacity')).toContain('Over 100% of Room capacity in January.');
  });
});
