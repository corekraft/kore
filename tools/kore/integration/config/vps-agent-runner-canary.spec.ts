import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import {
  chmod,
  mkdir,
  mkdtemp,
  readFile,
  rm,
  writeFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import { test } from "vitest";
import { findRoot } from "../../src/config/index.js";

const run = promisify(execFile);
const SCRIPT = "infra/hosts/vps/canary/agent-runner-canary.sh";

const CURL_STUB = `#!/bin/sh
printf 'curl %s\\n' "$*" >> "$CANARY_CALLS"
case "$*" in
  *https://github.com*) case " $STUB_FAIL " in *" github "*) exit 1 ;; esac ;;
  *https://api.anthropic.com*) case " $STUB_FAIL " in *" anthropic "*) exit 1 ;; esac ;;
esac
exit 0
`;

const HC_STUB = `#!/bin/sh
printf 'hc %s\\n' "$*" >> "$CANARY_CALLS"
case " $STUB_FAIL " in
  *" hc "*)
    echo "hc: no connection" >&2
    exit 1
    ;;
esac
echo "lane-1 idle"
echo "lane-2 busy"
`;

const NFT_STUB = `#!/bin/sh
printf 'nft %s\\n' "$*" >> "$CANARY_CALLS"
case " $STUB_FAIL " in *" nft "*) exit 1 ;; esac
`;

const IPTABLES_RESTORE_STUB = `#!/bin/sh
printf 'iptables-restore %s\\n' "$*" >> "$CANARY_CALLS"
`;

const UNINSTALL_STUB = `#!/bin/sh
printf 'k3s-uninstall\\n' >> "$CANARY_CALLS"
`;

const CURL_GITHUB_CALL =
  "curl --max-time 10 -sS -o /dev/null https://github.com";
const CURL_ANTHROPIC_CALL =
  "curl --max-time 10 -sS -o /dev/null https://api.anthropic.com";

interface Sandbox {
  readonly bin: string;
  readonly calls: string;
  readonly snapshot: string;
  readonly uninstall: string;
}

interface Outcome {
  readonly code: number;
  readonly lines: readonly string[];
  readonly calls: readonly string[];
}

async function writeStub(path: string, body: string): Promise<void> {
  await writeFile(path, body);
  await chmod(path, 0o755);
}

async function sandbox(): Promise<Sandbox> {
  const dir = await mkdtemp(join(tmpdir(), "kore-agent-runner-canary-"));
  const bin = join(dir, "bin");
  const snapshot = join(dir, "snapshot");
  await mkdir(bin);
  await mkdir(snapshot);
  await writeFile(join(snapshot, "nft.rules"), "table inet filter {}\n");
  await writeFile(join(snapshot, "iptables.rules"), "*filter\nCOMMIT\n");
  await writeStub(join(bin, "curl"), CURL_STUB);
  await writeStub(join(bin, "hc"), HC_STUB);
  await writeStub(join(bin, "nft"), NFT_STUB);
  await writeStub(join(bin, "iptables-restore"), IPTABLES_RESTORE_STUB);
  const uninstall = join(dir, "k3s-uninstall.sh");
  await writeStub(uninstall, UNINSTALL_STUB);
  return { bin, calls: join(dir, "calls.log"), snapshot, uninstall };
}

function lines(text: string): string[] {
  return text.split("\n").filter((line) => line !== "");
}

async function runCanary(
  sb: Sandbox,
  mode: string,
  overrides: Record<string, string> = {},
): Promise<Outcome> {
  const script = join(await findRoot(), SCRIPT);
  const env = {
    PATH: `${sb.bin}:/usr/bin:/bin`,
    CANARY_CALLS: sb.calls,
    CANARY_K3S_UNINSTALL: sb.uninstall,
    CANARY_SNAPSHOT_DIR: sb.snapshot,
    CANARY_LANE_TERMINAL: "lane-1",
    STUB_FAIL: "",
    ...overrides,
  };
  const result = await run("/bin/sh", [script, mode], { env }).then(
    (done) => ({ code: 0, stdout: done.stdout }),
    (failed: { code?: number; stdout?: string }) => ({
      code: failed.code ?? 1,
      stdout: failed.stdout ?? "",
    }),
  );
  const calls = await readFile(sb.calls, "utf8").catch(() => "");
  return {
    code: result.code,
    lines: lines(result.stdout),
    calls: lines(calls),
  };
}

test("check prints an ok line for each check in order, then passes and exits 0", async () => {
  const sb = await sandbox();
  const result = await runCanary(sb, "check");
  assert.equal(result.code, 0);
  assert.deepEqual(result.lines, [
    "canary: ok github",
    "canary: ok anthropic",
    "canary: ok hc",
    "canary: ok lane",
    "canary: pass",
  ]);
  assert.deepEqual(result.calls, [
    CURL_GITHUB_CALL,
    CURL_ANTHROPIC_CALL,
    "hc ls",
  ]);
});

test("check rolls back, restores both rule files and exits 1 when github fails", async () => {
  const sb = await sandbox();
  const result = await runCanary(sb, "check", { STUB_FAIL: "github" });
  assert.equal(result.code, 1);
  assert.deepEqual(result.lines, [
    "canary: FAIL github on kore-agent-runner. Cause: curl exited 1 for https://github.com. Fix: check that kore-agent-runner can reach https://github.com.",
    "canary: rolled back",
  ]);
  assert.equal(
    result.calls.some((call) => call.startsWith("hc ")),
    false,
    "hc ls does not run after a github failure",
  );
  assert.deepEqual(result.calls, [
    CURL_GITHUB_CALL,
    "k3s-uninstall",
    `nft -f ${join(sb.snapshot, "nft.rules")}`,
    `iptables-restore ${join(sb.snapshot, "iptables.rules")}`,
  ]);
});

test("check stops at the first failing check and does not run the lane check", async () => {
  const sb = await sandbox();
  const result = await runCanary(sb, "check", { STUB_FAIL: "hc" });
  assert.equal(result.code, 1);
  assert.deepEqual(result.lines, [
    "canary: ok github",
    "canary: ok anthropic",
    "canary: FAIL hc on kore-agent-runner. Cause: hc ls exited 1. Fix: check the hc connection from kore-agent-runner to the owner's hc.",
    "canary: rolled back",
  ]);
});

test("an unknown mode prints canary: unknown mode and exits 2 without any check", async () => {
  const sb = await sandbox();
  const result = await runCanary(sb, "reset");
  assert.equal(result.code, 2);
  assert.deepEqual(result.lines, [
    'canary: unknown mode "reset". The modes are check, rules-equal and snapshot. Run: agent-runner-canary.sh check',
  ]);
  assert.deepEqual(result.calls, []);
});

test("a failing anthropic check prints its cause and fix, then rolls back", async () => {
  const sb = await sandbox();
  const result = await runCanary(sb, "check", { STUB_FAIL: "anthropic" });
  assert.equal(result.code, 1);
  assert.deepEqual(result.lines, [
    "canary: ok github",
    "canary: FAIL anthropic on kore-agent-runner. Cause: curl exited 1 for https://api.anthropic.com. Fix: check that kore-agent-runner can reach https://api.anthropic.com.",
    "canary: rolled back",
  ]);
  assert.equal(
    result.calls.some((call) => call.startsWith("hc ")),
    false,
    "hc ls does not run after an anthropic failure",
  );
});

test("a failing lane check prints its cause and fix, then rolls back", async () => {
  const sb = await sandbox();
  const result = await runCanary(sb, "check", {
    CANARY_LANE_TERMINAL: "lane-9",
  });
  assert.equal(result.code, 1);
  assert.deepEqual(result.lines, [
    "canary: ok github",
    "canary: ok anthropic",
    "canary: ok hc",
    "canary: FAIL lane on kore-agent-runner. Cause: hc ls does not list lane-9. Fix: start the lane terminal lane-9, or set CANARY_LANE_TERMINAL to a name that hc ls lists.",
    "canary: rolled back",
  ]);
});

test("rollback with no snapshot directory, or with a missing rule file, runs no uninstall", async () => {
  const unset = await sandbox();
  const unsetResult = await runCanary(unset, "check", {
    STUB_FAIL: "github",
    CANARY_SNAPSHOT_DIR: "",
  });
  assert.equal(unsetResult.code, 1);
  assert.equal(
    unsetResult.lines.at(-1),
    "canary: FAIL snapshot on kore-agent-runner. Cause: CANARY_SNAPSHOT_DIR is not set. Fix: set CANARY_SNAPSHOT_DIR to the directory that holds nft.rules and iptables.rules. No uninstall ran.",
  );
  assert.deepEqual(unsetResult.calls, [CURL_GITHUB_CALL]);

  const missing = await sandbox();
  await rm(join(missing.snapshot, "nft.rules"));
  const missingResult = await runCanary(missing, "check", {
    STUB_FAIL: "github",
  });
  assert.equal(missingResult.code, 1);
  assert.equal(
    missingResult.lines.at(-1),
    `canary: FAIL snapshot on kore-agent-runner. Cause: ${join(missing.snapshot, "nft.rules")} is missing or not readable. Fix: copy nft.rules into ${missing.snapshot}, or set CANARY_SNAPSHOT_DIR to the directory that holds it. No uninstall ran.`,
  );
  assert.deepEqual(missingResult.calls, [CURL_GITHUB_CALL]);
});

test("a failed restore step is named in the rollback incomplete message", async () => {
  const sb = await sandbox();
  const result = await runCanary(sb, "check", { STUB_FAIL: "github nft" });
  assert.equal(result.code, 1);
  assert.deepEqual(result.lines, [
    "canary: FAIL github on kore-agent-runner. Cause: curl exited 1 for https://github.com. Fix: check that kore-agent-runner can reach https://github.com.",
    `canary: rollback incomplete on kore-agent-runner. Failed steps: nft -f ${join(sb.snapshot, "nft.rules")}; Fix: run each failed step by hand, then restore the rules from ${sb.snapshot}.`,
  ]);
  assert.deepEqual(result.calls, [
    CURL_GITHUB_CALL,
    "k3s-uninstall",
    `nft -f ${join(sb.snapshot, "nft.rules")}`,
    `iptables-restore ${join(sb.snapshot, "iptables.rules")}`,
  ]);
});
