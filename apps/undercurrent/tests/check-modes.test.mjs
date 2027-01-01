import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { delimiter, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const repoDir = fileURLToPath(new URL('..', import.meta.url));
const checkSh = join(repoDir, 'scripts', 'check.sh');
const cleanGitEnv = Object.fromEntries(
  Object.entries(process.env).filter(([name]) => !name.startsWith('GIT_')),
);

function writeStub(path, name, logPath, fail) {
  writeFileSync(
    path,
    [
      '#!/bin/sh',
      `echo "${name} $*" >> "${logPath}"`,
      fail === name ? 'exit 1' : 'exit 0',
      '',
    ].join('\n'),
    { mode: 0o755 },
  );
}

function workspace(t, { fail = '' } = {}) {
  const dir = mkdtempSync(join(tmpdir(), 'check-modes-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const logPath = join(dir, 'calls.log');
  const binDir = join(dir, 'bin');
  mkdirSync(binDir);
  for (const name of ['node', 'npx', 'npm']) {
    writeStub(join(binDir, name), name, logPath, fail);
  }
  mkdirSync(join(dir, 'bff'));
  writeStub(join(dir, 'bff', 'gradlew'), 'gradlew', logPath, fail);
  mkdirSync(join(dir, 'frontend', 'dist'), { recursive: true });
  writeFileSync(join(dir, 'frontend', 'package.json'), '{}');
  mkdirSync(join(dir, 'tests'));
  mkdirSync(join(dir, 'schema'));
  mkdirSync(join(dir, 'migrations'));
  writeFileSync(join(dir, 'migrations', 'V9__x.sql'), 'select 1;\n');
  return { dir, logPath, binDir };
}

function runCheck(work, mode) {
  const env = { ...cleanGitEnv, PATH: `${work.binDir}${delimiter}${process.env.PATH}` };
  delete env.NODE_TEST_CONTEXT;
  const args = mode === undefined ? [checkSh] : [checkSh, mode];
  const result = spawnSync('sh', args, { cwd: work.dir, env, encoding: 'utf8' });
  const log = existsSync(work.logPath) ? readFileSync(work.logPath, 'utf8') : '';
  return {
    status: result.status,
    stderr: result.stderr,
    lines: log.split('\n').filter(Boolean),
  };
}

test('the bff mode runs the Gradle check and nothing else', (t) => {
  const work = workspace(t);
  const { status, lines } = runCheck(work, 'bff');
  assert.equal(status, 0);
  assert.deepEqual(lines, ['gradlew --no-daemon check']);
});

test('the frontend mode runs the node tests, squawk, npm and the page check, and never Gradle', (t) => {
  const work = workspace(t);
  const { status, lines } = runCheck(work, 'frontend');
  assert.equal(status, 0);
  assert.ok(lines.some((line) => line.startsWith('node --test tests/')));
  assert.ok(lines.some((line) => line.startsWith('node --test schema/')));
  assert.ok(lines.some((line) => line.includes('check-workflow-pins.test.mjs')));
  assert.ok(lines.some((line) => line.includes('check-built-page.test.mjs')));
  assert.ok(lines.some((line) => line.startsWith('npx ') && line.includes('squawk')));
  assert.ok(lines.some((line) => line.includes('migrations/V9__x.sql')));
  assert.ok(lines.includes('npm ci'));
  assert.ok(lines.includes('npm run typecheck'));
  assert.ok(lines.includes('npm run lint'));
  assert.ok(lines.includes('npm test'));
  assert.ok(lines.includes('npm run build'));
  assert.ok(lines.some((line) => line.startsWith('node ') && line.includes('check-built-page.mjs frontend/dist')));
  assert.ok(!lines.some((line) => line.startsWith('gradlew')));
});

test('no mode runs the parts of both modes', (t) => {
  const all = runCheck(workspace(t));
  const bff = runCheck(workspace(t), 'bff');
  const frontend = runCheck(workspace(t), 'frontend');
  const asSet = (lines) => [...new Set(lines)].sort();
  assert.equal(all.status, 0);
  assert.deepEqual(asSet(all.lines), asSet([...bff.lines, ...frontend.lines]));
});

test('an unknown mode ends with 2, names the three modes and runs nothing', (t) => {
  const work = workspace(t);
  const { status, stderr, lines } = runCheck(work, 'bogus');
  assert.equal(status, 2);
  assert.match(stderr, /all/);
  assert.match(stderr, /bff/);
  assert.match(stderr, /frontend/);
  assert.deepEqual(lines, []);
});

test('a failed part ends the mode with a code that is not 0', (t) => {
  const bff = runCheck(workspace(t, { fail: 'gradlew' }), 'bff');
  assert.notEqual(bff.status, 0);
  const frontend = runCheck(workspace(t, { fail: 'npm' }), 'frontend');
  assert.notEqual(frontend.status, 0);
});
