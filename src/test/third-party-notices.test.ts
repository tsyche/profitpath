import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const notices = readFileSync('THIRD_PARTY_NOTICES.txt', 'utf8');
const { dependencies } = JSON.parse(readFileSync('package.json', 'utf8'));

describe('third-party notices', () => {
  it.each(Object.keys(dependencies))('covers the shipped package %s', (name) => {
    const license = readFileSync(`node_modules/${name}/LICENSE`, 'utf8');
    expect(notices).toContain(name);
    expect(notices).toContain(license.match(/^Copyright .*$/m)![0].trim());
  });

  it('covers the bundled font and the Android libraries', () => {
    expect(notices).toContain('The Inter Project Authors');
    expect(notices).toContain('SIL OPEN FONT LICENSE Version 1.1');
    expect(notices).toContain('The Android Open Source Project');
    expect(notices).toContain('Apache Cordova');
    expect(notices).toContain('TERMS AND CONDITIONS FOR USE, REPRODUCTION, AND DISTRIBUTION');
  });
});
