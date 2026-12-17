import { readFile } from "node:fs/promises";
import { writeAppSecret } from "../security/index.js";
import type { CommandContext } from "./context.js";
import { stringFlag } from "./flags.js";
import { print } from "./output.js";

const usage =
  "kore app-secret --environment <name> --service <name> --entry <org>/<service>/<key> --name <file name>";

const requiredFlags = ["environment", "service", "entry", "name"] as const;

export async function appSecretCommand(
  context: CommandContext,
): Promise<number> {
  const { parsed, repository, runner } = context;
  if (parsed.positional.length > 0 || parsed.flags.has("value")) {
    throw new Error(
      `kore app-secret takes no value in argv: pipe the value on stdin, for example printf '%s' "$VALUE" | ${usage}`,
    );
  }
  const values = Object.fromEntries(
    requiredFlags.map((flag) => [flag, stringFlag(parsed, flag)]),
  );
  for (const flag of requiredFlags) {
    if (values[flag] === undefined) {
      throw new Error(`kore app-secret needs --${flag}. Usage: ${usage}`);
    }
  }
  if (process.stdin.isTTY) {
    throw new Error(
      "stdin is a terminal, so the value would show on screen: pipe the value on stdin, for example printf '%s' \"$VALUE\" | kore app-secret ...",
    );
  }
  const text = await readFile("/dev/stdin", "utf8");
  const written = await writeAppSecret(repository, runner, {
    service: values.service!,
    entry: values.entry!,
    name: values.name!,
    value: text.replace(/\r?\n$/, ""),
  });
  print(written, false);
  return 0;
}
