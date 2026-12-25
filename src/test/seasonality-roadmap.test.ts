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
