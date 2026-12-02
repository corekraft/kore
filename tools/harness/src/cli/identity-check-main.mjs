import { spawnSync } from "node:child_process";
import { parseArgs } from "node:util";
import { IdentityCheck } from "./identity-check.ts";
import { IdentityConfigComparer } from "./identity-config.ts";

function run(command, args, input) {
  const result = spawnSync(command, args, {
    input,
    encoding: "utf8",
    maxBuffer: 64 * 1024 * 1024,
  });
  if (result.status !== 0) {
    const detail =
      result.error?.code ?? result.signal ?? `exit ${result.status}`;
    throw new Error(`${command} ${args[0]} failed (${detail})`);
  }
  return result.stdout;
}

function main(args) {
  const {
    positionals: [base, head, ...paths],
  } = parseArgs({
    args,
    options: { json: { type: "boolean" } },
    allowPositionals: true,
  });
  if (base === undefined || head === undefined) {
    throw new Error(
      "Usage: mise run identity-check -- [--json] <base> <head> [--] [<path>...]",
    );
  }
  const report = new IdentityCheck(run, [
    new IdentityConfigComparer(run),
  ]).check(base, head, paths);
  console.log(JSON.stringify(report));
  return report.files.every(({ result }) => result === "identical") ? 0 : 1;
}

try {
  process.exitCode = main(process.argv.slice(2));
} catch (error) {
  console.error(`identity-check: ${error.message}`);
  process.exitCode = 1;
}
