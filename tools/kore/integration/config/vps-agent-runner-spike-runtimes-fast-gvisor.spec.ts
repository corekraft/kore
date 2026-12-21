import { test } from "vitest";
import { readDefaults } from "./vps-agent-runner-spike-kata-support.js";
import {
  checkClassSteps,
  checkRuntimeClass,
} from "./vps-agent-runner-spike-runtimes-fast-kata-support.js";
import {
  checkGvisorDefaults,
  checkGvisorDownload,
  checkGvisorOrder,
  checkGvisorToml,
} from "./vps-agent-runner-spike-runtimes-fast-gvisor-support.js";
import {
  INSTALL_FILE,
  classesOf,
  readSteps,
} from "./vps-agent-runner-spike-runtimes-fast-support.js";

test("each RuntimeClass has its handler, and its diff is read-only and runs in check mode before the apply", async () => {
  for (const runtime of await classesOf()) {
    for (const item of runtime.classes) {
      await checkRuntimeClass(runtime, item);
    }
  }
  checkClassSteps(await readSteps(INSTALL_FILE));
});

test("the gVisor archive downloads with the pinned sha512, the binaries go to /usr/local/bin and the two toml files hold the platforms systrap and kvm", async () => {
  checkGvisorDefaults(await readDefaults());
  const steps = await readSteps(INSTALL_FILE);
  checkGvisorDownload(steps);
  checkGvisorOrder(steps);
  const runsc = (await classesOf())[2];
  if (runsc === undefined) {
    throw new Error("agent_runner_spike_fast_runtimes needs the key runsc");
  }
  await checkGvisorToml(steps, runsc);
});
