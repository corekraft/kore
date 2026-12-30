import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { copyFileSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { delimiter, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const repoDir = fileURLToPath(new URL('..', import.meta.url));
const checkScript = join(repoDir, 'scripts', 'check.sh');

function runCheck(t, mode) {
  const dir = mkdtempSync(join(tmpdir(), 'undercurrent-check-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  mkdirSync(join(dir, 'scripts'));
  mkdirSync(join(dir, 'migrations'));
  mkdirSync(join(dir, 'bff'));
  mkdirSync(join(dir, 'frontend'));
  copyFileSync(checkScript, join(dir, 'scripts', 'check.sh'));
  writeFileSync(join(dir, 'scripts', 'check-workflow-pins.test.mjs'), '');
  writeFileSync(join(dir, 'scripts', 'check-built-page.test.mjs'), '');
  writeFileSync(join(dir, 'scripts', 'check-built-page.mjs'), 'process.exit(0);\n');
  writeFileSync(join(dir, 'migrations', 'V1__create_session_tables.sql'), '');
  writeFileSync(join(dir, 'migrations', 'V2__add_indexes.sql'), '');
  writeFileSync(join(dir, 'frontend', 'package.json'), '{}');
  writeFileSync(join(dir, 'bff', 'gradlew'), '#!/bin/sh\nexit 0\n', { mode: 0o755 });
  writeFileSync(join(dir, 'npm'), '#!/bin/sh\nexit 0\n', { mode: 0o755 });
  writeFileSync(join(dir, 'npx'), '#!/bin/sh\necho "npx $*"\n', { mode: 0o755 });
  const env = { ...process.env, PATH: `${dir}${delimiter}${process.env.PATH}` };
  delete env.NODE_TEST_CONTEXT;
  return spawnSync('sh', [join(dir, 'scripts', 'check.sh'), mode], { cwd: dir, env, encoding: 'utf8' });
}

function squawkMigrations(result) {
  assert.equal(result.status, 0, result.stdout + result.stderr);
  return result.stdout
    .split('\n')
    .filter((line) => line.startsWith('npx ') && line.includes('squawk-cli@'))
    .map((line) => line.split(' ').at(-1));
}

test('check.sh lints migrations with squawk once across the bff and frontend modes, and not in the bff mode', (t) => {
  const bff = squawkMigrations(runCheck(t, 'bff'));
  const frontend = squawkMigrations(runCheck(t, 'frontend'));
  const all = squawkMigrations(runCheck(t, 'all'));

  assert.deepEqual(bff, []);
  assert.deepEqual(frontend, ['migrations/V1__create_session_tables.sql', 'migrations/V2__add_indexes.sql']);
  assert.deepEqual(all, frontend);
});
