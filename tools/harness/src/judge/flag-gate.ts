import { featuresOf } from "./overlay-features.js";

export interface GateFile {
  path: string;
  previousPath: string;
  change: "added" | "modified" | "deleted" | "renamed" | "copied";
  modeChanged: boolean;
}

export interface GateRange {
  base: string;
  head: string;
}

export interface RefusalDeps {
  templatesAt(commit: string): readonly string[];
  overlaysAt(commit: string): readonly (string | undefined)[];
}

const TEST_FILE =
  /^tools\/kore\/integration\/config\/.+\.(?:spec\.ts|golden\.yaml)$/u;
const UNSAFE_TEMPLATE = /\blookup\b|\.Capabilities\b/u;

function fileRefusal(file: GateFile, chart: string): string | null {
  const kept = file.change === "added" || file.change === "modified";
  if (!kept || file.previousPath !== file.path || file.modeChanged) {
    return `${file.path} is deleted, renamed, copied or changes its mode, and the gate passes only content edits. Make the change as an edit in place, then rerun.`;
  }
  const within = file.path.startsWith(`${chart}/`)
    ? file.path.slice(chart.length + 1)
    : "";
  const chartFile = within === "values.yaml" || within.startsWith("templates/");
  return chartFile || TEST_FILE.test(file.path)
    ? null
    : `${file.path} is outside the gate. It passes only ${chart}/templates/, ${chart}/values.yaml and the integration tests of the chart. Take the change out of this gate, or move it into one of those files, then rerun.`;
}

function filesRefusal(
  files: readonly GateFile[],
  chart: string,
): string | null {
  if (files.length === 0) {
    return `The change names no file, so no flag can gate it. Name the chart files it edits under ${chart}.`;
  }
  for (const file of files) {
    const reason = fileRefusal(file, chart);
    if (reason !== null) {
      return reason;
    }
  }
  return null;
}

function fixAt(commit: string, range: GateRange, fix: string): string {
  return commit === range.base
    ? `Land the fix on the base branch first, then rebase this branch and rerun.`
    : `${fix} Then rerun.`;
}

function templatesRefusal(deps: RefusalDeps, range: GateRange): string | null {
  for (const commit of [range.base, range.head]) {
    if (deps.templatesAt(commit).some((text) => UNSAFE_TEMPLATE.test(text))) {
      return `A template at ${commit} uses lookup or .Capabilities, so a render cannot show what a cluster returns. ${fixAt(commit, range, "Remove that read from the chart.")}`;
    }
  }
  return null;
}

function overlaysRefusal(deps: RefusalDeps, range: GateRange): string | null {
  for (const commit of [range.base, range.head]) {
    for (const text of deps.overlaysAt(commit)) {
      if (featuresOf(text) === null) {
        return `An overlay at ${commit} could not be read: its file is missing, is not JSON, or its features value is not an object, so its flags are unknown. ${fixAt(commit, range, "Make the overlay file a JSON object whose features value is an object.")}`;
      }
    }
  }
  return null;
}

export function refusalOf(
  files: readonly GateFile[],
  chart: string,
  range: GateRange,
  deps: RefusalDeps,
): string | null {
  return (
    filesRefusal(files, chart) ??
    templatesRefusal(deps, range) ??
    overlaysRefusal(deps, range)
  );
}
