import { expect, test } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const lock = JSON.parse(
  readFileSync(resolve(process.cwd(), 'package-lock.json'), 'utf8'),
) as { packages: Record<string, { version: string }> };
const packages = lock.packages;

function atLeast(version: string, floor: string): boolean {
  const got = version.split('.').map(Number);
  const want = floor.split('.').map(Number);
  for (let i = 0; i < 3; i += 1) {
    if (got[i] !== want[i]) return got[i] > want[i];
  }
  return true;
}

test('the frontend lock resolves minimatch to 11.0.31', () => {
  expect(packages['node_modules/minimatch'].version).toBe('11.0.31');
});

test('every minimatch copy is at or past 11.0.25', () => {
  for (const [path, meta] of Object.entries(packages)) {
    if (!path.endsWith('node_modules/minimatch')) continue;
    expect(atLeast(meta.version, '11.0.25'), `${path} is ${meta.version}`).toBe(true);
  }
});
