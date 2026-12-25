import {
  MAX_WEIGHT, MONTHS, SEASONALITY_ALL_ZERO_NOTE, SEASONALITY_ASSUMPTIONS, SEASONALITY_ONE_TIME_NOTE, SEASONALITY_PRESET_NOTE,
  SEASONALITY_PRESETS, SEASONALITY_WEIGHTS_NOTE, flatSeasonality, monthlyView, overCapacityWarning, typedSeasonality
} from '../../src/calculations/seasonality';
import { fmtMoney0 } from '../../src/calculations/currency';
import type { CalcResult } from '../../src/types';
import { escapeHtml } from '../services/miscService';
import { showToast } from '../services/modalService';
import { createSeasonalityChart } from '../services/visualizationService';
import { clearHistoryField, persistState, pushHistory, pushHistoryOnce, state } from '../state/appState';
import { render } from '../state/hooks';
import { clearPendingInputs, isPendingInput, paintPendingInput, validatePendingInput } from '../state/pendingInputs';
import { usesWorkspaces } from '../../src/ui/workspaceNavigation';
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

/** The profile the inputs were last filled from. Edits mutate nothing: every change assigns a new array. */
let shownProfile: number[] | undefined;

const monthKey = (month: number) => 'seasonality:' + month;

function buildMonthInputs(editor: HTMLElement) {
  if (editor.querySelector('input[data-month]')) return;
  editor.insertAdjacentHTML('beforeend', '<fieldset class="seasonality-months"><legend>Demand weight by month, 0 to ' + MAX_WEIGHT + '</legend>' +
    MONTHS.map((name, i) => '<div><label for="seasonalityMonth' + i + '">' + name + '</label>' +
      '<input id="seasonalityMonth' + i + '" type="number" min="0" max="' + MAX_WEIGHT + '" step="any" inputmode="decimal"' +
      ' data-month="' + i + '" data-pending-key="' + monthKey(i) + '" data-always-validate="true"></div>').join('') +
    '</fieldset>');
}

function syncMonthInputs(weights: number[]) {
  const editor = $('#seasonalityEditor');
  if (!editor) return;
  buildMonthInputs(editor);
  editor.querySelectorAll<HTMLInputElement>('input[data-month]').forEach((input, i) => {
    // Invalid text stays as typed until it is corrected or the profile is replaced
    if (isPendingInput(monthKey(i))) return;
    // Rewriting an equal value would move the caret while typing
    if (input.value === '' || Number(input.value) !== weights[i]) input.value = String(weights[i]);
    if (input.getAttribute('aria-invalid') === 'true') paintPendingInput(input);
  });
}

export function renderSeasonality(metrics: CalcResult) {
  const target = $('#seasonalityResults');
  if (!target) return;
  // A preset, undo, load, template or reset supersedes any half-typed month
  if (state.seasonality !== shownProfile) {
    if (shownProfile) clearPendingInputs('seasonality:');
    shownProfile = state.seasonality;
  }
  const weights = typedSeasonality(state.seasonality);
  syncPreset(weights);
  syncMonthInputs(weights);
  const view = monthlyView(state, metrics, weights);
  const warning = overCapacityWarning(view.monthsOverCapacity, view.capacityName);
  const poolNames = view.months[0].pools.map((pool) => '<th scope="col">' + escapeHtml(pool.name) + ' use</th>').join('');

  const rows = view.months.map((row) => '<tr><th scope="row">' + MONTHS[row.month] + '</th>' +
    [row.revenue, row.variableCosts, row.fixedCosts, row.net, row.cashChange, row.balance].map((value) => '<td>' + money(value) + '</td>').join('') +
    row.pools.map((pool) => '<td' + (pool.pct > 100 + 1e-9 ? ' class="seasonality-over"' : '') + '>' + fmtPct1(pool.pct) + '</td>').join('') +
    '</tr>').join('');

  const chart = $('#seasonalityChart');
  if (chart) chart.innerHTML = createSeasonalityChart(view);

  target.innerHTML =
    (weights.every((w) => w === 0) ? '<p class="seasonality-warning">' + SEASONALITY_ALL_ZERO_NOTE + '</p>' : '') +
    '<ul class="seasonality-summary">' +
    '<li><strong>Peak month:</strong> ' + MONTHS[view.peakMonth] + ', ' + fmtPct1(view.months[view.peakMonth].capacityPct) + ' of ' + escapeHtml(view.capacityName) + '</li>' +
    '<li><strong>Lowest balance:</strong> ' + money(view.lowestBalance) + ' at the end of ' + MONTHS[view.lowestBalanceMonth] + '</li>' +
    '<li><strong>Opening cash needed:</strong> ' + money(view.openingCashNeeded) + '</li>' +
    '</ul>' +
    (warning ? '<p class="seasonality-warning">' + escapeHtml(warning) + '</p>' : '') +
    '<div class="seasonality-scroll" role="region" tabindex="0" aria-label="Monthly figures table">' +
    '<table class="seasonality-table"><thead><tr><th scope="col">Month</th><th scope="col">Revenue</th><th scope="col">Variable cost</th>' +
    '<th scope="col">Fixed cost</th><th scope="col">Net</th><th scope="col">Cash change</th><th scope="col">Balance</th>' + poolNames +
    '</tr></thead><tbody>' + rows + '</tbody></table></div>';
}

function editMonth(input: HTMLInputElement) {
  if (document.body.classList.contains('pp-readonly') || !validatePendingInput(input)) return;
  const month = Number(input.dataset.month);
  const weights = [...typedSeasonality(state.seasonality)];
  const weight = Number(input.value);
  if (weights[month] !== weight) {
    pushHistoryOnce(monthKey(month));
    weights[month] = weight;
    state.seasonality = shownProfile = weights;
    persistState();
  }
  render();
}

/** A blocked save or export must lead to the invalid month, wherever the panel is. */
function revealMonth(key: string) {
  if (!key.startsWith('seasonality:')) return;
  if (!usesWorkspaces()) $('#analysisAnalyzeTab')?.click();
  if ($('#seasonalityBody')?.classList.contains('collapsed')) $('#seasonalityToggle')?.click();
  // An experience level that hides the panel leaves nothing to correct: keep the last valid profile
  // (the wrapper's own display, not layout: its view may not be open yet)
  if ($('#seasonalityWrapper')?.style.display === 'none') {
    clearPendingInputs('seasonality:');
    render();
  } else if (!usesWorkspaces()) showToast('Fix the highlighted month first.', 'error', 3000);
}

export function initSeasonalityPanel() {
  const notes = $('#seasonalityNotes');
  if (notes) {
    notes.innerHTML = '<p class="smallprint">' + SEASONALITY_WEIGHTS_NOTE + ' ' + SEASONALITY_PRESET_NOTE + ' ' + SEASONALITY_ONE_TIME_NOTE + '</p>' +
      '<ul class="smallprint">' + SEASONALITY_ASSUMPTIONS.map((text) => '<li>' + text + '</li>').join('') + '</ul>';
  }
  const editor = $('#seasonalityEditor');
  editor?.addEventListener('input', (event) => {
    const input = event.target as HTMLInputElement;
    if (input.dataset.month !== undefined) editMonth(input);
  });
  // Leaving a field ends its undo step
  editor?.addEventListener('focusout', clearHistoryField);
  window.addEventListener('profitpath:reveal-input', (event) => revealMonth((event as CustomEvent<string>).detail));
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
