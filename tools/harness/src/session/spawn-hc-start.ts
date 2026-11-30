import { join } from "node:path";
import type { CliDeps } from "../runtime/index.js";
import { buildBrief, type ProductBrief } from "./brief.js";
import { hcMessage } from "./backend.js";
import {
  isHeld,
  launchArgs,
  unknownHeldModel,
  verifyThenSend,
} from "./spawn-hc-held.js";
import type { Admitted } from "./spawn-hc-admit.js";
import { SESSION_RECORD_VERSION, type SessionRecord } from "./registry.js";
import {
  noteUnstamped,
  recordIdeaLabels,
  recordLaunch,
  reportBaselineOf,
} from "./spawn-record.js";

/** The exec wrapper's argv: the main checkout's bundle, the role, the session name, its model and effort, and what follows: the brief, or --hold. */
function execArgv(
  bundle: string,
  launch: readonly string[],
  values: {
    readonly role: string;
    readonly name: string;
    readonly model: string;
    readonly effort: string;
  },
): string[] {
  return [
    "node",
    bundle,
    "session",
    "exec",
    "--role",
    values.role,
    "--model",
    values.model,
    "--effort",
    values.effort,
    "--name",
    values.name,
    ...launch,
  ];
}

/** The record a session starts with: no terminal yet, and no pane. */
function startingRecord(admitted: Admitted, createdAt: string): SessionRecord {
  const { values } = admitted.requested;
  const { worktree } = admitted.reserved;
  const { idea } = admitted.requested;
  return {
    version: SESSION_RECORD_VERSION,
    backend: "hc",
    name: values.name,
    paneId: "",
    model: values.model,
    role: values.role,
    effort: values.effort,
    createdAt,
    ...(worktree === undefined ? {} : { worktree }),
    ...(idea === undefined ? {} : { idea }),
  };
}

/** Records what a started session launched with: its launch event, and for a writer its issue labels and any unstamped mark. */
async function recordStarted(
  deps: CliDeps,
  admitted: Admitted,
  settled: SessionRecord,
  createdAt: string,
): Promise<void> {
  const { requested } = admitted;
  const { name, role } = requested.values;
  await recordLaunch(deps, settled, requested.tier, requested.stage);
  if (requested.idea !== undefined && role === "writer") {
    await recordIdeaLabels(deps, { name, createdAt }, requested.idea);
  }
  if (requested.unstamped !== undefined) {
    await noteUnstamped(
      deps,
      { name, paneId: settled.paneId, role, createdAt },
      requested.unstamped,
    );
  }
}

/** Runs the exec wrapper as one hc run under the session's parent, labelled, in the placed directory. */
function runWrapper(
  admitted: Admitted,
  main: string,
  launch: readonly string[],
): ReturnType<Admitted["terminals"]["run"]> {
  const { requested, parent, terminals, reserved, group } = admitted;
  const { values } = requested;
  return terminals.run({
    argv: execArgv(join(main, "skills", "bin", "harness.mjs"), launch, values),
    name: values.name,
    cwd: reserved.cwd,
    labels: {
      "kore-session": values.name,
      role: values.role,
      model: values.model,
      ...(group === undefined ? {} : { group }),
    },
    parent: parent.parent,
    ...(parent.delivery ? { notify: false } : {}),
  });
}

/**
 * Starts an admitted session: writes its starting record first, runs the exec wrapper as one hc run under the parent,
 * then settles the record with the terminal and records the launch. A run hc refuses closes the record as blocked.
 * A checked role's pane is verified and sent its brief before the launch is recorded. `product` is the product
 * documents an on-demand role's brief names, when its item carries a product (plan 18 Step 6, #2352).
 */
export async function startSession(
  deps: CliDeps,
  admitted: Admitted,
  product?: ProductBrief,
): Promise<{ terminal: string; verified?: string } | { error: string }> {
  const { requested, reserved, group } = admitted;
  const { values } = requested;
  const { registry, main } = reserved;
  const unknown = unknownHeldModel(values);
  if (unknown !== undefined) {
    return { error: unknown };
  }
  const createdAt = deps.clock.now().toISOString();
  // The report already in the checkout under this name is a leftover of an earlier session: this one's wait settles only above it.
  const baseline = await reportBaselineOf(deps.fs, reserved.cwd, values.name);
  const base: SessionRecord = {
    ...startingRecord(admitted, createdAt),
    ...(baseline === undefined ? {} : { reportBaseline: baseline }),
  };
  await registry.create({ ...base, starting: true });
  const brief = buildBrief({
    task: values.brief,
    name: values.name,
    role: values.role,
    ...(group === undefined ? {} : { group }),
    ...(product === undefined ? {} : { product }),
  });
  const launch = await launchArgs(deps.fs, main, values, brief);
  const started = await runWrapper(admitted, main, launch);
  if ("error" in started) {
    const message = hcMessage(started);
    // It never got a terminal, so it keeps the starting mark: a record with neither terminal nor mark is unreadable.
    await registry.write({
      ...base,
      starting: true,
      closedAt: createdAt,
      result: {
        outcome: "blocked",
        at: createdAt,
        summary: `hc did not start the session: ${message}`,
      },
    });
    return {
      error: `hc did not start ${values.name}: ${message}. Its record is closed as blocked.`,
    };
  }
  const settled: SessionRecord = {
    ...base,
    paneId: started.id,
    terminal: started.id,
  };
  await registry.write(settled);
  const checked = isHeld(values.role)
    ? await verifyThenSend(deps, admitted, settled, started.id, brief)
    : undefined;
  if (checked !== undefined && "error" in checked) {
    return checked;
  }
  await recordStarted(deps, admitted, settled, createdAt);
  return checked === undefined
    ? { terminal: started.id }
    : { terminal: started.id, verified: values.model };
}
