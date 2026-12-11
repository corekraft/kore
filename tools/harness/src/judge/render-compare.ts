import {
  refusalOf,
  type GateFile,
  type GateRange,
  type RefusalDeps,
} from "./flag-gate.js";
import { strictFeaturesOf } from "./overlay-features.js";

export interface RenderToggle {
  flag: string;
  args: readonly string[];
}

export interface RenderTable {
  chart: string;
  workload: readonly string[];
  gateways: readonly (readonly string[])[];
  toggles: readonly RenderToggle[];
}

export interface RenderCompareDeps extends RefusalDeps {
  renderAt(commit: string, args: readonly string[]): string;
}

export class RenderFailedError extends Error {}

export type RenderVerdict =
  { passes: true; flag: string } | { passes: false; reason: string };

class Refused extends Error {}

const FLAG_NAME = /^[a-z][a-z0-9-]*$/u;

function refuse(message: string): never {
  throw new Refused(message);
}

function rendererOf(
  deps: RenderCompareDeps,
): (commit: string, args: readonly string[]) => string {
  const memo = new Map<string, string>();
  return (commit, args) => {
    const key = JSON.stringify([commit, args]);
    const known = memo.get(key);
    if (known !== undefined) {
      return known;
    }
    try {
      const text = deps.renderAt(commit, args);
      memo.set(key, text);
      return text;
    } catch (error) {
      if (error instanceof RenderFailedError) {
        return refuse(
          `The chart does not render at ${commit}: ${error.message}. Fix the chart so it renders at both commits, then rerun.`,
        );
      }
      throw error;
    }
  };
}

function flagOffIn(
  flag: string,
  commit: string,
  texts: readonly (string | undefined)[],
): string | null {
  for (const text of texts) {
    const features = strictFeaturesOf(text);
    if (
      features === null ||
      (features[flag] !== undefined && features[flag] !== false)
    ) {
      return `${flag} is not off in every overlay: an overlay at ${commit} does not set it to false. Set ${flag} to false in that overlay, then rerun.`;
    }
  }
  return null;
}

function overlayReason(
  flag: string,
  range: GateRange,
  deps: RenderCompareDeps,
): string | null {
  for (const commit of [range.base, range.head]) {
    const reason = flagOffIn(flag, commit, deps.overlaysAt(commit));
    if (reason !== null) {
      return reason;
    }
  }
  return null;
}

function toggleReason(
  toggle: RenderToggle,
  table: RenderTable,
  range: GateRange,
  deps: RenderCompareDeps,
  renderOf: (commit: string, args: readonly string[]) => string,
): string | null {
  if (!FLAG_NAME.test(toggle.flag)) {
    refuse(
      `A toggle has no flag name, so no flag can be tied to the change. Name the flag that the chart reads from kore code, then rerun.`,
    );
  }
  const overlay = overlayReason(toggle.flag, range, deps);
  if (overlay !== null) {
    return overlay;
  }
  const differsAt = (args: readonly string[]): boolean =>
    renderOf(range.base, args) !== renderOf(range.head, args);
  const others = table.toggles
    .filter((other) => other.flag !== toggle.flag)
    .flatMap((other) => other.args);
  for (const gateway of table.gateways) {
    const off = [...table.workload, ...gateway];
    if (differsAt(off) || differsAt([...off, ...others])) {
      return `with ${toggle.flag} off, the renders at gateway ${gateway.join(" ")} differ between base and head, so the change acts without its flag.`;
    }
  }
  const tied = table.gateways.some((gateway) =>
    differsAt([...table.workload, ...gateway, ...toggle.args]),
  );
  return tied
    ? null
    : `with ${toggle.flag} on, the renders are identical at base and head at every gateway, so the change is not tied to ${toggle.flag}.`;
}

export function renderCompare(
  files: readonly GateFile[],
  table: RenderTable,
  range: GateRange,
  deps: RenderCompareDeps,
): RenderVerdict {
  try {
    const refusal = refusalOf(files, table.chart, range, deps);
    if (refusal !== null) {
      return { passes: false, reason: refusal };
    }
    const renderOf = rendererOf(deps);
    const reasons: string[] = [];
    for (const toggle of table.toggles) {
      const reason = toggleReason(toggle, table, range, deps, renderOf);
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
