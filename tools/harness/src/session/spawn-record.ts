import { join } from "node:path";
import { DEFAULT_LEDGER, Ledger, type TierOrigin } from "../ledger/index.js";
import { mainRoot, type CliDeps } from "../runtime/index.js";
import type { SessionRecord } from "./registry.js";
import { readReport, reportPath } from "./report-file.js";
import { issueLabels } from "./spawn-labels.js";

export async function reportBaselineOf(
  fs: CliDeps["fs"],
  cwd: string,
  name: string,
): Promise<number | undefined> {
  return (await readReport(fs, reportPath(cwd, name)))?.seq;
}

export async function recordLaunch(
  deps: CliDeps,
  record: SessionRecord,
  tier: TierOrigin | undefined,
  stage: string | undefined,
) {
  try {
    const main = await mainRoot(deps);
    if (main === undefined) {
      return;
    }
    await new Ledger(
      deps.fs,
      deps.clock,
      deps.ids,
      join(main, DEFAULT_LEDGER),
    ).record({
      source: "terminal",
      kind: "session.launch",
      occurredAt: record.createdAt,
      pane: record.paneId,
      agent: record.name,
      role: record.role,
      tier: record.model,
      ...(record.effort === undefined ? {} : { effort: record.effort }),
      ...(record.idea === undefined ? {} : { idea: record.idea }),
      ...(stage === undefined ? {} : { stage }),
      ...tier,
    });
  } catch {}
}

export async function recordIdeaLabels(
  deps: CliDeps,
  launched: { name: string; createdAt: string },
  idea: string,
): Promise<void> {
  try {
    const main = await mainRoot(deps);
    if (main === undefined) {
      return;
    }
    const names = await issueLabels(deps.runner, main, idea);
    if (names === undefined) {
      return;
    }
    const ledger = new Ledger(
      deps.fs,
      deps.clock,
      deps.ids,
      join(main, DEFAULT_LEDGER),
    );
    for (const label of names) {
      await ledger.record({
        source: "terminal",
        kind: "session.labelled",
        occurredAt: launched.createdAt,
        session: launched.name,
        label,
      });
    }
  } catch (error) {
    if (typeof (error as NodeJS.ErrnoException).code !== "string") {
      throw error;
    }
  }
}

export interface Spawned {
  name: string;
  paneId: string;
  role: string;
  createdAt: string;
}

export function unstampedWarning(name: string, role: string): string {
  return `Warning: ${name} (${role}) names no idea, so its ledger events cannot be counted per idea. Add --idea <issue number> to the next spawn, or --no-idea "<reason>" if it serves no idea. The session has started.`;
}

export async function noteUnstamped(
  deps: CliDeps,
  spawned: Spawned,
  unstamped: { reason?: string },
): Promise<void> {
  if (unstamped.reason === undefined) {
    deps.stderr(`${unstampedWarning(spawned.name, spawned.role)}\n`);
  }
  try {
    const main = await mainRoot(deps);
    if (main === undefined) {
      return;
    }
    await new Ledger(
      deps.fs,
      deps.clock,
      deps.ids,
      join(main, DEFAULT_LEDGER),
    ).record({
      source: "terminal",
      kind: "spawn.unstamped",
      occurredAt: spawned.createdAt,
      pane: spawned.paneId,
      agent: spawned.name,
      role: spawned.role,
      ...(unstamped.reason === undefined ? {} : { label: unstamped.reason }),
    });
  } catch {}
}
