import { canaryReport, loadCanaryExclusions } from "../canary/index.js";
import type { Command } from "../runtime/index.js";
import { reportHelp } from "./canary-help.js";

function textOf(value: string | boolean | undefined): string | undefined {
  return typeof value === "string" ? value : undefined;
}

const report: Command = {
  summary:
    "count each UTC day's canary minutes as up, down or excluded, as JSON",
  options: {
    from: "string",
    to: "string",
    context: "string",
  },
  help: reportHelp,
  async run({ options, deps }) {
    const { context, from, to } = options;
    const result = await canaryReport(
      {
        context: textOf(context),
        from: textOf(from),
        to: textOf(to),
      },
      {
        runner: deps.runner,
        now: deps.clock.now(),
        exclusions: async () =>
          loadCanaryExclusions(deps.fs, await deps.root()),
      },
    );
    deps.stdout(`${JSON.stringify(result)}\n`);
    return 0;
  },
};

export const canaryCommands: Record<string, Command> = { report };
