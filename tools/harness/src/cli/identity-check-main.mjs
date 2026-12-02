import { parseArgs } from "node:util";
import { checkIdentity } from "./identity-check-wiring.mjs";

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
  const report = checkIdentity(base, head, paths);
  console.log(JSON.stringify(report));
  return report.files.every(({ result }) => result === "identical") ? 0 : 1;
}

try {
  process.exitCode = main(process.argv.slice(2));
} catch (error) {
  console.error(`identity-check: ${error.message}`);
  process.exitCode = 1;
}
