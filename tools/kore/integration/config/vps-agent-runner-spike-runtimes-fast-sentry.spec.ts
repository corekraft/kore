import { test } from "vitest";
import { readDefaults } from "./vps-agent-runner-spike-kata-support.js";
import {
  checkNoRestart,
  checkOldFolderGoes,
  checkSentryGuard,
  checkSentryTriggersUnpack,
  checkSidecarCopy,
  checkSidecarDefaults,
  checkUndoRemovesFolder,
} from "./vps-agent-runner-spike-runtimes-fast-sentry-support.js";
import {
  INSTALL_FILE,
  UNDO_FILE,
  classesOf,
  readSteps,
} from "./vps-agent-runner-spike-runtimes-fast-support.js";

test("the gVisor install puts the gvisor-bin folder with gvisor_sentry into /usr/local/bin/gvisor-bin, fails when gvisor_sentry is absent, and does not notify the restart handler", async () => {
  checkSidecarDefaults(await readDefaults());
  const steps = await readSteps(INSTALL_FILE);
  checkSidecarCopy(steps);
  checkSentryGuard(steps);
  checkSentryTriggersUnpack(steps);
  checkOldFolderGoes(steps);
  checkNoRestart(steps);
});

test("the gVisor undo removes the gvisor-bin folder", async () => {
  const runsc = (await classesOf())[2];
  if (runsc === undefined) {
    throw new Error("agent_runner_spike_fast_runtimes needs the key runsc");
  }
  await checkUndoRemovesFolder(await readSteps(UNDO_FILE), runsc);
});
