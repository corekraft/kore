import { isRejectNotice, matchedBy } from "../decision/index.js";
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

async function triageOne(
  ports: TriagePorts,
  issue: TriageIssue,
  sender: string,
  charterOn: boolean,
): Promise<TriageResult> {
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
  const plan =
    answer === undefined
      ? planTriage(issue, reserved, rejected, [], charterOn)
      : await planAsked(ports, issue, kinds, answer);
  const message = `${plan.message}${edges}`;
  await say(ports, issue.number, sender, message);
  if (plan.add.length > 0 || plan.remove.length > 0) {
    await ports.relabel(issue.number, plan.add, plan.remove);
  }
  return { number: issue.number, outcome: plan.outcome, message };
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
}

export async function runTriage(
  ports: TriagePorts,
  sender: string,
  options: TriageOptions = { charterOn: false },
): Promise<TriageResult[]> {
  const results: TriageResult[] = [];
  for (const issue of await ports.issues()) {
    try {
      results.push(await triageOne(ports, issue, sender, options.charterOn));
    } catch (error) {
      results.push(await failed(ports, issue.number, sender, error));
    }
  }
  return results;
}
