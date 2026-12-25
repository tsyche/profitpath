import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const read = (path: string) => readFileSync(resolve(process.cwd(), path), 'utf8');
const roadmap = read('ROADMAP.md');
const ledger = read('docs/ledger/ROADMAP_SHIPPED.md');
const item10 = roadmap.match(/^10\. [\s\S]*?(?=^\d+[a-z]*\. |^\*\*|^## )/m)?.[0] ?? '';

describe('seasonality roadmap items', () => {
  it('renames item 11 to Seasonality', () => {
    expect(roadmap).not.toContain('Seasonal & Market Adjustments');
    // Item 11 is either still active or already archived by a later slice
    expect(/^11\. \*\*Seasonality\*\*/m.test(roadmap) || /^#{2,4} .*Seasonality/m.test(ledger)).toBe(true);
  });

  it('lists regional pricing under item 10 only', () => {
    expect(item10).toMatch(/regional pricing/i);
    expect(roadmap.replace(item10, '')).not.toMatch(/regional pricing|geographic pricing|pricing variations by region/i);
  });
});

describe('seasonal-exports documentation (criteria 9 and 10)', () => {
  const block = (id: number) => roadmap.match(new RegExp(`^${id}\\. [\\s\\S]*?(?=^\\d+[a-z]*\\. |^\\*\\*|^## )`, 'm'))?.[0] ?? '';

  it('documents the exports with the panel and its assumptions in FEATURES.md', () => {
    const features = read('FEATURES.md').match(/^### Seasonality\n[\s\S]*?(?=^##)/m)?.[0] ?? '';
    expect(features).toMatch(/assumptions/i);
    for (const format of ['CSV', 'Excel', 'PDF', 'HTML', 'email', 'financial report']) {
      expect(features.toLowerCase(), format).toContain(format.toLowerCase());
    }
  });

  it('archives item 11 in the shipped ledger and removes it from the active roadmap', () => {
    expect(ledger).toMatch(/^#{2,4} .*Seasonality/m);
    expect(roadmap).not.toMatch(/^11\. /m);
  });

  it('keeps opening cash, owner draws and slow months in item 47, built on the seasonality module', () => {
    const item47 = block(47);
    for (const kept of [/opening cash/i, /owner draw/i, /slow month/i]) expect(item47).toMatch(kept);
    expect(item47).toMatch(/seasonality(\.ts| module)/i);
  });

  it('records the per-pool bottleneck chart as conditional on real use', () => {
    expect(roadmap).toMatch(/per-pool[^\n]*chart[^\n]*(real use|only if|if .*ask)|(only if|if real use)[^\n]*per-pool[^\n]*chart/i);
  });

  it('keeps CLAUDE.md and AGENTS.md identical (regression guard)', () => {
    expect(read('CLAUDE.md')).toBe(read('AGENTS.md'));
  });

  it('updates the plan status and records the owner decisions, in the same folder', () => {
    const plan = read('docs/plans/seasonal-adjustments.md');
    expect(plan).not.toMatch(/^\*\*Status:\*\* Draft/m);
    expect(plan).toMatch(/^\*\*Status:\*\* (Decided|Building|Parked|Living)/m);
    // The draft scaled all revenue with demand; the owner kept subscription revenue flat
    expect(plan).toMatch(/subscription/i);
  });
});
