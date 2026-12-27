import { test } from "vitest";
import {
  assertAbsentCommandFailsWithTheFix,
  assertCheckModeOnlyReads,
  assertDropinIsWrittenAndNotifies,
  assertDropinNamesPoolAndFolder,
  assertEveryTaskIsGuarded,
  assertModulesLoadOnlyWhenAbsent,
  assertNoExistingDeviceIsNamed,
  assertUnitWaitsInCheckMode,
} from "./vps-agent-runner-spike-devmapper-install-support.js";
import {
  assertOnlyTheMissingPoolIsCreated,
  assertSecondRunChangesNothing,
  assertTableOfThePool,
} from "./vps-agent-runner-spike-devmapper-run-support.js";
import {
  assertTwoFlagsFail,
  assertUndoFailsWhileInUse,
  assertUndoRemovesOnlyWhatTheInstallMade,
  assertUndoStopsTheUnitAndRestartsBeforeTheRemoval,
  assertUndoTouchesOnlyItsOwnDevices,
} from "./vps-agent-runner-spike-devmapper-undo-support.js";

test("every task of the devmapper step runs only when its flag is true, and a run with the defaults runs none of them", async () => {
  await assertEveryTaskIsGuarded();
});

test("the files, the loop devices and the pool are created only when absent, so a second run changes nothing", async () => {
  await assertSecondRunChangesNothing();
  await assertOnlyTheMissingPoolIsCreated();
  await assertModulesLoadOnlyWhenAbsent();
});

test("the table of the pool is built from the pool name, the data file size and the two loop devices, and the role never names an existing volume group, logical volume or device", async () => {
  await assertTableOfThePool();
  await assertNoExistingDeviceIsNamed();
});

test("the drop-in names the pool and the folder, notifies the restart handler, and leaves the default snapshotter overlayfs", async () => {
  await assertDropinNamesPoolAndFolder();
  await assertDropinIsWrittenAndNotifies();
});

test("check mode changes nothing and fails with a message that names the fix when a command is absent", async () => {
  await assertCheckModeOnlyReads();
  await assertAbsentCommandFailsWithTheFix();
  await assertUnitWaitsInCheckMode();
});

test("the undo fails while a pod or the pool is in use, removes only what the install made, and the two flags together fail with a message that names the fix", async () => {
  await assertTwoFlagsFail();
  await assertUndoFailsWhileInUse();
  await assertUndoRemovesOnlyWhatTheInstallMade();
  await assertUndoTouchesOnlyItsOwnDevices();
  await assertUndoStopsTheUnitAndRestartsBeforeTheRemoval();
});
