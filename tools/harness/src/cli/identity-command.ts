import { spawnSync } from "node:child_process";
import type { IdentityCommand } from "./identity-check.js";

export const runIdentityCommand: IdentityCommand = (
  command,
  args,
  input,
  options,
) => {
  const result = spawnSync(command, args, {
    input,
    encoding: "utf8",
    maxBuffer: 64 * 1024 * 1024,
  });
  if (
    result.error ||
    (result.status !== 0 &&
      !options?.acceptExitCodes.includes(result.status ?? -1))
  ) {
    const code =
      result.error && "code" in result.error ? result.error.code : undefined;
    if (code === "ENOENT") {
      throw new Error(
        `${command} is not installed; run mise install ${command}`,
      );
    }
    const detail =
      typeof code === "string"
        ? code
        : (result.signal ?? `exit ${result.status}`);
    const firstLine = result.stderr?.split(/\r?\n/, 1)[0]?.trim();
    const invocation = options ? command : [command, ...args].join(" ");
    throw new Error(
      `${invocation} failed (${detail})${firstLine ? `: ${firstLine}` : ""}`,
    );
  }
  return options?.output === "stderr" ? result.stderr : result.stdout;
};
