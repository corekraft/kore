import { parseArgs } from "node:util";
import { scanLineStartComments } from "../../../../ast-grep/rules/line-start-comments.mjs";
import { IdentityCheck } from "./identity-check.ts";
import { runIdentityCommand } from "./identity-command.ts";
import { IdentityConfigComparer } from "./identity-config.ts";
import {
  diskChartMaterializer,
  IdentityHelmComparer,
} from "./identity-helm.ts";
import { IdentityOtherComparer } from "./identity-other.ts";
import { IdentityScriptComparer } from "./identity-script.ts";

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
  const report = new IdentityCheck(runIdentityCommand, [
    new IdentityOtherComparer(runIdentityCommand),
    new IdentityConfigComparer(runIdentityCommand),
    new IdentityHelmComparer(
      runIdentityCommand,
      diskChartMaterializer,
      scanLineStartComments,
    ),
    new IdentityScriptComparer(
      runIdentityCommand,
      `${import.meta.dirname}/../../node_modules/.bin/esbuild`,
    ),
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
