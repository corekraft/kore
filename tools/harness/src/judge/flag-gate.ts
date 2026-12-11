import { featuresOf, type OverlayFeatures } from "./overlay-features.js";

export interface GateFile {
  path: string;
  previousPath: string;
  change: "added" | "modified" | "deleted" | "renamed" | "copied";
  modeChanged: boolean;
}

export interface GateToggle {
  flag: string;
  args: readonly string[];
}

export interface GateTable {
  chart: string;
  workload: readonly string[];
  gateways: readonly (readonly string[])[];
  toggles: readonly GateToggle[];
}

export interface GateRange {
  base: string;
  head: string;
}

export interface GateDeps {
  renderAt(commit: string, args: readonly string[]): string;
  templatesAt(commit: string): readonly string[];
  overlaysAt(commit: string): readonly (string | undefined)[];
}

export type GateVerdict =
  { passes: true; flag: string } | { passes: false; reason: string };

class Refused extends Error {}

function refuse(message: string): never {
  throw new Refused(message);
}

function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

const TEST_FILE =
  /^tools\/kore\/integration\/config\/.+\.(?:spec\.ts|golden\.yaml)$/u;
const UNSAFE_TEMPLATE = /\blookup\b|\.Capabilities\b/u;

function fileRefusal(file: GateFile, chart: string): string | null {
  if (file.change === "deleted" || file.change === "renamed") {
    return `${file.path} is ${file.change === "deleted" ? "deleted" : "renamed"}, and the gate passes only edits. Make the change as an edit in place, then rerun.`;
  }
  if (file.change === "copied" || file.previousPath !== file.path) {
    return `${file.path} is a copy or a rename, and the gate passes only edits. Make the change as an edit in place, then rerun.`;
  }
  if (file.modeChanged) {
    return `${file.path} changes its file mode, and the gate passes only content edits. Restore its mode, then rerun.`;
  }
  const inChart = file.path.startsWith(`${chart}/`);
  const within = inChart ? file.path.slice(chart.length + 1) : "";
  const chartFile = within === "values.yaml" || within.startsWith("templates/");
  return chartFile || TEST_FILE.test(file.path)
    ? null
    : `${file.path} is outside the gate. It passes only ${chart}/templates/, ${chart}/values.yaml and the integration tests of the chart. Take the change out of this gate, or move it into one of those files, then rerun.`;
}

function checkFiles(files: readonly GateFile[], chart: string): void {
  if (files.length === 0) {
    refuse(
      `The change names no file, so no flag can gate it. Name the chart files it edits under ${chart}.`,
    );
  }
  for (const file of files) {
    const reason = fileRefusal(file, chart);
    if (reason !== null) {
      refuse(reason);
    }
  }
}

function checkTemplates(deps: GateDeps, range: GateRange): void {
  for (const commit of [range.base, range.head]) {
    if (deps.templatesAt(commit).some((text) => UNSAFE_TEMPLATE.test(text))) {
      refuse(
        `A template at ${commit} uses lookup or .Capabilities, so a render cannot show what a cluster returns. Remove that read from the chart, then rerun.`,
      );
    }
  }
}

interface Overlays {
  base: OverlayFeatures[];
  head: OverlayFeatures[];
}

function readOverlays(deps: GateDeps, range: GateRange): Overlays {
  const read = (commit: string): OverlayFeatures[] =>
    deps.overlaysAt(commit).map((text) => {
      const features = featuresOf(text);
      if (features === null) {
        refuse(
          `An overlay at ${commit} could not be read, so its flags are unknown. Check that its environment file has a features map, then rerun.`,
        );
      }
      return features;
    });
  return { base: read(range.base), head: read(range.head) };
}

function renderOf(
  deps: GateDeps,
  commit: string,
  args: readonly string[],
): string {
  try {
    return deps.renderAt(commit, args);
  } catch (error) {
    return refuse(
      `The chart does not render at ${commit}: ${messageOf(error)}. Fix the chart so it renders at both commits, then rerun.`,
    );
  }
}

function differsAt(
  deps: GateDeps,
  range: GateRange,
  args: readonly string[],
): boolean {
  return renderOf(deps, range.base, args) !== renderOf(deps, range.head, args);
}

function toggleReason(
  toggle: GateToggle,
  table: GateTable,
  range: GateRange,
  deps: GateDeps,
  overlays: Overlays,
): string | null {
  const { flag } = toggle;
  const onSomewhere = [...overlays.base, ...overlays.head].some(
    (features) => features[flag] === true,
  );
  if (onSomewhere) {
    return `${flag} is on in an overlay, so the renders with it off do not show the change is off everywhere.`;
  }
  const others = table.toggles
    .filter((other) => other.flag !== flag)
    .flatMap((other) => other.args);
  for (const gateway of table.gateways) {
    const off = [...table.workload, ...gateway, ...others];
    if (differsAt(deps, range, off)) {
      return `with ${flag} off, the renders at gateway ${gateway.join(" ")} differ between base and head, so the change acts without its flag.`;
    }
  }
  const every = table.toggles.flatMap((other) => other.args);
  const tied = table.gateways.some((gateway) =>
    differsAt(deps, range, [...table.workload, ...gateway, ...every]),
  );
  return tied
    ? null
    : `with ${flag} on, the renders are identical at base and head, so the change is not tied to ${flag}.`;
}

export function flagGate(
  files: readonly GateFile[],
  table: GateTable,
  range: GateRange,
  deps: GateDeps,
): GateVerdict {
  try {
    checkFiles(files, table.chart);
    checkTemplates(deps, range);
    const overlays = readOverlays(deps, range);
    const reasons: string[] = [];
    for (const toggle of table.toggles) {
      const reason = toggleReason(toggle, table, range, deps, overlays);
      if (reason === null) {
        return { passes: true, flag: toggle.flag };
      }
      reasons.push(reason);
    }
    return {
      passes: false,
      reason: `No flag-tagged toggle gates this change. ${reasons.join(" ")} Put the change behind the flag of one toggle that the chart reads, then rerun.`,
    };
  } catch (error) {
    if (error instanceof Refused) {
      return { passes: false, reason: error.message };
    }
    throw error;
  }
}
