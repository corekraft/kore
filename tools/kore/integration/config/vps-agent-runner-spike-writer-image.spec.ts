import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import * as fs from "node:fs/promises";
import { tmpdir } from "node:os";
import { delimiter, join } from "node:path";
import { promisify } from "node:util";
import { afterEach, test } from "vitest";
import { parse, stringify } from "yaml";
import { findRoot } from "../../src/config/index.js";

const ROLE = "infra/hosts/vps/roles/agent-runner-spike";
const INSTALL = "agent_runner_spike_writer_image";
const REMOVE = `${INSTALL}_remove`;
const DIGEST =
  "sha256:56863d1d4c50353add0a682b161837be8d37a0cfd3948fd99deaad3b8798be6c";
const REF = `ghcr.io/corekraft/agent-writer@${DIGEST}`;
const ISSUER = "https://token.actions.githubusercontent.com";
const IDENTITY =
  "https://github.com/corekraft/kore/.github/workflows/agent-writer-image.yml@refs/heads/main";
const VERIFY = `cosign verify --certificate-oidc-issuer ${ISSUER} --certificate-identity ${IDENTITY} ${REF}`;
const LIST = `k3s ctr --namespace k8s.io images ls -q name==${REF}`;
const PULL = `k3s crictl pull ${REF}`;
const RMI = `k3s crictl rmi ${REF}`;
const IMPORT = { [INSTALL]: true };
const UNDO = { [REMOVE]: true };
const PRESENT = { FAKE_PRESENT: "1" };
const PLAY =
  "- hosts: localhost\n  gather_facts: false\n  roles: [agent-runner-spike]\n";

const FAKES = {
  mise: `echo "mise $* in $PWD" >> "$FAKE_LOG"
[ -z "$FAKE_NO_COSIGN" ] || { echo "mise ERROR cosign is not a mise bin" >&2; exit 1; }
echo "$FAKE_PINNED/cosign"`,
  cosign: `echo "cosign $*" >> "$FAKE_LOG"
[ -z "$FAKE_REFUSE" ] || { echo "Error: no matching signatures" >&2; exit 1; }`,
  k3s: `echo "k3s $*" >> "$FAKE_LOG"
case "$*" in *"images ls"*) [ -z "$FAKE_PRESENT" ] || echo "${REF}" ;; esac`,
};

interface Options {
  readonly vars?: Readonly<Record<string, unknown>>;
  readonly env?: Readonly<Record<string, string>>;
  readonly check?: boolean;
  readonly k3sInstalled?: boolean;
  readonly withoutVerify?: boolean;
}

const scratch: string[] = [];

afterEach(async () => {
  for (const dir of scratch.splice(0)) {
    await fs.rm(dir, { recursive: true, force: true });
  }
});

async function rewrite(file: string, change: (text: string) => string) {
  await fs.writeFile(file, change(await fs.readFile(file, "utf8")));
}

function changedTasks(output: string): string[] {
  let task = "";
  return output.split("\n").flatMap((line) => {
    task = /^TASK \[agent-runner-spike : (.*)\] \*+$/.exec(line)?.[1] ?? task;
    return line.startsWith("changed:") ? [task] : [];
  });
}

async function converge(options: Options = {}) {
  const dir = await fs.mkdtemp(join(tmpdir(), "writer-image-"));
  scratch.push(dir);
  const bin = join(dir, "bin");
  const role = join(dir, "roles/agent-runner-spike");
  const log = join(dir, "calls.log");
  await fs.mkdir(bin);
  await fs.mkdir(join(dir, "pinned"));
  await fs.cp(join(await findRoot(), ROLE), role, { recursive: true });
  for (const [name, script] of Object.entries(FAKES)) {
    const path = join(dir, name === "cosign" ? "pinned" : "bin", name);
    await fs.writeFile(path, `#!/bin/sh\n${script}\n`, { mode: 0o755 });
  }
  const k3s = join(bin, options.k3sInstalled === false ? "absent" : "k3s");
  await rewrite(join(role, "tasks/writer-image-undo.yaml"), (text) =>
    text.replaceAll("/usr/local/bin/k3s", k3s),
  );
  if (options.withoutVerify) {
    await rewrite(join(role, "tasks/writer-image.yaml"), (text) => {
      const tasks: object[] = parse(text);
      return stringify(tasks.filter((task) => !("block" in task)));
    });
  }
  await fs.writeFile(log, "");
  await fs.writeFile(join(dir, "play.yaml"), PLAY);
  const vars = JSON.stringify(options.vars ?? {});
  const play = join(dir, "play.yaml");
  const args = ["-i", "localhost,", "-c", "local", play, "-e", vars];
  const env = {
    ...process.env,
    ...options.env,
    PATH: `${bin}${delimiter}${process.env["PATH"]}`,
    FAKE_LOG: log,
    FAKE_PINNED: join(dir, "pinned"),
    ANSIBLE_ROLES_PATH: join(dir, "roles"),
  };
  const result = await promisify(execFile)(
    "ansible-playbook",
    options.check ? [...args, "--check", "--diff"] : args,
    { env },
  ).then(
    ({ stdout }) => ({ code: 0, output: stdout }),
    (error: { code: number; stdout: string }) => ({
      code: error.code,
      output: error.stdout,
    }),
  );
  const calls = (await fs.readFile(log, "utf8")).split("\n").slice(0, -1);
  const pinned = `mise which cosign in ${role}`;
  return { ...result, changed: changedTasks(result.output), calls, pinned };
}

test("a plain converge runs nothing of the step, because both flags default to false", async () => {
  const file = join(await findRoot(), ROLE, "defaults/main.yaml");
  const defaults: Record<string, unknown> = parse(
    await fs.readFile(file, "utf8"),
  );
  assert.deepEqual(
    [defaults[INSTALL], defaults[REMOVE], defaults[`${INSTALL}_digest`]],
    [false, false, DIGEST],
  );
  const run = await converge();
  assert.deepEqual([run.code, run.calls], [0, []], run.output);
});

test("a passing verify of the exact issuer and identity imports exactly the verified digest", async () => {
  const run = await converge({ vars: IMPORT });
  assert.equal(run.code, 0, run.output);
  assert.deepEqual(run.calls, [run.pinned, VERIFY, LIST, PULL]);
});

test("a failed verify imports nothing and says what to do", async () => {
  const run = await converge({ vars: IMPORT, env: { FAKE_REFUSE: "1" } });
  assert.notEqual(run.code, 0);
  assert.deepEqual(run.calls, [run.pinned, VERIFY]);
  assert.match(
    run.output,
    /so nothing is imported.*no matching signatures.*mise install cosign/s,
  );
});

test("a missing cosign imports nothing", async () => {
  const run = await converge({ vars: IMPORT, env: { FAKE_NO_COSIGN: "1" } });
  assert.notEqual(run.code, 0);
  assert.deepEqual(run.calls, [run.pinned]);
});

test("a step whose verify is missing imports nothing", async () => {
  const run = await converge({ vars: IMPORT, withoutVerify: true });
  assert.notEqual(run.code, 0);
  assert.deepEqual(run.calls, []);
  assert.match(run.output, /No signature check passed in this run/);
});

test.each([
  ["an empty digest", ""],
  ["a tag", "latest"],
  ["a short digest", DIGEST.slice(0, -1)],
  ["a digest with a trailing newline", `${DIGEST}\n`],
])("%s imports nothing and runs no command", async (_case, digest) => {
  const vars = { ...IMPORT, [`${INSTALL}_digest`]: digest };
  const run = await converge({ vars });
  assert.notEqual(run.code, 0);
  assert.deepEqual(run.calls, []);
});

test("an image that the node already holds is verified again and not imported again", async () => {
  const run = await converge({ vars: IMPORT, env: PRESENT });
  assert.deepEqual([run.code, run.changed], [0, []], run.output);
  assert.deepEqual(run.calls, [run.pinned, VERIFY, LIST]);
});

test("check mode verifies and shows only the import", async () => {
  const run = await converge({ vars: IMPORT, check: true });
  assert.equal(run.code, 0, run.output);
  assert.deepEqual(run.changed, ["Show the import that a real run does"]);
  assert.deepEqual(run.calls, [run.pinned, VERIFY, LIST]);
});

test("the undo removes the imported image, and check mode only shows it", async () => {
  const shown = await converge({ vars: UNDO, env: PRESENT, check: true });
  assert.deepEqual(shown.changed, ["Show the removal that a real run does"]);
  assert.deepEqual(shown.calls, [LIST], shown.output);
  const removed = await converge({ vars: UNDO, env: PRESENT });
  assert.deepEqual(removed.calls, [LIST, RMI], removed.output);
});

test("the undo does nothing when the image or k3s is absent", async () => {
  const absent = await converge({ vars: UNDO });
  assert.deepEqual([absent.code, absent.calls], [0, [LIST]], absent.output);
  const noK3s = await converge({ vars: UNDO, k3sInstalled: false });
  assert.deepEqual([noK3s.code, noK3s.calls], [0, []], noK3s.output);
});

test("the import flag and the removal flag together are refused, and nothing runs", async () => {
  const run = await converge({ vars: { ...IMPORT, ...UNDO } });
  assert.notEqual(run.code, 0);
  assert.deepEqual(run.calls, []);
  assert.match(
    run.output,
    new RegExp(`${INSTALL} and ${REMOVE} are both true`),
  );
});
