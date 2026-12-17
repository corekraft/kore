#!/usr/bin/env node
import { loadRepository } from "../config/index.js";
import {
  ProcessRunner,
  withHelmDeadline,
  withRequestTimeout,
  withTransientRetry,
} from "../runtime/index.js";
import { COMMANDS, isMutating, usage } from "./commands.js";
import type { CommandContext } from "./context.js";
import {
  boolFlag,
  parseArgs,
  requireEnvironment,
  stringFlag,
} from "./flags.js";
import { createMutate } from "./mutation.js";

const defaultCommandTimeoutMs = 30 * 60_000;
const kubectlRequestTimeout = "30s";

function asksForHelp(argv: readonly string[]): boolean {
  return argv.includes("--help") || argv.includes("-h");
}

function helpText(argv: readonly string[], fullUsage: string): string {
  const command = argv[0];
  if (command === undefined || command.startsWith("-")) {
    return fullUsage;
  }
  const prefix = `  kore ${command} `;
  const lines = fullUsage.split("\n").filter((line) => line.startsWith(prefix));
  return lines.length === 0 ? fullUsage : lines.join("\n");
}

export async function main(argv = process.argv.slice(2)): Promise<number> {
  if (asksForHelp(argv)) {
    console.log(helpText(argv, usage));
    return 0;
  }
  const command = argv[0],
    action = argv[1];
  if (!command || command === "help" || command === "--help") {
    console.log(usage);
    return 0;
  }
  const spec = COMMANDS.get(command);
  if (spec === undefined) {
    await loadRepository(
      stringFlag(parseArgs(argv.slice(2)), "environment") ?? "local",
    );
    throw new Error(`unknown command: ${command}\n\n${usage}`);
  }
  const parsed = parseArgs(argv.slice(spec.noAction ? 1 : 2));
  const environmentName = isMutating(spec, action)
    ? requireEnvironment(parsed)
    : (stringFlag(parsed, "environment") ?? "local");
  const repository = await loadRepository(environmentName);
  const runner = withTransientRetry(
    withHelmDeadline(
      withRequestTimeout(
        new ProcessRunner({ defaultTimeoutMs: defaultCommandTimeoutMs }),
        kubectlRequestTimeout,
      ),
    ),
  );
  const context: CommandContext = {
    command,
    action,
    parsed,
    repository,
    environmentName,
    runner,
    json: boolFlag(parsed, "json"),
    mutate: createMutate({
      command,
      action,
      mutations: spec.mutations,
      environmentName,
      repository,
      runner,
    }),
  };
  return await spec.run(context);
}

if (import.meta.url === `file://${process.argv[1]}`) {
  main()
    .then((code) => {
      process.exitCode = code;
    })
    .catch((error) => {
      console.error(
        `error: ${error instanceof Error ? error.message : String(error)}`,
      );
      process.exitCode = 1;
    });
}
