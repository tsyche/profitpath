# ProfitPath — Consolidated Roadmap (single source of truth)

**TL;DR:** Active work and blockers only; last audited 2026-11-10 against v0.8.73-beta. The requested bundle feature is external generation of one decision link for two to four scenarios; its shared encoder and Node usage are documented in the shipped ledger.

See [README.md](README.md) for setup and development instructions. Shipped work lives in [docs/ledger/ROADMAP_SHIPPED.md](docs/ledger/ROADMAP_SHIPPED.md).

---

## Recommended Next

1. **Finish device/human acceptance** (item 40): participant comprehension remains open. Workspaces is already the new-device default.
2. **CI worker benchmark** (item 43): CI now uses two workers; confirm with three passing CI runs.
3. **Mobile density** (item 46): implement design A, the flat list.

### Bundle status

- **Scenario sharing (item 36): shipped.** [Scenarios UI](assets/components/UIHelpers.ts) exposes Share selected for up to four saves; the [bundle service](assets/services/scenarioBundle.ts) validates compressed snapshots, confirms import, preserves existing work, skips identical saved copies, and suffixes conflicting names.
- **Verification:** all five [bundle tests](src/test/scenario-bundle.test.ts) passed on 2026-11-10. The existing [browser journey](tests/e2e/scenario-bundle.spec.ts) covers share/import; browsers were not rerun during this documentation audit.
- **Service purchases:** [item 19](docs/ledger/ROADMAP_SHIPPED.md#2026-10-24--19-one-time--bundled-purchase-line-items) provides per-sale revenue with no capacity use. [Membership entitlements](docs/ledger/ROADMAP_SHIPPED.md#2026-10-27--24g-membership-per-service-entitlements) provide included visits in a display-only what-if.
- **External generation:** Tim clarified the request on 2026-11-10: one decision link for multiple named calculation states. See [Node encoder usage](README.md#generate-a-decision-link-from-node). This request does not add service-package modeling.

Industry Benchmarks (item 10) stays out of the top 3: it is blocked on sourcing trustworthy data, not on code. Shipped work is indexed in the [ledger](docs/ledger/ROADMAP_SHIPPED.md).

---

## Fully Prioritized Backlog (high → low)

41. **Retire the temporary security overrides** *(conditional follow-up, 2026-11-10; widened 2026-12-05)*
    - The 11 moderate development dependency findings are resolved: full `npm audit` reports zero after rimraf 6.1.4/glob 14.0.4 and the minimatch 11.0.6 override. See the [shipped ledger](docs/ledger/ROADMAP_SHIPPED.md).
    - 2026-12-05: 26 Dependabot alerts were fixed with overrides for minimatch (^11.0.10), tar (^8.0.2), cross-spawn (^7.1.1), glob (^14.0.6) and terser (^5.51.3). tar is a major bump under `@capacitor/cli`, so smoke-test `extractTemplate` on `assets/*.tar.gz` whenever it changes.
    - 2026-12-15: removed the uuid, undici, cross-spawn, glob and terser overrides; no resolved version moved, and `npm ci`, audit, lint, typecheck and unit tests pass (e2e not run). Only minimatch and tar remain.
    - Wait for ESLint/config-array, typescript-eslint and the other parents to request patched versions themselves. Retain each override while their declared ranges still select vulnerable versions.
    - 2026-12-25: in-range updates (Vite 8.4.6, Playwright 1.66.1, typescript-eslint 8.77.0, Capacitor CLI 8.7.2) cleared two new findings, parse5 (high) and semver (moderate); full `npm audit` reports zero. The minimatch override stays: `@eslint/config-array` still declares `^11.0.5`, below the override's `^11.0.10`.
    - Acceptance: remove an override only when a fresh lockfile install, full audit, lint, typecheck and unit tests pass without it.
    - Effort: ~30 minutes once upstream ranges support the patched dependency.

42f. **Workspaces tour follow-ups** *(remaining from shipped 42, 2026-12-19)*
    - Add the tour to the participant comprehension session in item 40 so real first-time users validate the wording.
    - Minor tour defects that predate the phone check (QA, 2026-12-23): Escape is ignored while a step is scrolling into place; the app menu stays tappable during the tour; desktop cards overlap large targets on several steps, and step 1 highlights the whole page; at 761-767px wide the step 2 card covers the empty lower part of the sidebar highlight.
    - Effort: ~1-2 hours for the minor defects; comprehension depends on item 40.

43. **CI worker benchmark**
    - Compare the full release browser suite with one and two workers to reduce CI duration and runner minutes.
    - Acceptance: record duration, failures and retries under comparable conditions; retain two workers only if reliability is preserved and runtime materially improves.
    - Local benchmark (2026-12-23, `f3a8ff3`, 690 tests, `CI=1`, one retry): one worker took 45.3 min; two workers took 27.7 and 26.2 min. All three runs had 686 passed, 4 skipped, and no failures or retries. The Mac was under other load and is arm64, so trust the ratio, not the absolute times.
    - CI baseline with one worker: median 38.7 min for the test step over 19 runs (32.9-43.6). Two workers should take about 22-24 min (inferred). The repository is moving to private, where all runs share 2,000 free minutes a month, so this saves quota as well as waiting time.
    - 2026-12-26: `playwright.config.ts` uses two workers in CI.
    - Remaining: three passing Tests runs with two workers. Keep two workers if all three pass with no flaky tests and a test step well below 33 min. Watch `workspace-results.spec.ts:264` in Firefox: it reached 24 s of its 30 s timeout with two workers.
    - Tim approved the CI runs on 2026-12-23 and lifted the push hold on 2026-12-26.
    - Effort: about 75 minutes of CI time.

44. **Fix native local e2e failures** *(found 2026-12-05 during the Dependabot override run)*
    - Native Playwright Firefox doesn't launch on the primary Mac ("Could not find profile folder"), failing 323 tests. `just test-e2e-container --project=firefox` passes (319 passed, 4 skipped), so it's a local launch issue, not an app bug.
    - Native Chromium fails 3 tests on a clean tree: setup-groups persist, and workspace-keyboard at 1440px and 375px. Cause not investigated.
    - Until fixed, local `just test-e2e` is mostly noise; use the container run for Firefox.
    - Acceptance: native `just test-e2e` passes on a clean tree, or each remaining failure is documented with its cause.
    - Effort: ~1-3 hours.

**Advanced Analytics (4-6 Hour Tasks)**

10. **Industry Benchmarks & Competitive Pricing**
    - 🧑 needs-human: benchmark and regional pricing data must be sourced and trusted by Tim; code is the easy part
    - Remaining: industry benchmark comparisons, regional pricing data, success metric standards
    - Effort: ~4-6 hours (templates done; focus on benchmarking data)

**Small-business cash decisions**

47. **Monthly cash buffer and owner pay**
    - Start with opening cash and rough monthly receipts and payments, or use a saved ProfitPath model as a starting point. Build it on the seasonality module (`src/calculations/seasonality.ts`, shipped as item 11 in the [shipped ledger](docs/ledger/ROADMAP_SHIPPED.md)), which already gives monthly net, the low month and opening cash needed. What it does not take yet: entered opening cash, owner draws and slow months.
    - Show month-end cash, the lowest projected balance and month, and the impact of a planned owner draw or a slow month. Keep cash timing distinct from annual profit.

48. **Purchase and financing what-if**
    - Compare buying now with cash, financing, and waiting. Reuse the existing purchase and loan calculations where applicable. Show monthly payment, total interest, and the effect of each option on the cash forecast from item 47.
    - Show how many additional jobs at the selected offering's contribution per job would cover the purchase. Surface cases with no positive contribution or insufficient modeled capacity.
    - Provide a direct entry point with sample data suitable for a small-business landing page.

49. **Price for target owner pay**
    - Build on the existing reverse calculator. Show what price a selected service would need to cover modeled costs and hit the owner's take-home target at the modeled sales volume. Make the volume and tax assumptions visible.

**Layout & Information Architecture** *(new category — Tim independently flagged this as "getting very busy on a single scrollable page view," agreed with while building the Sound Stage scenario)*

46. **Mobile UX density research and alternative-design spike** *(requested 2026-11-11; research and prototypes done 2026-12-23)*
    - Feedback: the improved comparison is much clearer, but mobile still feels too spacious and cumbersome across the app. There is too much information for the available screen area; excessive spacing, large elements and default-looking radio/selection controls add friction.
    - Scope: mobile only, across Model, Results, Compare and dialogs. Preserve the accepted desktop/web comparison and layout; its information density is manageable for users willing to read and learn.
    - Research: use the relevant UX/UI skills and study how data-rich finance, analytics, spreadsheet and planning apps handle small screens. Collect annotated examples with sources and explain which patterns fit ProfitPath.
    - Spike alternatives: compare a modest spacing/control-density polish with stronger grouping, progressive disclosure and task-focused mobile views. Consider better-styled selection controls; do not assume shrinking every element or font is the answer.
    - Acceptance: present 2–3 mobile prototypes with tradeoffs and representative data-heavy journeys. Keep scenario identity and compared values obvious, preserve readable text, accessible touch targets, keyboard/screen-reader support and exports, and demonstrate unchanged desktop layouts.
    - Gate: research/prototypes first; Tim chooses an approach before implementation. No UI changes as part of recording this item.
    - Done (2026-12-23): [study](docs/research/mobile-density.md) and three clickable prototypes: [A flat list](docs/plans/prototypes/mobile-A.html), [B grouped](docs/plans/prototypes/mobile-B.html), [C task views](docs/plans/prototypes/mobile-C.html). QA remeasured all three and accepted. The study recommends A.
    - Decision (Tim, 2026-12-23): build A, the flat list.
    - Remaining: implement A. Find a place for the app menu, theme and help controls, which no prototype shows; keep the totals and navigation usable on 320px phones; keep every export path; and check real zoom, Firefox, a screen reader and a phone.
    - Effort: 2–4 days (unverified estimate).

40. **Post-redesign device/human acceptance**
    - Effort: ~2-4 hours of coordinated acceptance; fixes estimated after findings.
    - Implementation items 25 and 38–39 are closed at Tim's direction on 2026-10-29; this item owns every remaining acceptance task. See the [shipped ledger](docs/ledger/ROADMAP_SHIPPED.md).
    - Release CI [Tests 40982288978](https://github.com/tsyche/profitpath/actions/runs/40982288978), APK, Pages and mirror passed; all five checks have zero annotations. Local validation passes 832 unit tests (one existing skip), 606/610 browser cases (four existing Firefox skips), four production zoom/PDF cases and four offline cases, with no retries.
    - Android emulator checks passed on 2026-10-29: release APK 0.8.63-beta, Pixel 8 / Android 35, install/launch, remembered Workspaces choice, rename with the native keyboard visible, save/alternative, mode switching, Results, decision workbench, reload persistence and portrait/landscape. Offline reload/edit/save/reload passed with Wi-Fi and cellular data disabled; an external connectivity probe succeeded before disconnection and failed during it. WebView `navigator.onLine` remained true, so it is not the offline oracle.
    - Android emulator (Pixel 8 / Android 35) read-only reload, editable copy, path-traversal rejection, CSV/Excel/HTML share chooser with real file bytes, and native print preview passed on 2026-10-30 via `tests/android/native-export.ts` (disposable `.acceptance` APK; see the script header). Repeat affected journeys if findings require code changes.
    - Physical-device checks (real touch and software keyboard, core flow, Results, alternative/Compare, reload/Back, orientation, invalid input) passed on build 0.8.64-beta, reported by Tim on 2026-10-30; no findings.
    - Open finding (2026-10-30): on 0.8.64-beta, Share/export options did nothing on the device. Build 0.8.64 predates the native Android export (`ExportPlugin`, pushed afterward), so the blob download has no handler in the WebView. Tim reported on 2026-12-23 that he believes share and print/mail now work on the device; the build number and per-format results were not recorded. A nested body scroller (`html, body { overflow-x: hidden }`) was fixed with a regression test.
    - TalkBack/VoiceOver pass reported by Tim on 2026-10-30 with no findings. 🧑 needs-human: participant task times/comprehension with a re-score against the recorded baseline. Emulator checks supplement physical-device and human observations; they do not establish them.
    - Record findings and fix any blocked journey. Repeat affected release gates if code changes. Tim set Workspaces as the new-device default on 2026-10-30 (before the remaining human checks); Classic stays available via the Settings toggle and `?layout=legacy`. Retirement of Classic remains a later decision.

**Business Model Fidelity** *(new category — found trialing a real hybrid subscription+hourly business, The Sound Stage, a voice/acting/recording studio)*

24f. **Conditional membership integration** *(remaining follow-up from shipped 24e)*
    - Membership headroom now subtracts modeled scenario load, and the target-margin optimizer suggests fee, credits or discount separately. The remaining conditional follow-up is to feed members into `calc()` only if real use shows the display-only panel is insufficient.
    - Chart ranges, Excel parity, and per-service entitlements are recorded in the [shipped ledger](docs/ledger/ROADMAP_SHIPPED.md).
    - No integration work until real usage establishes the need.
    - 🧑 needs-human: real usage must demonstrate the gap and establish integration semantics.
    - Effort: scope after evidence; acceptance must prevent double-counting plan revenue, redemptions, labor and capacity.

11f. **Per-pool monthly bottleneck chart (conditional)** *(remaining follow-up from shipped 11)*
    - The seasonality panel charts the year's busiest pool and lists every pool's monthly use in its table. Add a per-pool monthly chart only if real use asks for it.
    - 🧑 needs-human: real use must show that the table and single-pool chart are not enough.
    - Effort: scope after a request.

11g. **Seasonality follow-ups** *(known gaps from shipped 11, 2026-12-25)*
    - Email: seasonal `mailto:` links run about 2,800-3,400 characters and the monthly block comes last, so a mail client that cuts long links could drop the summary and the over-capacity warning. Not tried in a real mail client.
    - Undo: a CSV import adds no undo step, so Undo does not restore the profile or model it replaced (older than item 11).
    - Import: CSVs re-saved by a spreadsheet with padded trailing commas fail with "CSV must contain at least 1 offering"; Import stays enabled on read-only links and replaces the model (both older than item 11).
    - Hidden invalid month: a bad month typed in Classic and then hidden by switching to Beginner blocks the first save or export with no message; the second try works.
    - Twelve zeros reload as Flat, so the "at least one month" message disappears.
    - Flat profiles, and models with no offerings, still name a peak month.
    - At 375px: chart labels are about 8px, the invalid-month message wraps narrowly, the monthly table needs a sideways swipe (long resource names make it wider), and the downloaded HTML report scrolls sideways because of the older offerings table.
    - Chart: the "100%" and "0%" labels may collide when a month is far over capacity (from the code, not rendered).
    - Keyboard: the preset select can be reached by Tab while the panel is collapsed.
    - Rounded quarters in the financial report can differ from the full year by about $1.
    - Tests: nothing covers the `withoutFlatSeasonality` call in `WorkspaceShell.ts`, which keeps older saved scenarios matching.
    - Not checked: the workbook in real Excel, native print dialogs, the Android share handoff and a screen reader.
    - Effort: ~4-6 hours; start with undo, email length and the hidden invalid month.

11h. **Design-review suite failures** *(found 2026-12-24 during item 11)*
    - `tests/design/baseline.spec.ts` had 12 failures. They are not proven to predate item 11, and CI does not run the suite.
    - Acceptance: compare against v0.8.84-beta, then fix the regressions or refresh the baseline.
    - Effort: ~1-2 hours.

45f. **Live driver follow-ups (conditional)** *(remaining follow-up from shipped 45)*
    - The decision workbench driver slider (ROADMAP 45, shipped 2026-11-10) is display-only and single-driver. Two parked next steps from its original out-of-scope line: multi-driver sliders (the price × utilization heat map already covers two drivers) and saving slider positions in decision links.
    - No work on either until someone asks. Saving positions needs an explicit share-format decision first, because the driver deliberately never persists today.
    - Effort: scope after a request.

**Mobile & Platform Support (Deferred — needs full Xcode)**

13. **Native Android & iOS App via Capacitor**
    - 🧑 needs-human: macOS is now current (26.6.2) but only Command Line Tools are installed; install full Xcode, then revalidate the Capacitor upgrade
    - Last recorded machine check (2026-10-24): current macOS, Command Line Tools only. Recheck Xcode before iOS work. [Package versions](package.json) already use CLI 8.6 with core/platform 5.7; align the supported toolchain and revalidate native exports. The old claim that CLI v8 is still pending was stale.
    - Strategy doc available locally (gitignored)
    - Effort: ~36-45 hours remaining (Phase 1 partially done; revalidate once Xcode is installed)

**Enterprise Features (Scale Layer — Deferred)**

13a. **Open share links in the installed app (Android App Links / iOS Universal Links)** *(optional; no demand yet)*
    - Today a tapped share link opens the web app in the browser and loads the data from the URL; the APK registers no deep links (only the launcher intent filter).
    - Android: `https` `intent-filter` with `autoVerify` for `profitpath.tsyche.workers.dev`, a `/.well-known/assetlinks.json` carrying the APK signing-cert SHA-256 (use the release key, not debug), and a Capacitor `appUrlOpen` listener that passes the URL to the existing scenario/bundle/decision loaders.
    - iOS: Associated Domains entitlement plus `apple-app-site-association`; blocked on item 13 (full Xcode).
    - Keep the browser fallback for recipients without the app. Needs a device test that a tapped link lands in the app with the data loaded.
    - Effort: ~3-5 hours Android, iOS estimated after item 13.
    - 🧑 needs-human: release-signing certificate access and physical-device link verification; iOS also needs Xcode.

13b. **Public home for APK downloads** *(undecided)*
    - 🧑 needs-human: choose where the public gets the Android app, such as Google Play or a download page on the live site.
    - Public downloads are paused since 2026-12-26 because GitHub Releases are private. CI still builds every APK.
    - Installed apps keep creating share links to the retired GitHub Pages address until they are updated.

14. **Advanced Scenario Management**
    - 🧑 needs-human: team sharing needs backend infrastructure and a hosting/account decision
    - Scenario versioning and history tracking
    - Bulk snapshot-link import/export is shipped (item 36); remaining work is file-based bulk operations and version history.
    - Team sharing and permissions (requires backend infrastructure)
    - Effort: ~8-10 hours
    - Acceptance: define retained versions and restore behavior; team permissions require a separate backend design.

15. **Integration & Automation**
    - 🧑 needs-human: backend infrastructure plus third-party accounts/credentials
    - API for third-party integrations
    - Webhook notifications for key metrics
    - CRM/ERP system connections
    - **Note**: Requires backend infrastructure
    - Effort: ~10-12 hours
    - Acceptance: scope one integration with authenticated delivery, retry behavior and no accidental business-data transmission.

16. **Multi-Year Strategic Planning**
    - 3-5 year financial projections
    - Hiring and scaling recommendations
    - Investment payback analysis
    - Effort: ~8-10 hours
    - Acceptance: explicit annual assumptions, hiring costs and payback reconcile across the selected years.

17. **Optimizer Mode & AI Insights** *(rules-based Insights Engine and Mix Optimizer shipped; only the ML parts remain)*
    - Machine learning price optimization
    - Predictive analytics for business outcomes
    - **Note**: Significant scope, may require ML infrastructure
    - Effort: ~12-15 hours
    - 🧑 needs-human: approved training/data source, provider/cost decision and measurable benefit over existing rules.
    - Acceptance: evaluate against the existing rules before exposing predictions to users.

12o. **Server-hosted short share links** *(deferred; backend-dependent)*
    - Store shared scenarios behind short opaque IDs to reduce link length and let recipients see updated scenarios.
    - Requires backend infrastructure, hosting, and an account / retention decision. No backend work is planned until the roadmap reaches that phase.
    - Current compressed links remain point-in-time snapshots; the Share flow warns users to resend after edits.
    - Effort: ~6-10 hours after infrastructure decisions.
    - 🧑 needs-human: hosting, retention and account decisions.
    - Acceptance: opaque IDs, explicit snapshot/update semantics, expiry and abuse limits.

---

## Monetization Strategy

The [monetization feasibility report](docs/research/monetization-feasibility.md) records the score, evidence, and next paid validation test.

PayoffPath is planned as a separate consumer debt payoff forecasting app in the same product family. Candidate shared branding and web delivery cover both products. ProfitPath’s business cash decision features are tracked in items 47–49.

Privacy-first freemium model planned post-launch. The app remains free until demand is validated. No ads; anonymous page-load counting is disclosed in the [privacy policy](docs/privacy-policy.md).

---

## Status & Notes

- **Current status**: 993 unit tests across 88 files (992 passing, one existing skip), 852 release Playwright cases across 54 files on Chromium + Firefox, plus four production zoom/PDF cases, four production offline cases, and 30 separate design-review cases; axe a11y scans included. Classic and Workspaces remain available during item 25 acceptance. July 2026: client mix optimizer, advanced chart types (heat map/radar/funnel), KPI visual polish, animated counters, GoatCounter analytics + APK release pipeline hardened, scroll-lock reference-counting leaks fixed. October 2026: bug sweep, per-scenario currency, expenses, ranges, offering types, and the Insights and Reverse Calculator panels (see the [shipped ledger](docs/ledger/ROADMAP_SHIPPED.md)).
- **Foundation history**: see the [shipped ledger](docs/ledger/ROADMAP_SHIPPED.md); completed work is indexed there.
- **Latest milestones** (July 2026):
  - Client Mix Optimizer: grid-search + hill-climbing mix suggestions, fully wired panel
  - Advanced Charts: price × utilization sensitivity heat map, balanced scorecard radar, client capacity funnel
  - KPI Visual Polish: accent-gradient wash on KPI boxes/section headers, tightened line-height rhythm
  - Animated KPI Counters shipped; AI Insights Engine & Reverse Calculator rebuilt on `calc()` and wired into two panels (October 2026)
  - GoatCounter analytics + APK release pipeline hardened: build-time platform stamping (web vs APK), real `versionCode`/`versionName` on every build, auto-generated release notes
  - Scroll lock reference-counting leaks fixed across 3 sites (modal double-open, analytics↔advanced dashboard transition); dead logo link fixed
- **Next priorities**: see Recommended Next above.
- **Strategic positioning**: prioritize concrete modeling gaps over backend expansion. Workspaces is the default; item 40 owns remaining acceptance. Android builds in CI with public downloads paused (item 13b); iOS/toolchain alignment remains in item 13.
- **Known debt**: CLI 8.6 and core/platform 5.7 remain mismatched; item 13 owns alignment. `npm audit --omit=dev` reported zero vulnerabilities on 2026-11-10; that check does not establish the security status of development dependencies.
- **Blocked major bumps** (ignored in `.github/dependabot.yml`; 2026-09-25): vitest/@vitest/ui 5 fails 11 unit tests; jsdom 30 and jest-dom 7 untried; typescript 7 is blocked because typescript-eslint peers `typescript <6.1.0` (project is on 6.0.3; recheck when typescript-eslint supports 7). Also note `@capacitor/cli` is ^8 while `@capacitor/core` and the platform packages are ^5 — a pre-existing mismatch to resolve with the Capacitor upgrade. Remove each ignore once fixed.

### User Feedback & Research Loop

This section tracks common feature requests, friction points, and competitive gaps reported by users:

- **Historical feedback**: read-only sharing, reporting and performance work are recorded in the [shipped ledger](docs/ledger/ROADMAP_SHIPPED.md). The old combined claim that sharing and comments were shipped did not establish a comments feature.
- **Reverse calculation**: "Tell me what I need to hit X take-home" — shipped as the "What Would It Take?" panel (`src/insights/reverseCalculator.ts`); follow-ups in item 12r
- **Goal-setting wizard**: Users unsure which inputs to adjust for desired outcomes — tracked as Guided "What If?" Wizard
- **Accessibility**: Keyboard navigation and screen reader support (shipped)
- **Localization**: Multi-currency support and localized formatting (shipped)
- **Real-business trial run (2026-08-02)**: Used the app hands-on to build a Forecast-mode scenario for a real hybrid subscription+hourly business (The Sound Stage, a voice/acting/recording studio — 12 real offerings spanning 2 memberships, weekly group workouts, 1:1 coaching, and various hourly studio/recording services). Tim independently hit the same roadblocks trying to enter this data himself, confirming these aren't automation-specific artifacts. Surfaced the biggest data-model gap yet found: no first-class per-session pricing type, forcing every hourly service into a fake monthly-equivalent price (shipped as item 18, see the [shipped ledger](docs/ledger/ROADMAP_SHIPPED.md); see also 19-21 for related gaps: one-time purchases, multi-resource capacity, contractor labor; 22-24 for confidence-tagging, an inline conversion helper (folded into 18), and range-based output — all motivated by the same trial). Also surfaced 6 real bugs (12g-12o: silent full-reset data loss on removing all offerings, Customer Analytics LTV showing $0 despite a populated revenue model, header KPI staleness after bulk edits, same-name save creates a silent duplicate instead of overwriting, absurdly long/staleness-prone share URLs) and 4 UX friction points (12j-12m: no table view past ~5 offerings, no duplicate-offering button, Mix% defaulting to 0% on new rows, no duplicate-scenario option). Same session, Tim separately flagged two bigger structural gaps after reviewing the findings: (1) the single-scrollable-page layout is "getting very busy" — see the Layout & Information Architecture category (25-26, tabs restructure; now the UI/UX pass); (2) cost/expense modeling is thin ("mostly recurring fees and employee stuff") next to the rich revenue-offerings model — shipped as items 27-31 (structured Expense Line Items table, marketing, processing fees, one-time costs, loans). Full context/writeup in the `soundstage-web` project if needed later.

**How to use**: Update this list after customer conversations, support tickets, or user interviews. Use to validate roadmap priorities and surface unexpected user needs.

### Test Coverage Status (December 2026)
- **983 unit tests** across 86 files (982 passing, one existing skip), plus **852 release Playwright cases** across 54 files on Chromium + Firefox; four production zoom/PDF cases, four production offline cases, and 30 separate design-review cases. Lint, strict typecheck, and production build pass. The 2026-10-29 full release run used no retries; the design-review suite remains separate historical evidence.
- Key areas: calculation engine and fuzz tests, scenarios, feature gating, export/import, scroll lock, mobile layout, tooltips, security (XSS, CSV injection), performance, optimizer and advanced charts, axe a11y at every experience level in both themes
- Detail lives in [CLAUDE.md](CLAUDE.md#testing-strategy)
