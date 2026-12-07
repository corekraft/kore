import { ChartLinkError, exitedWithFailure } from "./identity-helm.ts";
import { CHART_FIXTURES, IdentityChartSplit } from "./identity-split.ts";
import {
  featureSetArgs,
  gatingFlagsIn,
  identicalModuloBaseNoise,
} from "./identity-values-render.ts";
import { CATALOG_PATH, valuesMoveScope } from "./identity-values-scope.ts";
import {
  committedFileReader,
  IdentityValuesSplit,
  unionSplit,
  valuesRenderOf,
} from "./identity-values.ts";

const rules = {
  catalogPath: CATALOG_PATH,
  scope: valuesMoveScope,
  featureSetArgs,
  identicalModuloBaseNoise,
};

const unrenderable = (error) =>
  exitedWithFailure(error) || error instanceof ChartLinkError;

export function identitySplitOf(helm, run) {
  return unionSplit(
    new IdentityChartSplit(helm, CHART_FIXTURES, unrenderable),
    new IdentityValuesSplit(
      valuesRenderOf(helm, gatingFlagsIn),
      committedFileReader(run),
      rules,
      unrenderable,
    ),
  );
}
