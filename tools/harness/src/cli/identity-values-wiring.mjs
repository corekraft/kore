import {
  ChartLinkError,
  diskChartMaterializer,
  exitedWithFailure,
} from "./identity-helm.ts";
import { CHART_FIXTURES, IdentityChartSplit } from "./identity-split.ts";
import {
  committedFileReader,
  committedOverlayPaths,
  committedTree,
} from "./identity-values-committed.ts";
import { probeOf } from "./identity-values-probe.ts";
import { IdentityValuesSplit, unionSplit } from "./identity-values.ts";

const unrenderable = (error) =>
  exitedWithFailure(error) || error instanceof ChartLinkError;

export function identitySplitOf(helm, run) {
  return unionSplit(
    new IdentityChartSplit(helm, CHART_FIXTURES, unrenderable),
    new IdentityValuesSplit(
      {
        readFile: committedFileReader(run),
        overlayPaths: committedOverlayPaths(run),
        treeOf: committedTree(run),
        probe: probeOf(diskChartMaterializer, run),
      },
      unrenderable,
    ),
  );
}
