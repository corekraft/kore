import { readFile } from "node:fs/promises";

export interface ParsedArgs {
  positional: string[];
  flags: Map<string, string | boolean>;
}

export function parseArgs(args: string[]): ParsedArgs {
  const positional: string[] = [];
  const flags = new Map<string, string | boolean>();
  for (let index = 0; index < args.length; index++) {
    const item = args[index]!;
    if (!item.startsWith("--")) {
      positional.push(item);
      continue;
    }
    const equals = item.indexOf("=");
    if (equals > 2) {
      flags.set(item.slice(2, equals), item.slice(equals + 1));
      continue;
    }
    const key = item.slice(2);
    const next = args[index + 1];
    if (next && !next.startsWith("--")) {
      flags.set(key, next);
      index++;
    } else {
      flags.set(key, true);
    }
  }
  return { positional, flags };
}

export function stringFlag(args: ParsedArgs, name: string): string | undefined {
  const value = args.flags.get(name);
  return typeof value === "string" ? value : undefined;
}
export function scratchDatabaseFlag(args: ParsedArgs): string | undefined {
  if (!args.flags.has("into")) {
    return undefined;
  }
  const value = stringFlag(args, "into");
  if (!value) {
    throw new Error(
      "--into needs a scratch database name: pass --into <scratch name>, or drop --into to restore into the live database",
    );
  }
  return value;
}
export function boolFlag(args: ParsedArgs, name: string): boolean {
  return args.flags.get(name) === true;
}
export function requireEnvironment(args: ParsedArgs): string {
  const environment = stringFlag(args, "environment");
  if (!environment) {
    throw new Error("--environment is required for mutating commands");
  }
  return environment;
}
export async function throwawayAdminPasswordOption(
  args: ParsedArgs,
): Promise<{ throwawayAdminPassword?: string }> {
  const flag = "throwaway-admin-password-stdin";
  if (stringFlag(args, flag) !== undefined) {
    throw new Error(
      "--throwaway-admin-password-stdin takes no value: pipe the throwaway admin password on stdin instead",
    );
  }
  if (!boolFlag(args, flag)) {
    return {};
  }
  if (!boolFlag(args, "offline")) {
    throw new Error(
      "--throwaway-admin-password-stdin needs --offline: a throwaway admin password is accepted only by an offline render, so it never reaches a cluster",
    );
  }
  const password = (await readFile("/dev/stdin", "utf8")).replace(/\n$/, "");
  if (password === "") {
    throw new Error(
      "--throwaway-admin-password-stdin read an empty password from stdin: pipe a non-empty value, or drop the flag",
    );
  }
  return { throwawayAdminPassword: password };
}
