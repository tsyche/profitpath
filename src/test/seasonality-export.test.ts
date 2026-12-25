/**
 * Acceptance checks for slice seasonal-exports: what every export carries and what CSV import restores.
 * Real calc() and real export functions; only the browser edges (mail, popup, download) are stubbed.
 *
 * Expected figures, worked by hand. Fixture A: 10 clients x 1,000 x 12 = 120,000 revenue, 12,000 delivery,
 * 72,000 fixed. Summer peak weights total 1,200, so month revenue = 100w, delivery = 10w, net = 90w - 6,000.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { appStateFixture } from './test-utils';
import {
  buildCSV, exportAsFinancialReport, exportAsHTML, exportAsPDF, importFromCSV, shareViaEmail
} from '../../assets/services/miscService';
import { buildReportSections, buildWorkbookSheets } from '../../assets/services/reportSections';
import { buildXLSX, readXLSX } from '../../assets/utils/xlsx';
import { calc } from '../calculations/index';
import { setRangeCase } from '../calculations/rangeCase';
import { monthlyView, MONTHS } from '../calculations/seasonality';
import type { AppState } from '../types';

const SUMMER = [40, 40, 70, 100, 140, 190, 170, 160, 110, 80, 50, 50];
const FLAT = Array<number>(12).fill(100);
const SPIKE = [300, 100, ...Array<number>(10).fill(0)];

const REVENUE = SUMMER.map((w) => 100 * w);
const DELIVERY = SUMMER.map((w) => 10 * w);
const NET = SUMMER.map((w) => 90 * w - 6000);
const BALANCE = [-2400, -4800, -4500, -1500, 5100, 16200, 25500, 33900, 37800, 39000, 37500, 36000];
const CAPACITY = SUMMER.map((w) => (1200 / 1664) * w); // 1,200 h booked of 2,080 x 80%

const offering = (extra: Record<string, unknown> = {}) => ({
  id: 'a', name: 'Sessions', type: 'per-session', priceMonthly: 1000, sessionsPerYear: 12, hoursPerSession: 10,
  variableCostPerSession: 100, laborPctOfPrice: 0, mixPct: 100, currentClients: 10, ...extra
});
const fixtureA = (extra: Record<string, unknown> = {}): AppState => appStateFixture({
  mode: 'current', currency: 'USD', offerings: [offering()], fullTimeEmployees: 1, partTimeEmployees: 0,
  fullTimeEmployeePay: 60000, partTimeEmployeePay: 0, monthlyCosts: 1000, expenses: [], resources: [],
  productiveUtilizationPct: 80, targetUtilizationPct: 75, seasonality: SUMMER, ...extra
});
/** 10 entered clients, 5 in the conservative case, priced in euros. */
const rangedEuro = () => fixtureA({ currency: 'EUR', offerings: [offering({ currentClientsLow: 5, currentClientsHigh: 20 })] });

type Cell = string | number;
const num = (cell: Cell) => typeof cell === 'number' ? cell : Number(String(cell).replace(/^'/, '').replace(/[^\d.-]/g, ''));
const section = (st: AppState, title: string) => buildReportSections(st, calc(st)).find((s) => s.title === title);
const csvOf = (st: AppState) => buildCSV(st, calc(st));
const imported = (csv: string) => {
  const result = importFromCSV(csv);
  expect(result.errors).toEqual([]);
  return result.data as NonNullable<typeof result.data> & { seasonality?: number[] };
};
const isMonthCell = (cell: Cell, month: number) => [MONTHS[month], MONTHS[month].slice(0, 3)].includes(String(cell) as never);

// The sections and columns that existed before this slice, in order
const OLD_SECTIONS: [string, string][] = [
  ['BUSINESS PARAMETERS', 'Parameter,Value,Unit'],
  ['FINANCIAL RESULTS', 'Metric,Value,Unit'],
  ['SERVICE OFFERINGS', 'Name,Monthly Price,Sessions/yr,Hours/session,Var Cost/session,Mix %,Current Clients,Labor % of price,Type,Seats,Fill %,Fill % Low,Fill % High,Clients Low,Clients High,Best Discount %,Confidence,Note,Market Low,Market High,Market Avg,Market Note,Resource,Cost per run,Sessions Low,Sessions High,Sales Loss %,Sales Loss Low,Sales Loss High'],
  ['FIXED EXPENSES', 'Name,Category,Amount,Frequency,Life (yrs),Loan APR %'],
  ['RESOURCES', 'Name,Hours/week,Weeks/year,Staff-free'],
  ['MEMBERSHIP PLANS', 'Name,Monthly Fee,Credits/month,Member Discount %,Credits At Member Price,Eligible Offerings,Included Visits/month'],
  ['MEMBER PROFILES', 'Name,Visits/month by offering,Visits Low,Visits High']
];

beforeEach(() => {
  localStorage.clear();
  document.body.innerHTML = '';
});

describe('criterion 1: CSV and Excel always carry the SEASONALITY section', () => {
  for (const [name, weights] of [['Summer', SUMMER], ['Flat', FLAT], ['decimal', [12.5, ...FLAT.slice(1)]]] as const) {
    it(`${name}: header Month, Demand weight and the 12 raw weights, January first`, () => {
      const st = fixtureA({ seasonality: weights });
      const rows = MONTHS.map((month, i) => [month, weights[i]]);
      const found = section(st, 'SEASONALITY');
      expect(found?.header).toEqual(['Month', 'Demand weight']);
      expect(found?.rows).toEqual(rows);

      const sheet = readXLSX(buildXLSX(buildWorkbookSheets(st, calc(st)))).find((s) => s.name === 'SEASONALITY');
      expect(sheet?.rows).toEqual([['Month', 'Demand weight'], ...rows]);

      const lines = csvOf(st).split('\n');
      const at = lines.indexOf('SEASONALITY');
      expect(at, 'SEASONALITY title line').toBeGreaterThan(0);
      expect(lines[at + 1]).toBe('Month,Demand weight');
      expect(lines.slice(at + 2, at + 14).map((line) => line.replace(/"/g, ''))).toEqual(rows.map((r) => r.join(',')));
      expect(lines[at + 14] ?? '').toBe('');
    });
  }

  it('writes twelve typed zeros as they are stored, with no monthly view for them', () => {
    const st = { ...fixtureA(), seasonality: Array<number>(12).fill(0) };
    expect(section(st, 'SEASONALITY')?.rows.map((r) => r[1])).toEqual(Array(12).fill(0));
    expect(section(st, 'MONTHLY VIEW')).toBeUndefined();
  });

  it('leaves the existing sections, columns and order unchanged', () => {
    for (const weights of [FLAT, SUMMER]) {
      const st = fixtureA({ seasonality: weights });
      const old = buildReportSections(st, calc(st)).filter((s) => !['SEASONALITY', 'MONTHLY VIEW'].includes(s.title));
      expect(old.map((s) => [s.title, s.header.join(',')])).toEqual(OLD_SECTIONS);
    }
  });
});

describe('criterion 2: a CSV round trip restores the profile', () => {
  for (const [name, weights] of [['[300, 100, 0 x 10]', SPIKE], ['decimals', [0.5, 299.5, ...SUMMER.slice(2)]]] as const) {
    it(`restores ${name} exactly, with the same monthly results`, () => {
      const st = fixtureA({ seasonality: weights });
      const data = imported(csvOf(st));
      expect(data.seasonality).toEqual(weights);
      const restored = fixtureA({ offerings: data.offerings, expenses: data.expenses, resources: data.resources, seasonality: data.seasonality });
      expect(monthlyView(restored, calc(restored), restored.seasonality!)).toEqual(monthlyView(st, calc(st), st.seasonality!));
    });
  }
});

describe('criterion 3: importing flat, older and damaged files', () => {
  const offerings = 'Offerings\nName,P,S,H,V,M,C\nA,100,12,1,0,100,0\n';
  const withRows = (rows: string[]) => offerings + '\nSEASONALITY\nMonth,Demand weight\n' + rows.join('\n');
  const named = (values: string[]) => values.map((v, i) => `"${MONTHS[i] ?? 'Extra'}",${v}`);
  const good = SUMMER.map(String);

  it("a flat scenario's CSV gives Flat, not \"keep the current profile\"", () => {
    expect(imported(csvOf(fixtureA({ seasonality: FLAT }))).seasonality).toEqual(FLAT);
  });

  it('a CSV without the section leaves the profile undefined (regression guard)', () => {
    expect(imported(offerings).seasonality).toBeUndefined();
  });

  for (const [name, rows] of [
    ['no rows', []], ['11 rows', named(good.slice(1))], ['13 rows', named([...good, '50'])], ['all zeros', named(Array(12).fill('0'))]
  ] as const) {
    it(`a section with ${name} gives Flat`, () => {
      expect(imported(withRows([...rows])).seasonality).toEqual(FLAT);
    });
  }

  it('bad values follow the loading rules: negative 0, above 300 is 300, blank or text is 100', () => {
    const data = imported(withRows(named(['-5', '999', 'abc', '', 'NaN', 'Infinity', '0', '300', '12.5', '80', '80', '80'])));
    expect(data.seasonality).toEqual([0, 300, 100, 100, 100, 300, 0, 300, 12.5, 80, 80, 80]);
    expect(data.offerings).toHaveLength(1);
  });

  it('rows with the weight column missing never produce NaN', () => {
    const data = imported(withRows(MONTHS.map((month) => `"${month}"`)));
    expect(data.seasonality).toEqual(FLAT); // a missing weight is blank, so 100
    expect(data.offerings).toHaveLength(1);
  });
});

describe('criterion 4: the MONTHLY VIEW section', () => {
  const monthRows = (st: AppState) => {
    const found = section(st, 'MONTHLY VIEW');
    expect(found, 'MONTHLY VIEW section').toBeDefined();
    const all: Cell[][] = [found!.header, ...found!.rows];
    const column = (pattern: RegExp) => {
      const at = found!.header.findIndex((h) => pattern.test(String(h)));
      expect(at, `a column matching ${pattern} in ${found!.header.join(' | ')}`).toBeGreaterThanOrEqual(0);
      return MONTHS.map((_, month) => {
        const row = found!.rows.find((r) => isMonthCell(r[0], month));
        expect(row, MONTHS[month]).toBeDefined();
        return num(row![at]);
      });
    };
    const labelled = (pattern: RegExp) => all.filter((row) => row.some((cell) => pattern.test(String(cell))) && !MONTHS.some((_, m) => isMonthCell(row[0], m)))
      .map((row) => row.map((cell) => typeof cell === 'number' ? Math.round(cell) : cell).join(' ')).join(' ').replace(/,/g, '');
    return { column, labelled };
  };

  it('is absent for a flat profile (regression guard)', () => {
    const st = fixtureA({ seasonality: FLAT });
    expect(section(st, 'MONTHLY VIEW')).toBeUndefined();
    expect(csvOf(st)).not.toContain('MONTHLY VIEW');
  });

  it('has 12 months of revenue, variable cost, fixed cost, net, cash change, balance and capacity %', () => {
    const { column } = monthRows(fixtureA());
    const close = (actual: number[], expected: number[], digits = 0) => actual.forEach((v, i) => expect(v, MONTHS[i]).toBeCloseTo(expected[i], digits));
    close(column(/revenue/i), REVENUE);
    close(column(/variable/i), DELIVERY);
    close(column(/fixed/i), Array(12).fill(6000));
    close(column(/^net/i), NET);
    close(column(/cash change/i), NET);
    close(column(/balance/i), BALANCE);
    column(/capacity|use/i).forEach((v, i) => expect(Math.abs(v - CAPACITY[i]), MONTHS[i]).toBeLessThanOrEqual(0.051));
  });

  it('has the summary: peak month, lowest balance and its month, opening cash needed', () => {
    const { labelled } = monthRows(fixtureA());
    expect(labelled(/peak/i)).toContain('June');
    expect(labelled(/low/i)).toContain('February');
    expect(labelled(/low/i)).toMatch(/-\D{0,2}4800/);
    expect(labelled(/opening/i)).toMatch(/4800/);
  });

  it('reaches the workbook and the CSV', () => {
    const st = fixtureA();
    expect(csvOf(st)).toContain('\nMONTHLY VIEW\n');
    expect(buildWorkbookSheets(st, calc(st)).map((s) => s.name)).toContain('MONTHLY VIEW');
  });

  it('is ignored by CSV import', () => {
    const csv = csvOf(fixtureA());
    expect(csv).toContain('MONTHLY VIEW');
    const without = csv.split('\n\n').filter((block) => !block.startsWith('MONTHLY VIEW')).join('\n\n');
    const strip = (data: unknown) => JSON.stringify(data).replace(/"(id|resource)":"[^"]*",?/g, '');
    expect(strip(imported(csv))).toBe(strip(imported(without)));
    expect(imported(csv).seasonality).toEqual(SUMMER);
  });

  it('criterion 8: follows the conservative case and writes euros', () => {
    setRangeCase('conservative'); // 5 clients: revenue 50w, net 45w - 6,000
    const st = rangedEuro();
    const { column, labelled } = monthRows(st);
    expect(column(/revenue/i)[5]).toBeCloseTo(9500, 0);
    expect(column(/^net/i)[5]).toBeCloseTo(2550, 0);
    expect(column(/balance/i)[11]).toBeCloseTo(-18000, 0);
    expect(labelled(/low/i)).toContain('December');
    expect(labelled(/opening/i)).toMatch(/18000/);
    expect(JSON.stringify(section(st, 'MONTHLY VIEW'))).not.toContain('$');
  });
});

describe('criterion 6: the over-capacity warning in CSV and Excel', () => {
  const view = (st: AppState) => JSON.stringify(section(st, 'MONTHLY VIEW'));

  it('is present when a month is over 100%', () => {
    const st = fixtureA();
    expect(view(st)).toMatch(/overtime|extra help/i);
    expect(csvOf(st)).toMatch(/overtime|extra help/i);
    expect(JSON.stringify(buildWorkbookSheets(st, calc(st)))).toMatch(/overtime|extra help/i);
  });

  it('is absent otherwise', () => {
    const st = fixtureA({ offerings: [offering({ currentClients: 5 })] }); // June 68.5%
    expect(section(st, 'MONTHLY VIEW')).toBeDefined();
    expect(csvOf(st)).not.toMatch(/overtime|extra help/i);
  });
});

/* ---- PDF, HTML, email and financial report ---- */

type Format = 'PDF' | 'HTML' | 'email' | 'financial report';
interface Report { text: string; rows: string[][]; doc: Document | null }

async function produce(format: Format, st: AppState): Promise<Report> {
  const host = window as unknown as { state: unknown; calc: unknown; lastMetrics: unknown };
  host.state = st;
  host.calc = calc;
  host.lastMetrics = calc(st);
  let written = '';
  const blobs: Blob[] = [];
  const mail = { href: '', origin: 'https://example.test', pathname: '/', search: '', hash: '' };
  if (format === 'email') {
    vi.stubGlobal('location', mail);
    shareViaEmail();
    const body = decodeURIComponent(mail.href.split('&body=')[1] ?? '');
    expect(body, 'mail body').not.toBe('');
    // A month's line is the one starting with its name, whatever bullet precedes it
    return { text: body, rows: body.split('\n').map((line) => [line.replace(/^[\s\-*]+/, '')]), doc: null };
  }
  if (format === 'HTML') {
    vi.mocked(URL.createObjectURL).mockImplementation((blob) => { blobs.push(blob as Blob); return 'blob:x'; });
    await exportAsHTML();
    written = await new Promise<string>((done) => {
      const reader = new FileReader();
      reader.onload = () => done(String(reader.result));
      reader.readAsText(blobs[0]);
    });
  } else {
    vi.spyOn(window, 'open').mockReturnValue({
      document: { write: (...parts: string[]) => { written += parts.join(''); }, close() {} },
      focus() {}, print() {}
    } as unknown as Window);
    if (format === 'PDF') exportAsPDF(); else exportAsFinancialReport();
  }
  const doc = new DOMParser().parseFromString(written, 'text/html');
  doc.querySelectorAll('style, script').forEach((node) => node.remove());
  const rows = Array.from(doc.querySelectorAll('tr'), (tr) => Array.from(tr.querySelectorAll('th, td'), (c) => (c.textContent ?? '').trim()));
  return { text: doc.body.textContent ?? '', rows, doc };
}

const FORMATS: Format[] = ['PDF', 'HTML', 'email', 'financial report'];
/** The row or line of one month, found by its leading month name. */
const monthLine = (report: Report, month: number) => {
  const name = new RegExp(`^(${MONTHS[month]}|${MONTHS[month].slice(0, 3)})\\b`);
  return report.rows.filter((row) => name.test(row[0] ?? '')).map((row) => row.join(' '));
};
const count = (text: string, pattern: RegExp) => (text.match(new RegExp(pattern, 'gi')) ?? []).length;

describe('criteria 5, 6 and 8: PDF, HTML, email and financial report', () => {
  beforeEach(() => vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] }));
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  for (const format of FORMATS) {
    it(`${format}: 12 months, peak, low month, opening cash, before tax and January purchases`, async () => {
      const flat = await produce(format, fixtureA({ seasonality: FLAT }));
      const report = await produce(format, fixtureA());
      for (let m = 0; m < 12; m++) expect(monthLine(report, m), MONTHS[m]).toHaveLength(1);
      for (const figure of ['$19,000', '$11,100', '137.0%']) expect(monthLine(report, 5)[0]).toContain(figure);
      expect(monthLine(report, 0)[0]).toContain('-$2,400');
      expect(report.text).toMatch(/peak[\s\S]{0,80}June/i);
      expect(report.text).toMatch(/lowest[\s\S]{0,80}February/i);
      expect(report.text).toContain('-$4,800');
      expect(report.text).toMatch(/opening cash[^$]{0,60}\$4,800/i);
      expect(count(report.text, /before tax/)).toBeGreaterThan(count(flat.text, /before tax/));
      expect(report.text).toMatch(/one-time purchases?[^.\n]*January/i);
    });

    it(`${format}: a flat profile adds no seasonal section (regression guard)`, async () => {
      const report = await produce(format, fixtureA({ seasonality: FLAT }));
      for (let m = 0; m < 12; m++) expect(monthLine(report, m), MONTHS[m]).toHaveLength(0);
      expect(report.text).not.toMatch(/peak month|opening cash|lowest balance|overtime|extra help/i);
    });

    it(`${format}: warns when a month is over capacity`, async () => {
      expect((await produce(format, fixtureA())).text).toMatch(/overtime|extra help/i);
    });

    it(`${format}: no warning when no month is over capacity`, async () => {
      const report = await produce(format, fixtureA({ offerings: [offering({ currentClients: 5 })] }));
      expect(monthLine(report, 5)).toHaveLength(1);
      expect(report.text).not.toMatch(/overtime|extra help/i);
    });

    it(`${format}: uses the conservative case and euros`, async () => {
      setRangeCase('conservative');
      const report = await produce(format, rangedEuro());
      expect(monthLine(report, 5), 'June row').toHaveLength(1);
      expect(monthLine(report, 5)[0]).toContain('€9,500');
      expect(monthLine(report, 5)[0]).toContain('€2,550');
      expect(report.text).toContain('-€18,000');
      expect(report.text).toMatch(/opening cash[^€]{0,60}€18,000/i);
      expect(monthLine(report, 5)[0]).not.toContain('$');
    });

    it(`${format}: names the busiest resource in the warning, as text`, async () => {
      const name = 'Room <b>A</b>';
      const report = await produce(format, fixtureA({
        offerings: [offering({ resource: 'room' })],
        resources: [{ id: 'room', name, hoursPerWeek: 10, weeksPerYear: 30 }]
      }));
      expect(report.text).toContain(`Over 100% of ${name} capacity`);
      expect(report.doc?.querySelector('b') ?? null).toBeNull();
    });
  }
});

describe('criterion 7: the financial report quarters', () => {
  beforeEach(() => vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] }));
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });
  const quarters = (report: Report) => ['Q1', 'Q2', 'Q3', 'Q4', 'Full Year'].map((label) =>
    report.rows.find((row) => row[0]?.startsWith(label))!.slice(1, 5));
  const UNIFORM = 'Note: Quarterly figures assume uniform distribution. Actual results may vary with seasonality.';

  it('are the sums of their three months, and the full year stays annual', async () => {
    const report = await produce('financial report', fixtureA());
    expect(quarters(report)).toEqual([
      ['$15,000', '$1,500', '$18,000', '-$4,500'],
      ['$43,000', '$4,300', '$18,000', '$20,700'],
      ['$44,000', '$4,400', '$18,000', '$21,600'],
      ['$18,000', '$1,800', '$18,000', '-$1,800'],
      ['$120,000', '$12,000', '$72,000', '$36,000']
    ]);
    expect(report.text).not.toMatch(/uniform distribution/i);
    expect(report.text).toMatch(/(seasonal|Summer peak)[^.\n]{0,20}(profile|pattern)/i);
  });

  it('keeps the old table and note for a flat profile (regression guard)', async () => {
    const report = await produce('financial report', fixtureA({ seasonality: FLAT }));
    const quarter = ['$30,000', '$3,000', '$18,000', '$9,000'];
    expect(quarters(report)).toEqual([quarter, quarter, quarter, quarter, ['$120,000', '$12,000', '$72,000', '$36,000']]);
    expect(report.text).toContain(UNIFORM);
  });
});
