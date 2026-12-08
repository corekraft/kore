import { readSender } from "../sender/index.js";
import { advisorBriefOf, challengerBriefOf } from "./advisor-brief.js";
import {
  advisorStep,
  CHALLENGER_MODELS,
  type AdvisorStep,
} from "./advisor-plan.js";
import type { DefaultResult, DueDecision } from "./default.js";
import { briefDigest, parseVerdict, parseWriterMarker } from "./markers.js";

const MAX_STARTS = 2;
const NAME_DIGEST = 6;

export const ADVISOR_SESSION = /^(?:advise|chal)-\d+-[0-9a-f]{6}(?:-|$)/;

type Failure = string | undefined;

export type SessionState =
  | { readonly kind: "none" }
  | { readonly kind: "running" }
  | {
      readonly kind: "ended";
      readonly outcome: "done" | "blocked" | "failed";
      readonly at: string;
      readonly summary: string;
    };

export interface AdvisorSession {
  readonly name: string;
  readonly role: "advisor" | "challenger";
  readonly model?: string;
  readonly issue: number;
  readonly brief: string;
}

export interface AdvisorPorts {
  readonly sweep: () => Promise<void>;
  readonly refusal: () => Promise<Failure>;
  readonly state: (name: string) => Promise<SessionState>;
  readonly start: (session: AdvisorSession) => Promise<Failure>;
  readonly comment: (issue: number, body: string) => Promise<Failure>;
  readonly label: (issue: number) => Promise<Failure>;
  readonly record: (issue: number) => Promise<Failure>;
  readonly close: (issue: number) => Promise<Failure>;
}

export interface AdvisorLine {
  readonly text: string;
  readonly failed: boolean;
}

interface Run {
  readonly ports: AdvisorPorts;
  starts: number;
}

type States = ReadonlyMap<string, SessionState>;

type StartStep = Exclude<AdvisorStep, { readonly kind: "hand-over" }>;

const line = (text: string, failed = false): AdvisorLine => ({ text, failed });

const quoted = (text: string): string =>
  text
    .split("\n")
    .map((part) => `> ${part}`)
    .join("\n");

const digestOf = ({ rule }: DueDecision): string => briefDigest(rule.body);

const triesOf = (name: string): readonly string[] => [name, `${name}-retry`];

function advisorNames(due: DueDecision): readonly string[] {
  return triesOf(
    `advise-${due.rule.issue}-${digestOf(due).slice(0, NAME_DIGEST)}`,
  );
}

function challengerNames(due: DueDecision, model: string): readonly string[] {
  const family = model.split("-")[1] ?? "model";
  return triesOf(
    `chal-${due.rule.issue}-${digestOf(due).slice(0, NAME_DIGEST)}-${family}`,
  );
}

async function statesOf({ ports }: Run, due: DueDecision): Promise<States> {
  const names = [
    ...advisorNames(due),
    ...CHALLENGER_MODELS.flatMap((model) => challengerNames(due, model)),
  ];
  const states = new Map<string, SessionState>();
  for (const name of names) {
    states.set(name, await ports.state(name));
  }
  return states;
}

function verdictModelsOf(due: DueDecision): string[] {
  const { rule } = due;
  const digest = digestOf(due);
  return rule.verdicts.flatMap((body) => {
    const read = parseVerdict(body);
    return read !== undefined &&
      read.writer.session !== rule.author &&
      read.verdict.brief === rule.issue &&
      read.verdict.digest === digest
      ? [read.writer.model]
      : [];
  });
}

function decidedBy(due: DueDecision): string | undefined {
  const names = advisorNames(due);
  return due.posted
    .map((body) => readSender(body))
    .find(
      (sender) =>
        sender?.command === "decision make" &&
        sender.session?.role === "advisor" &&
        names.includes(sender.session.name),
    )?.session?.name;
}

async function sayOnce(
  { ports }: Run,
  due: DueDecision,
  kind: "cannot-start" | "handed-over" | "decided",
  text: string,
): Promise<Failure> {
  const marker = `<!-- kore-advisor-start ${kind} ${digestOf(due)} -->`;
  return due.posted.some((body) => body.includes(marker))
    ? undefined
    : ports.comment(due.rule.issue, `${marker}\n${text}`);
}

function waitsFor(issue: number, states: States): AdvisorLine | undefined {
  const running = [...states].find(([, state]) => state.kind === "running");
  return running === undefined
    ? undefined
    : line(`#${issue} waits for ${running[0]}`);
}

async function handOver(
  run: Run,
  due: DueDecision,
  reason: string,
  states: States,
): Promise<AdvisorLine> {
  const { issue } = due.rule;
  const waits = waitsFor(issue, states);
  if (waits !== undefined) {
    return waits;
  }
  const failure =
    (await sayOnce(
      run,
      due,
      "handed-over",
      `The advisor did not decide this brief, so it goes to the owner with decision:one-way-wait. The reason:\n\n${quoted(reason)}`,
    )) ?? (await run.ports.label(issue));
  return failure === undefined
    ? line(`#${issue} handed to the owner`)
    : line(`#${issue} could not be handed to the owner: ${failure}`, true);
}

async function closeDecided(
  run: Run,
  due: DueDecision,
  name: string,
  states: States,
): Promise<AdvisorLine> {
  const { issue } = due.rule;
  const waits = waitsFor(issue, states);
  if (waits !== undefined) {
    return waits;
  }
  const failure =
    (await sayOnce(
      run,
      due,
      "decided",
      `Decided by the advisor session ${name} in its decision comment above. The decision schedule closes this brief.`,
    )) ??
    (await run.ports.record(issue)) ??
    (await run.ports.close(issue));
  return failure === undefined
    ? line(`#${issue} closed: the advisor decided it`)
    : line(`#${issue} could not be closed: ${failure}`, true);
}

function sessionOf(
  due: DueDecision,
  step: StartStep,
  name: string,
): AdvisorSession {
  const { issue, brief } = due.rule;
  if (step.kind === "challenger") {
    return {
      name,
      role: "challenger",
      model: step.model,
      issue,
      brief: challengerBriefOf(issue),
    };
  }
  const category =
    brief !== undefined && "brief" in brief ? brief.brief.category : "other";
  return {
    name,
    role: "advisor",
    issue,
    brief: advisorBriefOf(issue, category),
  };
}

async function start(
  run: Run,
  due: DueDecision,
  session: AdvisorSession,
): Promise<AdvisorLine> {
  const { issue, name } = session;
  if (run.starts >= MAX_STARTS) {
    return line(`#${issue} waits: this run has started ${MAX_STARTS} sessions`);
  }
  const refusal = await run.ports.refusal();
  if (refusal !== undefined) {
    return line(`#${issue} waits: ${refusal}`);
  }
  run.starts += 1;
  const failure = await run.ports.start(session);
  if (failure === undefined) {
    return line(`#${issue} started ${name}`);
  }
  const unsaid = await sayOnce(
    run,
    due,
    "cannot-start",
    `The decision schedule could not start ${name}. It tries again each hour. The cause:\n\n${quoted(failure)}`,
  );
  const also = unsaid === undefined ? "" : `; ${unsaid}`;
  return line(`#${issue} could not start ${name}: ${failure}${also}`, true);
}

async function advance(
  run: Run,
  due: DueDecision,
  step: StartStep,
  states: States,
): Promise<AdvisorLine> {
  const names =
    step.kind === "advisor"
      ? advisorNames(due)
      : challengerNames(due, step.model);
  let last = "";
  for (const name of names) {
    const state = states.get(name);
    if (state === undefined || state.kind === "none") {
      return start(run, due, sessionOf(due, step, name));
    }
    if (
      state.kind === "running" ||
      Date.parse(state.at) >= Date.parse(due.rule.now)
    ) {
      return line(`#${due.rule.issue} waits for ${name}`);
    }
    if (step.kind === "advisor" && state.outcome === "blocked") {
      return handOver(run, due, state.summary, states);
    }
    last = `${name} ended with no ${step.kind === "advisor" ? "decision" : "verdict"}: ${state.summary}`;
  }
  return handOver(run, due, last, states);
}

async function runOne(
  run: Run,
  due: DueDecision,
  needsChallengers: boolean,
): Promise<AdvisorLine> {
  const states = await statesOf(run, due);
  const decided = decidedBy(due);
  if (decided !== undefined) {
    return closeDecided(run, due, decided, states);
  }
  const step = advisorStep({
    needsChallengers,
    authorModel: parseWriterMarker(due.rule.body)?.model,
    verdictModels: verdictModelsOf(due),
    spent: due.rule.carried?.spent === true,
  });
  return step.kind === "hand-over"
    ? handOver(run, due, step.reason, states)
    : advance(run, due, step, states);
}

export async function runAdvisors(
  ports: AdvisorPorts,
  decisions: readonly DueDecision[],
  results: readonly DefaultResult[],
): Promise<AdvisorLine[]> {
  const run: Run = { ports, starts: 0 };
  const lines: AdvisorLine[] = [];
  await ports.sweep();
  for (const { issue, action } of results) {
    const due = decisions.find(({ rule }) => rule.issue === issue);
    if (
      due !== undefined &&
      (action === "advisor" || action === "advisor-challenger")
    ) {
      lines.push(await runOne(run, due, action === "advisor-challenger"));
    }
  }
  return lines;
}
