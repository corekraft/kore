import { scanLineStartComments } from "../../../../ast-grep/rules/line-start-comments.mjs";
import { IdentityCheck } from "./identity-check.ts";
import { runIdentityCommand } from "./identity-command.ts";
import { IdentityConfigComparer } from "./identity-config.ts";
import {
  ChartLinkError,
  diskChartMaterializer,
  exitedWithFailure,
  IdentityHelmComparer,
} from "./identity-helm.ts";
import { IdentityOtherComparer } from "./identity-other.ts";
import { CHART_FIXTURES, IdentityChartSplit } from "./identity-split.ts";
import { IdentityScriptComparer } from "./identity-script.ts";

export function checkIdentity(base, head, paths) {
  const helm = new IdentityHelmComparer(
    runIdentityCommand,
    diskChartMaterializer,
    scanLineStartComments,
  );
  return new IdentityCheck(
    runIdentityCommand,
    [
      new IdentityOtherComparer(runIdentityCommand),
      new IdentityConfigComparer(runIdentityCommand),
      helm,
      new IdentityScriptComparer(
        runIdentityCommand,
        `${import.meta.dirname}/../../node_modules/.bin/esbuild`,
      ),
    ],
    new IdentityChartSplit(
      helm,
      CHART_FIXTURES,
      (error) => exitedWithFailure(error) || error instanceof ChartLinkError,
    ),
  ).check(base, head, paths);
}
