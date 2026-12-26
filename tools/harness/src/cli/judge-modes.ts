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

interface GuardrailModes {
  upstreamGate: UpstreamMode;
  appFlagRefusals: AppFlagRefusalMode;
}

async function guardrailModes({
  deps,
}: CommandContext): Promise<GuardrailModes> {
  const main = await bundleMainRoot(deps);
  if (main === undefined) {
    return { upstreamGate: "audit", appFlagRefusals: "audit" };
  }
  const inventory = await readInventory((path) => deps.fs.readFile(path), main);
  return {
    upstreamGate: upstreamGateModeOf(inventory.guardrails),
    appFlagRefusals: appFlagRefusalModeOf(inventory.guardrails),
  };
}

export async function upstreamGateMode(
  context: CommandContext,
): Promise<UpstreamMode> {
  return (await guardrailModes(context)).upstreamGate;
}

export async function appFlagRefusalMode(
  context: CommandContext,
): Promise<AppFlagRefusalMode> {
  return (await guardrailModes(context)).appFlagRefusals;
}

export async function precheckModes(
  context: CommandContext,
): Promise<GuardrailModes> {
  return guardrailModes(context);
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
