import {
  CommandError,
  CommandTimeoutError,
  type Runner,
} from "../runtime/index.js";
import type { ChecklistItem } from "./bump-checklist-result.js";

export type ToolAnswer =
  { answered: true; stdout: string } | { answered: false };

export async function askChecklistTool(
  runner: Runner,
  item: ChecklistItem,
  command: string,
  args: readonly string[],
  isNoAnswer: (error: CommandError) => boolean,
): Promise<ToolAnswer> {
  try {
    const { stdout } = await runner.run(command, args);
    return { answered: true, stdout };
  } catch (error) {
    if (
      error instanceof CommandError &&
      !(error instanceof CommandTimeoutError) &&
      isNoAnswer(error)
    ) {
      return { answered: false };
    }
    const detail = error instanceof Error ? error.message : String(error);
    throw new Error(
      `the ${item} check could not get an answer from ${command}: ${detail}. To fix: make ${command} run on the platform runner, then rerun the check`,
    );
  }
}
