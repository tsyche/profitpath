// @vitest-environment jsdom
// @vitest-environment-options {"url": "http://localhost/"}
// The Android app serves its files from http://localhost, so links built there
// must point at the live site instead.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { decodeScenarioFromURL, encodeScenarioToURL, getShareBase, shareScenario } from '../../assets/services/miscService';

const LIVE = 'https://profitpath.tsyche.workers.dev/';

describe('live site address', () => {
  it('builds Android share links on the live site and they decode', () => {
    expect(window.location.origin).toBe('http://localhost');
    expect(getShareBase()).toBe(LIVE);
    const state = { mode: 'forecast', offerings: [{ name: 'Visit', priceMonthly: 100 }] };
    const link = new URL(encodeScenarioToURL(state as never)!);
    expect(link.origin + link.pathname).toBe(LIVE);
    window.history.replaceState({}, '', '/' + link.search);
    expect(decodeScenarioFromURL()).toEqual(state);
  });

  it('uses live-site preview metadata with a PNG that ships at a fixed path', () => {
    const page = new DOMParser().parseFromString(readFileSync('index.html', 'utf8'), 'text/html');
    const meta = (name: string) => page.querySelector(`meta[property="${name}"]`)?.getAttribute('content');
    expect(meta('og:url')).toBe(LIVE);
    expect(meta('twitter:url')).toBe(LIVE);
    expect(meta('twitter:image')).toBe(meta('og:image'));
    const image = new URL(meta('og:image')!);
    expect(image.origin + '/').toBe(LIVE);
    // public/ files are copied to the site root without a hashed name
    const png = readFileSync('public' + image.pathname);
    expect(png.subarray(0, 8).toString('hex')).toBe('89504e470d0a1a0a');
  });

  it('keeps the preview image when a scenario is shared', () => {
    const image = LIVE + 'social-preview.png';
    document.head.innerHTML = `<meta property="og:image" content="${image}">`;
    window.state = { mode: 'forecast', offerings: [{ name: 'Visit', priceMonthly: 100 }] } as never;
    shareScenario();
    expect(document.querySelector('meta[property="og:title"]')?.getAttribute('content')).toContain('Visit');
    expect(document.querySelector('meta[property="og:image"]')?.getAttribute('content')).toBe(image);
  });
});
