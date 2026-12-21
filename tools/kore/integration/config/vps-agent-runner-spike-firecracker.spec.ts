import { test } from "vitest";
import { assertArchiveIsVerifiedListedAndNeverRun } from "./vps-agent-runner-spike-firecracker-archive-support.js";
import { assertConfigCopyChangesOnlyTheNamedLines } from "./vps-agent-runner-spike-firecracker-config-support.js";
import {
  assertAbsentPrerequisitesNameTheFix,
  assertDropinNamesRuntimeAndSnapshotter,
  assertRuntimeClassDiffRunsBeforeTheApply,
} from "./vps-agent-runner-spike-firecracker-install-support.js";
import { assertEveryTaskIsGuarded } from "./vps-agent-runner-spike-firecracker-support.js";
import { assertUndoFailsWhileAPodUsesTheClass } from "./vps-agent-runner-spike-firecracker-undo-support.js";

test("every task of the Firecracker step runs only when its flag is true, and a run with the defaults runs none of them", async () => {
  await assertEveryTaskIsGuarded();
});

test("the role fails with a message that names H2-pool when the pool, its drop-in or the Kata marker is absent", async () => {
  await assertAbsentPrerequisitesNameTheFix();
});

test("the archive downloads with the pinned sha256, the role lists it and never runs a binary from it, and the two binaries land in the versioned folder with a marker", async () => {
  await assertArchiveIsVerifiedListedAndNeverRun();
});

test("the config copy keeps the dial_timeout_ms of 45000 and sets reconnect_timeout_ms to 45000, points path and valid paths to the installed binaries and changes nothing else", async () => {
  await assertConfigCopyChangesOnlyTheNamedLines();
});

test("the drop-in names the runtime, its type and the snapshotter devmapper, and notifies the restart handler", async () => {
  await assertDropinNamesRuntimeAndSnapshotter();
});

test("the RuntimeClass has its handler and its diff is read-only and runs in check mode before the apply", async () => {
  await assertRuntimeClassDiffRunsBeforeTheApply();
});

test("the undo fails while a pod uses the RuntimeClass, removes only what the install made, and the two flags together fail with a message that names the fix", async () => {
  await assertUndoFailsWhileAPodUsesTheClass();
});
