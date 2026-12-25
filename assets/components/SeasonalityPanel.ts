import {
  MONTHS, SEASONALITY_ASSUMPTIONS, SEASONALITY_ONE_TIME_NOTE, SEASONALITY_PRESET_NOTE, SEASONALITY_PRESETS,
  flatSeasonality, monthlyView, overCapacityWarning, sanitizeSeasonality
} from '../../src/calculations/seasonality';
import { fmtMoney0 } from '../../src/calculations/currency';
import type { CalcResult } from '../../src/types';
import { escapeHtml } from '../services/miscService';
import { clearHistoryField, persistState, pushHistory, state } from '../state/appState';
import { render } from '../state/hooks';
import { fmtPct1 } from '../utils/format';
import { $ } from '../utils/dom';

/** Seasonality panel (ROADMAP item 11): picks a demand profile and shows the year month by month. */

// Rounding noise around zero would otherwise print as "-$0"
const money = (n: number) => fmtMoney0(Math.abs(n) < 0.5 ? 0 : n);

function presetId(weights: number[]): string {
  return SEASONALITY_PRESETS.find((p) => p.weights.every((w, i) => w === weights[i]))?.id ?? 'custom';
}

function syncPreset(weights: number[]) {
  const select = $<HTMLSelectElement>('#seasonalityPreset');
  if (!select) return;
  if (!select.options.length) {
    for (const preset of SEASONALITY_PRESETS) select.add(new Option(preset.label, preset.id));
    const custom = new Option('Custom', 'custom');
    custom.disabled = true;
    select.add(custom);
  }
  select.value = presetId(weights);
}

export function renderSeasonality(metrics: CalcResult) {
  const target = $('#seasonalityResults');
  if (!target) return;
  const weights = sanitizeSeasonality(state.seasonality);
  syncPreset(weights);
  const view = monthlyView(state, metrics, weights);
  const warning = overCapacityWarning(view.monthsOverCapacity);
  const poolNames = view.months[0].pools.map((pool) => '<th scope="col">' + escapeHtml(pool.name) + ' use</th>').join('');

  const rows = view.months.map((row) => '<tr><th scope="row">' + MONTHS[row.month] + '</th>' +
    [row.revenue, row.variableCosts, row.fixedCosts, row.net, row.cashChange, row.balance].map((value) => '<td>' + money(value) + '</td>').join('') +
    row.pools.map((pool) => '<td' + (pool.pct > 100 + 1e-9 ? ' class="seasonality-over"' : '') + '>' + fmtPct1(pool.pct) + '</td>').join('') +
    '</tr>').join('');

  target.innerHTML =
    '<ul class="seasonality-summary">' +
    '<li><strong>Peak month:</strong> ' + MONTHS[view.peakMonth] + ', ' + fmtPct1(view.months[view.peakMonth].capacityPct) + ' of capacity</li>' +
    '<li><strong>Lowest balance:</strong> ' + money(view.lowestBalance) + ' at the end of ' + MONTHS[view.lowestBalanceMonth] + '</li>' +
    '<li><strong>Opening cash needed:</strong> ' + money(view.openingCashNeeded) + '</li>' +
    '</ul>' +
    (warning ? '<p class="seasonality-warning">' + warning + '</p>' : '') +
    '<div class="seasonality-scroll" role="region" tabindex="0" aria-label="Monthly figures table">' +
    '<table class="seasonality-table"><thead><tr><th scope="col">Month</th><th scope="col">Revenue</th><th scope="col">Variable cost</th>' +
    '<th scope="col">Fixed cost</th><th scope="col">Net</th><th scope="col">Cash change</th><th scope="col">Balance</th>' + poolNames +
    '</tr></thead><tbody>' + rows + '</tbody></table></div>';
}

export function initSeasonalityPanel() {
  const notes = $('#seasonalityNotes');
  if (notes) {
    notes.innerHTML = '<p class="smallprint">' + SEASONALITY_PRESET_NOTE + ' ' + SEASONALITY_ONE_TIME_NOTE + '</p>' +
      '<ul class="smallprint">' + SEASONALITY_ASSUMPTIONS.map((text) => '<li>' + text + '</li>').join('') + '</ul>';
  }
  $<HTMLSelectElement>('#seasonalityPreset')?.addEventListener('change', (event) => {
    if (document.body.classList.contains('pp-readonly')) return;
    const id = (event.target as HTMLSelectElement).value;
    const preset = SEASONALITY_PRESETS.find((p) => p.id === id);
    pushHistory();
    clearHistoryField();
    state.seasonality = preset ? [...preset.weights] : flatSeasonality();
    persistState();
    render();
  });
}
