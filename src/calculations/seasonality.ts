/**
 * Seasonality (ROADMAP item 11): a display-only monthly view over a finished calc() result.
 * calc() never reads the profile, so annual figures and the calc cache key are unaffected.
 * A profile is 12 raw demand weights (0-300, January first), normalized only when calculating.
 */
import { annualizeExpense, loanYearOne, sanitizeExpenses } from './expenses';
import { clamp } from '../../assets/utils/helpers';
import { STAFF_POOL_ID } from './resources';
import { fmtMoney0 } from './currency';
import type { CalcResult, CalcState, PoolUtilization } from '../types';

export const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'] as const;

export const SEASONALITY_PRESETS: readonly { id: string; label: string; weights: readonly number[] }[] = [
  { id: 'flat', label: 'Flat', weights: [100, 100, 100, 100, 100, 100, 100, 100, 100, 100, 100, 100] },
  { id: 'summer', label: 'Summer peak', weights: [40, 40, 70, 100, 140, 190, 170, 160, 110, 80, 50, 50] },
  { id: 'winter', label: 'Winter peak', weights: [180, 160, 120, 80, 60, 50, 50, 60, 80, 100, 120, 140] },
  { id: 'holiday', label: 'Holiday', weights: [60, 70, 80, 80, 90, 80, 80, 80, 90, 110, 170, 210] },
  { id: 'school-year', label: 'School year', weights: [110, 120, 120, 120, 120, 60, 30, 50, 120, 130, 120, 100] }
];

/** Panel and (later) export wording; only the warning may mention overtime or extra help. */
export const SEASONALITY_PRESET_NOTE = 'Presets are editable starting points, not industry data.';
export const SEASONALITY_WEIGHTS_NOTE = 'Weights are relative: a month with twice the weight of another gets twice the demand, and the year\'s total stays the same.';
export const SEASONALITY_ALL_ZERO_NOTE = 'At least one month must be above 0. A flat year is shown until then.';
export const SEASONALITY_ONE_TIME_NOTE = 'One-time purchases are counted in full in January cash.';
export const SEASONALITY_ASSUMPTIONS: readonly string[] = [
  'Figures are before tax and cover one January to December year, with the cash balance starting at zero.',
  'Payroll, overhead, loan payments and per-transaction fees are flat: one twelfth each month.',
  'Subscription revenue stays flat while its delivery work and costs follow the season.',
  'Group run costs are an allocation by demand, not a run schedule.',
  'Part-year resources are shown as a yearly average.'
];

/** Money in the panel and the reports; rounding noise around zero would otherwise print as "-$0". */
export function fmtMonthMoney(n: number): string {
  return fmtMoney0(Math.abs(n) < 0.5 ? 0 : n);
}

/** Float noise allowed before a month counts as over capacity. */
const TOLERANCE = 1e-9;
export const MAX_WEIGHT = 300;

export function flatSeasonality(): number[] {
  return Array<number>(12).fill(100);
}

function sanitizeWeight(value: unknown): number {
  const n = typeof value === 'number' || (typeof value === 'string' && value.trim() !== '') ? Number(value) : NaN;
  return Number.isNaN(n) ? 100 : clamp(n, 0, MAX_WEIGHT);
}

/** Untrusted input: always 12 finite values; missing, wrong-length or all-zero profiles are flat. */
export function sanitizeSeasonality(raw: unknown): number[] {
  if (!Array.isArray(raw) || raw.length !== 12) return flatSeasonality();
  const weights = Array.from(raw, sanitizeWeight);
  return weights.some((w) => w > 0) ? weights : flatSeasonality();
}

/** The values to show in the month inputs: as typed, so twelve zeros stay zeros while a flat year is calculated. */
export function typedSeasonality(raw: unknown): number[] {
  const allZero = Array.isArray(raw) && raw.length === 12 && raw.every((w) => w === 0);
  return allZero ? Array<number>(12).fill(0) : sanitizeSeasonality(raw);
}

/** Scales the profile to a mean of 100 so the months add up to the year. */
export function normalizeSeasonality(weights: number[]): number[] {
  const safe = sanitizeSeasonality(weights);
  const total = safe.reduce((a, b) => a + b, 0);
  return safe.map((w) => (w * 1200) / total);
}

export function isFlatSeasonality(weights: number[]): boolean {
  return weights.every((w) => w === weights[0]);
}

/** For comparing snapshots: a flat profile equals the absent one in scenarios saved before the feature. */
export function withoutFlatSeasonality(state: unknown): unknown {
  if (!state || typeof state !== 'object') return state;
  const { seasonality, ...rest } = state as { seasonality?: unknown };
  return isFlatSeasonality(sanitizeSeasonality(seasonality)) ? rest : state;
}

export interface MonthRow {
  month: number;
  /** Normalized demand weight; 100 is an average month. */
  weight: number;
  revenue: number;
  variableCosts: number;
  fixedCosts: number;
  net: number;
  cashChange: number;
  balance: number;
  capacityPct: number;
  pools: PoolUtilization[];
}

export interface MonthlyView {
  months: MonthRow[];
  /** What every capacity % measures: the year's busiest pool, "staff capacity" or "<resource> capacity". */
  capacityName: string;
  peakMonth: number;
  lowestBalance: number;
  lowestBalanceMonth: number;
  openingCashNeeded: number;
  monthsOverCapacity: number[];
}

/**
 * Cash differs from net the same way calc()'s yearOneCashFlow differs from income:
 * loan principal is paid monthly, and a purchase leaves the bank at once instead of being amortized.
 */
function cashAdjustments(state: CalcState): { monthly: number; january: number } {
  let monthly = 0;
  let january = 0;
  for (const expense of sanitizeExpenses(state.expenses)) {
    if (expense.category === 'Loan Payments' && expense.loanAprPct !== undefined) {
      const loan = loanYearOne(expense);
      monthly -= (loan.cash - loan.interest) / 12;
    } else if (expense.frequency === 'one-time') {
      monthly += annualizeExpense(expense) / 12;
      january -= expense.amount;
    }
  }
  return { monthly, january };
}

/** `metrics` must be calc(state); it already carries the active range case. */
export function monthlyView(state: CalcState, metrics: CalcResult, weights: number[]): MonthlyView {
  // Subscription revenue is billed evenly; every other type sells when demand is there
  let steadyRevenue = 0;
  let movingRevenue = 0;
  let steadyFee = 0;
  let movingFee = 0;
  metrics.offeringMetrics.forEach((metric, i) => {
    const offering = metrics.offerings[i];
    const fee = (metric.revenue * (offering.feePct || 0)) / 100;
    if (offering.type === 'subscription') {
      steadyRevenue += metric.revenue;
      steadyFee += fee;
    } else {
      movingRevenue += metric.revenue;
      movingFee += fee;
    }
  });
  const deliveryCosts = metrics.variableCosts - steadyFee - movingFee;
  const fixedCosts = metrics.totalFixedCosts / 12;
  const cash = cashAdjustments(state);

  let balance = 0;
  const months = normalizeSeasonality(weights).map((weight, month): MonthRow => {
    const share = weight / 100;
    const revenue = (steadyRevenue + movingRevenue * share) / 12;
    const variableCosts = (steadyFee + (movingFee + deliveryCosts) * share) / 12;
    const net = revenue - variableCosts - fixedCosts;
    const cashChange = net + cash.monthly + (month === 0 ? cash.january : 0);
    balance += cashChange;
    return {
      month, weight, revenue, variableCosts, fixedCosts, net, cashChange, balance,
      capacityPct: metrics.capacityPct * share,
      pools: metrics.poolUtilization.map((pool) => ({ ...pool, pct: pool.pct * share }))
    };
  });

  // Strict comparisons keep the earliest month on ties
  let peak = months[0];
  let lowest = months[0];
  for (const row of months) {
    if (row.weight > peak.weight) peak = row;
    if (row.balance < lowest.balance) lowest = row;
  }
  return {
    months,
    capacityName: (metrics.bottleneck.id === STAFF_POOL_ID ? 'staff' : metrics.bottleneck.name) + ' capacity',
    peakMonth: peak.month,
    lowestBalance: lowest.balance,
    lowestBalanceMonth: lowest.month,
    openingCashNeeded: Math.max(0, -lowest.balance),
    monthsOverCapacity: months.filter((row) => row.capacityPct > 100 + TOLERANCE).map((row) => row.month)
  };
}

/** Empty when no month is over capacity. */
export function overCapacityWarning(monthsOverCapacity: number[], capacityName = 'capacity'): string {
  if (!monthsOverCapacity.length) return '';
  const names = monthsOverCapacity.map((m) => MONTHS[m]).join(', ');
  return `Over 100% of ${capacityName} in ${names}. These months keep their full revenue, which assumes overtime or extra help.`;
}
