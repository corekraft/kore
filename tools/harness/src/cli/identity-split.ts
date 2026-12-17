import type {
  IdentityContext,
  IdentityEntry,
  IdentitySplit,
} from "./identity-check.js";
import {
  MIGRATION,
  OWN_GATEWAY,
  RENDER_CHART,
  SHARED_GATEWAY,
  TAGGED_TOGGLES,
  WORKLOAD,
} from "./render-table.ts";

export type ChartFixtures = ReadonlyMap<string, readonly (readonly string[])[]>;

export interface ChartRenderer {
  renderChart(
    commit: string,
    root: string,
    values: readonly string[],
    readBlob: (id: string) => string,
  ): string;
}

const NONE: ReadonlySet<string> = new Set();
const TEMPLATES = /^(.+?\/)templates\//u;
const REGULAR = new Set(["000000", "100644", "100755"]);
const SOURCE_HEADER = /^# Source: .*\n/gmu;

export class IdentityChartSplit implements IdentitySplit {
  private readonly renderer: ChartRenderer;
  private readonly fixtures: ChartFixtures;
  private readonly unrenderable: (error: unknown) => boolean;

  constructor(
    renderer: ChartRenderer,
    fixtures: ChartFixtures,
    unrenderable: (error: unknown) => boolean,
  ) {
    this.renderer = renderer;
    this.fixtures = fixtures;
    this.unrenderable = unrenderable;
  }

  proven(
    entries: readonly IdentityEntry[],
    context: IdentityContext,
  ): ReadonlySet<string> {
    const root = chartRoot(entries);
    const values =
      root === undefined ? undefined : this.fixtures.get(root.slice(0, -1));
    if (root === undefined || values === undefined) {
      return NONE;
    }
    const render = (commit: string, args: readonly string[]) =>
      this.renderer
        .renderChart(commit, root, args, context.readBlob)
        .replace(SOURCE_HEADER, "");
    try {
      const identical = values.every(
        (args) => render(context.base, args) === render(context.head, args),
      );
      return identical ? new Set(entries.map((entry) => entry.path)) : NONE;
    } catch (error) {
      if (this.unrenderable(error)) {
        return NONE;
      }
      throw error;
    }
  }
}

function chartRoot(entries: readonly IdentityEntry[]): string | undefined {
  const roots = entries.map((entry) =>
    REGULAR.has(entry.beforeMode) && REGULAR.has(entry.afterMode)
      ? TEMPLATES.exec(entry.path)?.[1]
      : undefined,
  );
  const [first] = roots;
  return first !== undefined && roots.every((root) => root === first)
    ? first
    : undefined;
}

const toggles = TAGGED_TOGGLES.flatMap(({ args }) => args);

export const CHART_FIXTURES: ChartFixtures = new Map([
  [
    RENDER_CHART,
    [
      [...WORKLOAD, ...OWN_GATEWAY],
      [...WORKLOAD, ...SHARED_GATEWAY],
      [...WORKLOAD, ...OWN_GATEWAY, ...toggles],
      [...WORKLOAD, ...SHARED_GATEWAY, ...toggles],
      [...WORKLOAD, ...OWN_GATEWAY, ...MIGRATION],
    ],
  ],
]);
export { TAGGED_TOGGLES };
