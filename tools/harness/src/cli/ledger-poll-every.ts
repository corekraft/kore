import { pollEvery, writePollStamp, type Ledger } from "../ledger/index.js";
import type { CommandContext, RunResult } from "../runtime/index.js";
import { bundleFile, runRound } from "./child-rounds.js";

type Round =
  | { ok: true; recorded: number; warnings: string[] }
  | { ok: false; message: string };

function readJson(text: string): Record<string, unknown> | undefined {
  try {
    const parsed: unknown = JSON.parse(text);
    return typeof parsed === "object" && parsed !== null
      ? (parsed as Record<string, unknown>)
      : undefined;
  } catch {
    return undefined;
  }
}

function readRound(result: RunResult): Round {
  if (result.code !== 0) {
    const error = readJson(result.stderr)?.["error"];
    return {
      ok: false,
      message:
        typeof error === "string"
          ? error
          : `the round exited with code ${result.code}: ${result.stderr.trim()}`,
    };
  }
  const body = readJson(result.stdout);
  if (typeof body?.["recorded"] !== "number") {
    return {
      ok: false,
      message: `the round printed no JSON object, so no count was read: ${result.stdout.trim()}`,
    };
  }
  const warnings = body["warnings"];
  return {
    ok: true,
    recorded: body["recorded"],
    warnings: Array.isArray(warnings) ? warnings.map(String) : [],
  };
}

export async function pollEveryPeriod(
  context: CommandContext,
  ledger: Ledger,
  repo: string,
  since: string | undefined,
  everyMs: number,
): Promise<string | undefined> {
  const bundle = bundleFile(context.deps);
  if (bundle === undefined) {
    return `--every starts each round as a child process of the harness bundle, and this run has no bundle file. Run it through skills/bin/harness.mjs, such as node skills/bin/harness.mjs ledger poll-github --every ${everyMs / 1000}.`;
  }
  const args = [
    "ledger",
    "poll-github",
    "--json",
    "--ledger",
    ledger.path,
    "--repo",
    repo,
    ...(since === undefined ? [] : ["--since", since]),
  ];
  await pollEvery({
    everyMs,
    clock: context.deps.clock,
    poll: async () => {
      const polled = readRound(await runRound(context.deps, bundle, args));
      if (!polled.ok) {
        return polled;
      }
      const { fs, clock } = context.deps;
      await writePollStamp(fs, clock, ledger.path);
      return {
        ok: true,
        summary: [
          `recorded ${polled.recorded} github event(s)`,
          ...polled.warnings.map((w) => `warning: ${w}`),
        ].join("\n"),
      };
    },
    log: (text) => context.deps.stdout(`${text}\n`),
  });
  return undefined;
}
