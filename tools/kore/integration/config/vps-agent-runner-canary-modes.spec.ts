import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import {
  chmod,
  mkdir,
  mkdtemp,
  readdir,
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

const NFT_RULES =
  "table inet filter {\n  chain input { type filter hook input priority 0; }\n}\n";
const IPTABLES_RULES = "*filter\n:INPUT ACCEPT [0:0]\nCOMMIT\n";

const NFT_STUB = `#!/bin/sh
printf 'nft %s\\n' "$*" >> "$CANARY_CALLS"
case "$*" in
  "list ruleset")
    if [ -n "$CANARY_NFT_FAIL" ]; then
      echo "nft stub: list failed" >&2
      exit 1
    fi
    cat "$CANARY_LIVE_NFT"
    ;;
  *) echo "nft stub: no such arguments" >&2; exit 1 ;;
esac
`;

const IPTABLES_SAVE_STUB = `#!/bin/sh
printf 'iptables-save\\n' >> "$CANARY_CALLS"
if [ -n "$CANARY_IPTABLES_FAIL" ]; then
  echo "iptables-save stub: failed" >&2
  exit 1
fi
cat "$CANARY_LIVE_IPTABLES"
`;

interface Sandbox {
  readonly bin: string;
  readonly calls: string;
  readonly liveNft: string;
  readonly liveIptables: string;
  readonly snapshot: string;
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
  const dir = await mkdtemp(join(tmpdir(), "kore-agent-runner-canary-modes-"));
  const bin = join(dir, "bin");
  const snapshot = join(dir, "snapshot");
  const liveNft = join(dir, "live-nft.txt");
  const liveIptables = join(dir, "live-iptables.txt");
  await mkdir(bin);
  await mkdir(snapshot);
  await writeFile(liveNft, NFT_RULES);
  await writeFile(liveIptables, IPTABLES_RULES);
  await writeStub(join(bin, "nft"), NFT_STUB);
  await writeStub(join(bin, "iptables-save"), IPTABLES_SAVE_STUB);
  return {
    bin,
    calls: join(dir, "calls.log"),
    liveNft,
    liveIptables,
    snapshot,
  };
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
  await rm(sb.calls, { force: true });
  const env = {
    PATH: `${sb.bin}:/usr/bin:/bin`,
    CANARY_CALLS: sb.calls,
    CANARY_SNAPSHOT_DIR: sb.snapshot,
    CANARY_LIVE_NFT: sb.liveNft,
    CANARY_LIVE_IPTABLES: sb.liveIptables,
    CANARY_NFT_FAIL: "",
    CANARY_IPTABLES_FAIL: "",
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

test("rules-equal prints rules equal and exits 0 only when both pairs match, and rules differ and exits 1 when either pair does not", async () => {
  const sb = await sandbox();
  const savedNft = join(sb.snapshot, "nft.rules");
  const savedIptables = join(sb.snapshot, "iptables.rules");
  await writeFile(savedNft, NFT_RULES);
  await writeFile(savedIptables, IPTABLES_RULES);

  const equal = await runCanary(sb, "rules-equal");
  assert.equal(equal.code, 0);
  assert.deepEqual(equal.lines, ["canary: rules equal"]);

  await writeFile(
    sb.liveNft,
    "table inet filter {\n  chain input { drop }\n}\n",
  );
  const nftDiffers = await runCanary(sb, "rules-equal");
  assert.equal(nftDiffers.code, 1);
  assert.deepEqual(nftDiffers.lines, ["canary: rules differ"]);

  await writeFile(sb.liveNft, NFT_RULES);
  await writeFile(sb.liveIptables, "*filter\n:INPUT DROP [0:0]\nCOMMIT\n");
  const iptablesDiffers = await runCanary(sb, "rules-equal");
  assert.equal(iptablesDiffers.code, 1);
  assert.deepEqual(iptablesDiffers.lines, ["canary: rules differ"]);

  for (const result of [equal, nftDiffers, iptablesDiffers]) {
    assert.deepEqual(
      result.calls,
      ["nft list ruleset", "iptables-save"],
      "rules-equal only reads the live rules; it runs no restore and no uninstall",
    );
  }
  assert.equal(await readFile(savedNft, "utf8"), NFT_RULES);
  assert.equal(await readFile(savedIptables, "utf8"), IPTABLES_RULES);

  await rm(savedIptables);
  const missing = await runCanary(sb, "rules-equal");
  assert.equal(missing.code, 1);
  assert.deepEqual(missing.lines, [
    `canary: FAIL rules-equal on kore-agent-runner. Cause: ${savedIptables} is missing or not readable. Fix: run snapshot first, or copy iptables.rules into ${sb.snapshot}. The live rules were not changed.`,
  ]);
  assert.deepEqual(
    missing.calls,
    [],
    "a missing saved file is refused before any live rule is read",
  );
});

test("snapshot writes both rule files, then refuses a second run and leaves both files as they were", async () => {
  const sb = await sandbox();
  const savedNft = join(sb.snapshot, "nft.rules");
  const savedIptables = join(sb.snapshot, "iptables.rules");

  const first = await runCanary(sb, "snapshot");
  assert.equal(first.code, 0);
  assert.deepEqual(first.lines, [
    `canary: snapshot written to ${sb.snapshot}`,
  ]);
  assert.deepEqual(first.calls, ["nft list ruleset", "iptables-save"]);
  assert.equal(await readFile(savedNft, "utf8"), NFT_RULES);
  assert.equal(await readFile(savedIptables, "utf8"), IPTABLES_RULES);

  await writeFile(sb.liveNft, "table inet changed {}\n");
  await writeFile(sb.liveIptables, "*nat\nCOMMIT\n");
  const second = await runCanary(sb, "snapshot");
  assert.equal(second.code, 1);
  assert.deepEqual(second.lines, ["canary: snapshot exists; move it first"]);
  assert.deepEqual(
    second.calls,
    [],
    "the refusal runs no live capture, so no rule is read or written",
  );
  assert.equal(await readFile(savedNft, "utf8"), NFT_RULES);
  assert.equal(await readFile(savedIptables, "utf8"), IPTABLES_RULES);

  const unset = await sandbox();
  const unsetResult = await runCanary(unset, "snapshot", {
    CANARY_SNAPSHOT_DIR: "",
  });
  assert.equal(unsetResult.code, 1);
  assert.deepEqual(unsetResult.lines, [
    "canary: FAIL snapshot on kore-agent-runner. Cause: CANARY_SNAPSHOT_DIR is not set. Fix: set CANARY_SNAPSHOT_DIR to the directory that holds nft.rules and iptables.rules. The live rules were not changed.",
  ]);
  assert.deepEqual(unsetResult.calls, []);

  const nftFails = await sandbox();
  const nftResult = await runCanary(nftFails, "snapshot", {
    CANARY_NFT_FAIL: "1",
  });
  assert.equal(nftResult.code, 1);
  assert.deepEqual(nftResult.lines, [
    "canary: FAIL snapshot on kore-agent-runner. Cause: nft list ruleset exited 1. Fix: run nft list ruleset on kore-agent-runner by hand to see the error. The live rules were not changed.",
  ]);
  assert.deepEqual(
    await readdir(nftFails.snapshot),
    [],
    "a failed nft capture writes no snapshot file",
  );

  const iptablesFails = await sandbox();
  const iptablesResult = await runCanary(iptablesFails, "snapshot", {
    CANARY_IPTABLES_FAIL: "1",
  });
  assert.equal(iptablesResult.code, 1);
  assert.deepEqual(iptablesResult.lines, [
    "canary: FAIL snapshot on kore-agent-runner. Cause: iptables-save exited 1. Fix: run iptables-save on kore-agent-runner by hand to see the error. The live rules were not changed.",
  ]);
  assert.deepEqual(
    await readdir(iptablesFails.snapshot),
    [],
    "a failed iptables-save capture writes no snapshot file, not even nft.rules",
  );
});

test("an unknown mode names check, rules-equal and snapshot, exits 2 and reads or writes no rule", async () => {
  const sb = await sandbox();
  const result = await runCanary(sb, "reset");
  assert.equal(result.code, 2);
  assert.deepEqual(result.lines, [
    'canary: unknown mode "reset". The modes are check, rules-equal and snapshot. Run: agent-runner-canary.sh check',
  ]);
  assert.deepEqual(result.calls, [], "an unknown mode runs no live capture");
});
