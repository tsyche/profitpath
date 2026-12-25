import { beforeEach, describe, expect, it } from 'vitest';
import { initAppState, pushHistory, pushHistoryOnce, redo, state, undo } from '../../assets/state/appState';

initAppState({ render: () => {}, showToast: () => {} });

const type = (value: number) => {
  pushHistoryOnce('field');
  state.monthlyCosts = value;
};

describe('undo steps for a field that stays focused', () => {
  beforeEach(() => {
    pushHistory(); // a discrete action ends any earlier field step
    state.monthlyCosts = 1;
  });

  it('gives an edit made after undo its own step', () => {
    type(2);
    undo();
    type(3);
    undo();
    expect(state.monthlyCosts).toBe(1);
  });

  it('gives an edit made after redo its own step', () => {
    type(2);
    undo();
    redo();
    type(3);
    undo();
    expect(state.monthlyCosts).toBe(2);
  });

  it('starts a new step after a discrete action on the same field', () => {
    type(2);
    pushHistory();
    state.monthlyCosts = 3;
    type(4);
    undo();
    expect(state.monthlyCosts).toBe(3);
  });
});
