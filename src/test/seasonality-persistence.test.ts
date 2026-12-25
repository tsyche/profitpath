import { beforeEach, describe, expect, it } from 'vitest';
import { sanitizeScenarioState } from '../sharing/sanitizeScenario';
import { decodeScenarioBundle, encodeScenarioBundle, importScenarioBundle } from '../../assets/services/scenarioBundle';

const FLAT = Array(12).fill(100);
const SUMMER = [40, 40, 70, 100, 140, 190, 170, 160, 110, 80, 50, 50];
const raw = (extra: Record<string, unknown> = {}): any => ({
  mode: 'current', fullTimeEmployees: 1, partTimeEmployees: 0, fullTimeEmployeePay: 60000, partTimeEmployeePay: 0,
  monthlyCosts: 1000, productiveUtilizationPct: 80, targetUtilizationPct: 75,
  offerings: [{ id: 'a', name: 'Sessions', priceMonthly: 1000, sessionsPerYear: 12, hoursPerSession: 10, variableCostPerSession: 100, mixPct: 100, currentClients: 10 }],
  ...extra
});
const loaded = (seasonality: unknown) => (sanitizeScenarioState(raw({ seasonality })) as any).seasonality;
const scenario = (state: any) => ({ id: 'x', name: 'Studio', timestamp: 'now', createdAt: '2026-12-01T00:00:00Z', state });
const decoded = (state: any) => decodeScenarioBundle(encodeScenarioBundle([scenario(state)])!.split('?bundle=')[1])!;

describe('loading a seasonal profile', () => {
  it.each([
    ['missing', undefined], ['not an array', 'summer'], ['too short', [1, 2, 3]],
    ['too long', Array(13).fill(10)], ['all zeros', Array(12).fill(0)]
  ])('a %s profile becomes Flat', (_label, value) => {
    expect(loaded(value)).toEqual(FLAT);
  });

  it('keeps a valid profile exactly as stored', () => {
    const stored = [300, 100, ...Array(10).fill(0)];
    expect(loaded(stored)).toEqual(stored);
  });

  it('clamps and repairs individual values', () => {
    expect(loaded([-20, 900, 'x', null, 100, 100, 100, 100, 100, 100, 100, 100]))
      .toEqual([0, 300, 100, 100, 100, 100, 100, 100, 100, 100, 100, 100]);
  });
});

describe('seasonal profiles in scenario bundles', () => {
  beforeEach(() => localStorage.clear());

  it('travel with a bundle link', () => {
    expect((decoded(raw({ seasonality: SUMMER }))[0].state as any).seasonality).toEqual(SUMMER);
  });

  // A scenario saved before the feature has no seasonality field at all
  const preFeature = () => {
    const state = { ...(sanitizeScenarioState(raw()) as any) };
    delete state.seasonality;
    localStorage.setItem('profitpath-scenarios', JSON.stringify([scenario(state)]));
    return state;
  };

  it('still skips a duplicate of a scenario saved before the feature', () => {
    const entries = decoded(preFeature());
    expect((entries[0].state as any).seasonality).toEqual(FLAT);
    expect(importScenarioBundle(entries)).toEqual({ imported: 0, skipped: 1 });
  });

  it('imports the same scenario when it carries a different profile', () => {
    const state = preFeature();
    expect(importScenarioBundle(decoded({ ...state, seasonality: SUMMER }))).toEqual({ imported: 1, skipped: 0 });
  });
});
