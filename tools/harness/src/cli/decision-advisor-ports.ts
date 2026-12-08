import { availableParallelism } from "node:os";
import { join } from "node:path";
import {
  ADVISOR_SESSION,
  editLabels,
  ONE_WAY_WAIT_LABEL,
  type AdvisorPorts,
  type AdvisorSession,
  type SessionState,
} from "../decision/index.js";
import type { Ledger } from "../ledger/index.js";
import type { CliDeps } from "../runtime/index.js";
import { signedBody } from "../sender/index.js";
import {
  briefArgs,
  endOnHc,
  endReported,
  hcMessage,
  hostLeaseRefusal,
  openSessionTarget,
  SessionRegistry,
  settleEnded,
  settleSessionTarget,
  spawnLoadRefusal,
  terminalsFor,
  type SessionRecord,
  type SessionWaitTarget,
} from "../session/index.js";

const SCHEDULED = "decision.scheduled";
const COMMAND = "decision schedule";
const PARENT = "kore-decision-parent";
const PARENT_LABELS = { [PARENT]: "1" };
const LOAD_PER_CPU = 2;
const GIVE_UP_MS = 2 * 60 * 60 * 1000;

export type AdvisorLedger = Pick<Ledger, "listOfKind" | "record">;

type Parent = { readonly id: string } | { readonly error: string };

async function refusalOf(deps: CliDeps): Promise<string | undefined> {
  const limit =
    deps.env["KORE_SPAWN_MAX_LOAD"] ||
    String(LOAD_PER_CPU * availableParallelism());
  return (
    (await hostLeaseRefusal(deps)) ??
    spawnLoadRefusal({
      ...deps,
      env: { ...deps.env, KORE_SPAWN_MAX_LOAD: limit },
    })
  );
}

async function liveParent(deps: CliDeps): Promise<Parent | undefined> {
  const listed = await terminalsFor(deps).list({ labels: PARENT_LABELS });
  if ("error" in listed) {
    return { error: hcMessage(listed) };
  }
  const live = listed.find((terminal) => terminal.state === "live");
  return live === undefined ? undefined : { id: live.id };
}

async function ensureParent(deps: CliDeps, root: string): Promise<Parent> {
  const live = await liveParent(deps);
  if (live !== undefined) {
    return live;
  }
  const started = await terminalsFor(deps).run({
    argv: ["sleep", "infinity"],
    name: PARENT,
    cwd: root,
    labels: PARENT_LABELS,
  });
  return "error" in started
    ? { error: hcMessage(started) }
    : { id: started.id };
}

function under(deps: CliDeps, parent: string): Record<string, string> {
  const set = Object.entries(deps.env).filter(
    (entry): entry is [string, string] => entry[1] !== undefined,
  );
  return { ...Object.fromEntries(set), HC_TERMINAL_ID: parent };
}

async function startUnder(
  deps: CliDeps,
  root: string,
  session: AdvisorSession,
): Promise<string | undefined> {
  const parent = await ensureParent(deps, root);
  if ("error" in parent) {
    return parent.error;
  }
  const { name, role, model, issue, brief } = session;
  const done = await deps.runner.run(
    "node",
    [
      join(root, "skills", "bin", "harness.mjs"),
      "session",
      "spawn",
      "--role",
      role,
      "--name",
      name,
      "--idea",
      String(issue),
      ...(model === undefined ? [] : ["--model", model]),
      ...(await briefArgs(deps.fs, root, name, brief)),
      "--no-wait",
    ],
    { cwd: root, env: under(deps, parent.id) },
  );
  return done.code === 0
    ? undefined
    : done.stderr.trim() ||
        `session spawn gave no output. Read the log with journalctl -u kore-decision-schedule.service on this host`;
}

async function asParent(deps: CliDeps): Promise<CliDeps> {
  const parent = await liveParent(deps);
  return parent !== undefined && "id" in parent
    ? { ...deps, env: under(deps, parent.id) }
    : deps;
}

function isYoung(deps: CliDeps, record: SessionRecord): boolean {
  const age = deps.clock.now().getTime() - Date.parse(record.createdAt);
  return age <= GIVE_UP_MS;
}

async function isGone(
  deps: CliDeps,
  { terminal }: SessionRecord,
): Promise<boolean> {
  if (terminal === undefined) {
    return true;
  }
  const view = await terminalsFor(deps).get(terminal);
  return "error" in view
    ? view.error.kind === "not-found"
    : view.state !== "live";
}

async function endSilent(
  deps: CliDeps,
  { name, registry }: SessionWaitTarget,
  record: SessionRecord,
): Promise<SessionState> {
  const outcome = await endOnHc(
    terminalsFor(await asParent(deps)),
    registry,
    name,
    (text) => deps.stderr(text),
  );
  if (outcome !== "ended" && !(await isGone(deps, record))) {
    return { kind: "running" };
  }
  await settleEnded(registry, deps.clock, name);
  return endedOf(record);
}

function endedOf(record: SessionRecord): SessionState {
  const { result, reportSeq } = record;
  if (result === undefined) {
    return {
      kind: "ended",
      outcome: "failed",
      at: record.createdAt,
      summary: "it gave no report in 2 hours",
    };
  }
  return {
    kind: "ended",
    outcome: reportSeq === undefined ? "failed" : result.outcome,
    at: result.at,
    summary: result.summary ?? "it gave no reason",
  };
}

async function stateOf(deps: CliDeps, name: string): Promise<SessionState> {
  const opened = await openSessionTarget(deps, name);
  if (!("target" in opened)) {
    return { kind: "none" };
  }
  const { target } = opened;
  const { record, registry } = target;
  if (record.closedAt !== undefined) {
    return record.terminal === undefined ? { kind: "none" } : endedOf(record);
  }
  if (record.result === undefined) {
    const settled = await settleSessionTarget(deps, target);
    if (settled === "pending" || "error" in settled) {
      return isYoung(deps, record)
        ? { kind: "running" }
        : endSilent(deps, target, record);
    }
  }
  const settledRecord = (await registry.read(name)) ?? record;
  if (settledRecord.reportSeq === undefined) {
    return endSilent(deps, target, settledRecord);
  }
  const left = await endReported(await asParent(deps), registry, name);
  if (left !== undefined) {
    deps.stderr(`${left}\n`);
    if (await isGone(deps, settledRecord)) {
      await settleEnded(registry, deps.clock, name);
    }
  }
  return endedOf(settledRecord);
}

async function sweep(deps: CliDeps): Promise<void> {
  const { records } = await (await SessionRegistry.open(deps)).all();
  for (const { name, closedAt } of records) {
    if (closedAt === undefined && ADVISOR_SESSION.test(name)) {
      await stateOf(deps, name);
    }
  }
}

async function recordOnce(
  deps: CliDeps,
  ledger: AdvisorLedger,
  number: number,
): Promise<string | undefined> {
  const known = await ledger.listOfKind(SCHEDULED);
  if (known.some((event) => event.number === number)) {
    return undefined;
  }
  const written = await ledger.record({
    source: "claude",
    kind: SCHEDULED,
    occurredAt: deps.clock.now().toISOString(),
    number,
  });
  return written.ok
    ? undefined
    : `${SCHEDULED} was not recorded: ${written.message}. The next hourly run tries again`;
}

export function advisorPortsOf(
  deps: CliDeps,
  root: string,
  repo: string,
  ledger: AdvisorLedger,
): AdvisorPorts {
  const gh = async (
    verb: "comment" | "close",
    issue: number,
    input?: string,
  ): Promise<string | undefined> => {
    const done = await deps.runner.run(
      "gh",
      [
        "issue",
        verb,
        String(issue),
        "--repo",
        repo,
        ...(input === undefined ? [] : ["--body-file", "-"]),
      ],
      { cwd: root, ...(input === undefined ? {} : { input }) },
    );
    return done.code === 0
      ? undefined
      : `gh issue ${verb} failed: ${done.stderr.trim()}. Check gh auth status on this host; the next hourly run tries again`;
  };
  return {
    sweep: () => sweep(deps),
    refusal: () => refusalOf(deps),
    state: (name) => stateOf(deps, name),
    start: (session) => startUnder(deps, root, session),
    comment: async (issue, body) => {
      const signed = signedBody(deps.env, COMMAND, body);
      return "error" in signed
        ? signed.error
        : gh("comment", issue, signed.body);
    },
    label: (issue) =>
      editLabels(
        deps.runner,
        { repo, cwd: root, rerun: "`harness decision schedule`" },
        issue,
        [ONE_WAY_WAIT_LABEL],
        [],
      ),
    record: (issue) => recordOnce(deps, ledger, issue),
    close: (issue) => gh("close", issue),
  };
}
