import type {
  IdentityContext,
  IdentityEntry,
  IdentitySplit,
} from "./identity-check.js";
import type { Probe } from "./identity-values-probe.js";
import {
  ALLOWED,
  CATALOG_PATH,
  catalogGainsLayer,
  overlayLeavesAlone,
} from "./identity-values-scope.js";
import {
  ancestorCharts,
  chartTreeSame,
  isPlainLayer,
  REGULAR,
  VALUES,
} from "./identity-values-tree.js";

export interface ValuesPorts {
  readFile: (commit: string, path: string) => string;
  overlayPaths: (commit: string) => readonly string[];
  treeOf: (commit: string, path: string, recursive: boolean) => string;
  probe: Probe;
}

export class ValuesUnreadableError extends Error {}

const NONE: ReadonlySet<string> = new Set();
const GIT_MISSING_OBJECT = 128;
const CHART_YAML = `${ALLOWED.chart}/Chart.yaml`;

export class IdentityValuesSplit implements IdentitySplit {
  private readonly ports: ValuesPorts;
  private readonly unrenderable: (error: unknown) => boolean;

  constructor(ports: ValuesPorts, unrenderable: (error: unknown) => boolean) {
    this.ports = ports;
    this.unrenderable = unrenderable;
  }

  proven(
    entries: readonly IdentityEntry[],
    context: IdentityContext,
  ): ReadonlySet<string> {
    const claimed = entries
      .map((entry) => entry.path)
      .filter((path) => [CATALOG_PATH, VALUES, ALLOWED.layer].includes(path));
    if (claimed.length === 0) {
      return NONE;
    }
    try {
      return this.holds(context) ? new Set(claimed) : NONE;
    } catch (error) {
      if (this.unrenderable(error) || error instanceof ValuesUnreadableError) {
        return NONE;
      }
      throw error;
    }
  }

  private read(commit: string, path: string): string {
    try {
      return this.ports.readFile(commit, path);
    } catch (error) {
      if (
        error instanceof Error &&
        "exitStatus" in error &&
        error.exitStatus === GIT_MISSING_OBJECT
      ) {
        throw new ValuesUnreadableError(
          `cannot read ${path} at ${commit}: ${error.message}`,
        );
      }
      throw error;
    }
  }

  private holds({ base, head }: IdentityContext): boolean {
    const { treeOf, overlayPaths, probe } = this.ports;
    const layer = ALLOWED.layer;
    const layerText = this.read(head, layer);
    return (
      catalogGainsLayer(
        this.read(base, CATALOG_PATH),
        this.read(head, CATALOG_PATH),
      ) &&
      chartTreeSame(
        treeOf(base, `${ALLOWED.chart}/`, true),
        treeOf(head, `${ALLOWED.chart}/`, true),
      ) &&
      treeOf(base, layer, false) === "" &&
      treeOf(head, layer, false).startsWith(REGULAR) &&
      ancestorCharts(layer).every((path) => treeOf(head, path, false) === "") &&
      isPlainLayer(layerText) &&
      [base, head].every((commit) =>
        overlayPaths(commit).every((path) =>
          overlayLeavesAlone(this.read(commit, path)),
        ),
      ) &&
      this.sameValues(base, head, layerText, probe)
    );
  }

  private sameValues(
    base: string,
    head: string,
    layer: string,
    probe: Probe,
  ): boolean {
    const chartYaml = this.read(head, CHART_YAML);
    const before = probe({ chartYaml, values: this.read(base, VALUES) });
    const after = probe({ chartYaml, values: this.read(head, VALUES), layer });
    return before !== "" && before === after;
  }
}

export function unionSplit(...splits: readonly IdentitySplit[]): IdentitySplit {
  return {
    proven: (entries, context) =>
      new Set(splits.flatMap((split) => [...split.proven(entries, context)])),
  };
}
