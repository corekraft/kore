import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import {
  chmod,
  mkdtemp,
  readdir,
  readFile,
  stat,
  writeFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { promisify } from "node:util";
import { test } from "vitest";
import { findRoot } from "../../src/config/index.js";
import { readRoot, role } from "./vps-agents-delivery-support.js";

const run = promisify(execFile);
const SCRIPT = `${role}/files/kore-drill-identity.sh`;

const FAKE_KEYGEN = `#!/bin/sh
if [ "$1" = "-o" ]; then
  printf '# public key: age1drilltest\\nAGE-SECRET-KEY-1FAKEFAKE\\n' > "$2"
elif [ "$1" = "-y" ]; then
  grep -q '^AGE-SECRET-KEY-' "$2" || exit 1
  sed -n 's/^# public key: //p' "$2"
else
  exit 2
fi
`;

async function sandbox(): Promise<{ keygen: string; path: string }> {
  const dir = await mkdtemp(join(tmpdir(), "kore-drill-identity-"));
  const keygen = join(dir, "age-keygen");
  await writeFile(keygen, FAKE_KEYGEN);
  await chmod(keygen, 0o755);
  return { keygen, path: join(dir, "identity.txt") };
}

async function runScript(keygen: string, path: string) {
  const script = join(await findRoot(), SCRIPT);
  const env = { PATH: "/usr/bin:/bin", AGE_DIR: dirname(keygen) };
  return run("/bin/sh", [script, path], { env }).then(
    (done) => ({ ...done, code: 0 }),
    (failed: { code?: number; stdout?: string; stderr?: string }) => ({
      stdout: failed.stdout ?? "",
      stderr: failed.stderr ?? "",
      code: failed.code ?? 1,
    }),
  );
}

test("the drill identity defaults to off, to the drill account and to the identity path", async () => {
  const defaults = await readRoot(`${role}/defaults/main.yaml`);
  assert.match(
    defaults,
    /^agents_weekly_drill_enabled: "\{\{ agents_loop_host and agents_local_environment\.features\['database-backups'\] \| default\(false\) \}\}"$/m,
  );
  assert.match(defaults, /^agents_drill_user: kore-drill$/m);
  assert.match(
    defaults,
    /^agents_drill_identity_path: \/var\/lib\/kore-drill\/identity\.txt$/m,
  );
});

test("the identity step is one tagged task, gated on the flag, that refuses without the drill account and copies nothing off the host", async () => {
  const tasks = await readRoot(`${role}/tasks/main.yaml`);
  const block = tasks
    .split(/^- name: /m)
    .find((candidate) => /drill identity/.test(candidate.split("\n")[0] ?? ""));
  assert.ok(block, "the role has the task that makes the drill identity");
  assert.match(block, /^ {2}tags: \[kore-drill-identity\]$/m);
  assert.match(block, /^ {2}when: agents_weekly_drill_enabled$/m);
  assert.doesNotMatch(block, /\/var\/lib\/kore-drill/);
  assert.match(
    block,
    /fail_msg: No account named \{\{ agents_drill_user \}\} on kore-agents\./,
  );
  assert.doesNotMatch(block, /ansible\.builtin\.(fetch|slurp)\b/);
});

test("the first run makes the identity with mode 0600 and prints only the public recipient", async () => {
  const { keygen, path } = await sandbox();
  const result = await runScript(keygen, path);
  assert.equal(result.code, 0, result.stderr);
  assert.equal(result.stdout.trim(), "age1drilltest");
  assert.doesNotMatch(result.stdout + result.stderr, /AGE-SECRET-KEY/);
  assert.equal((await stat(path)).mode & 0o777, 0o600);
});

test("a second run keeps the identity that exists and leaves no temporary file", async () => {
  const { keygen, path } = await sandbox();
  await runScript(keygen, path);
  const before = await readFile(path, "utf8");
  const again = await runScript(keygen, path);
  assert.equal(again.code, 0, again.stderr);
  assert.equal(again.stdout.trim(), "age1drilltest");
  assert.equal(await readFile(path, "utf8"), before);
  const dir = dirname(path);
  assert.deepEqual(
    (await readdir(dir)).filter((name) => name.startsWith(".identity")),
    [],
  );
});

test("a file at the identity path that holds no identity is left alone, and the error names it", async () => {
  const { keygen, path } = await sandbox();
  await writeFile(path, "not a key\n");
  const result = await runScript(keygen, path);
  assert.notEqual(result.code, 0);
  assert.equal(await readFile(path, "utf8"), "not a key\n");
  assert.ok(result.stderr.includes(path));
  assert.match(result.stderr, /Remove that file/);
});

test("no file in the infrastructure tree holds a private age key", async () => {
  const root = await findRoot();
  const files = await readdir(join(root, "infra"), { recursive: true });
  for (const file of files) {
    const text = await readFile(join(root, "infra", file), "utf8").catch(
      () => "",
    );
    assert.doesNotMatch(
      text,
      /AGE-SECRET-KEY-1/,
      `${file} holds a private key`,
    );
  }
});
