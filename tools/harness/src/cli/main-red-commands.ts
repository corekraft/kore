import {
  fixOf,
  readMainRed,
  redSummaryOf,
  type RedRun,
} from "../judge/index.js";
import {
  REPOSITORY_OPTIONS,
  type Command,
  type CommandContext,
} from "../runtime/index.js";
import { failed } from "./judge-shared.js";
import { targetOf } from "./judge-merge-verdict.js";
import { mainRedHelp } from "./main-red-help.js";

function runJson({ run, reason }: RedRun) {
  return { id: run.id, commit: run.headSha, url: run.url, reason };
}

async function runStatus(context: CommandContext): Promise<number> {
  const { deps, json } = context;
  try {
    const root = await deps.root();
    const { repo } = await targetOf(context);
    const read = await readMainRed(deps.runner, root, repo);
    if (!read.ok) {
      deps.stderr(
        `main's red state cannot be read: ${read.error.replace(/\.$/, "")}. Fix the read, then rerun \`harness main-red status\`.\n`,
      );
      return 1;
    }
    const red = read.red.length > 0;
    if (json) {
      deps.stdout(`${JSON.stringify({ red, runs: read.red.map(runJson) })}\n`);
    } else {
      deps.stdout(
        red
          ? `${redSummaryOf(read.red)} Fix it: ${fixOf(read.red, repo)}.\n`
          : "main is green: no push run of check.yml on main is red.\n",
      );
    }
    return red ? 1 : 0;
  } catch (error) {
    return failed(context, error);
  }
}

export const mainRedStatusCommand: Command = {
  summary: "print whether main is red, and exit 1 while it stays red",
  options: { ...REPOSITORY_OPTIONS },
  help: mainRedHelp,
  run: runStatus,
};
