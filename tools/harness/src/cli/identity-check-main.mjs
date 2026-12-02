import { spawnSync } from "node:child_process";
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

function main([base, head, ...extra]) {
  if (base === undefined || head === undefined || extra.length > 0) {
    throw new Error("Usage: mise run identity-check <base> <head>");
  }
  const result = new IdentityCheck(run, [
    new IdentityConfigComparer(run),
  ]).check(base, head);
  console.log(JSON.stringify(result));
  return result.failures.length === 0 ? 0 : 1;
}

try {
  process.exitCode = main(process.argv.slice(2));
} catch (error) {
  console.error(`identity-check: ${error.message}`);
  process.exitCode = 1;
}
