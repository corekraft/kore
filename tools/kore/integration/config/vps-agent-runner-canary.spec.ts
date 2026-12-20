import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { chmod, mkdir, mkdtemp, readFile, writeFile } from "node:fs/promises";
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
  *https://github.com*) [ "$STUB_FAIL" = github ] && exit 1 ;;
  *https://api.anthropic.com*) [ "$STUB_FAIL" = anthropic ] && exit 1 ;;
esac
exit 0
`;

const HC_STUB = `#!/bin/sh
printf 'hc %s\\n' "$*" >> "$CANARY_CALLS"
if [ "$STUB_FAIL" = hc ]; then
  echo "hc: no connection" >&2
  exit 1
fi
echo "lane-1 idle"
echo "lane-2 busy"
`;

const NFT_STUB = `#!/bin/sh
printf 'nft %s\\n' "$*" >> "$CANARY_CALLS"
`;

const IPTABLES_RESTORE_STUB = `#!/bin/sh
printf 'iptables-restore %s\\n' "$*" >> "$CANARY_CALLS"
`;

const UNINSTALL_STUB = `#!/bin/sh
printf 'k3s-uninstall\\n' >> "$CANARY_CALLS"
`;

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
  stubFail = "",
): Promise<Outcome> {
  const script = join(await findRoot(), SCRIPT);
  const env = {
    PATH: `${sb.bin}:/usr/bin:/bin`,
    CANARY_CALLS: sb.calls,
    CANARY_K3S_UNINSTALL: sb.uninstall,
    CANARY_SNAPSHOT_DIR: sb.snapshot,
    CANARY_LANE_TERMINAL: "lane-1",
    STUB_FAIL: stubFail,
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
    "curl --max-time 10 -sS -o /dev/null https://github.com",
    "curl --max-time 10 -sS -o /dev/null https://api.anthropic.com",
    "hc ls",
  ]);
});

test("check rolls back, restores both rule files and exits 1 when github fails", async () => {
  const sb = await sandbox();
  const result = await runCanary(sb, "check", "github");
  assert.equal(result.code, 1);
  assert.deepEqual(result.lines, [
    "canary: FAIL github",
    "canary: rolled back",
  ]);
  assert.deepEqual(result.calls, [
    "curl --max-time 10 -sS -o /dev/null https://github.com",
    "k3s-uninstall",
    `nft -f ${join(sb.snapshot, "nft.rules")}`,
    `iptables-restore ${join(sb.snapshot, "iptables.rules")}`,
  ]);
});

test("check stops at the first failing check and does not run the lane check", async () => {
  const sb = await sandbox();
  const result = await runCanary(sb, "check", "hc");
  assert.equal(result.code, 1);
  assert.deepEqual(result.lines, [
    "canary: ok github",
    "canary: ok anthropic",
    "canary: FAIL hc",
    "canary: rolled back",
  ]);
});

test("an unknown mode prints canary: unknown mode and exits 2 without any check", async () => {
  const sb = await sandbox();
  const result = await runCanary(sb, "reset");
  assert.equal(result.code, 2);
  assert.deepEqual(result.lines, [
    'canary: unknown mode "reset". The only mode is check. Run: agent-runner-canary.sh check',
  ]);
  assert.deepEqual(result.calls, []);
});
