import { test, expect, type Page } from '@playwright/test';

async function open(page: Page) {
  await page.addInitScript(() => {
    if (!localStorage.getItem('profitpath-settings')) localStorage.setItem('profitpath-settings', JSON.stringify({ experienceLevel: 'intermediate' }));
    localStorage.setItem('profitpath-onboarding-completed', 'true');
  });
  await page.goto('/');
  await page.waitForFunction(() => Boolean((window as any).lastMetrics));
  await page.locator('#analysisAnalyzeTab').click();
}
const toggle = (page: Page) => page.locator('#seasonalityToggle');
const january = (page: Page) => page.locator('#seasonalityEditor input[data-month="0"]');

test('a collapsed seasonality panel is out of the Tab order', async ({ page }) => {
  await open(page);
  const focusedInBody = () => page.evaluate(() => Boolean(document.activeElement?.closest('#seasonalityBody')));
  const tabOnce = async () => {
    await toggle(page).focus();
    await page.keyboard.press('Tab');
    return focusedInBody();
  };
  expect(await tabOnce()).toBe(false);
  await toggle(page).click();
  expect(await tabOnce()).toBe(true);
  await toggle(page).click();
  await expect(january(page)).toBeHidden();
  expect(await tabOnce()).toBe(false);
});

test('a blocked export in Classic reopens the panel on the invalid month', async ({ page }) => {
  await open(page);
  await toggle(page).click();
  await january(page).fill('301');
  await toggle(page).click();
  await page.locator('#analysisCustomersTab').click();
  await page.evaluate(() => (window as any).exportAsExcel());
  await expect(january(page)).toBeFocused();
  await expect(january(page)).toHaveValue('301');
});

test('loading a template replaces a half-typed month', async ({ page }) => {
  await open(page);
  await toggle(page).click();
  await january(page).fill('301');
  await page.evaluate(() => (window as any).loadIndustryTemplate('cleaning'));
  await expect(january(page)).toHaveValue('100');
  await expect(january(page)).not.toHaveAttribute('aria-invalid', 'true');
  expect(await page.evaluate(() => (window as any).encodeScenarioToURL((window as any).state))).not.toBeNull();
});

for (const open_ of [true, false]) {
  test(`a blocked export in Workspaces returns to the invalid month (question ${open_ ? 'open' : 'closed'})`, async ({ page }) => {
    await page.addInitScript(() => {
      localStorage.setItem('profitpath-settings', JSON.stringify({ experienceLevel: 'intermediate' }));
      localStorage.setItem('profitpath-onboarding-completed', 'true');
    });
    await page.goto('/?layout=workspaces&view=results');
    await page.waitForFunction(() => Boolean((window as any).lastMetrics));
    const question = page.locator('#workspaceQuestion-season');
    await question.locator(':scope > summary').click();
    await toggle(page).click();
    await january(page).fill('301');
    if (!open_) await question.locator(':scope > summary').click();
    await page.getByRole('navigation', { name: 'Workspaces' }).getByRole('link', { name: 'Model', exact: true }).click();
    await page.evaluate(() => (window as any).exportAsExcel());
    await expect(january(page)).toBeFocused();
    await expect(january(page)).toHaveValue('301');
    await expect(page.locator('#workspaceSave')).toBeDisabled();
  });
}

test('a busiest resource is named, as text, in the peak line, warning, chart heading and text alternative', async ({ page }) => {
  const name = 'Room <b>"A"</b>';
  await page.addInitScript((resource) => {
    localStorage.setItem('profitpath-state', JSON.stringify({
      mode: 'current', currency: 'USD', fullTimeEmployees: 1, partTimeEmployees: 0, productiveUtilizationPct: 80,
      offerings: [{ id: 'a', name: 'Sessions', type: 'per-session', priceMonthly: 1000, sessionsPerYear: 12, hoursPerSession: 10, currentClients: 5, mixPct: 100, resource: 'room' }],
      resources: [{ id: 'room', name: resource, hoursPerWeek: 10, weeksPerYear: 30 }]
    }));
  }, name);
  await open(page);
  await toggle(page).click();
  await page.locator('#seasonalityPreset').selectOption('summer');
  const results = page.locator('#seasonalityResults');
  await expect(results.locator('.seasonality-summary')).toContainText(`380.0% of ${name} capacity`);
  await expect(results.locator('.seasonality-warning')).toContainText(`Over 100% of ${name} capacity in`);
  await expect(page.locator('#seasonalityChart svg')).toContainText(`${name} capacity used`);
  await expect(page.locator('#seasonalityChart svg')).toHaveAttribute('aria-label', new RegExp('^Monthly net, running balance and Room <b>"A"</b> capacity used\\.'));
  await expect(page.locator('#seasonalityWrapper b')).toHaveCount(0);
});
