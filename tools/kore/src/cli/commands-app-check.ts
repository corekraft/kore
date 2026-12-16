import { readFile } from "node:fs/promises";
import { checkAppChange, gitAppSource } from "../delivery/index.js";
import type { CommandContext } from "./context.js";
import { boolFlag, stringFlag } from "./flags.js";
import { print } from "./output.js";

export async function appCheckCommand(
  context: CommandContext,
): Promise<number> {
  const { parsed, runner } = context;
  const dir = parsed.positional[0];
  if (dir === undefined) {
    throw new Error(
      "app-check needs the app directory: kore app-check <dir> --base <ref> [--plaintext-scan] [--identity-source]",
    );
  }
  const base = stringFlag(parsed, "base");
  if (base === undefined) {
    throw new Error(
      "app-check needs --base <ref>, the commit the pull request branched from",
    );
  }
  const report = await checkAppChange(
    gitAppSource({ runner, dir, base, readText: readOptionalText }),
    {
      identitySource: boolFlag(parsed, "identity-source"),
      plaintextScan: boolFlag(parsed, "plaintext-scan")
        ? { runner, dir }
        : undefined,
    },
  );
  print(report, true);
  return report.verdict === "pass" ? 0 : 1;
}

async function readOptionalText(path: string): Promise<string | undefined> {
  try {
    return await readFile(path, "utf8");
  } catch (error) {
    if (error instanceof Error && "code" in error && error.code === "ENOENT") {
      return undefined;
    }
    throw error;
  }
}
