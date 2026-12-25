import { test, expect, type Page } from '@playwright/test';

const isScrollLocked = (page: Page) =>
  page.evaluate(() => document.body.classList.contains('scroll-locked'));

const lockCount = (page: Page) =>
  page.evaluate(() => window._ppScrollLocks ?? 0);

// Simulate a vertical touch swipe and return how many pixels the page scrolled.
const touchScrollDelta = async (page: Page, deltaY = 200) => {
  const startY = await page.evaluate(() => window.scrollY);
  await page.evaluate((dy) => {
    const cx = window.innerWidth / 2;
    const cy = window.innerHeight / 2;
    const touch = (type: any, y: any) => document.dispatchEvent(
      new TouchEvent(type, { cancelable: true, bubbles: true, touches: [new Touch({ identifier: 1, target: document.body, clientX: cx, clientY: y })] })
    );
    touch('touchstart', cy);
    touch('touchmove', cy - dy);
    touch('touchend', cy - dy);
  }, deltaY);
  await page.waitForTimeout(100);
  return page.evaluate((start) => Math.abs(window.scrollY - start), startY);
};

test.describe('Background scroll lock', () => {
  test.beforeEach(async ({ page }) => {
    await page.addInitScript(() => {
      try { localStorage.setItem('onboardingCompleted', 'true'); } catch { /* */ }
      try { localStorage.setItem('profitpath-onboarding-completed', 'true'); } catch { /* */ }
    });
    await page.goto('/');
    await page.waitForTimeout(300);
  });

  test('no scroll lock on fresh page load', async ({ page }) => {
    expect(await isScrollLocked(page)).toBe(false);
    expect(await lockCount(page)).toBe(0);
  });

  // ── pp-sheet modals ──────────────────────────────────────────────────────────

  test('templates modal locks scroll on open, releases on close', async ({ page }) => {
    await page.locator('#templatesBtn').click();
    await expect(page.locator('#templatesModal')).toBeVisible();
    expect(await isScrollLocked(page)).toBe(true);

    await page.locator('#templatesModal .pp-sheet-x').click();
    await page.waitForTimeout(300);
    expect(await isScrollLocked(page)).toBe(false);
    expect(await lockCount(page)).toBe(0);
  });

  test('templates modal releases scroll when scrim is clicked', async ({ page }) => {
    await page.locator('#templatesBtn').click();
    await expect(page.locator('#templatesModal')).toBeVisible();
    await page.evaluate(() => document.querySelector<HTMLElement>('#templatesModal .pp-sheet-scrim')!.click());
    await page.waitForTimeout(300);
    expect(await isScrollLocked(page)).toBe(false);
    expect(await lockCount(page)).toBe(0);
  });

  test('rapid double-open of the same modal does not strand the scroll lock', async ({ page }) => {
    // Regression: ppOpenModal had no idempotency guard, so a fumbled
    // double-tap acquired the scroll lock twice for one visible modal —
    // a single close only released once, leaving scroll permanently locked.
    await page.evaluate(() => { window.ppOpenModal('templatesModal'); window.ppOpenModal('templatesModal'); });
    await expect(page.locator('#templatesModal')).toBeVisible();
    expect(await lockCount(page)).toBe(1);

    await page.locator('#templatesModal .pp-sheet-x').click();
    await page.waitForTimeout(300);
    expect(await isScrollLocked(page)).toBe(false);
    expect(await lockCount(page)).toBe(0);
  });

  test('settings modal locks scroll on open, releases on close', async ({ page }) => {
    // #settingsCogBtn is a hidden delegate target — invoke it directly
    await page.evaluate(() => document.getElementById('settingsCogBtn')!.click());
    await expect(page.locator('#settingsModal')).toBeVisible();
    expect(await isScrollLocked(page)).toBe(true);

    await page.locator('#settingsModal .pp-sheet-x').click();
    await page.waitForTimeout(300);
    expect(await isScrollLocked(page)).toBe(false);
    expect(await lockCount(page)).toBe(0);
  });

  test('settings modal releases scroll when scrim is clicked', async ({ page }) => {
    await page.evaluate(() => document.getElementById('settingsCogBtn')!.click());
    await expect(page.locator('#settingsModal')).toBeVisible();
    await page.evaluate(() => document.querySelector<HTMLElement>('#settingsModal .pp-sheet-scrim')!.click());
    await page.waitForTimeout(300);
    expect(await isScrollLocked(page)).toBe(false);
    expect(await lockCount(page)).toBe(0);
  });

  test('at-a-glance modal locks scroll on open, releases on close', async ({ page }) => {
    await page.locator('button.ab-kpis').click();
    await expect(page.locator('#glanceModal')).toBeVisible();
    expect(await isScrollLocked(page)).toBe(true);

    await page.locator('#glanceModal .pp-sheet-x').click();
    await page.waitForTimeout(300);
    expect(await isScrollLocked(page)).toBe(false);
    expect(await lockCount(page)).toBe(0);
  });

  // ── createModal (UIHelpers / scenarios) ──────────────────────────────────────

  test('scenarios modal locks scroll on open, releases on close (X button)', async ({ page }) => {
    await page.locator('#appMenuBtn').click();
    await page.locator('#appDrawer button.drawer-item', { hasText: 'Scenarios' }).click();
    await expect(page.locator('#scenariosModal')).toBeVisible();
    expect(await isScrollLocked(page)).toBe(true);

    await page.locator('#scenariosModal .modal-close').click();
    await page.waitForTimeout(200);
    expect(await isScrollLocked(page)).toBe(false);
    expect(await lockCount(page)).toBe(0);
  });

  test('scenarios modal releases scroll when overlay is clicked', async ({ page }) => {
    await page.locator('#appMenuBtn').click();
    await page.locator('#appDrawer button.drawer-item', { hasText: 'Scenarios' }).click();
    await expect(page.locator('#scenariosModal')).toBeVisible();
    // Click the overlay backdrop (outside the modal card)
    await page.evaluate(() => {
      const overlay = document.querySelector('.modal-overlay');
      if (overlay) {
        const rect = overlay.getBoundingClientRect();
        overlay.dispatchEvent(new MouseEvent('click', { bubbles: true, clientX: rect.left + 5, clientY: rect.top + 5 }));
      }
    });
    await page.waitForTimeout(200);
    expect(await isScrollLocked(page)).toBe(false);
    expect(await lockCount(page)).toBe(0);
  });

  // ── analytics modal ───────────────────────────────────────────────────────────

  test('analytics modal locks scroll on open, releases on close', async ({ page }) => {
    await page.evaluate(() => window.profitPathAnalyticsUI?.showAnalyticsDashboard());
    await expect(page.locator('#analyticsModal')).toBeVisible();
    expect(await isScrollLocked(page)).toBe(true);

    await page.locator('#analyticsModal .modal-close').click();
    await page.waitForTimeout(400);
    expect(await isScrollLocked(page)).toBe(false);
    expect(await lockCount(page)).toBe(0);
  });

  test('analytics modal releases scroll when overlay is clicked', async ({ page }) => {
    await page.evaluate(() => window.profitPathAnalyticsUI?.showAnalyticsDashboard());
    await expect(page.locator('#analyticsModal')).toBeVisible();
    await page.evaluate(() => {
      const el = document.getElementById('analyticsModal');
      if (el) el.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    });
    await page.waitForTimeout(400);
    expect(await isScrollLocked(page)).toBe(false);
    expect(await lockCount(page)).toBe(0);
  });

  test('rapid double-open of the analytics dashboard does not strand the scroll lock', async ({ page }) => {
    // Regression: showAnalyticsDashboard removed a pre-existing #analyticsModal
    // without releasing the lock it held, then acquired a new one — a second
    // trigger before the first closed left the count one too high forever.
    await page.evaluate(() => {
      window.profitPathAnalyticsUI?.showAnalyticsDashboard();
      window.profitPathAnalyticsUI?.showAnalyticsDashboard();
    });
    await expect(page.locator('#analyticsModal')).toBeVisible();
    expect(await lockCount(page)).toBe(1);

    await page.locator('#analyticsModal .modal-close').click();
    await page.waitForTimeout(400);
    expect(await isScrollLocked(page)).toBe(false);
    expect(await lockCount(page)).toBe(0);
  });

  test('analytics → advanced → close both with X leaves scroll unlocked', async ({ page }) => {
    // Regression for the reported repro: opening the advanced dashboard over the
    // basic one removed the basic modal without releasing its lock and opened the
    // advanced view without acquiring one; closing advanced re-opened basic
    // (another acquire). Closing both with the X button then left a stranded
    // lock (+1) — scroll permanently dead, force-close required on Android.
    await page.evaluate(() => window.profitPathAnalytics?.saveSettings({ enabled: true }));
    await page.evaluate(() => window.profitPathAnalyticsUI?.showAnalyticsDashboard());
    await expect(page.locator('#analyticsModal')).toBeVisible();
    expect(await lockCount(page)).toBe(1);

    await page.evaluate(() => window.profitPathAnalyticsUI?.showAdvancedDashboard());
    await expect(page.locator('#advancedDashboardModal')).toBeVisible();
    expect(await lockCount(page)).toBe(1); // exactly one — not stacked

    // X on advanced → drills back to basic analytics
    await page.locator('#advancedDashboardModal .modal-close').click();
    await expect(page.locator('#analyticsModal')).toBeVisible();
    expect(await lockCount(page)).toBe(1);

    // X on basic → everything closed, scroll must return
    await page.locator('#analyticsModal .modal-close').click();
    await page.waitForTimeout(400);
    expect(await isScrollLocked(page)).toBe(false);
    expect(await lockCount(page)).toBe(0);
  });

  // ── feedback modal ────────────────────────────────────────────────────────────

  test('feedback modal locks scroll on open, releases on close', async ({ page }) => {
    await page.locator('#appMenuBtn').click();
    await page.locator('#appDrawer button.drawer-item', { hasText: 'Give feedback' }).click();
    await expect(page.locator('#feedbackModal')).toBeVisible();
    expect(await isScrollLocked(page)).toBe(true);

    await page.locator('#feedbackModal .feedback-close').click();
    await page.waitForTimeout(200);
    expect(await isScrollLocked(page)).toBe(false);
    expect(await lockCount(page)).toBe(0);
  });

  test('rapid double-open of the feedback modal does not strand the scroll lock', async ({ page }) => {
    // Same class of bug as the analytics dashboard, in openFeedbackModal.
    await page.evaluate(() => {
      window.feedbackUI?.openFeedbackModal();
      window.feedbackUI?.openFeedbackModal();
    });
    await expect(page.locator('#feedbackModal')).toBeVisible();
    expect(await lockCount(page)).toBe(1);

    await page.locator('#feedbackModal .feedback-close').click();
    await page.waitForTimeout(200);
    expect(await isScrollLocked(page)).toBe(false);
    expect(await lockCount(page)).toBe(0);
  });

  // ── drawer ────────────────────────────────────────────────────────────────────

  test('drawer locks scroll on open, releases on close', async ({ page }) => {
    await page.locator('#appMenuBtn').click();
    await expect(page.locator('#appDrawer')).toBeVisible();
    expect(await isScrollLocked(page)).toBe(true);

    await page.locator('#drawerScrim').click();
    await page.waitForTimeout(200);
    expect(await isScrollLocked(page)).toBe(false);
    expect(await lockCount(page)).toBe(0);
  });

  // ── onboarding / help dialogs (createOnboardingDialog) ───────────────────────

  test('help menu dialog locks scroll on open, releases on close', async ({ page }) => {
    // #helpBtn is a hidden delegate target — invoke it directly
    await page.evaluate(() => document.getElementById('helpBtn')!.click());
    await expect(page.locator('.onboarding-dialog-overlay')).toBeVisible();
    expect(await isScrollLocked(page)).toBe(true);

    // Close via the Close button
    await page.locator('.onboarding-dialog-overlay .dialog-btn').last().click();
    await page.waitForTimeout(200);
    expect(await isScrollLocked(page)).toBe(false);
    expect(await lockCount(page)).toBe(0);
  });

  test('help menu dialog releases scroll when scrim is clicked', async ({ page }) => {
    await page.evaluate(() => document.getElementById('helpBtn')!.click());
    await expect(page.locator('.onboarding-dialog-overlay')).toBeVisible();
    // Click the scrim (the overlay itself, not the card)
    await page.evaluate(() => {
      const el = document.querySelector('.onboarding-dialog-overlay');
      if (el) el.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    });
    await page.waitForTimeout(200);
    expect(await isScrollLocked(page)).toBe(false);
    expect(await lockCount(page)).toBe(0);
  });

  test('help menu item click releases scroll before next action', async ({ page }) => {
    await page.evaluate(() => document.getElementById('helpBtn')!.click());
    await expect(page.locator('.onboarding-dialog-overlay')).toBeVisible();
    // Click a non-tour action (tooltips toggle) — should release lock without starting tour
    await page.locator('.help-menu-btn[data-action="tooltips"]').click();
    await page.waitForTimeout(200);
    expect(await isScrollLocked(page)).toBe(false);
  });

  // ── reference-counted lock sanity ─────────────────────────────────────────────

  test('scroll stays locked when drawer opens a modal, releases only after modal closes', async ({ page }) => {
    await page.locator('#appMenuBtn').click();
    await page.locator('#appDrawer button.drawer-item', { hasText: 'Scenarios' }).click();
    await expect(page.locator('#scenariosModal')).toBeVisible();
    // Drawer closed by ppDelegate, modal open — should still be locked at exactly 1
    expect(await isScrollLocked(page)).toBe(true);
    expect(await lockCount(page)).toBe(1);

    await page.locator('#scenariosModal .modal-close').click();
    await page.waitForTimeout(200);
    expect(await isScrollLocked(page)).toBe(false);
    expect(await lockCount(page)).toBe(0);
  });

  // ── mobile touch-scroll regression ───────────────────────────────────────────
  // These run Chromium-only: Firefox desktop has no TouchEvent constructor, and
  // the real target is the Android WebView (Chromium engine).

  test('touch swipe does not scroll page while settings modal is open', async ({ page, browserName }) => {
    test.skip(browserName !== 'chromium', 'TouchEvent only on Chromium');

    // Make page tall enough to be scrollable
    await page.evaluate(() => {
      const spacer = document.createElement('div');
      spacer.style.cssText = 'height: 3000px; pointer-events: none;';
      document.body.appendChild(spacer);
    });

    await page.evaluate(() => document.getElementById('settingsCogBtn')!.click());
    await expect(page.locator('#settingsModal')).toBeVisible();

    const delta = await touchScrollDelta(page, 300);
    expect(delta).toBe(0);

    await page.locator('#settingsModal .pp-sheet-x').click();
    await page.waitForTimeout(300);
    expect(await isScrollLocked(page)).toBe(false);
  });

  test('touch swipe does not scroll page while analytics modal is open', async ({ page, browserName }) => {
    test.skip(browserName !== 'chromium', 'TouchEvent only on Chromium');
    await page.evaluate(() => {
      const spacer = document.createElement('div');
      spacer.style.cssText = 'height: 3000px; pointer-events: none;';
      document.body.appendChild(spacer);
    });

    await page.evaluate(() => window.profitPathAnalyticsUI?.showAnalyticsDashboard());
    await expect(page.locator('#analyticsModal')).toBeVisible();

    const delta = await touchScrollDelta(page, 300);
    expect(delta).toBe(0);

    await page.locator('#analyticsModal .modal-close').click();
    await page.waitForTimeout(400);
    expect(await isScrollLocked(page)).toBe(false);
  });

  test('touch swipe does not scroll page while help dialog is open', async ({ page, browserName }) => {
    test.skip(browserName !== 'chromium', 'TouchEvent only on Chromium');
    await page.evaluate(() => {
      const spacer = document.createElement('div');
      spacer.style.cssText = 'height: 3000px; pointer-events: none;';
      document.body.appendChild(spacer);
    });

    await page.evaluate(() => document.getElementById('helpBtn')!.click());
    await expect(page.locator('.onboarding-dialog-overlay')).toBeVisible();

    const delta = await touchScrollDelta(page, 300);
    expect(delta).toBe(0);

    await page.locator('.onboarding-dialog-overlay .dialog-btn').last().click();
    await page.waitForTimeout(200);
    expect(await isScrollLocked(page)).toBe(false);
  });
});

// ── fresh-user welcome dialog (regression: leaked lock left scrolling
// permanently broken in real browsers for anyone who hadn't already
// completed onboarding) ───────────────────────────────────────────────────
test.describe('Background scroll lock — fresh user (welcome dialog)', () => {
  test.beforeEach(async ({ page }) => {
    // Deliberately do NOT mark onboarding as completed — this is what a
    // brand-new visitor sees, and is the path that leaked the lock.
    await page.goto('/');
    await page.waitForTimeout(1200); // showWelcomeDialog fires after a 1s setTimeout
  });

  test('skipping the welcome dialog releases the scroll lock', async ({ page }) => {
    await expect(page.locator('.onboarding-dialog-overlay')).toBeVisible();
    expect(await isScrollLocked(page)).toBe(true);

    await page.locator('.welcome-btn[data-action="skip"]').click();
    await page.waitForTimeout(200);
    expect(await isScrollLocked(page)).toBe(false);
    expect(await lockCount(page)).toBe(0);
  });

  test('choosing an industry then exploring on your own releases the scroll lock', async ({ page }) => {
    await expect(page.locator('.onboarding-dialog-overlay')).toBeVisible();
    await page.locator('.welcome-btn[data-action="industry"]').click();
    await page.waitForTimeout(200);

    await page.locator('.industry-option').first().click();
    await page.waitForTimeout(200);
    expect(await isScrollLocked(page)).toBe(true);

    await page.locator('.success-btn[data-action="explore"]').click();
    await page.waitForTimeout(200);
    expect(await isScrollLocked(page)).toBe(false);
    expect(await lockCount(page)).toBe(0);
  });

  test('taking the tour from the welcome dialog and exiting releases the scroll lock', async ({ page }) => {
    await expect(page.locator('.onboarding-dialog-overlay')).toBeVisible();
    await page.locator('.welcome-btn[data-action="tour"]').click();
    await page.waitForTimeout(500);

    // Exit the tour via Escape rather than completing all steps
    await page.keyboard.press('Escape');
    await page.waitForTimeout(500);
    // Dismiss the "Tour Exited" confirmation dialog, if it's still up
    const exitDialogBtn = page.locator('.onboarding-dialog-overlay .dialog-btn').last();
    if (await exitDialogBtn.isVisible().catch(() => false)) {
      await exitDialogBtn.click();
      await page.waitForTimeout(200);
    }

    expect(await isScrollLocked(page)).toBe(false);
    expect(await lockCount(page)).toBe(0);
  });
});

// -- Workspaces Tour scroll lock tests -------------------------------------------
test.describe('Background scroll lock -- Workspaces Tour', () => {
  test.beforeEach(async ({ page }) => {
    await page.addInitScript(() => {
      try { localStorage.setItem('profitpath-onboarding-completed', 'true'); } catch { /* */ }
      try { localStorage.setItem('profitpath-layout', 'workspaces'); } catch { /* */ }
    });
    await page.goto('/');
    await page.waitForTimeout(300);
  });

  test('Workspaces tour locks scroll on start, releases on completion', async ({ page }) => {
    test.setTimeout(90_000); // walks the whole tour; each step waits for scrolling to settle
    await page.evaluate(() => document.getElementById('helpBtn')!.click());
    await page.waitForSelector('.help-menu-btn', { timeout: 3000 });
    await page.locator('.help-menu-btn[data-action="workspaces-tour"]').click();
    await page.waitForSelector('.onboarding-tooltip', { timeout: 5000 });
    expect(await isScrollLocked(page)).toBe(true);

    // Complete the tour by advancing through all steps
    for (let i = 0; i < 20; i++) {
      const finishBtn = page.locator('.tour-finish-btn');
      const actionBtn = page.locator('.tour-action-btn');
      const nextBtn = page.locator('.tour-arrow-next');
      const tooltip = page.locator('.onboarding-tooltip');

      if (await finishBtn.isVisible({ timeout: 2000 })) {
        await finishBtn.click();
        break;
      } else if (await actionBtn.isVisible({ timeout: 2000 })) {
        await actionBtn.click();
        // Wait for navigation and next tooltip to appear
        await page.waitForTimeout(2000);
        await tooltip.waitFor({ state: 'visible', timeout: 5000 });
      } else if (await nextBtn.isVisible({ timeout: 2000 })) {
        await nextBtn.click();
        await page.waitForTimeout(500);
        await tooltip.waitFor({ state: 'visible', timeout: 5000 });
      } else {
        break;
      }
    }

    // Wait for completion dialog and dismiss it to release scroll lock
    await page.waitForSelector('.onboarding-dialog-card', { timeout: 15000 });
    await page.locator('.onboarding-dialog-card .dialog-btn').last().click();
    await page.waitForTimeout(300);

    // Verify scroll lock released on completion
    expect(await isScrollLocked(page)).toBe(false);
    expect(await lockCount(page)).toBe(0);
  });

  test('Workspaces tour releases scroll lock on Escape', async ({ page }) => {
    await page.evaluate(() => document.getElementById('helpBtn')!.click());
    await page.waitForSelector('.help-menu-btn', { timeout: 3000 });
    await page.locator('.help-menu-btn[data-action="workspaces-tour"]').click();
    await page.waitForSelector('.onboarding-tooltip', { timeout: 5000 });
    expect(await isScrollLocked(page)).toBe(true);

    await page.keyboard.press('Escape');
    await page.waitForTimeout(500);

    // Dismiss exit confirmation dialog if present
    const exitDialogBtn = page.locator('.onboarding-dialog-overlay .dialog-btn').last();
    if (await exitDialogBtn.isVisible().catch(() => false)) {
      await exitDialogBtn.click();
      await page.waitForTimeout(200);
    }

    expect(await isScrollLocked(page)).toBe(false);
    expect(await lockCount(page)).toBe(0);
  });

  test('Workspaces tour releases scroll lock on ✕ button', async ({ page }) => {
    await page.evaluate(() => document.getElementById('helpBtn')!.click());
    await page.waitForSelector('.help-menu-btn', { timeout: 3000 });
    await page.locator('.help-menu-btn[data-action="workspaces-tour"]').click();
    await page.waitForSelector('.onboarding-tooltip', { timeout: 5000 });
    expect(await isScrollLocked(page)).toBe(true);

    await page.locator('.tour-exit-btn').click();
    await page.waitForTimeout(300);

    // Dismiss exit confirmation dialog if present
    const exitDialogBtn = page.locator('.onboarding-dialog-overlay .dialog-btn').last();
    if (await exitDialogBtn.isVisible().catch(() => false)) {
      await exitDialogBtn.click();
      await page.waitForTimeout(200);
    }

    expect(await isScrollLocked(page)).toBe(false);
    expect(await lockCount(page)).toBe(0);
  });

  test('Workspaces tour releases scroll lock on layout switch', async ({ page }) => {
    await page.evaluate(() => document.getElementById('helpBtn')!.click());
    await page.waitForSelector('.help-menu-btn', { timeout: 3000 });
    await page.locator('.help-menu-btn[data-action="workspaces-tour"]').click();
    await page.waitForSelector('.onboarding-tooltip', { timeout: 5000 });
    expect(await isScrollLocked(page)).toBe(true);

    // Switch layout via Settings - change the layout select dropdown
    await page.evaluate(() => document.getElementById('settingsCogBtn')!.click());
    await page.waitForSelector('#settingsModal', { timeout: 3000 });
    const layoutSelect = page.locator('#layoutPreference');
    await layoutSelect.selectOption('legacy');
    await page.waitForTimeout(500);

    // Tour should exit and release scroll lock
    await page.waitForTimeout(500);
    expect(await isScrollLocked(page)).toBe(false);
    expect(await lockCount(page)).toBe(0);
  });
});
