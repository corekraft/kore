import assert from "node:assert/strict";
import { afterAll, afterEach, beforeAll, test } from "vitest";
import {
  FLAG,
  REMOVE,
  host,
  removeLimited,
  removeScratch,
} from "./vps-agent-runner-spike-max-pods-support.js";

const SETUP_TIMEOUT_MS = 30_000;
let limitedNode: string;

beforeAll(async () => {
  const node = await host();
  const result = await node.run({ [FLAG]: true });
  assert.equal(result.code, 0, result.output);
  limitedNode = await node.keep();
}, SETUP_TIMEOUT_MS);

afterEach(removeScratch);
afterAll(removeLimited);

test("a role run with the defaults writes no kubelet argument and does not restart k3s", async () => {
  const node = await host({ wholeRole: true });
  const result = await node.run();
  assert.equal(result.code, 0, result.output);
  assert.deepEqual(await node.dropIns(), {});
  assert.equal(await node.restartCount(), 0);
});

test("the flag gives the kubelet room for 250 pods and restarts k3s only when the value changes", async () => {
  const node = await host();
  const first = await node.run({ [FLAG]: true });
  assert.equal(first.code, 0, first.output);
  assert.deepEqual(await node.dropIns(), {
    "90-kore-max-pods.yaml": { "kubelet-arg+": ["max-pods=250"] },
  });
  assert.equal(await node.restartCount(), 1);

  const again = await node.run({ [FLAG]: true });
  assert.equal(again.code, 0, again.output);
  assert.equal(await node.restartCount(), 1);
});

test("check mode reports the change and writes and restarts nothing", async () => {
  const node = await host();
  const result = await node.run({ [FLAG]: true }, { check: true });
  assert.equal(result.code, 0, result.output);
  assert.match(result.output, /max-pods=250/);
  assert.deepEqual(await node.dropIns(), {});
  assert.equal(await node.restartCount(), 0);
});

test("the undo removes the kubelet argument and restarts k3s only when it was there", async () => {
  const node = await host({ from: limitedNode });

  const undo = await node.run({ [REMOVE]: true });
  assert.equal(undo.code, 0, undo.output);
  assert.deepEqual(await node.dropIns(), {});
  assert.equal(await node.restartCount(), 2);

  const again = await node.run({ [REMOVE]: true });
  assert.equal(again.code, 0, again.output);
  assert.equal(await node.restartCount(), 2);
});

test("a run with the option and its undo both on is refused before any change", async () => {
  const node = await host();
  const result = await node.run({ [FLAG]: true, [REMOVE]: true });
  assert.notEqual(result.code, 0);
  assert.match(result.output, new RegExp(`Set ${FLAG} to false to remove`));
  assert.match(result.output, new RegExp(`set ${REMOVE} to false to set`));
  assert.deepEqual(await node.dropIns(), {});
  assert.equal(await node.restartCount(), 0);
});

test("a count that the pod network of the node cannot hold is refused before any change", async () => {
  const node = await host();
  for (const count of [251, 0, "many"]) {
    const result = await node.run({
      [FLAG]: true,
      agent_runner_spike_max_pods_count: count,
    });
    assert.notEqual(result.code, 0, `${count} must be refused`);
    assert.match(
      result.output,
      /Set agent_runner_spike_max_pods_count to a whole number from 1 to 250/,
    );
  }
  assert.deepEqual(await node.dropIns(), {});
  assert.equal(await node.restartCount(), 0);
});

test("a rerun restarts k3s when the restart of the first run failed", async () => {
  const node = await host();
  await node.breakRestart(true);
  const failed = await node.run({ [FLAG]: true });
  assert.notEqual(failed.code, 0);
  assert.equal(await node.podLimit(), "110");

  await node.breakRestart(false);
  const again = await node.run({ [FLAG]: true });
  assert.equal(again.code, 0, again.output);
  assert.equal(await node.podLimit(), "250");
});

test("a rerun of the undo restarts k3s when the restart of the first undo failed", async () => {
  const node = await host({ from: limitedNode });
  await node.breakRestart(true);
  const failed = await node.run({ [REMOVE]: true });
  assert.notEqual(failed.code, 0);
  assert.equal(await node.podLimit(), "250");

  await node.breakRestart(false);
  const again = await node.run({ [REMOVE]: true });
  assert.equal(again.code, 0, again.output);
  assert.equal(await node.podLimit(), "110");
});

test("the undo on a host without k3s removes the kubelet argument and restarts nothing", async () => {
  const node = await host({ k3sInstalled: false });
  const result = await node.run({ [REMOVE]: true });
  assert.equal(result.code, 0, result.output);
  assert.deepEqual(await node.dropIns(), {});
  assert.equal(await node.restartCount(), 0);
});

test("the option on a host without k3s is refused before any change and names the flag that installs k3s", async () => {
  const node = await host({ k3sInstalled: false });
  const result = await node.run({ [FLAG]: true });
  assert.notEqual(result.code, 0);
  assert.match(result.output, /Add -e agent_runner_spike_k3s=true/);
  assert.deepEqual(await node.dropIns(), {});
  assert.equal(await node.restartCount(), 0);

  const preview = await node.run({ [FLAG]: true }, { check: true });
  assert.equal(preview.code, 0, preview.output);
});
