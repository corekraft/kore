import { ChartLinkError, exitedWithFailure } from "./identity-helm.ts";
import { CHART_FIXTURES, IdentityChartSplit } from "./identity-split.ts";
import {
  featureSetArgs,
  gatingFlagsIn,
  identicalModuloBaseNoise,
} from "./identity-values-render.ts";
import {
  CATALOG_PATH,
  layersAt,
  layersOfOthers,
  valuesFlagsOf,
  valuesMoveScope,
} from "./identity-values-scope.ts";
import {
  committedFileReader,
  committedOverlayPaths,
} from "./identity-values-committed.ts";
import { valuesRenderOf } from "./identity-values-chart.ts";
import { IdentityValuesSplit, unionSplit } from "./identity-values.ts";

const rules = {
  catalogPath: CATALOG_PATH,
  scope: valuesMoveScope,
  valuesFlagsOf,
  layersAt,
  layersOfOthers,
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
      committedOverlayPaths(run),
      rules,
      unrenderable,
    ),
  );
}
