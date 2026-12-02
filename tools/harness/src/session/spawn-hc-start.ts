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

export const START_TIMEOUT_MS = 5 * 60_000;

export { STUCK_START_AGE_MS } from "./stuck-start.js";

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

async function runBounded(
  deps: CliDeps,
  admitted: Admitted,
  main: string,
  launch: readonly string[],
): Promise<Awaited<ReturnType<typeof runWrapper>> | "timeout"> {
  const timedOut = deps.clock
    .sleep(START_TIMEOUT_MS, { unref: true })
    .then(() => "timeout" as const);
  return Promise.race([runWrapper(admitted, main, launch), timedOut]);
}

async function closeBlocked(
  base: SessionRecord,
  summary: string,
  registry: Admitted["reserved"]["registry"],
): Promise<void> {
  await registry.write({
    ...base,
    starting: true,
    closedAt: base.createdAt,
    result: { outcome: "blocked", at: base.createdAt, summary },
  });
}

async function settleStarted(
  deps: CliDeps,
  admitted: Admitted,
  base: SessionRecord,
  terminal: string,
  brief: string,
): Promise<{ terminal: string; verified?: string } | { error: string }> {
  const { values } = admitted.requested;
  const settled: SessionRecord = { ...base, paneId: terminal, terminal };
  await admitted.reserved.registry.write(settled);
  const checked = isHeld(values.role)
    ? await verifyThenSend(deps, admitted, settled, terminal, brief)
    : undefined;
  if (checked !== undefined && "error" in checked) {
    return checked;
  }
  await recordStarted(deps, admitted, settled, base.createdAt);
  return checked === undefined
    ? { terminal }
    : { terminal, verified: values.model };
}

async function settleTimedOut(
  deps: CliDeps,
  admitted: Admitted,
  base: SessionRecord,
  brief: string,
): Promise<{ terminal: string; verified?: string } | { error: string }> {
  const { name } = admitted.requested.values;
  const { registry } = admitted.reserved;
  const minutes = START_TIMEOUT_MS / 60_000;
  const listed = await admitted.terminals.list({
    labels: { "kore-session": name },
  });
  if ("error" in listed) {
    const message = hcMessage(listed);
    await closeBlocked(
      base,
      `hc did not settle the session within ${minutes} minutes; listing its terminals failed: ${message}`,
      registry,
    );
    return {
      error: `hc did not start ${name} within ${minutes} minutes: listing its terminals failed: ${message}. Its record is closed as blocked. Once hc answers, check hc ls --label kore-session=${name}, kill or remove any leftover terminal a late hc run left (hc kill <t>, hc rm <t>), then rerun session spawn ${name}.`,
    };
  }
  const live = listed.find((terminal) => terminal.state === "live");
  if (live !== undefined) {
    return settleStarted(deps, admitted, base, live.id, brief);
  }
  const unlabelled = `no live terminal is labelled kore-session=${name}`;
  await closeBlocked(
    base,
    `hc did not settle the session within ${minutes} minutes; ${unlabelled}`,
    registry,
  );
  return {
    error: `hc did not start ${name} within ${minutes} minutes: ${unlabelled}. Its record is closed as blocked. A late hc run may have left a terminal behind: check hc ls --label kore-session=${name}, kill or remove any leftover terminal (hc kill <t>, hc rm <t>), then rerun session spawn ${name}.`,
  };
}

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
  const started = await runBounded(deps, admitted, main, launch);
  if (started === "timeout") {
    return settleTimedOut(deps, admitted, base, brief);
  }
  if ("error" in started) {
    const message = hcMessage(started);
    await closeBlocked(
      base,
      `hc did not start the session: ${message}`,
      registry,
    );
    return {
      error: `hc did not start ${values.name}: ${message}. Its record is closed as blocked.`,
    };
  }
  return settleStarted(deps, admitted, base, started.id, brief);
}
