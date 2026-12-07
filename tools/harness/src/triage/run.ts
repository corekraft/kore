import {
  isRejectNotice,
  matchedBy,
  type PageState,
  type PageStateOf,
} from "../decision/index.js";
import { TriageError } from "./error.js";
import {
  NEEDS_TRIAGE,
  blockersIn,
  missingKinds,
  planTriage,
  type Kind,
  type TriageIssue,
  type TriagePlan,
} from "./plan.js";
import { parseProposal } from "./proposal.js";
import type { SessionAnswer, SessionPorts } from "./session.js";

const MARKER = "<!-- kore-triage -->";
const OWNER_LABEL = "ready-for-human";

export interface TriagePorts extends SessionPorts {
  repositoryLabels(): Promise<readonly string[]>;
  issues(): Promise<readonly TriageIssue[]>;
  comments(issue: number): Promise<readonly string[]>;
  blockers(issue: number): Promise<readonly number[]>;
  link(issue: number, blocker: number): Promise<void>;
  comment(issue: number, body: string): Promise<void>;
  relabel(
    issue: number,
    add: readonly string[],
    remove: readonly string[],
  ): Promise<void>;
}

export interface TriageResult {
  readonly number: number;
  readonly outcome: TriagePlan["outcome"] | "pending" | "failed";
  readonly message: string;
  readonly page?: PageState;
}

async function say(
  ports: TriagePorts,
  issue: number,
  sender: string,
  message: string,
): Promise<void> {
  const marked = `${MARKER}\n${message}`;
  const posted = await ports.comments(issue);
  if (!posted.some((body) => body.replace(/\r\n/g, "\n").endsWith(marked))) {
    await ports.comment(issue, `${sender}\n\n${marked}`);
  }
}

async function linkStated(
  ports: TriagePorts,
  issue: TriageIssue,
): Promise<string> {
  const stated = blockersIn(issue.body).filter((n) => n !== issue.number);
  if (stated.length === 0) {
    return "";
  }
  const linked = await ports.blockers(issue.number);
  for (const blocker of stated.filter((n) => !linked.includes(n))) {
    await ports.link(issue.number, blocker);
  }
  return ` Blocked-by edges: ${stated.map((n) => `#${n}`).join(", ")}.`;
}

function left(why: string): TriagePlan {
  return {
    outcome: "left",
    add: [],
    remove: [],
    message: `Triage refused the triage session's proposal, so this issue keeps ${NEEDS_TRIAGE}: ${why}. Add its shape and product labels by hand; no second session starts.`,
  };
}

async function planAsked(
  ports: TriagePorts,
  issue: TriageIssue,
  kinds: readonly Kind[],
  answer: Exclude<SessionAnswer, "pending">,
): Promise<TriagePlan> {
  if ("failure" in answer) {
    return left(answer.failure);
  }
  const proposal = parseProposal(
    answer.summary,
    await ports.repositoryLabels(),
  );
  if ("refusal" in proposal) {
    return left(proposal.refusal);
  }
  const plan = planTriage(
    issue,
    undefined,
    false,
    kinds.map((kind) => proposal[kind]),
  );
  return {
    ...plan,
    message: `A triage session proposed ${proposal.shape} and ${proposal.product}: \`${proposal.reason}\`. ${plan.message}`,
  };
}

function keptMessage(issue: number, page: PageState): string {
  const why =
    page.state === "unknown"
      ? `its state cannot be read: ${page.cause.replace(/\.$/, "")}`
      : `its state is ${page.state}`;
  return `Triage did not send this issue to the owner: its decision page is not current (${why}). The issue keeps ${NEEDS_TRIAGE} until the page is published: run \`harness decision page publish\` for #${issue}, then rerun \`harness triage run\`.`;
}

async function ownerGate(
  issue: TriageIssue,
  plan: TriagePlan,
  options: TriageOptions,
): Promise<{ readonly plan: TriagePlan; readonly page?: PageState }> {
  if (
    plan.outcome !== "ready-for-human" ||
    !plan.add.includes(OWNER_LABEL) ||
    options.page === undefined
  ) {
    return { plan };
  }
  const page = await options.page(issue.number);
  if (page.state === "current" || options.pageGateOn !== true) {
    return { plan, page };
  }
  return {
    plan: {
      outcome: "left",
      add: [],
      remove: [],
      message: keptMessage(issue.number, page),
    },
    page,
  };
}

async function triageOne(
  ports: TriagePorts,
  issue: TriageIssue,
  sender: string,
  options: TriageOptions,
): Promise<TriageResult> {
  const charterOn = options.charterOn;
  const comments = await ports.comments(issue.number);
  const reserved = matchedBy(`${issue.title}\n${issue.body}`, charterOn);
  const rejected = comments.some(isRejectNotice);
  const kinds = missingKinds(issue, reserved, rejected);
  const answer = kinds.length === 0 ? undefined : await ports.proposal(issue);
  const edges = await linkStated(ports, issue);
  if (answer === "pending") {
    return {
      number: issue.number,
      outcome: "pending",
      message: `A triage session is proposing its labels; a later run applies them.${edges}`,
    };
  }
  const planned =
    answer === undefined
      ? planTriage(issue, reserved, rejected, [], charterOn)
      : await planAsked(ports, issue, kinds, answer);
  const gated = await ownerGate(issue, planned, options);
  const { plan, page } = gated;
  const message = `${plan.message}${edges}`;
  await say(ports, issue.number, sender, message);
  if (plan.add.length > 0 || plan.remove.length > 0) {
    await ports.relabel(issue.number, plan.add, plan.remove);
  }
  return {
    number: issue.number,
    outcome: plan.outcome,
    message,
    ...(page === undefined ? {} : { page }),
  };
}

async function failed(
  ports: TriagePorts,
  issue: number,
  sender: string,
  error: unknown,
): Promise<TriageResult> {
  if (!(error instanceof TriageError)) {
    throw error;
  }
  const message = error.message;
  try {
    await say(
      ports,
      issue,
      sender,
      `Triage could not triage this issue: ${message}`,
    );
  } catch (second) {
    if (!(second instanceof TriageError)) {
      throw second;
    }
  }
  return { number: issue, outcome: "failed", message };
}

export interface TriageOptions {
  readonly charterOn: boolean;
  readonly page?: PageStateOf;
  readonly pageGateOn?: boolean;
}

export async function runTriage(
  ports: TriagePorts,
  sender: string,
  options: TriageOptions = { charterOn: false },
): Promise<TriageResult[]> {
  const results: TriageResult[] = [];
  for (const issue of await ports.issues()) {
    try {
      results.push(await triageOne(ports, issue, sender, options));
    } catch (error) {
      results.push(await failed(ports, issue.number, sender, error));
    }
  }
  return results;
}
