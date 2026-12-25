/**
 * Calculation Engine for ProfitPath
 * Handles all business logic calculations with caching and debugging support
 */

import { annualExpenseTotal, annualizeExpense, loanYearOne, sanitizeExpenses } from './expenses';
import { activeResources, resourceAnnualHours, sanitizeResources, STAFF_POOL_ID } from './resources';
import { applyRangeCase, getRangeCase } from './rangeCase';
import { breakEvenSeats, sanitizeCostPerRun } from './groupRuns';
import { retainedSalesShare, sanitizeSalesLossPct } from './salesLoss';
import { clamp } from '../../assets/utils/helpers';
import type {
  BreakEven,
  CacheStats,
  CalcIntermediate,
  CalcOptions,
  CalcResult,
  CalcState,
  Capacity,
  CapacityParams,
  CostParams,
  Costs,
  ModeResults,
  MixResult,
  Offering,
  OfferingMetric,
  OfferingType,
  PoolUtilization,
  Resource,
  SanitizedOffering,
  TaxEstimate
} from '../types';

// Constants
export const HOURS_PER_YEAR = 2080; // Standard paid hours per employee per year

// Coerce to a finite number; non-finite values (NaN, ±Infinity) become the
// fallback so hostile inputs can't propagate NaN through the results
const toFinite = (value: unknown, fallback = 0) => {
  const n = Number(value);
  return Number.isFinite(n) ? n : fallback;
};

// Upper bounds for inputs so products of extreme-but-finite values
// (e.g. 1e308 pay × employees) can't overflow to Infinity downstream
const MAX_MONEY = 1e12;
const MAX_COUNT = 1e6;

// Calculation cache to avoid redundant computations
const calculationCache = new Map<string, CalcResult>();
const CACHE_MAX_SIZE = 100;

// Performance metrics
let cacheHits = 0;
let cacheMisses = 0;
let lastCalcMs = 0;
let totalCalcs = 0;

/**
 * Clears the calculation cache
 */
export function clearCalculationCache() {
  calculationCache.clear();
}

function cacheSet(key: string, value: CalcResult) {
  calculationCache.set(key, value);
  if (calculationCache.size > CACHE_MAX_SIZE) {
    // Evict least recently used (Map insertion order = oldest first after LRU promotion)
    calculationCache.delete(calculationCache.keys().next().value as string);
  }
}

/**
 * Generates a cache key from calculation inputs
 */
function generateCacheKey(state: CalcState) {
  // Create a deterministic string key from the state
  // Handle both new and old formats
  const employeeKey = 'fullTimeEmployees' in state ? {
    fullTimeEmployees: state.fullTimeEmployees,
    partTimeEmployees: state.partTimeEmployees,
    fullTimeEmployeePay: state.fullTimeEmployeePay,
    partTimeEmployeePay: state.partTimeEmployeePay
  } : {
    employees: state.employees,
    hoursPerWeek: state.hoursPerWeek,
    employeePay: state.employeePay
  };

  return JSON.stringify({
    mode: state.mode,
    ...employeeKey,
    monthlyCosts: state.monthlyCosts,
    processingFeePct: state.processingFeePct,
    processingFeePerTransaction: state.processingFeePerTransaction,
    transactionsPerMonth: state.transactionsPerMonth,
    expenses: sanitizeExpenses(state.expenses).map(e => [e.category, e.amount, e.frequency, e.lifeYears, e.loanAprPct]),
    resources: sanitizeResources(state.resources).map(r => [r.id, r.name, r.hoursPerWeek, r.weeksPerYear, r.staffFree === true]),
    productiveUtilizationPct: state.productiveUtilizationPct,
    targetUtilizationPct: state.targetUtilizationPct,
    offerings: (Array.isArray(state.offerings) ? state.offerings : []).filter(o => o && typeof o === 'object').map(o => ({
      name: o.name,
      priceMonthly: o.priceMonthly,
      sessionsPerYear: o.sessionsPerYear,
      hoursPerSession: o.hoursPerSession,
      variableCostPerSession: o.variableCostPerSession,
      laborPctOfPrice: o.laborPctOfPrice,
      discountPct: o.discountPct,
      type: o.type,
      seats: o.seats,
      fillPct: o.fillPct,
      costPerRun: o.costPerRun,
      resource: o.resource,
      mixPct: o.mixPct,
      currentClients: o.currentClients,
      salesLossPct: o.salesLossPct
    }))
  });
}

/**
 * Normalizes offering mix percentages and calculates shares
 */
export function normalizeMix(offerings: Offering[]): MixResult {
  const sum = offerings.reduce((a, o) => a + (Number(o.mixPct) || 0), 0);

  // Return per-offering shares (sum to 1) for calculations.
  // NOTE: this does NOT mutate state or the offering values shown in the UI.
  if (sum <= 0) {
    const evenShare = offerings.length ? 1 / offerings.length : 0;
    return {
      sum: 0,
      needsNormalization: false,
      shares: offerings.map(() => evenShare),
    };
  }

  return {
    sum,
    needsNormalization: Math.abs(sum - 100) > 0.01,
    shares: offerings.map((o) => (Number(o.mixPct) || 0) / sum),
  };
}

/**
 * Variable cost per client per year: Var $/session plus contractor pay and the
 * global processing fee, both as a % of list price. Priced off priceMonthly (list price) so a future discount
 * model (roadmap 24a) must not change the base; the business absorbs discounts.
 */
function baseVariableCostPerClient(o: SanitizedOffering): number {
  return o.sessionsPerYear * o.variableCostPerSession + ((o.laborPctOfPrice + (o.feePct || 0)) / 100) * o.priceMonthly * 12;
}

/** Forecast share of a group run's fixed cost carried by each filled seat; 0 for other types. */
function runCostPerClient(o: SanitizedOffering): number {
  return o.type === 'group' ? o.costPerRun / (o.seats * (o.fillPct / 100)) : 0;
}

function annualVariableCostPerClient(o: SanitizedOffering): number {
  return baseVariableCostPerClient(o) + runCostPerClient(o);
}

/**
 * Current-mode runs for a group: seats only count when filled, so enrollment is
 * spread over filled seats (seats * fillPct/100), like forecast's per-client hours.
 * fillPct is clamped to 1-100 by sanitizeOfferings, so the divisor is always >= 1 seat.
 */
function currentGroupRuns(o: SanitizedOffering): number {
  return o.type === 'group' ? Math.ceil(o.currentClients / (o.seats * (o.fillPct / 100))) : 0;
}

/** Current-mode annual delivery cost: per-client costs plus one run cost per cohort (currentGroupRuns). */
function currentVariableCost(o: SanitizedOffering): number {
  return o.currentClients * baseVariableCostPerClient(o) + currentGroupRuns(o) * (o.type === 'group' ? o.costPerRun : 0);
}

const OFFERING_TYPES: readonly OfferingType[] = ['subscription', 'group', 'per-session', 'one-time'];

/** Cash flow replaces capital amortization with purchase cash and adds loan principal repayment. */
function yearOneCashAdjustment(expenses: ReturnType<typeof sanitizeExpenses>): number {
  return expenses.reduce((sum, expense) => {
    if (expense.category === 'Loan Payments' && expense.loanAprPct !== undefined) {
      const loan = loanYearOne(expense);
      return sum + loan.cash - loan.interest;
    }
    if (expense.frequency === 'one-time') return sum + expense.amount - annualizeExpense(expense);
    return sum;
  }, 0);
}

/** Single fallback point: anything unrecognized is a subscription. */
export function normalizeOfferingType(v: unknown): OfferingType {
  return OFFERING_TYPES.includes(v as OfferingType) ? (v as OfferingType) : 'subscription';
}

/** Absent or non-numeric input takes the default; numeric input is clamped by the caller. */
function finiteOr(v: unknown, fallback: number): number {
  const n = typeof v === 'string' && v.trim() !== '' ? Number(v) : v;
  return typeof n === 'number' && Number.isFinite(n) ? n : fallback;
}

/**
 * Forecast staff hours per client per year. A group run costs the same staff
 * time however full it is, so each client carries sessions*hours / filled seats.
 */
function annualStaffHoursPerClient(o: SanitizedOffering): number {
  const perClient = o.sessionsPerYear * o.hoursPerSession;
  return o.type === 'group' ? perClient / (o.seats * (o.fillPct / 100)) : perClient;
}

/** Ids of active resources whose tagged offerings draw no staff time. */
function staffFreeIds(resources: Resource[]): ReadonlySet<string> {
  return new Set(resources.filter((r) => r.staffFree).map((r) => r.id));
}

/** Forecast hours per client that land on the staff pool (none when the offering runs on a staff-free resource). */
function staffPoolHoursPerClient(o: SanitizedOffering, free: ReadonlySet<string>): number {
  return o.resource && free.has(o.resource) ? 0 : annualStaffHoursPerClient(o);
}

/** Group rows with a run cost: seats a run needs to cover itself, and that as % of its seats (Infinity when unreachable). */
function groupBreakEven(o: SanitizedOffering, annualRevenue: number): Pick<OfferingMetric, 'breakEvenSeats' | 'breakEvenFillPct'> {
  if (o.type !== 'group' || o.costPerRun <= 0) return {};
  const seats = breakEvenSeats(o.costPerRun, annualRevenue - baseVariableCostPerClient(o));
  return { breakEvenSeats: seats, breakEvenFillPct: (seats / o.seats) * 100 };
}

/** Per-client unit economics, independent of how many clients there are. */
function unitEconomics(o: SanitizedOffering, free: ReadonlySet<string> = new Set()): Pick<OfferingMetric, 'marginPerHour' | 'maxDiscountPct' | 'discountPct' | 'discountedMarginPerHour' | 'contributionPerClientMonthly' | 'hourFree' | 'breakEvenSeats' | 'breakEvenFillPct'> {
  const revenue = o.priceMonthly * 12;
  const contribution = revenue - annualVariableCostPerClient(o);
  // Staff-free offerings draw no staff time, so they rank as 'no staff' instead of by session hours.
  const hours = o.resource && free.has(o.resource) ? 0 : annualStaffHoursPerClient(o);
  // Best-case discount comes off the price only; variable and labor cost stay priced off list
  const discountedContribution = revenue * (1 - o.discountPct / 100) - annualVariableCostPerClient(o);
  return {
    contributionPerClientMonthly: contribution / 12,
    marginPerHour: hours > 0 ? contribution / hours : 0,
    discountPct: o.discountPct,
    hourFree: hours <= 0,
    ...groupBreakEven(o, revenue),
    discountedMarginPerHour: hours > 0 ? discountedContribution / hours : 0,
    // Deepest discount before delivery costs eat the whole price
    maxDiscountPct: revenue > 0 ? Math.max(0, (contribution / revenue) * 100) : 0
  };
}

/**
 * Current-mode staff hours: a group needs currentGroupRuns() runs, each costing
 * sessions*hours, so hours step with cohorts instead of scaling with enrollment.
 */
function currentStaffHours(o: SanitizedOffering): number {
  const perRun = o.sessionsPerYear * o.hoursPerSession;
  return o.type === 'group' ? currentGroupRuns(o) * perRun : o.currentClients * perRun;
}

/**
 * Sanitizes and validates offering data
 */
function sanitizeOfferings(offerings: Offering[], feePct = 0, resourceIds: ReadonlySet<string> = new Set()): SanitizedOffering[] {
  return offerings
    .filter((o) => o && typeof o === 'object')
    .map((o) => ({
      ...o,
      name: (typeof o.name === 'string' ? o.name : '').trim() || 'Offering',
      priceMonthly: clamp(toFinite(o.priceMonthly), 0, MAX_MONEY),
      // A one-time sale is one delivery that takes no recurring staff time
      sessionsPerYear: o.type === 'one-time' ? 1 : clamp(toFinite(o.sessionsPerYear), 0, MAX_COUNT),
      hoursPerSession: o.type === 'one-time' ? 0 : clamp(toFinite(o.hoursPerSession), 0, MAX_COUNT),
      variableCostPerSession: clamp(toFinite(o.variableCostPerSession), 0, MAX_MONEY),
      laborPctOfPrice: clamp(toFinite(o.laborPctOfPrice), 0, 100),
      feePct,
      discountPct: clamp(toFinite(o.discountPct), 0, 100),
      salesLossPct: sanitizeSalesLossPct(o.salesLossPct),
      type: normalizeOfferingType(o.type),
      seats: Math.floor(clamp(finiteOr(o.seats, 1), 1, MAX_COUNT)),
      fillPct: clamp(finiteOr(o.fillPct, 100), 1, 100),
      costPerRun: sanitizeCostPerRun(o.costPerRun),
      // A tag naming a missing or unset resource behaves as untagged
      resource: typeof o.resource === 'string' && resourceIds.has(o.resource) ? o.resource : undefined,
      mixPct: clamp(toFinite(o.mixPct), 0, 100),
      currentClients: clamp(Math.floor(toFinite(o.currentClients)), 0, MAX_COUNT),
    }))
    .filter((o) => o.name.length > 0);
}

/** Staff load as a % of capacity; a near-zero capacity divisor is capped so the result stays finite. */
function utilizationPct(hours: number, capacityHours: number): number {
  return capacityHours > 0 ? Math.min((hours / capacityHours) * 100, 1e9) : 0;
}

/**
 * Calculates capacity and utilization metrics
 */
function calculateCapacity(params: CapacityParams): Capacity {
  const { employees, productiveUtilizationPct, targetUtilizationPct, totalAnnualPaidHours } = params;

  // Use provided totalAnnualPaidHours if available, otherwise calculate from employees
  const annualPaidHours = totalAnnualPaidHours || (employees * HOURS_PER_YEAR);
  const annualServiceHours = annualPaidHours * (productiveUtilizationPct / 100);

  return {
    annualPaidHours,
    annualServiceHours,
    targetServiceHours: annualServiceHours * (targetUtilizationPct / 100)
  };
}

/**
 * Calculates cost metrics
 */
function calculateCosts(params: CostParams): Costs {
  const { employees, employeePay, monthlyCosts, annualExpenses = 0 } = params;

  const annualFixedCosts = monthlyCosts * 12 + annualExpenses;
  const annualPayroll = employees * employeePay;

  return {
    annualFixedCosts,
    annualPayroll,
    totalFixedCosts: annualFixedCosts + annualPayroll,
    yearOneCashFlow: 0
  };
}

/** Staff plus each active resource, with the busiest pool as the bottleneck (staff wins ties). */
function buildPools(staffPct: number, resources: Resource[], usedHours: number[]): { poolUtilization: PoolUtilization[]; bottleneck: PoolUtilization } {
  const poolUtilization: PoolUtilization[] = [
    { id: STAFF_POOL_ID, name: 'Staff', pct: staffPct },
    ...resources.map((r, i) => ({ id: r.id, name: r.name, pct: (usedHours[i] / resourceAnnualHours(r)) * 100 }))
  ];
  const bottleneck = poolUtilization.reduce((top, p) => (p.pct > top.pct ? p : top));
  return { poolUtilization, bottleneck };
}

/**
 * Calculates metrics for forecast mode
 */
function calculateForecastMode(offerings: SanitizedOffering[], capacity: Capacity, _costs: Costs, resources: Resource[], targetUtilizationPct: number): ModeResults {
  const { sum: mixSum, needsNormalization: mixNormalized, shares } = normalizeMix(offerings);

  // Per-customer expectations (weighted by mix shares)
  const free = staffFreeIds(resources);
  const serviceHoursPerClient = offerings.reduce((acc, o, idx) => {
    const share = shares[idx] || 0;
    return acc + share * staffPoolHoursPerClient(o, free);
  }, 0);

  // Each resource caps clients too: its tagged hours per client against its own target hours
  const poolHoursPerClient = resources.map((r) => offerings.reduce((acc, o, idx) =>
    o.resource === r.id ? acc + (shares[idx] || 0) * annualStaffHoursPerClient(o) : acc, 0));

  // With every delivery on staff-free resources staff never binds, so only the pools cap clients
  const staffUnbound = serviceHoursPerClient <= 0 && poolHoursPerClient.some((h) => h > 0);
  const staffClients = serviceHoursPerClient > 0 ?
    Math.floor(capacity.targetServiceHours / serviceHoursPerClient) : (staffUnbound ? Infinity : 0);
  const clients = resources.reduce((cap, r, i) => poolHoursPerClient[i] > 0 ?
    Math.min(cap, Math.floor(resourceAnnualHours(r) * (targetUtilizationPct / 100) / poolHoursPerClient[i])) : cap, staffClients);

  // Per-offering metrics
  const offeringMetrics = offerings.map((o, idx) => {
    const share = shares[idx] || 0;
    const offeringClients = Math.floor(clients * share * retainedSalesShare(o));
    const offeringSessions = offeringClients * o.sessionsPerYear;
    const offeringRevenue = offeringClients * (o.priceMonthly * 12);
    const offeringVariableCosts = offeringClients * annualVariableCostPerClient(o);
    const offeringMargin = offeringRevenue - offeringVariableCosts;

    return {
      name: o.name,
      clients: offeringClients,
      sessions: offeringSessions,
      revenue: offeringRevenue,
      variableCosts: offeringVariableCosts,
      margin: offeringMargin,
      marginPct: offeringRevenue > 0 ? (offeringMargin / offeringRevenue) * 100 : 0,
      ...unitEconomics(o, free)
    };
  });

  const clientsAfterLoss = offeringMetrics.reduce((total, metric) => total + metric.clients, 0);
  const totalSessions = offeringMetrics.reduce((total, metric) => total + metric.sessions, 0);
  const revenue = offeringMetrics.reduce((total, metric) => total + metric.revenue, 0);
  const variableCosts = offeringMetrics.reduce((total, metric) => total + metric.variableCosts, 0);
  const serviceHours = offerings.reduce((total, offering, idx) =>
    total + offeringMetrics[idx].clients * staffPoolHoursPerClient(offering, free), 0);
  const staffPct = utilizationPct(serviceHours, capacity.annualServiceHours);
  const resourceHours = resources.map((resource) => offerings.reduce((total, offering, idx) =>
    total + (offering.resource === resource.id ? offeringMetrics[idx].clients * annualStaffHoursPerClient(offering) : 0), 0));
  const { poolUtilization, bottleneck } = buildPools(staffPct, resources, resourceHours);
  const capacityPct = bottleneck.pct;

  return {
    clients: clientsAfterLoss,
    totalSessions,
    serviceHours,
    capacityPct,
    poolUtilization,
    bottleneck,
    revenue,
    variableCosts,
    offeringMetrics,
    mixSum,
    mixNormalized,
    serviceHoursPerClient
  };
}

/**
 * Calculates metrics for current operations mode
 */
function calculateCurrentMode(offerings: SanitizedOffering[], capacity: Capacity, _costs: Costs, resources: Resource[]): ModeResults {
  let clients = 0;
  let totalSessions = 0;
  let serviceHours = 0;
  let revenue = 0;
  let variableCosts = 0;

  const free = staffFreeIds(resources);

  // Calculate from actual current clients
  offerings.forEach(o => {
    const retainedClients = Math.floor(o.currentClients * retainedSalesShare(o));
    const adjusted = { ...o, currentClients: retainedClients };
    const offeringSessions = retainedClients * o.sessionsPerYear;
    const offeringRevenue = retainedClients * (o.priceMonthly * 12);
    const offeringVariableCosts = currentVariableCost(adjusted);
    const offeringServiceHours = o.resource && free.has(o.resource) ? 0 : currentStaffHours(adjusted);

    clients += retainedClients;
    totalSessions += offeringSessions;
    serviceHours += offeringServiceHours;
    revenue += offeringRevenue;
    variableCosts += offeringVariableCosts;
  });

  const staffPct = utilizationPct(serviceHours, capacity.annualServiceHours);
  const { poolUtilization, bottleneck } = buildPools(staffPct, resources,
    resources.map((r) => offerings.reduce((acc, o) => {
      const adjusted = { ...o, currentClients: Math.floor(o.currentClients * retainedSalesShare(o)) };
      return o.resource === r.id ? acc + currentStaffHours(adjusted) : acc;
    }, 0)));
  const capacityPct = bottleneck.pct;

  // Per-offering metrics
  const offeringMetrics = offerings.map(o => {
    const retainedClients = Math.floor(o.currentClients * retainedSalesShare(o));
    const adjusted = { ...o, currentClients: retainedClients };
    const offeringSessions = retainedClients * o.sessionsPerYear;
    const offeringRevenue = retainedClients * (o.priceMonthly * 12);
    const offeringVariableCosts = currentVariableCost(adjusted);
    const offeringMargin = offeringRevenue - offeringVariableCosts;

    return {
      name: o.name,
      clients: retainedClients,
      sessions: offeringSessions,
      revenue: offeringRevenue,
      variableCosts: offeringVariableCosts,
      margin: offeringMargin,
      marginPct: offeringRevenue > 0 ? (offeringMargin / offeringRevenue) * 100 : 0,
      ...unitEconomics(o, free)
    };
  });

  return {
    clients,
    totalSessions,
    serviceHours,
    capacityPct,
    poolUtilization,
    bottleneck,
    revenue,
    variableCosts,
    offeringMetrics,
    mixSum: offerings.reduce((a, o) => a + (o.mixPct || 0), 0),
    mixNormalized: false
  };
}

/**
 * Calculates break-even analysis
 */
function calculateBreakEven(results: ModeResults, costs: Costs): BreakEven {
  const { revenue, clients } = results;

  // Calculate weighted average contribution margin per client
  const totalContributionMargin = results.offeringMetrics.reduce((sum, metric) =>
    sum + metric.margin, 0);

  const contributionMarginPerClient = clients > 0 ? totalContributionMargin / clients : 0;
  // A near-zero revenue divisor is capped so the ratio stays finite (same rule as utilizationPct)
  const contributionMarginRatio = revenue > 0 ? clamp(totalContributionMargin / revenue, -1e9, 1e9) : 0;

  const breakEvenClients = contributionMarginPerClient > 0 ?
    Math.ceil(costs.totalFixedCosts / contributionMarginPerClient) : Infinity;

  const breakEvenRevenue = contributionMarginRatio > 0 ?
    costs.totalFixedCosts / contributionMarginRatio : Infinity;

  return {
    breakEvenClients,
    breakEvenRevenue,
    contributionMarginPerClient,
    contributionMarginRatio
  };
}

/**
 * Calculate tax estimates (2024 US rates, single filer, simplified)
 */
export function calculateTax(income: number): TaxEstimate {
  if (income <= 0) {
    return {
      seTax: 0,
      federalTax: 0,
      quarterlyEst: 0,
      takeHome: Math.max(0, income),
      effectiveRate: 0
    };
  }

  // Self-employment tax (15.3% up to $168,600, then 2.9% above on 92.35% of income)
  const seBase = income * 0.9235;
  const ssTax = Math.min(seBase, 168600) * 0.153;
  const medicareTax = Math.max(0, seBase - 168600) * 0.029;
  const seTax = ssTax + medicareTax;

  // Federal income tax (owner deducts half of SE tax and standard deduction of $14,600)
  const taxableIncome = Math.max(0, income - seTax / 2 - 14600);

  // 2024 tax brackets for single filer
  const brackets = [
    [11600, 0.10],
    [35550, 0.12],
    [53375, 0.22],
    [91425, 0.24],
    [51775, 0.32],
    [365625, 0.35],
    [Infinity, 0.37]
  ];

  let federalTax = 0;
  let remaining = taxableIncome;

  for (const [width, rate] of brackets) {
    if (remaining <= 0) break;
    const taxableInThisBracket = Math.min(remaining, width);
    federalTax += taxableInThisBracket * rate;
    remaining -= width;
  }

  const totalTax = seTax + federalTax;
  const effectiveRate = income > 0 ? Math.round((totalTax / income) * 100) : 0;

  return {
    seTax: Math.round(seTax),
    federalTax: Math.round(federalTax),
    quarterlyEst: Math.round(totalTax / 4),
    takeHome: Math.round(income - totalTax),
    effectiveRate
  };
}

/**
 * Main calculation engine with caching and debugging support
 */
export function calc(stateInput?: CalcState, options: CalcOptions = {}): CalcResult {
  const { enableCache = true, debug = false, ignoreCase = false } = options;
  // Optimistic/conservative lens: re-enter once with the case's bounds applied, so the
  // cache key sees the swapped fill/clients and every caller follows the case.
  if (!ignoreCase && getRangeCase() !== 'base') {
    const base = stateInput || globalThis.state;
    if (base) return calc(applyRangeCase(base), { ...options, ignoreCase: true });
  }
  const startTime = performance.now();
  totalCalcs++;

  // Use global state if no input provided
  const s = stateInput || globalThis.state;
  if (!s) {
    throw new Error('No state provided and global state not available');
  }

  // Generate cache key for this calculation
  const cacheKey = generateCacheKey(s);

  // Check cache first (LRU: delete + re-insert moves the entry to Map tail)
  if (enableCache && calculationCache.has(cacheKey)) {
    const cached = calculationCache.get(cacheKey);
    if (!cached) throw new Error('Calculation cache entry disappeared');
    calculationCache.delete(cacheKey);
    calculationCache.set(cacheKey, cached);
    cacheHits++;
    if (debug) console.warn('Using cached calculation result');
    lastCalcMs = performance.now() - startTime;
    return cached;
  }

  cacheMisses++;

  // Input validation and sanitization
  const intermediate: CalcIntermediate = {
    inputs: { ...s },
    sanitization: {},
    capacity: {},
    costs: {},
    modeResults: {},
    breakEven: {}
  };

  // Un-narrowed alias: the format checks below narrow `s` per branch
  const input: CalcState = s;

  // Handle both new (fullTime/partTime) and old (employees/hoursPerWeek) formats
  let fullTimeEmployees, partTimeEmployees, fullTimeEmployeePay, partTimeEmployeePay, totalAnnualPaidHours, totalPayroll;

  if ('fullTimeEmployees' in s && 'partTimeEmployees' in s) {
    // New format
    fullTimeEmployees = clamp(toFinite(s.fullTimeEmployees), 0, MAX_COUNT);
    partTimeEmployees = clamp(toFinite(s.partTimeEmployees), 0, MAX_COUNT);
    fullTimeEmployeePay = clamp(toFinite(s.fullTimeEmployeePay), 0, MAX_MONEY);
    partTimeEmployeePay = clamp(toFinite(s.partTimeEmployeePay), 0, MAX_MONEY);

    const fullTimeHoursPerYear = 40 * 52; // 2080
    const partTimeHoursPerYear = 20 * 52; // 1040
    totalAnnualPaidHours = (fullTimeEmployees * fullTimeHoursPerYear) + (partTimeEmployees * partTimeHoursPerYear);
    totalPayroll = (fullTimeEmployees * fullTimeEmployeePay) + (partTimeEmployees * partTimeEmployeePay);
  } else {
    // Old format - convert to new format
    const employees = clamp(toFinite(s.employees, 1), 1, MAX_COUNT);
    const employeePay = clamp(toFinite(s.employeePay), 0, MAX_MONEY);
    const hoursPerWeek = clamp(toFinite(s.hoursPerWeek, 40) || 40, 1, 168);
    const hoursPerYear = hoursPerWeek * 52;

    fullTimeEmployees = employees;
    partTimeEmployees = 0;
    fullTimeEmployeePay = employeePay;
    partTimeEmployeePay = 0;
    totalAnnualPaidHours = employees * hoursPerYear;
    totalPayroll = employees * employeePay;
  }

  // For compatibility with rest of code, use combined values
  const employees = fullTimeEmployees + partTimeEmployees || 1; // At least 1 for calculations
  const employeePay = employees > 0 ? totalPayroll / employees : 0; // Average pay per employee

  const monthlyCosts = clamp(toFinite(input.monthlyCosts), 0, MAX_MONEY);
  const processingFeePct = clamp(toFinite(input.processingFeePct), 0, 20);
  const expenses = sanitizeExpenses(input.expenses);
  const annualExpenses = annualExpenseTotal(expenses) + clamp(toFinite(input.processingFeePerTransaction), 0, 100) * clamp(toFinite(input.transactionsPerMonth), 0, 1e7) * 12;
  const productiveUtilizationPct = clamp(toFinite(input.productiveUtilizationPct), 0, 100);
  const targetUtilizationPct = clamp(toFinite(input.targetUtilizationPct), 0, 150);

  intermediate.sanitization = {
    fullTimeEmployees,
    partTimeEmployees,
    fullTimeEmployeePay,
    partTimeEmployeePay,
    totalAnnualPaidHours,
    totalPayroll,
    employees,
    employeePay,
    monthlyCosts,
    processingFeePct,
    annualExpenses,
    productiveUtilizationPct,
    targetUtilizationPct
  };

  // Sanitize offerings
  const resources = activeResources(input.resources);
  const offerings = sanitizeOfferings(Array.isArray(input.offerings) ? input.offerings : [], processingFeePct, new Set(resources.map((r) => r.id)));
  intermediate.sanitization.offerings = offerings;

  const mode = input.mode;

  // Early return for no offerings
  if (!offerings.length) {
    const capacity = calculateCapacity({ employees, productiveUtilizationPct, targetUtilizationPct, totalAnnualPaidHours });
    const costs = calculateCosts({ employees, employeePay, monthlyCosts, annualExpenses });

    const income = -costs.totalFixedCosts;
    costs.yearOneCashFlow = income - yearOneCashAdjustment(expenses);
    const result: CalcResult = {
      mode,
      offerings,
      ...capacity,
      ...costs,
      clients: 0,
      totalSessions: 0,
      serviceHours: 0,
      capacityPct: 0,
      poolUtilization: [{ id: STAFF_POOL_ID, name: 'Staff', pct: 0 }],
      bottleneck: { id: STAFF_POOL_ID, name: 'Staff', pct: 0 },
      revenue: 0,
      variableCosts: 0,
      income,
      mixSum: 0,
      mixNormalized: false,
      breakEvenClients: Infinity,
      breakEvenRevenue: Infinity,
      contributionMarginPerClient: 0,
      contributionMarginRatio: 0,
      offeringMetrics: [],
      ...calculateTax(income),
      ...(debug ? { _intermediate: intermediate } : {})
    };

    if (enableCache) cacheSet(cacheKey, result);

    return result;
  }

  // Calculate capacity and costs
  const capacity = calculateCapacity({ employees, productiveUtilizationPct, targetUtilizationPct, totalAnnualPaidHours });
  const costs = calculateCosts({ employees, employeePay: totalPayroll / (employees || 1), monthlyCosts, annualExpenses });

  intermediate.capacity = capacity;
  intermediate.costs = costs;

  // Calculate mode-specific results
  const modeResults = mode === 'forecast' ?
    calculateForecastMode(offerings, capacity, costs, resources, targetUtilizationPct) :
    calculateCurrentMode(offerings, capacity, costs, resources);

  intermediate.modeResults = modeResults;

  // Calculate break-even analysis
  const breakEven = calculateBreakEven(modeResults, costs);
  intermediate.breakEven = breakEven;

  // Compile final result
  const income = modeResults.revenue - costs.totalFixedCosts - modeResults.variableCosts;
  costs.yearOneCashFlow = income - yearOneCashAdjustment(expenses);
  const taxCalcs = calculateTax(income);

  const result: CalcResult = {
    mode,
    offerings,
    ...capacity,
    ...costs,
    ...modeResults,
    ...breakEven,
    income,
    ...taxCalcs,
    ...(debug ? { _intermediate: intermediate } : {})
  };

  if (enableCache) cacheSet(cacheKey, result);

  lastCalcMs = performance.now() - startTime;

  if (debug) {
    console.warn('Calculation completed:', {
      mode,
      clients: result.clients,
      revenue: result.revenue,
      income: result.income,
      cacheSize: calculationCache.size,
      calcTimeMs: lastCalcMs.toFixed(2)
    });
  }

  return result;
}

/**
 * Gets cache statistics including hit rate and timing
 */
export function getCacheStats(): CacheStats {
  const hitRate = totalCalcs > 0 ? Math.round((cacheHits / totalCalcs) * 100) : 0;
  return {
    size: calculationCache.size,
    maxSize: CACHE_MAX_SIZE,
    hitRate,
    hits: cacheHits,
    misses: cacheMisses,
    lastCalcMs: lastCalcMs.toFixed(2),
    totalCalcs
  };
}
