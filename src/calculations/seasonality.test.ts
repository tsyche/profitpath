import { afterEach, describe, expect, it } from 'vitest';
import { calc } from './index';
import { setRangeCase, RANGE_CASES } from './rangeCase';
import {
  MONTHS, SEASONALITY_PRESETS, flatSeasonality, isFlatSeasonality, monthlyView,
  normalizeSeasonality, sanitizeSeasonality, typedSeasonality, fmtMonthMoney } from './seasonality';
import { importFromCSV } from '../../assets/services/miscService';

// Expected values are worked out by hand from the slice criteria, not from the module's output.
const FLAT = Array(12).fill(100);
const SUMMER = [40, 40, 70, 100, 140, 190, 170, 160, 110, 80, 50, 50];
const PRESETS: Record<string, number[]> = {
  flat: FLAT,
  summer: SUMMER,
  winter: [180, 160, 120, 80, 60, 50, 50, 60, 80, 100, 120, 140],
  holiday: [60, 70, 80, 80, 90, 80, 80, 80, 90, 110, 170, 210],
  'school-year': [110, 120, 120, 120, 120, 60, 30, 50, 120, 130, 120, 100]
};

const offering = (extra: Record<string, unknown> = {}) => ({
  id: 'a', name: 'Sessions', type: 'per-session', priceMonthly: 1000, sessionsPerYear: 12, hoursPerSession: 10,
  variableCostPerSession: 100, laborPctOfPrice: 0, mixPct: 100, currentClients: 10, ...extra
});

/** Fixture A from the acceptance criteria. */
const fixtureA = (extra: Record<string, unknown> = {}): any => ({
  mode: 'current', offerings: [offering()], fullTimeEmployees: 1, partTimeEmployees: 0,
  fullTimeEmployeePay: 60000, partTimeEmployeePay: 0, monthlyCosts: 1000, processingFeePct: 0,
  processingFeePerTransaction: 0, transactionsPerMonth: 0, expenses: [], resources: [],
  membershipPlans: [], memberProfiles: [], productiveUtilizationPct: 80, targetUtilizationPct: 75,
  currency: 'USD', ...extra
});
const asSubscription = (extra: Record<string, unknown> = {}) =>
  fixtureA({ offerings: [offering({ type: 'subscription' })], ...extra });
const purchase = { id: 'kit', name: 'Kit', category: 'Equipment', amount: 30000, frequency: 'one-time', lifeYears: 3 };

const view = (state: any, weights: number[]) => monthlyView(state, calc(state, { enableCache: false }), weights);
const sum = (values: number[]) => values.reduce((a, b) => a + b, 0);

afterEach(() => { setRangeCase('base'); });

describe('presets and profile helpers', () => {
  it('offers the five presets with the specified weights', () => {
    expect(SEASONALITY_PRESETS.map((p: any) => p.id)).toEqual(Object.keys(PRESETS));
    for (const preset of SEASONALITY_PRESETS as any[]) expect(preset.weights).toEqual(PRESETS[preset.id]);
  });

  it('names twelve months from January', () => {
    expect(MONTHS).toHaveLength(12);
    expect(MONTHS[0]).toBe('January');
    expect(MONTHS[11]).toBe('December');
  });

  it('returns a fresh flat array each time', () => {
    const first = flatSeasonality();
    first[0] = 5;
    expect(flatSeasonality()).toEqual(FLAT);
    expect(isFlatSeasonality(FLAT)).toBe(true);
    expect(isFlatSeasonality(SUMMER)).toBe(false);
  });

  it.each([
    ['undefined', undefined], ['null', null], ['a string', '100,100'], ['an object', { length: 12 }],
    ['11 values', Array(11).fill(50)], ['13 values', Array(13).fill(50)],
    ['all zeros', Array(12).fill(0)], ['all negative', Array(12).fill(-5)]
  ])('loads %s as Flat', (_label, raw) => {
    expect(sanitizeSeasonality(raw)).toEqual(FLAT);
  });

  it('clamps negatives and large values and replaces non-numbers with 100', () => {
    expect(sanitizeSeasonality([-1, 301, 'abc', NaN, null, undefined, {}, 0, 300, 100, 55.5, 1e308]))
      .toEqual([0, 300, 100, 100, 100, 100, 100, 0, 300, 100, 55.5, 300]);
  });

  it('never yields NaN or Infinity', () => {
    for (const raw of [Array(12).fill(Infinity), Array(12).fill(-Infinity), Array(12).fill(NaN), [Infinity, ...Array(11).fill(0)]]) {
      const weights = sanitizeSeasonality(raw);
      expect(weights).toHaveLength(12);
      for (const w of weights) expect(Number.isFinite(w) && w >= 0 && w <= 300).toBe(true);
      for (const w of normalizeSeasonality(weights)) expect(Number.isFinite(w)).toBe(true);
    }
    expect(normalizeSeasonality(Array(12).fill(0))).toEqual(FLAT);
  });

  it('gives January 9 times and February 3 times an average month for [300, 100, 0 x 10]', () => {
    const raw = [300, 100, ...Array(10).fill(0)];
    expect(sanitizeSeasonality(raw)).toEqual(raw);
    const months = view(fixtureA(), raw).months;
    expect(months[0].revenue).toBeCloseTo(90000, 6); // 9 x 10,000
    expect(months[1].revenue).toBeCloseTo(30000, 6);
    expect(months[2].revenue).toBe(0);
  });
});

describe('Fixture A', () => {
  it('Summer peak: net, lowest balance, opening cash and peak capacity', () => {
    const result = view(fixtureA(), SUMMER);
    expect(result.months).toHaveLength(12);
    expect(result.months[0].net).toBeCloseTo(-2400, 6);
    expect(result.months[2].net).toBeCloseTo(300, 6);
    expect(result.months[5].net).toBeCloseTo(11100, 6);
    expect(result.lowestBalance).toBeCloseTo(-4800, 6);
    expect(result.lowestBalanceMonth).toBe(1);
    expect(result.openingCashNeeded).toBeCloseTo(4800, 6);
    expect(result.peakMonth).toBe(5);
    expect(result.months[5].capacityPct.toFixed(1)).toBe('137.0'); // 1200 / 1664 x 1.9
    expect(result.monthsOverCapacity).toEqual([4, 5, 6, 7]);
    expect(result.months[5].revenue).toBeCloseTo(19000, 6); // over capacity keeps full revenue
  });

  it('Flat: no month over capacity and ties go to the earliest month', () => {
    const result = view(fixtureA(), FLAT);
    expect(result.monthsOverCapacity).toEqual([]);
    expect(result.peakMonth).toBe(0);
    expect(result.openingCashNeeded).toBe(0);
  });

  it('a subscription keeps revenue flat while cost and staff use follow the season', () => {
    const result = view(asSubscription(), SUMMER);
    for (const month of result.months) expect(month.revenue).toBeCloseTo(10000, 6);
    expect(result.months[0].net).toBeCloseTo(3600, 6);
    expect(result.months[5].net).toBeCloseTo(2100, 6);
    expect(result.openingCashNeeded).toBe(0);
    expect(result.months[0].variableCosts).toBeCloseTo(400, 6);
    expect(result.months[5].capacityPct.toFixed(1)).toBe('137.0');
  });

  it.each(['group', 'per-session', 'one-time'])('a %s offering moves fully with the season', (type) => {
    const state = fixtureA({ offerings: [offering({ type, seats: 1, fillPct: 100 })] });
    const annual = calc(state, { enableCache: false });
    const result = view(state, SUMMER);
    expect(result.months[0].revenue).toBeCloseTo((annual.revenue / 12) * 0.4, 6);
    expect(result.months[5].revenue).toBeCloseTo((annual.revenue / 12) * 1.9, 6);
    expect(result.months[0].variableCosts).toBeCloseTo((annual.variableCosts / 12) * 0.4, 6);
  });

  it('puts a one-time purchase in January cash', () => {
    const result = view(fixtureA({ expenses: [purchase] }), SUMMER);
    expect(result.months[0].cashChange).toBeCloseTo(-32400, 6);
    expect(result.lowestBalance).toBeCloseTo(-34800, 6);
    expect(result.lowestBalanceMonth).toBe(1);
    expect(result.openingCashNeeded).toBeCloseTo(34800, 6);
    expect(sum(result.months.map((m: any) => m.cashChange))).toBeCloseTo(6000, 6);
    expect(result.months[1].cashChange).toBeCloseTo(-2400, 6);
  });

  it('spreads loan principal evenly over the months', () => {
    const loan = { id: 'l', name: 'Loan', category: 'Loan Payments', amount: 12000, frequency: 'monthly', lifeYears: 2, loanAprPct: 0 };
    for (const month of view(fixtureA({ expenses: [loan] }), SUMMER).months) {
      expect(month.cashChange).toBeCloseTo(month.net - 500, 6);
    }
  });

  it('splits percentage fees with revenue, contractor pay with the season, and per-transaction fees evenly', () => {
    const extra = { processingFeePct: 10, processingFeePerTransaction: 1, transactionsPerMonth: 100 };
    const labor = { laborPctOfPrice: 20 };
    const sub = view(fixtureA({ ...extra, offerings: [offering({ ...labor, type: 'subscription' })] }), SUMMER).months;
    // Jan 0.4: sessions 400 + contractor 800 + fee 1000 (flat). Jun 1.9: 1900 + 3800 + 1000.
    expect(sub[0].variableCosts).toBeCloseTo(2200, 6);
    expect(sub[5].variableCosts).toBeCloseTo(6700, 6);
    const per = view(fixtureA({ ...extra, offerings: [offering(labor)] }), SUMMER).months;
    expect(per[0].variableCosts).toBeCloseTo(1600, 6);
    expect(per[5].variableCosts).toBeCloseTo(7600, 6);
    // Payroll 5000 + overhead 1000 + 100 transactions x $1, every month
    for (const month of [...sub, ...per]) expect(month.fixedCosts).toBeCloseTo(6100, 6);
  });

  it('shows each active resource beside staff, scaled by the month', () => {
    const state = fixtureA({
      offerings: [offering({ resource: 'room' })],
      resources: [{ id: 'room', name: 'Room', hoursPerWeek: 40, weeksPerYear: 30 }, { id: 'idle', name: 'Idle', hoursPerWeek: 0, weeksPerYear: 52 }]
    });
    const june = view(state, SUMMER).months[5];
    expect(june.pools.map((p: any) => p.name)).toEqual(['Staff', 'Room']);
    expect(june.pools[1].pct).toBeCloseTo(190, 6); // 1200 of 1200 hours a year
    expect(june.capacityPct).toBeCloseTo(190, 6);
  });
});

const RICH = (mode: string): any => fixtureA({
  mode,
  processingFeePct: 2.9, processingFeePerTransaction: 0.3, transactionsPerMonth: 120,
  resources: [{ id: 'room', name: 'Room', hoursPerWeek: 30, weeksPerYear: 40 }],
  expenses: [
    purchase,
    { id: 'l', name: 'Loan', category: 'Loan Payments', amount: 24000, frequency: 'monthly', lifeYears: 3, loanAprPct: 8 },
    { id: 'r', name: 'Rent', category: 'Rent/Lease', amount: 700, frequency: 'monthly', lifeYears: 5 }
  ],
  offerings: [
    offering({ id: 's', type: 'subscription', mixPct: 30, laborPctOfPrice: 15, currentClients: 12, currentClientsLow: 8, currentClientsHigh: 20 }),
    offering({ id: 'g', type: 'group', mixPct: 30, seats: 8, fillPct: 75, fillPctLow: 50, fillPctHigh: 90, costPerRun: 40, resource: 'room', currentClients: 25, currentClientsLow: 18, currentClientsHigh: 30 }),
    offering({ id: 'p', mixPct: 30, sessionsPerYearLow: 8, sessionsPerYearHigh: 16, currentClientsLow: 6, currentClientsHigh: 14 }),
    offering({ id: 'o', type: 'one-time', mixPct: 10, priceMonthly: 25, currentClients: 9, currentClientsLow: 5, currentClientsHigh: 15 })
  ]
});

function expectReconciled(state: any, weights: number[]) {
  const annual = calc(state, { enableCache: false });
  const result = monthlyView(state, annual, weights);
  // "Relative tolerance" is scaled by the size of the money involved, since net can be near zero
  const scale = Math.max(1, Math.abs(annual.revenue), Math.abs(annual.variableCosts), Math.abs(annual.totalFixedCosts));
  const near = (got: number, want: number) => expect(Math.abs(got - want)).toBeLessThanOrEqual(1e-9 * scale);
  near(sum(result.months.map((m: any) => m.revenue)), annual.revenue);
  near(sum(result.months.map((m: any) => m.variableCosts)), annual.variableCosts);
  near(sum(result.months.map((m: any) => m.net)), annual.income);
  near(sum(result.months.map((m: any) => m.cashChange)), annual.yearOneCashFlow);
  let balance = 0;
  let lowest = Infinity;
  for (const month of result.months as any[]) {
    for (const key of ['revenue', 'variableCosts', 'fixedCosts', 'net', 'cashChange', 'balance', 'capacityPct']) {
      expect(Number.isFinite(month[key])).toBe(true);
    }
    balance += month.cashChange;
    near(month.balance, balance);
    lowest = Math.min(lowest, balance);
  }
  near(result.openingCashNeeded, Math.max(0, -lowest));
  for (const month of result.months as any[]) expect(result.openingCashNeeded + month.balance).toBeGreaterThanOrEqual(-1e-9 * scale);
}

describe('reconciliation with annual results', () => {
  describe.each(['forecast', 'current'])('%s mode', (mode) => {
    it.each(RANGE_CASES)('loan, purchase, group run cost and resource, %s case', (rangeCase) => {
      setRangeCase(rangeCase);
      for (const weights of Object.values(PRESETS)) expectReconciled(RICH(mode), weights);
    });

    it('the three cases really differ for this fixture', () => {
      const revenue = RANGE_CASES.map((c) => { setRangeCase(c); return calc(RICH(mode), { enableCache: false }).revenue; });
      expect(new Set(revenue).size).toBe(3);
    });

    it.each(RANGE_CASES)('calc() is deep-equal with and without a profile, %s case', (rangeCase) => {
      setRangeCase(rangeCase);
      const without = calc(RICH(mode), { enableCache: false });
      expect(calc({ ...RICH(mode), seasonality: SUMMER } as any, { enableCache: false })).toEqual(without);
    });
  });

  it('holds for 200 seeded random profiles', () => {
    let seed = 20261224;
    const random = () => {
      seed = (seed + 0x6D2B79F5) | 0;
      let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
    const types = ['subscription', 'group', 'per-session', 'one-time'];
    for (let i = 0; i < 200; i++) {
      const state = RICH(random() < 0.5 ? 'forecast' : 'current');
      state.monthlyCosts = random() * 20000;
      for (const o of state.offerings) {
        o.type = types[Math.floor(random() * types.length)];
        o.priceMonthly = random() * 5000;
        o.currentClients = Math.floor(random() * 200);
      }
      const weights = Array.from({ length: 12 }, () => (random() < 0.2 ? 0 : random() * 300));
      weights[Math.floor(random() * 12)] = 1 + random() * 299;
      expectReconciled(state, weights);
    }
  });
});

describe('typedSeasonality', () => {
  it('keeps twelve typed zeros but otherwise follows the loading rules', () => {
    expect(typedSeasonality(Array(12).fill(0))).toEqual(Array(12).fill(0));
    expect(typedSeasonality([0, 0])).toEqual(flatSeasonality());
    expect(typedSeasonality(undefined)).toEqual(flatSeasonality());
    expect(typedSeasonality([400, -1, ...Array(10).fill(50)])).toEqual([300, 0, ...Array(10).fill(50)]);
  });
});

describe('capacity name', () => {
  it('follows a renamed resource even though no number changed', () => {
    const state = (name: string) => ({
      mode: 'current', fullTimeEmployees: 1, partTimeEmployees: 0, fullTimeEmployeePay: 60000, partTimeEmployeePay: 0,
      monthlyCosts: 1000, processingFeePct: 0, processingFeePerTransaction: 0, transactionsPerMonth: 0, productiveUtilizationPct: 80,
      offerings: [{ type: 'per-session', priceMonthly: 1000, sessionsPerYear: 12, hoursPerSession: 10, currentClients: 5, mixPct: 100, resource: 'room' }],
      resources: [{ id: 'room', name, hoursPerWeek: 10, weeksPerYear: 30 }]
    } as unknown as NonNullable<Parameters<typeof calc>[0]>);
    const viewOf = (name: string) => monthlyView(state(name), calc(state(name)), flatSeasonality());
    expect(viewOf('Old room').capacityName).toBe('Old room capacity');
    const renamed = viewOf('Sauna');
    expect(renamed.capacityName).toBe('Sauna capacity');
    expect(renamed.months[0].pools.map((pool) => pool.name)).toContain('Sauna');
  });
});

describe('CSV SEASONALITY section', () => {
  const csv = (rows: string[]) => 'Offerings\nName,P,S,H,V,M,C\nA,100,12,1,0,100,0\n\nSEASONALITY\nMonth,Demand weight\n' + rows.join('\n');

  it('loads one damaged row as an average month and keeps the rows after it', () => {
    const rows = MONTHS.map((month, i) => (i === 2 ? '"March"' : `"${month}",${i * 10}`));
    expect(importFromCSV(csv(rows)).data?.seasonality).toEqual([0, 10, 100, 30, 40, 50, 60, 70, 80, 90, 100, 110]);
  });

  it('ends at the next section title', () => {
    const rows = [...MONTHS.map((month) => `"${month}",50`), 'MONTHLY VIEW', 'Month,Revenue (USD)', '"January",999'];
    expect(importFromCSV(csv(rows)).data?.seasonality).toEqual(Array(12).fill(50));
  });
});

describe('fmtMonthMoney', () => {
  it('never prints a negative zero for rounding noise', () => {
    expect(fmtMonthMoney(-1e-9)).toBe(fmtMonthMoney(0));
  });
});
