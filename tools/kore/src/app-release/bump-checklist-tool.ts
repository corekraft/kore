import { featureEnabled, type Environment } from "../config/index.js";
import {
  CommandError,
  CommandTimeoutError,
  type Runner,
} from "../runtime/index.js";
import type { ChecklistItem } from "./bump-checklist-result.js";

const checklistFlag = "app-delivery-bump-checklist";

export type ToolAnswer =
  { answered: true; stdout: string } | { answered: false };

export interface ToolCall {
  command: string;
  args: readonly string[];
  isNoAnswer: (error: CommandError) => boolean;
}

export async function askChecklistTool(
  environment: Pick<Environment, "features">,
  runner: Runner,
  item: ChecklistItem,
  call: ToolCall,
): Promise<ToolAnswer> {
  if (!featureEnabled(environment, checklistFlag)) {
    throw new Error(
      `${checklistFlag} is off, so the ${item} check cannot run ${call.command}. To fix: turn ${checklistFlag} on in this environment, or leave the checklist uncalled while it is off`,
    );
  }
  try {
    const { stdout } = await runner.run(call.command, call.args);
    return { answered: true, stdout };
  } catch (error) {
    if (
      error instanceof CommandError &&
      !(error instanceof CommandTimeoutError) &&
      call.isNoAnswer(error)
    ) {
      return { answered: false };
    }
    const detail = error instanceof Error ? error.message : String(error);
    throw new Error(
      `the ${item} check could not get an answer from ${call.command}: ${detail}. To fix: make ${call.command} run on the platform runner, then rerun the check`,
    );
  }
}
