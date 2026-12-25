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
