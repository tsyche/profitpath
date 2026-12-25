import { test, expect, type Page } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';

const FLAT = Array(12).fill(100);
const SUMMER = [40, 40, 70, 100, 140, 190, 170, 160, 110, 80, 50, 50];
const MONTH_NAMES = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

const offering = (extra: Record<string, unknown> = {}) => ({
  id: 'a', name: 'Sessions', type: 'per-session', priceMonthly: 1000, sessionsPerYear: 12, hoursPerSession: 10,
  variableCostPerSession: 100, laborPctOfPrice: 0, mixPct: 100, currentClients: 10, ...extra
});
const fixtureA = (extra: Record<string, unknown> = {}) => ({
  mode: 'current', currency: 'USD', offerings: [offering()], fullTimeEmployees: 1, partTimeEmployees: 0,
  fullTimeEmployeePay: 60000, partTimeEmployeePay: 0, monthlyCosts: 1000, processingFeePct: 0,
  processingFeePerTransaction: 0, transactionsPerMonth: 0, expenses: [], resources: [],
  membershipPlans: [], memberProfiles: [], productiveUtilizationPct: 80, targetUtilizationPct: 75,
  lockMix: false, loadedTemplate: null, notes: '', ...extra
});

type Layout = 'legacy' | 'workspaces';
interface Seed { state?: unknown; level?: string; onboarded?: boolean }

/** Seeds only what is absent, so a reload reads back what the app itself stored. */
async function seed(page: Page, { state = fixtureA(), level = 'intermediate', onboarded = true }: Seed = {}) {
  await page.addInitScript(([draft, experienceLevel, done]) => {
    if (draft && !localStorage.getItem('profitpath-state')) localStorage.setItem('profitpath-state', JSON.stringify(draft));
    if (!localStorage.getItem('profitpath-settings')) localStorage.setItem('profitpath-settings', JSON.stringify({ experienceLevel }));
    if (done) localStorage.setItem('profitpath-onboarding-completed', 'true');
  }, [state, level, onboarded] as const);
}

const ready = (page: Page) => page.waitForFunction(() => Boolean((window as any).lastMetrics));
const appState = (page: Page) => page.evaluate(() => (window as any).state);
const profile = async (page: Page) => (await appState(page)).seasonality;
const preset = (page: Page) => page.locator('#seasonalityPreset');
const results = (page: Page) => page.locator('#seasonalityResults');

/** Opens the panel on the page as it stands, through the real navigation of either layout. */
async function openPanel(page: Page, layout: Layout = 'legacy') {
  await ready(page);
  if (layout === 'legacy') {
    const tab = page.locator('#analysisAnalyzeTab');
    await tab.click();
  } else {
    await page.getByRole('navigation', { name: 'Workspaces' }).getByRole('link', { name: 'Results', exact: true }).click();
    const question = page.locator('#workspaceQuestion-season');
    if (await question.getAttribute('open') === null) await question.locator(':scope > summary').click();
  }
  const toggle = page.locator('#seasonalityToggle');
  await expect(toggle).toBeVisible();
  if (await toggle.getAttribute('aria-expanded') === 'false') await toggle.click();
  await expect(preset(page)).toBeVisible();
}

async function start(page: Page, options: Seed = {}, layout: Layout = 'legacy') {
  await seed(page, options);
  await page.goto(layout === 'legacy' ? '/' : '/?layout=workspaces&view=results');
  await openPanel(page, layout);
}

const row = (page: Page, month: string) => results(page).locator('tr').filter({ hasText: new RegExp(`^\\s*${month.slice(0, 3)}`) });

/** The cell of a month row under the first column header matching `header`. */
async function cell(page: Page, month: string, header: RegExp) {
  const headers = await results(page).locator('table').first().locator('thead th').allTextContents();
  const index = headers.findIndex(text => header.test(text.trim()));
  expect(index, `a column matching ${header} in ${headers.join(' | ')}`).toBeGreaterThanOrEqual(0);
  return row(page, month).locator('th, td').nth(index);
}

test('Fixture A with Summer peak shows monthly figures, peak, low month, opening cash and the overtime warning', async ({ page }) => {
  await start(page);
  await expect(results(page)).not.toContainText(/overtime|extra help/i);
  await preset(page).selectOption('summer');
  await expect(await cell(page, 'January', /net/i)).toHaveText('-$2,400');
  await expect(await cell(page, 'March', /net/i)).toHaveText('$300');
  await expect(await cell(page, 'June', /net/i)).toHaveText('$11,100');
  for (const month of MONTH_NAMES) await expect(row(page, month)).toHaveCount(1);
  for (const [month, capacity] of [['May', '101.0%'], ['June', '137.0%'], ['July', '122.6%'], ['August', '115.4%']]) {
    await expect(row(page, month)).toContainText(capacity);
  }
  await expect(results(page)).toContainText(/peak[\s\S]{0,60}June/i);
  await expect(results(page)).toContainText('137.0%');
  await expect(results(page)).toContainText(/low[\s\S]{0,60}February/i);
  await expect(results(page)).toContainText('-$4,800');
  await expect(results(page)).toContainText(/opening cash[^$]{0,60}\$4,800/i);
  await expect(results(page).getByText(/overtime|extra help/i).first()).toBeVisible();
  await expect(row(page, 'June')).toContainText('$19,000'); // over capacity keeps its revenue
  await preset(page).selectOption('flat');
  await expect(results(page)).not.toContainText(/overtime|extra help/i);
});

test('the control offers the five presets and calls them editable starting points', async ({ page }) => {
  await start(page);
  expect(await preset(page).locator('option').evaluateAll(options => options.map(o => (o as HTMLOptionElement).value)))
    .toEqual(expect.arrayContaining(['flat', 'summer', 'winter', 'holiday', 'school-year']));
  const panel = page.locator('#seasonalityWrapper');
  await expect(panel).toContainText(/starting point/i);
  await expect(panel).toContainText(/not industry data/i);
});

test('a subscription keeps revenue flat while its net follows delivery cost', async ({ page }) => {
  await start(page, { state: fixtureA({ offerings: [offering({ type: 'subscription' })] }) });
  await preset(page).selectOption('summer');
  for (const month of MONTH_NAMES) await expect(await cell(page, month, /revenue/i)).toHaveText('$10,000');
  await expect(await cell(page, 'January', /net/i)).toHaveText('$3,600');
  await expect(await cell(page, 'June', /net/i)).toHaveText('$2,100');
  await expect(results(page)).toContainText(/opening cash[^$]{0,60}\$0(?![\d,])/i);
});

test('a one-time purchase is counted in January cash and labelled so', async ({ page }) => {
  const expenses = [{ id: 'kit', name: 'Kit', category: 'Equipment', amount: 30000, frequency: 'one-time', lifeYears: 3 }];
  await start(page, { state: fixtureA({ expenses }) });
  await preset(page).selectOption('summer');
  await expect(await cell(page, 'January', /cash change/i)).toHaveText('-$32,400');
  await expect(results(page)).toContainText('-$34,800');
  await expect(results(page)).toContainText(/opening cash[^$]{0,60}\$34,800/i);
  await expect(page.locator('#seasonalityBody').getByText(/one-time purchases?[^.]*January/i).first()).toBeVisible();
});

test('the panel states its assumptions, shows each resource beside staff and leaves memberships out', async ({ page }) => {
  await start(page, { state: fixtureA({
    offerings: [offering({ resource: 'room' })],
    resources: [{ id: 'room', name: 'Treatment room XQ', hoursPerWeek: 40, weeksPerYear: 30 }],
    membershipPlans: [{ id: 'm', name: 'Zebra club plan', monthlyFee: 100, creditsPerMonth: 120, memberDiscountPct: 0, eligible: ['a'] }]
  }) });
  await preset(page).selectOption('summer');
  await expect(results(page)).toContainText('Treatment room XQ');
  await expect(row(page, 'June')).toContainText('137.0%');
  await expect(row(page, 'June')).toContainText('190.0%');
  const text = (await page.locator('#seasonalityWrapper').innerText()).replace(/\s+/g, ' ');
  expect(text).toMatch(/before tax/i);
  expect(text).toMatch(/January (to|through|–|-) ?December/i);
  for (const word of [/payroll/i, /overhead/i, /per-transaction/i, /flat/i]) expect(text).toMatch(word);
  expect(text).toMatch(/allocation/i);
  expect(text).toMatch(/run schedule/i);
  expect(text).toMatch(/part-year/i);
  expect(text).toMatch(/average/i);
  expect(text).not.toContain('Zebra club plan');
});

test('choosing a preset leaves the annual results unchanged', async ({ page }) => {
  await start(page);
  const annual = () => page.evaluate(() => JSON.stringify((window as any).calc((window as any).state, { enableCache: false })));
  const before = await annual();
  const income = await page.locator('#kpiIncome').textContent();
  await preset(page).selectOption('summer');
  expect(await profile(page)).toEqual(SUMMER);
  expect(await annual()).toBe(before);
  await expect(page.locator('#kpiIncome')).toHaveText(income!);
});

test('the profile survives reload, and undo and redo move between Flat and the preset', async ({ page }) => {
  // No saved draft: a missing default in the app state would only show up this way
  await seed(page, { state: null });
  await page.goto('/');
  await openPanel(page);
  await preset(page).selectOption('summer');
  await page.locator('#undoBtn').click();
  await expect(preset(page)).toHaveValue('flat');
  expect(await profile(page)).toEqual(FLAT);
  await page.locator('#redoBtn').click();
  await expect(preset(page)).toHaveValue('summer');
  expect(await profile(page)).toEqual(SUMMER);
  await page.reload();
  await openPanel(page);
  await expect(preset(page)).toHaveValue('summer');
  expect(await profile(page)).toEqual(SUMMER);
});

test('saved scenarios restore their profile, and one without the field loads as Flat', async ({ page }) => {
  await start(page);
  await preset(page).selectOption('summer');
  const load = (name: string) => page.evaluate(wanted => {
    const w = window as any;
    w.loadScenario(w.getAllScenarios().find((s: any) => s.name === wanted).id);
  }, name);
  await page.evaluate(() => (window as any).saveScenario('Seasonal'));
  await preset(page).selectOption('flat');
  await load('Seasonal');
  await expect(preset(page)).toHaveValue('summer');
  expect(await profile(page)).toEqual(SUMMER);
  await page.evaluate(() => {
    const w = window as any;
    const state = structuredClone(w.state);
    delete state.seasonality;
    const all = w.getAllScenarios();
    all.push({ id: 'old', name: 'Old', timestamp: 'then', createdAt: '2026-01-01T00:00:00Z', state });
    localStorage.setItem('profitpath-scenarios', JSON.stringify(all));
  });
  await load('Old');
  await expect(preset(page)).toHaveValue('flat');
  expect(await profile(page)).toEqual(FLAT);
});

test('a stored custom profile reloads unchanged', async ({ page }) => {
  const custom = [300, 100, ...Array(10).fill(0)];
  await start(page, { state: fixtureA({ seasonality: custom }) });
  await page.reload();
  await openPanel(page);
  expect(await profile(page)).toEqual(custom);
  await expect(await cell(page, 'January', /revenue/i)).toHaveText('$90,000');
  await expect(await cell(page, 'February', /revenue/i)).toHaveText('$30,000');
  await expect(page.locator('#seasonalityWrapper')).not.toContainText(/NaN|Infinity/);
});

const LAYOUTS: Layout[] = ['legacy', 'workspaces'];

for (const layout of LAYOUTS) {
  test(`${layout}: a share link carries the profile to a new recipient`, async ({ page, browser }) => {
    await start(page, {}, layout);
    await preset(page).selectOption('summer');
    const url: string = await page.evaluate(() => (window as any).encodeScenarioToURL((window as any).state));
    const context = await browser.newContext();
    const recipient = await context.newPage();
    await seed(recipient, { state: null });
    await recipient.goto(url);
    await openPanel(recipient, layout);
    await expect(preset(recipient)).toHaveValue('summer');
    expect(await profile(recipient)).toEqual(SUMMER);
    await context.close();
  });

  test(`${layout}: a read-only link keeps the preset locked after render and reload`, async ({ page, browser }) => {
    await start(page, {}, layout);
    await preset(page).selectOption('summer');
    const url: string = await page.evaluate(() => (window as any).encodeScenarioToURL((window as any).state, { readonly: true }));
    const context = await browser.newContext();
    const recipient = await context.newPage();
    await seed(recipient, { state: null });
    await recipient.goto(url);
    await openPanel(recipient, layout);
    await expect(preset(recipient)).toHaveValue('summer');
    await expect(preset(recipient)).toBeDisabled();
    await recipient.evaluate(() => (window as any).render());
    await expect(preset(recipient)).toBeDisabled();
    await recipient.reload();
    await openPanel(recipient, layout);
    await expect(preset(recipient)).toBeDisabled();
    await expect(preset(recipient)).toHaveValue('summer');
    await context.close();
  });

  test(`${layout}: no horizontal scroll at 375px with the panel open`, async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 812 });
    await start(page, { state: fixtureA({
      offerings: [offering({ resource: 'room' })],
      resources: [{ id: 'room', name: 'A rather long treatment room resource name', hoursPerWeek: 40, weeksPerYear: 30 }]
    }) }, layout);
    await preset(page).selectOption('summer');
    await expect(row(page, 'December')).toHaveCount(1);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(375);
    expect(await page.evaluate(() => document.body.scrollWidth)).toBeLessThanOrEqual(375);
  });

  for (const scheme of ['dark', 'light'] as const) {
    test(`${layout}: axe reports no violations on the open panel (${scheme})`, async ({ page }) => {
      await page.emulateMedia({ colorScheme: scheme });
      await start(page, {}, layout);
      await preset(page).selectOption('summer');
      await page.waitForFunction(() => document.getAnimations().every(a => a.playState !== 'running'));
      const { violations } = await new AxeBuilder({ page }).include('#seasonalityWrapper').analyze();
      expect(violations.map(v => `${v.id}: ${v.nodes.map(n => n.target.join(' ')).join(' | ')}`)).toEqual([]);
    });
  }
}

test('loading a link without the field while Summer is active gives Flat', async ({ page }) => {
  await start(page);
  await preset(page).selectOption('summer');
  const url: string = await page.evaluate(() => {
    const state = structuredClone((window as any).state);
    delete state.seasonality;
    return (window as any).encodeScenarioToURL(state);
  });
  await page.goto(url);
  await openPanel(page);
  await expect(preset(page)).toHaveValue('flat');
  expect(await profile(page)).toEqual(FLAT);
});

async function expectFlat(page: Page) {
  await expect.poll(() => profile(page)).toEqual(FLAT);
}

async function classicSummer(page: Page, options: Seed = {}) {
  await start(page, options);
  await preset(page).selectOption('summer');
  expect(await profile(page)).toEqual(SUMMER);
}

test('Reset defaults returns the profile to Flat', async ({ page }) => {
  await classicSummer(page);
  await page.locator('#resetBtn').click();
  await expectFlat(page);
  await expect(preset(page)).toHaveValue('flat');
});

test('loading an industry template returns the profile to Flat', async ({ page }) => {
  await classicSummer(page);
  await page.locator('#templatesBtn').click();
  await page.locator('#templatesModal .tmpl-card').first().click();
  await expect.poll(async () => (await appState(page)).loadedTemplate).not.toBeNull();
  await expectFlat(page);
});

/** The onboarding dialogs attach their click handlers shortly after appearing, so each click is retried. */
async function chooseIndustry(page: Page, industry: string) {
  const option = page.locator(`.industry-option[data-industry="${industry}"]`);
  await expect(async () => {
    // A retry after the picker has opened must not wait for the welcome button, which is gone by then
    if (!await option.isVisible()) await page.locator('.welcome-btn[data-action="industry"]').click({ timeout: 500 });
    await expect(option).toBeVisible({ timeout: 500 });
  }).toPass();
  await expect(async () => {
    if (await option.isVisible()) await option.click({ timeout: 500 });
    await expect(page.locator('.success-btn[data-action="explore"]')).toBeVisible({ timeout: 500 });
  }).toPass();
}

test('choosing a template in onboarding returns the profile to Flat', async ({ page }) => {
  await seed(page, { state: fixtureA({ seasonality: SUMMER }), onboarded: false });
  await page.goto('/');
  await ready(page);
  expect(await profile(page)).toEqual(SUMMER);
  await chooseIndustry(page, 'cleaning');
  await expect.poll(async () => (await appState(page)).loadedTemplate).toBe('cleaning');
  await expectFlat(page);
});

for (const [name, action, confirm] of [
  ['a Workspaces example', 'templates', 'Use this example'],
  ['Start blank', 'blank', 'Start blank']
]) {
  test(`using ${name} returns the profile to Flat`, async ({ page }) => {
    await start(page, {}, 'workspaces');
    await preset(page).selectOption('summer');
    expect(await profile(page)).toEqual(SUMMER);
    await page.getByRole('navigation', { name: 'Workspaces' }).getByRole('link', { name: 'Model', exact: true }).click();
    const help = page.locator('.workspace-getting-started');
    if (await help.getAttribute('open') === null) await help.locator('summary').click();
    await help.locator(`[data-workspace-action="${action}"]`).click();
    await page.getByRole('dialog').getByRole('button', { name: confirm, exact: true }).click();
    await expectFlat(page);
  });
}

for (const level of ['beginner', 'intermediate', 'advanced']) {
  test(`Workspaces at ${level}: the Results question reaches the panel`, async ({ page }) => {
    await seed(page, { level });
    await page.goto('/?layout=workspaces&view=results');
    await ready(page);
    await expect(page.locator('#workspaceQuestion-season > summary')).toHaveText('How does the year look month by month?');
    await openPanel(page, 'workspaces');
  });
}

for (const level of ['intermediate', 'advanced']) {
  test(`Classic at ${level}: the panel is in the Analyze tab`, async ({ page }) => {
    await start(page, { level });
    await expect(page.locator('#analysisAnalyzePanel #seasonalityWrapper')).toBeVisible();
  });
}

test('Classic at beginner: the panel is hidden', async ({ page }) => {
  await seed(page, { level: 'beginner' });
  await page.goto('/');
  await ready(page);
  await expect(page.locator('#seasonalityWrapper')).toHaveCount(1);
  await expect(page.locator('#seasonalityWrapper')).toBeHidden();
});

// ---- edit-months-chart: type each month's demand and see the year as a chart ----

const WINTER = [180, 160, 120, 80, 60, 50, 50, 60, 80, 100, 120, 140];
const SPIKE = [300, 100, ...Array(10).fill(0)];
const month = (page: Page, index: number) => page.locator(`#seasonalityEditor input[data-month="${index}"]`);
const chart = (page: Page) => page.locator('#seasonalityChart');
const typedValues = (page: Page) => page.locator('#seasonalityEditor input[data-month]')
  .evaluateAll(inputs => inputs.map(input => (input as HTMLInputElement).value));
const asText = (weights: number[]) => weights.map(String);
const fillMonths = async (page: Page, weights: number[]) => {
  for (const [index, weight] of weights.entries()) await month(page, index).fill(String(weight));
};
/** Replaces the field's text key by key, as a person would. */
async function retype(page: Page, index: number, text: string) {
  const field = month(page, index);
  await field.focus();
  await field.press('ControlOrMeta+a');
  await field.pressSequentially(text);
}
const chartDrawing = (page: Page) => chart(page).evaluate(element =>
  element.innerHTML + Array.from(element.querySelectorAll('canvas'), canvas => canvas.toDataURL()).join(''));
/** Changes a control through its own event handler, wherever the layout has put it. */
const change = (page: Page, selector: string, value: string, type: 'input' | 'change') =>
  page.locator(selector).evaluate((element, [next, event]) => {
    (element as HTMLInputElement).value = next;
    element.dispatchEvent(new Event(event, { bubbles: true }));
  }, [value, type] as const);

test('twelve month inputs are labelled, accept 0 to 300 and are filled by a preset', async ({ page }) => {
  await start(page);
  await expect(page.locator('#seasonalityEditor input[data-month]')).toHaveCount(12);
  for (const [index, name] of MONTH_NAMES.entries()) await expect(month(page, index)).toHaveAccessibleName(new RegExp(name));
  expect(await typedValues(page)).toEqual(asText(FLAT));
  await preset(page).selectOption('summer');
  expect(await typedValues(page)).toEqual(asText(SUMMER));
  await preset(page).selectOption('winter');
  expect(await typedValues(page)).toEqual(asText(WINTER));
  for (const bound of ['0', '300']) {
    await month(page, 0).fill(bound);
    await expect(month(page, 0)).not.toHaveAttribute('aria-invalid', 'true');
    expect((await profile(page))[0]).toBe(Number(bound));
  }
});

test('editing one month keeps the others as typed and the preset control follows the values', async ({ page }) => {
  await start(page);
  await preset(page).selectOption('summer');
  await month(page, 5).fill('200');
  const edited = SUMMER.map((weight, index) => index === 5 ? 200 : weight);
  expect(await typedValues(page)).toEqual(asText(edited));
  expect(await profile(page)).toEqual(edited);
  await expect(preset(page)).toHaveValue('custom');
  // Weights now total 1210: June is 10,000 x 200 x 12 / 1210
  await expect(await cell(page, 'June', /revenue/i)).toHaveText('$19,835');
  await month(page, 5).fill('190');
  await expect(preset(page)).toHaveValue('summer');
  await fillMonths(page, WINTER);
  await expect(preset(page)).toHaveValue('winter');
});

test('typed months survive reload and set the movable revenue', async ({ page }) => {
  await start(page);
  await fillMonths(page, SPIKE);
  await page.reload();
  await openPanel(page);
  expect(await typedValues(page)).toEqual(asText(SPIKE));
  await expect(preset(page)).toHaveValue('custom');
  await expect(await cell(page, 'January', /revenue/i)).toHaveText('$90,000');
  await expect(await cell(page, 'February', /revenue/i)).toHaveText('$30,000');
});

test('the panel explains that weights are relative and the yearly total stays the same', async ({ page }) => {
  await start(page);
  const panel = page.locator('#seasonalityBody');
  await expect(panel).toContainText(/relative/i);
  await expect(panel).toContainText(/(year|annual)[^.]{0,40}total[^.]{0,40}(same|unchanged|not change)|(same|unchanged)[^.]{0,30}(year|annual)[^.]{0,10}total|not change[^.]{0,30}(year|annual)[^.]{0,10}total/i);
});

test('all twelve months at 0 shows a message and a flat year, keeping what was typed', async ({ page }) => {
  await start(page);
  await preset(page).selectOption('summer');
  const message = page.locator('#seasonalityBody').getByText(/at least one month[^.]{0,40}(above|more than|greater than) (0|zero)/i);
  await expect(message).toBeHidden();
  await fillMonths(page, Array(12).fill(0));
  const check = async () => {
    await expect(message).toBeVisible();
    expect(await typedValues(page)).toEqual(Array(12).fill('0'));
    for (const name of ['January', 'June', 'December']) {
      await expect(await cell(page, name, /revenue/i)).toHaveText('$10,000');
      await expect(await cell(page, name, /^net/i)).toHaveText('$3,000');
    }
    await expect(page.locator('#seasonalityWrapper')).not.toContainText(/NaN|Infinity/);
    // Markup only: canvas data is base64 and can spell NaN by chance
    expect(await chart(page).innerHTML()).not.toMatch(/NaN|Infinity/);
  };
  await check();
  await page.evaluate(() => (window as any).render());
  await check();
  await month(page, 0).fill('100');
  await expect(message).toBeHidden();
});

const BAD_ENTRIES = [['blank', ''], ['non-numeric', 'e'], ['negative', '-1'], ['above 300', '301']] as const;
/** fill() refuses letters in a number field, so those are typed. */
const enter = async (page: Page, text: string) => {
  if (text === 'e') await retype(page, 0, text);
  else await month(page, 0).fill(text);
};

for (const layout of LAYOUTS) {
  for (const [name, text] of BAD_ENTRIES) {
    test(`${layout}: a ${name} month is marked invalid and keeps the last valid results`, async ({ page }) => {
      await start(page, {}, layout);
      await preset(page).selectOption('summer');
      const shown = await results(page).innerText();
      await enter(page, text);
      await expect(month(page, 0)).toHaveAttribute('aria-invalid', 'true');
      expect(await results(page).innerText()).toBe(shown);
      expect(await profile(page)).toEqual(SUMMER);
      await month(page, 0).fill('50');
      await expect(month(page, 0)).not.toHaveAttribute('aria-invalid', 'true');
      expect((await profile(page))[0]).toBe(50);
      expect(await results(page).innerText()).not.toBe(shown);
    });
  }

  test(`${layout}: edits to one month are one undo step each`, async ({ page }) => {
    await start(page, {}, layout);
    await preset(page).selectOption('summer');
    await retype(page, 0, '250');
    await retype(page, 1, '125');
    await expect(month(page, 1)).toHaveValue('125');
    await page.locator('#undoBtn').click();
    await expect(month(page, 1)).toHaveValue('40');
    await expect(month(page, 0)).toHaveValue('250');
    await page.locator('#undoBtn').click();
    await expect(month(page, 0)).toHaveValue('40');
    expect(await profile(page)).toEqual(SUMMER);
    await expect(preset(page)).toHaveValue('summer');
    await expect(await cell(page, 'January', /^net/i)).toHaveText('-$2,400');
  });
}

async function invalidMonth(page: Page) {
  await start(page, {}, 'workspaces');
  await preset(page).selectOption('summer');
  await month(page, 0).fill('301');
  await expect(page.locator('#workspaceSave')).toBeDisabled();
}

test('an invalid month blocks save, share and export until it is corrected', async ({ page }) => {
  await invalidMonth(page);
  await page.evaluate(() => {
    const w = window as any;
    w.blobs = 0;
    const create = URL.createObjectURL.bind(URL);
    URL.createObjectURL = (blob: Blob | MediaSource) => { w.blobs += 1; return create(blob); };
  });
  const shares = page.locator('[data-workspace-action="share"]');
  for (const button of await shares.all()) await expect(button).toBeDisabled();
  expect(await page.evaluate(() => (window as any).encodeScenarioToURL((window as any).state))).toBeNull();
  await page.evaluate(() => (window as any).saveScenario('Blocked'));
  expect(await page.evaluate(() => (window as any).getAllScenarios())).toEqual([]);
  await page.evaluate(() => (window as any).exportAsExcel());
  expect(await page.evaluate(() => (window as any).blobs)).toBe(0);
  await openPanel(page, 'workspaces');
  await expect(month(page, 0)).toHaveValue('301');
  await month(page, 0).fill('40');
  await expect(page.locator('#workspaceSave')).toBeEnabled();
  expect(await page.evaluate(() => (window as any).encodeScenarioToURL((window as any).state))).not.toBeNull();
  await page.evaluate(() => (window as any).exportAsExcel());
  await expect.poll(() => page.evaluate(() => (window as any).blobs)).toBeGreaterThan(0);
});

test('choosing a preset over an invalid month clears the block', async ({ page }) => {
  await invalidMonth(page);
  await preset(page).selectOption('winter');
  await expect(month(page, 0)).toHaveValue('180');
  await expect(month(page, 0)).not.toHaveAttribute('aria-invalid', 'true');
  await expect(page.locator('#workspaceSave')).toBeEnabled();
});

test('undo over an invalid month clears the block', async ({ page }) => {
  await invalidMonth(page);
  await page.locator('#undoBtn').click();
  await expect(month(page, 0)).not.toHaveValue('301');
  await expect(month(page, 0)).not.toHaveAttribute('aria-invalid', 'true');
  await expect(page.locator('#workspaceSave')).toBeEnabled();
});

test('the year is drawn as a chart with a text alternative', async ({ page }) => {
  await start(page);
  await preset(page).selectOption('summer');
  await expect(chart(page)).toBeVisible();
  const box = (await chart(page).boundingBox())!;
  expect(box.width).toBeGreaterThan(100);
  expect(box.height).toBeGreaterThan(50);
  const alternative = await chart(page).evaluate(element => [element, ...element.querySelectorAll('*')].map(node =>
    node.getAttribute('aria-label') ||
    (node.getAttribute('aria-labelledby') || '').split(' ').map(id => document.getElementById(id)?.textContent || '').join('') ||
    (/^(title|desc|figcaption)$/i.test(node.tagName) ? node.textContent || '' : '')
  ).join(' ').trim());
  expect(alternative.length).toBeGreaterThan(10);
});

test('the chart and table follow the profile and a model input', async ({ page }) => {
  await start(page);
  const flat = await chartDrawing(page);
  await preset(page).selectOption('summer');
  const summer = await chartDrawing(page);
  expect(summer).not.toBe(flat);
  await month(page, 0).fill('100');
  const edited = await chartDrawing(page);
  expect(edited).not.toBe(summer);
  await month(page, 0).fill('40');
  await change(page, '#monthlyCosts', '2000', 'input');
  await expect(await cell(page, 'January', /^net/i)).toHaveText('-$3,400');
  await expect(await cell(page, 'June', /^net/i)).toHaveText('$10,100');
  expect(await chartDrawing(page)).not.toBe(summer);
});

test('the chart and table follow the mode', async ({ page }) => {
  await start(page, { state: fixtureA({ offerings: [offering({ currentClients: 4 })] }) });
  await preset(page).selectOption('summer');
  await expect(await cell(page, 'June', /revenue/i)).toHaveText('$7,600');
  const current = await chartDrawing(page);
  await change(page, '#modeSelect', 'forecast', 'change');
  // June carries 190 of the year's 1200 weight
  const annual: number = await page.evaluate(() => (window as any).calc((window as any).state, { enableCache: false }).revenue);
  const june = '$' + Math.round(annual * 190 / 1200).toLocaleString('en-US');
  expect(june).not.toBe('$7,600');
  await expect(await cell(page, 'June', /revenue/i)).toHaveText(june);
  expect(await chartDrawing(page)).not.toBe(current);
});

test('the chart and table follow the range case', async ({ page }) => {
  await start(page, { state: fixtureA({ offerings: [offering({ currentClientsLow: 5, currentClientsHigh: 20 })] }) });
  await preset(page).selectOption('summer');
  await expect(await cell(page, 'June', /revenue/i)).toHaveText('$19,000');
  let previous = await chartDrawing(page);
  for (const [rangeCase, june] of [['conservative', '$9,500'], ['optimistic', '$38,000']]) {
    await page.locator(`#rangeCaseToggle [data-case="${rangeCase}"]`).click();
    await expect(await cell(page, 'June', /revenue/i)).toHaveText(june);
    const drawn = await chartDrawing(page);
    expect(drawn).not.toBe(previous);
    previous = drawn;
  }
});

test('the chart and table use the scenario currency', async ({ page }) => {
  await start(page);
  await preset(page).selectOption('summer');
  const dollars = await chartDrawing(page);
  await change(page, '#currencySelect', 'EUR', 'change');
  await expect(await cell(page, 'June', /revenue/i)).toHaveText('€19,000');
  await expect(results(page)).not.toContainText('$');
  const euros = await chartDrawing(page);
  expect(euros).not.toBe(dollars);
  expect(euros).not.toMatch(/\$\s?-?\d/);
});

for (const layout of LAYOUTS) {
  test(`${layout}: a read-only link keeps all twelve month inputs locked`, async ({ page, browser }) => {
    await start(page, {}, layout);
    await preset(page).selectOption('summer');
    const url: string = await page.evaluate(() => (window as any).encodeScenarioToURL((window as any).state, { readonly: true }));
    const context = await browser.newContext();
    const recipient = await context.newPage();
    await seed(recipient, { state: null });
    await recipient.goto(url);
    await openPanel(recipient, layout);
    const locked = async () => {
      await expect(recipient.locator('#seasonalityEditor input[data-month]')).toHaveCount(12);
      for (let index = 0; index < 12; index++) await expect(month(recipient, index)).toBeDisabled();
      expect(await typedValues(recipient)).toEqual(asText(SUMMER));
    };
    await locked();
    await recipient.evaluate(() => (window as any).render());
    await locked();
    await recipient.reload();
    await openPanel(recipient, layout);
    await locked();
    // Only Workspaces offers Create alternative
    if (layout === 'workspaces') {
      await recipient.locator('#workspaceTryChange').click();
      await recipient.getByLabel('Alternative name', { exact: true }).fill('My editable copy');
      await recipient.getByRole('button', { name: 'Create alternative', exact: true }).click();
      await openPanel(recipient, layout);
      for (let index = 0; index < 12; index++) await expect(month(recipient, index)).toBeEnabled();
      await month(recipient, 0).fill('90');
      expect((await profile(recipient))[0]).toBe(90);
    }
    await context.close();
  });

  test(`${layout}: the preset and months work by keyboard and focus stays while results update`, async ({ page }) => {
    await start(page, {}, layout);
    await preset(page).focus();
    await page.keyboard.press('ArrowDown');
    await expect(preset(page)).toHaveValue('summer');
    await expect(preset(page)).toBeFocused();
    await expect(month(page, 0)).toHaveValue('40');
    const onJanuary = () => month(page, 0).evaluate(element => element === document.activeElement);
    for (let presses = 0; presses < 3 && !await onJanuary(); presses++) await page.keyboard.press('Tab');
    await expect(month(page, 0)).toBeFocused();
    for (let index = 1; index < 12; index++) {
      await page.keyboard.press('Tab');
      await expect(month(page, index)).toBeFocused();
    }
    await month(page, 5).focus();
    await page.keyboard.press('ControlOrMeta+a');
    let shown = await results(page).innerText();
    for (const key of ['2', '2', '5']) {
      await page.keyboard.press(key);
      await expect(month(page, 5)).toBeFocused();
      await expect.poll(() => results(page).innerText()).not.toBe(shown);
      shown = await results(page).innerText();
    }
    await expect(month(page, 5)).toHaveValue('225');
  });

  for (const width of [375, 1440]) {
    for (const scheme of ['dark', 'light'] as const) {
      test(`${layout}: month inputs and chart fit and pass axe at ${width}px (${scheme})`, async ({ page }) => {
        await page.setViewportSize({ width, height: 900 });
        await page.emulateMedia({ colorScheme: scheme });
        await start(page, { state: fixtureA({
          offerings: [offering({ resource: 'room' })],
          resources: [{ id: 'room', name: 'A rather long treatment room resource name', hoursPerWeek: 40, weeksPerYear: 30 }]
        }) }, layout);
        await expect(page.locator('html')).toHaveAttribute('data-theme', scheme);
        await preset(page).selectOption('summer');
        await expect(page.locator('#seasonalityEditor input[data-month]')).toHaveCount(12);
        for (let index = 0; index < 12; index++) await expect(month(page, index)).toBeVisible();
        await expect(chart(page)).toBeVisible();
        expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
        expect(await page.evaluate(() => document.body.scrollWidth)).toBeLessThanOrEqual(width);
        await page.waitForFunction(() => document.getAnimations().every(a => a.playState !== 'running'));
        const { violations } = await new AxeBuilder({ page }).include('#seasonalityWrapper').analyze();
        expect(violations.map(v => `${v.id}: ${v.nodes.map(n => n.target.join(' ')).join(' | ')}`)).toEqual([]);
      });
    }
  }
}

// Undo by shortcut leaves focus in the field, unlike the toolbar button
for (const layout of LAYOUTS) {
  test(`${layout}: an edit made after a keyboard undo in the same field is its own undo step`, async ({ page }) => {
    await start(page, {}, layout);
    await preset(page).selectOption('summer');
    await month(page, 0).fill('200');
    await page.keyboard.press('ControlOrMeta+z');
    await expect(month(page, 0)).toHaveValue('40');
    await month(page, 0).fill('150');
    await page.keyboard.press('ControlOrMeta+z');
    await expect(month(page, 0)).toHaveValue('40');
    expect(await profile(page)).toEqual(SUMMER);
  });
}

test('the chart does not call a resource bottleneck figure staff capacity', async ({ page }) => {
  // 600 booked hours: 36% of 1,664 staff hours, 200% of a 300 hour room. January weight is 0.4 of average.
  await start(page, { state: fixtureA({
    offerings: [offering({ resource: 'room', currentClients: 5 })],
    resources: [{ id: 'room', name: 'Treatment room', hoursPerWeek: 10, weeksPerYear: 30 }]
  }) });
  await preset(page).selectOption('summer');
  await expect(await cell(page, 'January', /^staff use/i)).toHaveText('14.4%');
  await expect(await cell(page, 'January', /treatment room/i)).toHaveText('80.0%');
  const description = (await chart(page).locator('[aria-label]').first().getAttribute('aria-label'))!;
  const january = /January:[^.]*(?:\.\d[^.]*)*?capacity (\d+\.\d%)/.exec(description)?.[1];
  const calledStaff = /staff capacity/i.test(description + await chart(page).textContent());
  // Either label the busiest pool as such, or chart the staff figure under the staff label
  if (calledStaff) expect(january).toBe('14.4%');
});

test('renaming the busiest resource renames it in the chart and table', async ({ page }) => {
  await start(page, { state: fixtureA({
    offerings: [offering({ resource: 'room', currentClients: 5 })],
    resources: [{ id: 'room', name: 'Treatment room', hoursPerWeek: 10, weeksPerYear: 30 }]
  }) });
  await expect(chart(page)).toContainText('Treatment room capacity used');
  await page.evaluate(() => {
    for (let node: HTMLElement | null = document.querySelector('#resourcesBody'); node; node = node.parentElement) {
      if (node instanceof HTMLDetailsElement) node.open = true;
    }
  });
  await page.locator('#resourcesBody input[data-k="name"]').fill('Sauna');
  await expect(chart(page)).toContainText('Sauna capacity used');
  await expect(chart(page).locator('svg')).toHaveAttribute('aria-label', /Sauna capacity used/);
  await expect(results(page)).toContainText('of Sauna capacity');
  await expect(results(page).locator('thead')).toContainText('Sauna use');
});

// The other fields that keep focus through a keyboard undo
test('a group run cost and a membership fee edited after a keyboard undo are their own undo steps', async ({ page }) => {
  await start(page, { level: 'advanced', state: fixtureA({
    offerings: [offering({ type: 'group', seats: 10, costPerRun: 100 })],
    membershipPlans: [{ id: 'p', name: 'Plan 1', monthlyFee: 50, creditsPerMonth: 40, memberDiscountPct: 0, creditsAtMemberPrice: false, eligible: ['a'] }]
  }) });
  const check = async (selector: string, initial: string) => {
    const field = page.locator(selector);
    for (const typed of ['211', '222']) {
      await field.fill(typed);
      await page.keyboard.press('ControlOrMeta+z');
      await expect(field).toHaveValue(initial);
    }
  };
  await page.evaluate(() => {
    for (let node: HTMLElement | null = document.querySelector('#groupRunsBody'); node; node = node.parentElement) {
      if (node instanceof HTMLDetailsElement) node.open = true;
    }
  });
  await check('#groupRunsBody input[data-i="0"]', '100');
  await page.locator('#analysisCustomersTab').click();
  await page.locator('#membershipToggle').click();
  await check('#membershipEditor input[data-kind="plan"][data-k="monthlyFee"]', '50');
});

// ---- seasonal-exports: the profile travels through a real CSV download and import ----

async function downloadText(page: Page, exporter: 'exportAsCSV' | 'exportAsHTML') {
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page.evaluate(async name => {
      const menu = document.querySelector<HTMLElement>(`.export-option[data-format="${name}"]`);
      menu!.click();
    }, exporter === 'exportAsCSV' ? 'csv' : 'html')
  ]);
  const chunks: Buffer[] = [];
  for await (const chunk of await download.createReadStream()) chunks.push(chunk as Buffer);
  return Buffer.concat(chunks).toString('utf8');
}
const importCsv = async (page: Page, text: string) => {
  await page.locator('#csvFileInput').setInputFiles({ name: 'in.csv', mimeType: 'text/csv', buffer: Buffer.from(text) });
};

test('an exported CSV restores its profile over another one, and an older CSV keeps the current one', async ({ page }) => {
  await start(page);
  await fillMonths(page, SPIKE);
  const spiky = await downloadText(page, 'exportAsCSV');
  await preset(page).selectOption('flat');
  const flat = await downloadText(page, 'exportAsCSV');
  await preset(page).selectOption('summer');

  await importCsv(page, spiky);
  await expect(page.getByText('Imported 1 offering successfully')).toBeVisible();
  await expect.poll(() => profile(page)).toEqual(SPIKE);
  expect(await typedValues(page)).toEqual(asText(SPIKE));
  await expect(await cell(page, 'January', /revenue/i)).toHaveText('$90,000');

  await preset(page).selectOption('summer');
  await importCsv(page, flat);
  await expect.poll(() => profile(page)).toEqual(FLAT);
  await expect(preset(page)).toHaveValue('flat');

  await preset(page).selectOption('summer');
  const older = flat.split('\n\n').filter(block => !block.startsWith('SEASONALITY')).join('\n\n')
    .replace(/^"Other Overhead",1000,/m, '"Other Overhead",2000,');
  await importCsv(page, older);
  await expect.poll(async () => (await appState(page)).monthlyCosts).toBe(2000);
  expect(await profile(page)).toEqual(SUMMER);
});

test('the downloaded HTML report shows the same monthly figures as the panel', async ({ page }) => {
  await start(page);
  await preset(page).selectOption('summer');
  const html = await downloadText(page, 'exportAsHTML');
  const report = await page.context().newPage();
  await report.setContent(html);
  const june = report.locator('tr').filter({ hasText: /^\s*Jun/ });
  await expect(june).toHaveCount(1);
  for (const header of [/revenue/i, /^net/i]) await expect(june).toContainText(await (await cell(page, 'June', header)).innerText());
  await expect(june).toContainText('137.0%');
  await expect(report.locator('body')).toContainText(/overtime|extra help/i);
});
