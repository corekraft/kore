import assert from "node:assert/strict";
import { test } from "vitest";
import { loadRepository, type Repository } from "../../src/config/index.js";
import { hostAddressProblems } from "../../src/platform/index.js";
import type { Runner } from "../../src/runtime/index.js";

const HOST_ADDRESS_FLAG = "platform-dns-host-address";
const TAILNET_ADDRESS = "100.101.102.103";
const PUBLIC_ADDRESS = "198.51.100.23";
const CONFIG_MAP_PRESENT = "configmap/kore-host-addresses\n";
const MUTATING_VERBS = [
  "apply",
  "patch",
  "create",
  "delete",
  "replace",
  "edit",
  "scale",
  "annotate",
  "label",
  "set",
  "rollout",
  "exec",
  "cp",
  "drain",
  "cordon",
  "taint",
];

interface Call {
  command: string;
  args: readonly string[];
}

interface Problem {
  name: string;
  problem: string;
  fix: string;
}

function printed(problems: readonly Problem[]): string {
  return problems
    .map(({ name, problem, fix }) => `- ${name}: ${problem}. Fix: ${fix}`)
    .join("\n");
}

async function vpsWith(features: Record<string, boolean>): Promise<Repository> {
  const repository = await loadRepository("vps");
  repository.environment.features = {
    ...repository.environment.features,
    ...features,
  };
  return repository;
}

function recordingRunner(reply: () => Promise<string> | string) {
  const calls: Call[] = [];
  const runner: Runner = {
    async run(command, args) {
      calls.push({ command, args: [...args] });
      return { stdout: await reply(), stderr: "", code: 0 };
    },
  };
  return { runner, calls };
}

test("with platform-dns-host-address on and no host-address ConfigMap, the preflight refuses and names the host run that publishes it", async () => {
  const repository = await vpsWith({ [HOST_ADDRESS_FLAG]: true });
  const { runner } = recordingRunner(() => "");
  const problems = await hostAddressProblems(repository, runner);
  assert.equal(problems.length, 1);
  const text = printed(problems);
  assert.match(text, /kore-host-addresses/);
  assert.match(text, /kore-vps expired/);
  assert.match(text, /platform-dns-host-address/);
});

test("a refusal makes no mutating call: the only call is a read of the ConfigMap by name", async () => {
  const repository = await vpsWith({ [HOST_ADDRESS_FLAG]: true });
  const { runner, calls } = recordingRunner(() => "");
  await hostAddressProblems(repository, runner);
  assert.equal(calls.length, 1);
  const [call] = calls;
  assert.equal(call?.command, "kubectl");
  assert.ok(call?.args.includes("get"), "the call reads, it does not write");
  for (const verb of MUTATING_VERBS) {
    assert.ok(!call?.args.includes(verb), `no call may ${verb}`);
  }
});

test("the preflight never prints either address, on a refusal, a pass or a failed read", async () => {
  const repository = await vpsWith({ [HOST_ADDRESS_FLAG]: true });
  const outcomes = [
    recordingRunner(() => ""),
    recordingRunner(() => CONFIG_MAP_PRESENT),
    recordingRunner(() => {
      throw new Error(
        `dial tcp ${TAILNET_ADDRESS}:6443: connect: connection refused to ${PUBLIC_ADDRESS}:443`,
      );
    }),
  ];
  for (const { runner, calls } of outcomes) {
    const problems = await hostAddressProblems(repository, runner);
    const output = [printed(problems), JSON.stringify(calls)].join("\n");
    assert.doesNotMatch(
      output,
      new RegExp(TAILNET_ADDRESS.replaceAll(".", "\\.")),
    );
    assert.doesNotMatch(
      output,
      new RegExp(PUBLIC_ADDRESS.replaceAll(".", "\\.")),
    );
  }
});

test("with platform-dns-host-address on and the ConfigMap present, the preflight passes with one read", async () => {
  const repository = await vpsWith({ [HOST_ADDRESS_FLAG]: true });
  const { runner, calls } = recordingRunner(() => CONFIG_MAP_PRESENT);
  assert.deepEqual(await hostAddressProblems(repository, runner), []);
  assert.equal(calls.length, 1);
});

test("the real vps overlay declares platform-dns-host-address off, passes with no read, and asks the cluster nothing", async () => {
  const repository = await loadRepository("vps");
  assert.equal(repository.environment.features?.[HOST_ADDRESS_FLAG], false);
  const { runner, calls } = recordingRunner(() => "");
  assert.deepEqual(await hostAddressProblems(repository, runner), []);
  assert.deepEqual(calls, []);
});
