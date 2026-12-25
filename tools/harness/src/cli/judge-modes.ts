import { parseWriterMarker } from "../decision/index.js";
import { bundleMainRoot, type CommandContext } from "../runtime/index.js";
import { GuardrailError, readInventory } from "../guardrail/index.js";
import {
  appFlagRefusalModeOf,
  JudgeError,
  mergedResultGateOn,
  modesFrom,
  upstreamGateModeOf,
  type AppFlagRefusalMode,
  type ItemModes,
  type UpstreamMode,
} from "../judge/index.js";

export async function checklistModes({
  deps,
}: CommandContext): Promise<ItemModes> {
  const main = await bundleMainRoot(deps);
  if (main === undefined) {
    throw new JudgeError(
      "Cannot find the main checkout from the harness bundle's location, so there is no guardrail inventory to read checklist modes from. Run the built skills/bin/harness.mjs (mise run harness-build) from inside the repository.",
    );
  }
  try {
    const modes = modesFrom(
      await readInventory((path) => deps.fs.readFile(path), main),
    );
    return {
      ...modes,
      "merged-result": (await mergedResultGateOn(deps.fs, main))
        ? "enforce"
        : "audit",
    };
  } catch (error) {
    if (error instanceof GuardrailError) {
      throw new JudgeError(
        `${error.message} The judge reads each checklist item's mode from the inventory; fix it, then rerun.`,
      );
    }
    throw error;
  }
}

export async function upstreamGateMode({
  deps,
}: CommandContext): Promise<UpstreamMode> {
  const main = await bundleMainRoot(deps);
  if (main === undefined) {
    return "audit";
  }
  const inventory = await readInventory((path) => deps.fs.readFile(path), main);
  return upstreamGateModeOf(inventory.guardrails);
}

export async function appFlagRefusalMode({
  deps,
}: CommandContext): Promise<AppFlagRefusalMode> {
  const main = await bundleMainRoot(deps);
  if (main === undefined) {
    return "audit";
  }
  const inventory = await readInventory((path) => deps.fs.readFile(path), main);
  return appFlagRefusalModeOf(inventory.guardrails);
}

export async function precheckModes(context: CommandContext): Promise<{
  upstreamGate: UpstreamMode;
  appFlagRefusals: AppFlagRefusalMode;
}> {
  return {
    upstreamGate: await upstreamGateMode(context),
    appFlagRefusals: await appFlagRefusalMode(context),
  };
}

export function ownerStopReader(context: CommandContext) {
  return async () =>
    (await import("./owner-stop-gate.js")).stopReasonOf(context);
}

export function precheckReaders(context: CommandContext) {
  return {
    ownerStop: ownerStopReader(context),
    readWriter: parseWriterMarker,
  };
}
