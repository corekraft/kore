import assert from "node:assert/strict";
import { afterEach, test } from "vitest";
import {
  type Fixture,
  host,
  removeScratch,
} from "./vps-epyc-vms-check-mode-support.js";

afterEach(removeScratch);

const OLD_SIZES: Fixture = {
  "kore-prod": { cpus: "12", memory: "32GiB", status: "RUNNING" },
  "kore-nonprod": { cpus: "12", memory: "24GiB", status: "RUNNING" },
  "kore-agent-runner": { cpus: "24", memory: "60GiB", status: "RUNNING" },
};

test("a check-mode run prints the wanted and the present size of each VM and names each difference", async () => {
  const node = await host(OLD_SIZES);
  const result = await node.run({ check: true });
  assert.equal(result.code, 0, result.output);
  for (const line of [
    "kore-prod memory: wanted 24GiB, present 32GiB. Difference: a normal run sets memory to 24GiB.",
    "kore-prod cpus: wanted 12, present 12. No difference.",
    "kore-nonprod memory: wanted 32GiB, present 24GiB. Difference: a normal run sets memory to 32GiB.",
    "kore-nonprod cpus: wanted 12, present 12. No difference.",
    "kore-agent-runner cpus: wanted 32, present 24. Difference: a normal run sets cpus to 32.",
    "kore-agent-runner memory: wanted 60GiB, present 60GiB. No difference.",
  ]) {
    assert.ok(result.output.includes(line), `the dry run prints: ${line}`);
  }
});

test("a check-mode run says that a VM the role would create is absent and names the sizes it would give it", async () => {
  const node = await host({
    "kore-prod": { cpus: "12", memory: "24GiB", status: "RUNNING" },
  });
  const result = await node.run({ check: true });
  assert.equal(result.code, 0, result.output);
  assert.ok(
    result.output.includes(
      "kore-nonprod is absent. Difference: a normal run creates it with 12 cpus and 32GiB memory.",
    ),
    result.output,
  );
  assert.ok(
    result.output.includes(
      "kore-agent-runner is absent. Difference: a normal run creates it with 32 cpus and 60GiB memory.",
    ),
    result.output,
  );
});

test("a check-mode run stops and says what Incus reported when it cannot read a VM, and never calls that VM absent", async () => {
  const node = await host(OLD_SIZES);
  await node.breakDaemon(true);
  const result = await node.run({ check: true });
  assert.notEqual(result.code, 0, result.output);
  assert.ok(
    result.output.includes(
      "kore-prod cannot be read, so the dry run cannot give its size. Incus said: Error: Failed to connect to the Incus daemon.",
    ),
    result.output,
  );
  assert.doesNotMatch(result.output, /is absent/);
  assert.deepEqual(await node.writes(), []);
});

test("a check-mode run on a host with no incus program stops, prints the failure Ansible reports, and says to check the Incus install", async () => {
  const node = await host(OLD_SIZES, { incusInstalled: false });
  const result = await node.run({ check: true });
  assert.notEqual(result.code, 0, result.output);
  assert.ok(
    result.output.includes(
      "kore-prod cannot be read, so the dry run cannot give its size. Incus said: Error executing command.",
    ),
    result.output,
  );
  assert.ok(
    result.output.includes(
      "Check that Incus is installed and runs on kore-epyc",
    ),
    result.output,
  );
  assert.doesNotMatch(result.output, /is absent/);
  assert.deepEqual(await node.writes(), []);
});

test("a check-mode run calls no Incus command that writes and changes no VM", async () => {
  const node = await host({
    ...OLD_SIZES,
    "kore-nonprod": { cpus: "12", memory: "24GiB", status: "STOPPED" },
  });
  const before = await node.state();
  const result = await node.run({ check: true });
  assert.equal(result.code, 0, result.output);
  assert.deepEqual(await node.writes(), []);
  assert.deepEqual(await node.state(), before);
});

test("a normal run sets the sizes that differ, creates a missing VM and starts a stopped one, then changes nothing on a rerun", async () => {
  const node = await host({
    "kore-prod": { cpus: "12", memory: "32GiB", status: "RUNNING" },
    "kore-nonprod": { cpus: "12", memory: "24GiB", status: "STOPPED" },
  });
  const first = await node.run();
  assert.equal(first.code, 0, first.output);
  assert.doesNotMatch(first.output, /Difference:/);
  const calls = await node.calls();
  for (const call of [
    "config set kore-prod limits.memory=24GiB",
    "config set kore-nonprod limits.memory=32GiB",
    "start kore-nonprod",
    "launch images:debian/13/cloud kore-agent-runner --vm",
  ]) {
    assert.ok(calls.includes(call), `the normal run makes: ${call}`);
  }

  const writesBefore = (await node.writes()).length;
  const again = await node.run();
  assert.equal(again.code, 0, again.output);
  assert.equal((await node.writes()).length, writesBefore);
});
