# ProfitPath on phones · roadmap 46

## TL;DR

Choose **A** for the 12-offering case. It shows nine prices on the taller phone and five on the shorter one, compared with two in B and none in C. B saves 180 px of scrolling to the last offering on the short phone, but costs a tap and requires knowing the category. A and B tie on comparison. Tim chose A on 2026-12-23.

## What fits today

Observed in headless Chromium, revisions `7403134` (initial) and `60ee08d` (remeasurement), returning Workspaces user, Current, Base, USD. Seed `profitpath-state` with `hybridFixture()` from `assets/prototypes/fixtures.ts` in Current mode. Save that as Studio and a copy with the first membership at $200/month instead of $180 as Raise. The 12 offerings span memberships, groups, visits and a one-time sale. Keep the 233.7% utilization warning. The draft has no name in the live app. All figures below use **390×844 / 360×640**, in that order.

| Surface | First screen | Minimum scroll to see the target |
|---|---|---|
| Model, Business | Both show three pinned totals and zero offering prices. The short phone stops at the section picker. | Business setup heading 0 / 156 px. Offerings requires changing section. |
| Model, Offerings | Zero complete price rows on either phone. Rows repeat every 98 px. | Starter kit 1,210 / 1,414 px. |
| Results | Three legible figures / zero full result figures below the warning. | Income 0 / 63 px, revenue 5 / 209 px to clear the entire text box. |
| Compare | Both selectors on both phones, no paired figures. The short phone clips both placeholder labels. | Compare options button 0 / 63 px. Select both plans first. |
| Comparison dialog | Three / two complete metrics. Each stacks two amounts and a delta without repeating plan names next to amounts. | Second net income 0 / 83 px. Second utilization 56 / 236 px. CSV 820 / 1,000 px. |

Distances are CSS box bottoms minus usable viewport height, floored at zero. Bottom navigation begins at 787 / 583 px, Model's extra totals bar at 723 / 519. The dialog covers navigation. The header and scenario block run to y=287, including a 56 px action row. The warning ends at 391. This leaves only 128 px above Model's totals on the short phone. In the dialog the first metric consumes about 152 px, after roughly 250 px of title, case, section heading and space. Preserve the warning and compress its repeated explanation. Put infrequent actions behind a named menu. Keep focusable controls large while reducing padding on read-only numbers.

## Patterns from product documentation

These are documented behaviors, not hands-on trials. The last column is design judgment. Common conventions used here include aligned numbers, persistent labels and explicit disclosure indicators.

| Product | Documented pattern | Fit for ProfitPath |
|---|---|---|
| [YNAB](https://www.ynab.com/features/subscription-sharing) | A widget puts favorite categories on the home screen. | Keep key totals visible while editing. Avoid a separate widget setup step. |
| [Power BI](https://learn.microsoft.com/en-us/power-bi/create-reports/service-create-dashboard-mobile-phone-view) | A separate portrait layout lets authors reorder and resize dashboard tiles independently of web. | Lead with income and capacity on phones. Equal-size cards waste space on secondary costs. |
| [Excel Cards View](https://support.microsoft.com/en-us/excel/use-cards-view-to-work-with-table-data-on-your-phone) | One table row can be reviewed and edited as a phone card. | Use a focused offering dialog. Avoid a full card for each metric when comparing plans. |
| [Google Sheets on Android](https://support.google.com/docs/answer/9060449?hl=en&co=GENIE.Platform%3DAndroid) | Frozen headings retain context while scrolling. | Keep plan names above paired values. Freezing the full app toolbar would obscure data. |
| [Todoist](https://www.todoist.com/help/todoist/get-started/plan-your-week-with-the-upcoming-view-OKOg1mR8) | Upcoming collects scheduled tasks across projects by date. | Offer shortcuts to pricing and comparison. C adds navigation for someone browsing prices without a specific goal. |

## Try the same two journeys

Open each standalone file at phone width. Start each journey on Studio's Model. Reload to reset. Scroll figures are the minimum vertical movement to expose the entire target above navigation, independent of how far a gesture or browser automation happens to scroll.

1. **Check a sale.** Find Starter kit (under Products in B and C), open it, confirm $120 per sale and 19 clients, then View Results. Expect $245,901 before tax. The explicit Results button avoids a close-and-navigate detour.
2. **Test the raise.** Change plan → Raise → Use plan → Results → Compare. Confirm $248,465 against $245,901 and export comparison CSV. Both plan names appear beside or above the figures. The engine computes the $2,563 delta before rounding individual incomes. C also offers an optional full table, excluded from the tap count.

## Tradeoffs after restoring controls

The same header reserves space for Save and More actions in each version. More actions opens a preview of Undo, Redo, Alternative and Share. Save and these four actions are disabled. The app bar's menu, theme and help controls are not shown in any version, so implementation still needs a place for them. Revenue, net income and utilization stay above navigation on Model. Clients and sessions moved from A’s rows into the offering dialog. All variants use a native radio group for plan selection.

Each pair below lists the taller phone first. Only complete buttons and complete metric rows above fixed bars count. Distances include the full target, measured from the top of Offerings or Compare as appropriate. B includes opening Products and C includes scrolling to Products before entering the filtered list. In C, Starter kit then fits without further scrolling. Effort is unverified engineering judgment including tests.

| Design | Prices | Paired metrics | Scroll to kit (px) | Scroll to CSV (px) | Taps J1 / J2 | Cost and tradeoff |
|---|---|---|---|---|---|---|
| Today | 0 / 0 | 3 / 2 | 1,210 / 1,414 | 820 / 1,000 | Different flow | Richer rows and a separate comparison dialog. |
| [A · flat list](../plans/prototypes/mobile-A.html) | 9 / 5 | 8 / 4 | 109 / 313 | 0 / 196 | 2 / 6 | 2–4 days. Fast price scan, more scrolling as the list grows. |
| [B · grouped](../plans/prototypes/mobile-B.html) | 2 / 2 | 8 / 4 | 0 / 133 | 0 / 196 | 3 / 6 | 5–8 days. Shorter traversal, but hidden prices and category guesses. |
| [C · task views](../plans/prototypes/mobile-C.html) | 0 / 0 | 1 / 1 | 0 / 105 | 0 / 0 | 3 / 6 | 9–14 days. Direct export, but an extra step to see the other seven metrics. |

A cuts travel to the last offering by 1,101 px on both phones. The 46 px rows account for roughly 620 px of that; the rest comes from a shorter header and from leaving out the section picker, setup and editor controls. Its table keeps Studio and Raise in aligned columns. B is worth revisiting if longer lists dominate. C suits frequent exporters who already know which figures to check. These comparisons describe layout and actions. No user timing study was conducted.

## Verification and limits

- Headless Chromium completed both journeys at 390×844, 360×640, 195×422 and 180×320 in all three files. At half CSS dimensions (200% zoom simulation), navigation and totals flow with the page. Each metric stacks Studio and Raise with visible labels. Expanded tables stayed inside the viewport. This checks reflow rather than browser zoom controls.
- Each downloaded CSV contains eight annual rows. The check matched the before-tax label and both incomes. The keyboard sequence Enter, Tab, ArrowLeft, Tab, Enter switched Raise back to Studio. Use plan moves visible focus to the workspace heading. Axe and visible control size checks (44×44 px minimum) passed on Model, More actions, offering dialog, Results, plan dialog, Compare and expanded comparison. Real screen-reader speech and device gestures remain unverified.
- Fixed snapshots isolate the offerings list and two saved plans. The app’s business setup, section picker, editing, persistence, other cases and full exports remain outside the prototypes. The live Offerings view includes setup and editor controls, so the full savings cannot be attributed to row height alone. Retain all export paths in implementation.
- The screenshot archive includes live mobile baselines, four desktop references at 1440×900 and prototype captures labeled by variant, width and view. Inline styles and scripts stay confined to the three HTML files. No production app or desktop layout files changed.
