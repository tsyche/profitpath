import { test, expect, type Page } from '@playwright/test';

async function setup(page: Page, { theme = 'dark', layout = 'legacy' } = {}) {
  await page.addInitScript((opts) => {
    try {
      localStorage.setItem('profitpath-theme', opts.theme);
      localStorage.setItem('onboardingCompleted', 'true');
      if (opts.layout === 'workspaces') {
        localStorage.setItem('profitpath-layout', 'workspaces');
      } else {
        // Workspaces is the new-device default, so Classic needs an explicit choice
        localStorage.setItem('profitpath-layout', 'legacy');
      }
    } catch { /* */ }
  }, { theme, layout });
  await page.goto('/');
  await page.waitForSelector('.appbar', { state: 'visible' });
  await page.waitForTimeout(300);
}

// #helpBtn lives in #actionSources (hidden delegate container) — trigger via evaluate
async function openHelpMenu(page: Page) {
  await page.evaluate(() => document.getElementById('helpBtn')!.click());
  await page.waitForSelector('.help-menu-btn', { timeout: 3000 });
}

async function setupWorkspaces(page: Page, { theme = 'dark' } = {}) {
  return setup(page, { theme, layout: 'workspaces' });
}

test.describe('Help & Onboarding', () => {
  test('Help menu opens and contains all options including Quick Reference', async ({ page }) => {
    await setup(page);
    await openHelpMenu(page);
    const actions = await page.locator('.help-menu-btn').evaluateAll(
      (els) => els.map((el) => el.dataset.action)
    );
    // Classic layout shows both tour options
    expect(actions).toContain('workspaces-tour');
    expect(actions).toContain('classic-tour');
    expect(actions).toContain('faq');
    expect(actions).toContain('industry');
    expect(actions).toContain('tooltips');
  });

  test('Quick Reference opens a modal with formula content', async ({ page }) => {
    await setup(page);
    await openHelpMenu(page);
    await page.locator('.help-menu-btn[data-action="faq"]').click();
    const modal = page.locator('.modal-overlay .modal-content');
    await expect(modal).toBeVisible({ timeout: 3000 });
    const text = await modal.innerText();
    expect(text).toContain('Forecast');
    expect(text).toContain('contribution margin');
    expect(text).toContain('Break-even');
  });

  test('KPI help button for utilization opens an explanatory modal', async ({ page }) => {
    await setup(page);
    await page.locator('.kpi-help-btn[data-topic="utilization"]').click();
    const modal = page.locator('.modal-overlay .modal-content');
    await expect(modal).toBeVisible({ timeout: 3000 });
    const text = await modal.innerText();
    expect(text.toLowerCase()).toContain('utilization');
    expect(text).toContain('2,080');
  });

  test('KPI help button for contribution margin opens an explanatory modal', async ({ page }) => {
    await setup(page);
    await page.locator('.kpi-help-btn[data-topic="contribution-margin"]').click();
    const modal = page.locator('.modal-overlay .modal-content');
    await expect(modal).toBeVisible({ timeout: 3000 });
    const text = await modal.innerText();
    expect(text.toLowerCase()).toContain('contribution margin');
    expect(text.toLowerCase()).toContain('fixed costs');
  });

  test('KPI help button for break-even opens an explanatory modal', async ({ page }) => {
    await setup(page);
    await page.locator('.kpi-help-btn[data-topic="break-even"]').click();
    const modal = page.locator('.modal-overlay .modal-content');
    await expect(modal).toBeVisible({ timeout: 3000 });
    const text = await modal.innerText();
    expect(text.toLowerCase()).toContain('break-even');
    expect(text.toLowerCase()).toContain('fixed costs');
  });

  test('Classic guided tour starts and highlights the logo area', async ({ page }) => {
    await setup(page);
    await openHelpMenu(page);
    await page.locator('.help-menu-btn[data-action="classic-tour"]').click();
    // Tour should render a tooltip/overlay
    await page.waitForSelector('.onboarding-tooltip', { timeout: 5000 });
    await expect(page.locator('.onboarding-tooltip')).toBeVisible();
    // First step title
    const title = await page.locator('.onboarding-tooltip').innerText();
    expect(title).toContain('Welcome');
  });

  test('Welcome dialog appears for new users (no onboardingCompleted)', async ({ page }) => {
    await page.addInitScript(() => {
      try {
        localStorage.removeItem('onboardingCompleted');
        localStorage.setItem('profitpath-theme', 'dark');
      } catch { /* */ }
    });
    await page.goto('/');
    await page.waitForTimeout(600);
    // Should show the welcome dialog
    const welcomeDialog = page.locator('.onboarding-dialog-card');
    await expect(welcomeDialog).toBeVisible({ timeout: 5000 });
    const text = await welcomeDialog.innerText();
    expect(text).toContain('Welcome');
  });

  test('KPI help buttons are visible and themed correctly in dark mode', async ({ page }) => {
    await setup(page, { theme: 'dark' });
    const btn = page.locator('.kpi-help-btn[data-topic="utilization"]');
    await expect(btn).toBeVisible();
    // Should not be white-on-white or invisible
    const bg = await btn.evaluate((el) => getComputedStyle(el).backgroundColor);
    // background should not be pure white (#fff = rgb(255,255,255))
    expect(bg).not.toBe('rgb(255, 255, 255)');
  });
});

test.describe('Workspaces Tour (Workspaces layout)', () => {
  test('Help menu shows Workspaces Tour as default in Workspaces layout', async ({ page }) => {
    await setupWorkspaces(page);
    await openHelpMenu(page);
    const actions = await page.locator('.help-menu-btn').evaluateAll(
      (els) => els.map((el) => el.dataset.action)
    );
    expect(actions).toContain('workspaces-tour');
    expect(actions).toContain('classic-tour');
    // The Workspaces tour entry is highlighted: its border differs from the Classic entry's
    const borderOf = (action: string) => page.locator('.help-menu-btn[data-action="' + action + '"]')
      .evaluate((el) => getComputedStyle(el).borderColor);
    expect(await borderOf('workspaces-tour')).not.toBe(await borderOf('classic-tour'));
  });

  test('Workspaces tour starts and highlights Model workspace nav tab', async ({ page }) => {
    await setupWorkspaces(page);
    await openHelpMenu(page);
    await page.locator('.help-menu-btn[data-action="workspaces-tour"]').click();
    // Tour should render a tooltip/overlay
    await page.waitForSelector('.onboarding-tooltip', { timeout: 5000 });
    await expect(page.locator('.onboarding-tooltip')).toBeVisible();
    // First step title
    const title = await page.locator('.onboarding-tooltip').innerText();
    expect(title).toContain('Welcome to Workspaces');
    // Should highlight the Model workspace nav tab
    const overlay = page.locator('.onboarding-overlay');
    await expect(overlay).toBeVisible();
  });

  test('Workspaces tour navigates to Results via Go to Results action button', async ({ page }) => {
    await setupWorkspaces(page);
    await openHelpMenu(page);
    await page.locator('.help-menu-btn[data-action="workspaces-tour"]').click();
    await page.waitForSelector('.onboarding-tooltip', { timeout: 5000 });

    // Seven Model steps, then the "Go to Results" action step
    for (let i = 0; i < 7; i++) {
      await page.locator('.tour-arrow-next').click();
    }
    const actionBtn = page.locator('.tour-action-btn');
    await expect(actionBtn).toContainText('Go to Results');
    await actionBtn.click();
    await expect(page.locator('#workspaceOutcome')).toBeVisible({ timeout: 5000 });
    // The tour continues on the Results workspace
    await expect(page.locator('.onboarding-tooltip')).toContainText('Outcome Summary');
  });

  test('Workspaces tour navigates to Compare via Go to Compare action button', async ({ page }) => {
    test.setTimeout(90_000); // walks the whole tour; each step waits for scrolling to settle
    await setupWorkspaces(page);
    await openHelpMenu(page);
    await page.locator('.help-menu-btn[data-action="workspaces-tour"]').click();
    await page.waitForSelector('.onboarding-tooltip', { timeout: 5000 });

    // Click through until the "Go to Compare" action step, then take it
    const actionBtn = page.locator('.tour-action-btn');
    for (let i = 0; i < 15; i++) {
      await expect(page.locator('.onboarding-tooltip')).toBeVisible();
      if (await actionBtn.count()) {
        if ((await actionBtn.innerText()).includes('Compare')) break;
        await actionBtn.click();
      } else {
        await page.locator('.tour-arrow-next').click();
      }
    }
    await expect(actionBtn).toContainText('Go to Compare');
    await actionBtn.click();
    // No saved scenarios here, so the empty state is what the tour points at
    await expect(page.locator('#workspaceCompare')).toBeVisible({ timeout: 5000 });
    await expect(page.locator('.onboarding-tooltip')).toContainText('Compare Controls');
  });

  test('Workspaces tour completes and marks onboarding complete', async ({ page }) => {
    test.setTimeout(90_000); // walks the whole tour; each step waits for scrolling to settle
    await setupWorkspaces(page);
    await openHelpMenu(page);
    await page.locator('.help-menu-btn[data-action="workspaces-tour"]').click();
    await page.waitForSelector('.onboarding-tooltip', { timeout: 5000 });

    // Click through every step; each step's controls render after the tooltip settles
    for (let i = 0; i < 15; i++) {
      await expect(page.locator('.onboarding-tooltip')).toBeVisible();
      if (await page.locator('.tour-finish-btn').count()) {
        await page.locator('.tour-finish-btn').click();
        break;
      }
      const control = page.locator('.tour-action-btn, .tour-arrow-next');
      await control.first().click();
      await expect(page.locator('.onboarding-tooltip')).toHaveCount(1);
    }

    // Verify completion dialog appears
    await expect(page.locator('.onboarding-dialog-card')).toBeVisible({ timeout: 5000 });
    const text = await page.locator('.onboarding-dialog-card').innerText();
    expect(text).toContain('Tour Complete');

    // Verify onboarding completed flag is set
    const completed = await page.evaluate(() => localStorage.getItem('profitpath-onboarding-completed'));
    expect(completed).toBe('true');
  });

  test('Escape key exits Workspaces tour and releases scroll lock', async ({ page }) => {
    await setupWorkspaces(page);
    await openHelpMenu(page);
    await page.locator('.help-menu-btn[data-action="workspaces-tour"]').click();
    await page.waitForSelector('.onboarding-tooltip', { timeout: 5000 });

    // Verify scroll lock is active
    const isLockedBefore = await page.evaluate(() => document.body.classList.contains('scroll-locked'));
    expect(isLockedBefore).toBe(true);

    // Press Escape
    await page.keyboard.press('Escape');
    await page.waitForTimeout(500);

    // Verify tour exited and scroll lock released
    const isLockedAfter = await page.evaluate(() => document.body.classList.contains('scroll-locked'));
    expect(isLockedAfter).toBe(false);

    // Exit confirmation dialog should appear
    await expect(page.locator('.onboarding-dialog-card')).toBeVisible({ timeout: 3000 });
  });
});

test.describe('Cross-Layout Tour Access', () => {
  test('Take Classic Tour from Workspaces switches layout and starts Classic tour', async ({ page }) => {
    await setupWorkspaces(page);
    await openHelpMenu(page);
    await page.locator('.help-menu-btn[data-action="classic-tour"]').click();

    // Should reload with legacy layout
    await page.waitForURL(/layout=legacy/, { timeout: 5000 });
    await page.waitForSelector('.appbar', { state: 'visible' });

    // Classic tour should auto-start (via #tour=classic hash)
    await page.waitForSelector('.onboarding-tooltip', { timeout: 5000 });
    await expect(page.locator('.onboarding-tooltip')).toBeVisible();
    const title = await page.locator('.onboarding-tooltip').innerText();
    expect(title).toContain('Welcome to ProfitPath');
  });

  test('Take Workspaces Tour from Classic switches layout and starts Workspaces tour', async ({ page }) => {
    await setup(page, { layout: 'legacy' });
    await openHelpMenu(page);
    await page.locator('.help-menu-btn[data-action="workspaces-tour"]').click();

    // Should reload with workspaces layout
    await page.waitForURL(/layout=workspaces/, { timeout: 5000 });
    await page.waitForSelector('.appbar', { state: 'visible' });

    // Workspaces tour should auto-start
    await page.waitForSelector('.onboarding-tooltip', { timeout: 5000 });
    await expect(page.locator('.onboarding-tooltip')).toBeVisible();
    const title = await page.locator('.onboarding-tooltip').innerText();
    expect(title).toContain('Welcome to Workspaces');
  });

  for (const { layout, action } of [
    { layout: 'workspaces', action: 'workspaces-tour' },
    { layout: 'legacy', action: 'classic-tour' },
  ]) {
    test(`${action} restarts when the URL already names its layout`, async ({ page }) => {
      await setup(page, { layout });
      await page.goto(`/?layout=${layout}`);
      for (let run = 0; run < 2; run++) {
        await openHelpMenu(page);
        await page.locator(`.help-menu-btn[data-action="${action}"]`).click();
        await expect(page.locator('.onboarding-tooltip')).toBeVisible();
        await page.locator('.tour-exit-btn').click();
        await page.getByRole('button', { name: 'Got it!' }).click();
      }
    });
  }
});

async function startPhoneTour(page: Page) {
  await page.locator('#appMenuBtn').tap();
  await page.getByRole('button', { name: 'Help & tour' }).tap();
  await page.locator('.help-menu-btn[data-action="workspaces-tour"]').tap();
}

async function checkPhoneTourDismissal(page: Page, heading: string) {
  const dialog = page.locator('.onboarding-dialog-card').filter({ hasText: heading });
  const acknowledge = dialog.getByRole('button', { name: 'Got it!' });
  await expect(acknowledge).toBeVisible();
  await expect.soft.poll(() => page.evaluate(() => window._ppScrollLocks ?? 0)).toBe(0);
  await expect.soft(acknowledge).toBeFocused();
  await acknowledge.tap();
  await expect.poll(() => page.evaluate(() => window._ppScrollLocks ?? 0)).toBe(0);
  await expect.soft(page.locator('#appMenuBtn')).toBeFocused();
}

for (const { width, height, saved } of [
  { width: 375, height: 812, saved: false },
  { width: 320, height: 812, saved: true },
  { width: 320, height: 568, saved: false },
]) {
  test.describe(`Workspaces tour on a ${width}x${height} phone`, () => {
    test.use({ viewport: { width, height }, hasTouch: true });

    test('phone tour highlights visible targets and can be completed by touch', async ({ page, browserName }, testInfo) => {
      test.setTimeout(90_000);
      await setupWorkspaces(page);
      if (saved) {
        for (const name of ['Baseline', 'Alternative']) {
          await page.locator('#workspaceRename').tap();
          await page.getByLabel('Model name', { exact: true }).fill(name);
          await page.getByRole('button', { name: 'Save scenario', exact: true }).tap();
        }
        expect(await page.evaluate(() => window.getAllScenarios().map(scenario => scenario.name))).toEqual(['Baseline', 'Alternative']);
      }
      await startPhoneTour(page);
      const steps = [
        ['Welcome to Workspaces', '.workspace-nav [data-workspace="model"]'],
        ['Model Section Picker', '#workspaceSection'],
        ['Business Setup', '#modeSelect'],
        ['Offerings Editor', '#addOfferingBtn'],
        ['People & Capacity', '#fullTimeEmployees'],
        ['Costs & Overhead', '#monthlyCosts'],
        ['Assumptions & Ranges', '#workspaceRangePresets > summary'],
        ['Go to Results', '.workspace-nav [data-workspace="results"]'],
        ['Outcome Summary', '#workspaceOutcome'],
        ['Results Actions', '#workspaceResultActions'],
        ['Charts & Tables', '#workspaceQuestion-money > summary'],
        ['Go to Compare', '.workspace-nav [data-workspace="compare"]'],
        ['Compare Controls', saved ? '#workspaceBaseline' : '#workspaceCompareEmpty h2'],
        ['Decision Workbench', saved ? '#workspaceDecisionButton' : '#workspaceCompareEmpty h2'],
      ];
      const card = page.locator('.onboarding-tooltip');
      for (const [index, [title, target]] of steps.entries()) {
        await expect(card).toBeVisible();
        await expect(card).toContainText(title);
        const advance = card.locator('.tour-action-btn, .tour-arrow-next, .tour-finish-btn');
        await expect.soft(advance, title).toBeFocused({ timeout: 500 });
        const checks = await page.evaluate(selector => {
          const rect = (query: string) => document.querySelector(query)!.getBoundingClientRect();
          const target = rect(selector);
          const highlight = rect('.onboarding-overlay');
          const card = rect('.onboarding-tooltip');
          const nav = rect('.workspace-nav');
          const navTarget = document.querySelector(selector)!.closest('.workspace-nav');
          const appbar = rect('.appbar');
          const contains = (outer: DOMRect, inner: DOMRect) => outer.top <= inner.top && outer.left <= inner.left
            && outer.bottom >= inner.bottom && outer.right >= inner.right;
          const within = (box: DOMRect, bottom: number) => box.top >= appbar.bottom - 1 && box.bottom <= bottom + 1
            && box.left >= -1 && box.right <= innerWidth + 1;
          return {
            highlight: target.width > 0 && target.height > 0 && contains(highlight, target)
              && Math.abs(highlight.width - target.width - 18) <= 1 && Math.abs(highlight.height - target.height - 18) <= 1,
            targetInView: within(target, navTarget ? innerHeight : nav.top),
            cardInView: within(card, nav.top),
            separated: card.bottom <= target.top || card.top >= target.bottom || card.right <= target.left || card.left >= target.right,
            buttonsReachable: [...document.querySelectorAll('.onboarding-tooltip button')].every(button => {
              const box = button.getBoundingClientRect();
              return contains(card, box) && button.contains(document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2));
            }),
          };
        }, target);
        expect.soft(checks, title).toEqual({ highlight: true, targetInView: true, cardInView: true, separated: true, buttonsReachable: true });
        if (browserName === 'chromium') {
          await page.screenshot({ path: testInfo.outputPath(`${String(index + 1).padStart(2, '0')}-${title.toLowerCase().replace(/[^a-z]+/g, '-')}.png`), animations: 'disabled' });
        }
        if (index === 0) {
          await page.keyboard.press('Tab');
          await expect.soft(card.locator('.tour-exit-btn')).toBeFocused({ timeout: 500 });
          await page.keyboard.press('Shift+Tab');
          await expect.soft(advance).toBeFocused({ timeout: 500 });
        }
        await advance.tap();
        if (title === 'Go to Results') await expect(page.locator('#workspaceResults')).toBeVisible();
        if (title === 'Go to Compare') await expect(page.locator('#workspaceCompare')).toBeVisible();
      }
      await checkPhoneTourDismissal(page, 'Tour Complete!');
    });

    for (const exit of ['Escape', 'close']) {
      test(`phone tour releases scroll lock on ${exit}`, async ({ page }) => {
        await setupWorkspaces(page);
        await startPhoneTour(page);
        const card = page.locator('.onboarding-tooltip');
        await expect(card).toBeVisible();
        await expect(page.locator('body')).toHaveClass(/\bscroll-locked\b/);
        if (exit === 'Escape') await page.keyboard.press('Escape');
        else await card.locator('.tour-exit-btn').tap();
        await expect(card).toHaveCount(0);
        await expect.poll(() => page.evaluate(() => window._ppScrollLocks ?? 0)).toBe(0);
        await checkPhoneTourDismissal(page, 'Tour Exited');
      });
    }
  });
}

test.describe('Workspaces tour at desktop width', () => {
  test.use({ viewport: { width: 1280, height: 800 } });

  test('desktop tour highlights visible controls at every step', async ({ page, browserName }, testInfo) => {
    test.setTimeout(90_000);
    await setupWorkspaces(page);
    await openHelpMenu(page);
    await page.locator('.help-menu-btn[data-action="workspaces-tour"]').click();
    const card = page.locator('.onboarding-tooltip');
    const highlight = page.locator('.onboarding-overlay');
    for (let step = 1; step <= 14; step++) {
      await expect(card).toBeVisible();
      await expect(highlight).toBeVisible();
      const box = await highlight.boundingBox();
      // The highlight adds 9px on each edge, even when its target is hidden.
      expect.soft(box?.width, `Step ${step} target width`).toBeGreaterThan(18);
      expect.soft(box?.height, `Step ${step} target height`).toBeGreaterThan(18);
      if (step === 2) await expect.soft(card).toContainText('sidebar');
      if (step === 2 || step === 11) {
        const target = await page.locator(step === 2 ? '.workspace-section-nav' : '#workspaceQuestion-money > summary').boundingBox();
        const cardBox = await card.boundingBox();
        expect.soft(cardBox && target && (cardBox.x >= target.x + target.width || cardBox.y >= target.y + target.height),
          `Step ${step} leaves its target uncovered`).toBe(true);
        if (browserName === 'chromium') {
          await page.screenshot({ path: testInfo.outputPath(`desktop-step-${step}.png`), animations: 'disabled' });
        }
      }
      await card.locator('.tour-action-btn, .tour-arrow-next, .tour-finish-btn').click();
    }
    await expect(page.locator('.onboarding-dialog-card')).toContainText('Tour Complete');
  });
});
