import { JudgeError } from "../judge/index.js";
import type { CliDeps, CommandContext } from "../runtime/index.js";
import { evidenceOnActionsOn } from "./evidence-on-actions-flag.js";
import { writerLineOnBody } from "./pr-evidence-author-line.js";
import { evidenceOnActions } from "./pr-evidence-actions.js";

export interface RouteInputs {
  readonly commands: readonly string[];
  readonly tests: readonly string[];
  readonly diagram?: string | { readonly text: string } | undefined;
}

async function diagramText(
  deps: CliDeps,
  diagram: string | { readonly text: string } | undefined,
): Promise<{ text: string } | undefined> {
  if (typeof diagram !== "string") {
    return diagram;
  }
  const text = await deps.fs.readFile(diagram).catch((error: unknown) => {
    throw new JudgeError(
      `harness pr evidence could not read the --diagram file ${diagram}: ${error instanceof Error ? error.message : String(error)}. Write the Mermaid diagram into that file, then rerun.`,
    );
  });
  if (text.trim() === "") {
    throw new JudgeError(
      `The --diagram file ${diagram} is empty, so it holds no diagram. Write the Mermaid diagram into it, then rerun harness pr evidence.`,
    );
  }
  return { text };
}

export async function onActionsWhenOn(
  context: CommandContext,
  pr: number,
  inputs: RouteInputs,
  refuse: () => Promise<unknown>,
): Promise<number | undefined> {
  if (!(await evidenceOnActionsOn(context))) {
    return undefined;
  }
  await refuse();
  const diagram = await diagramText(context.deps, inputs.diagram);
  await writerLineOnBody(context, pr);
  return evidenceOnActions(context, pr, {
    commands: inputs.commands,
    tests: inputs.tests,
    ...(diagram === undefined ? {} : { diagram }),
  });
}
