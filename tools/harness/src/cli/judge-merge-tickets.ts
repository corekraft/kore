import { IdeaError, IdeaRepository } from "../idea/index.js";
import { closingReferences, JudgeError, localFlagOn } from "../judge/index.js";
import {
  type CommandContext,
  DEFAULT_REPOSITORY,
  type Runner,
} from "../runtime/index.js";

export const TICKET_CLOSE_FLAG = "judge-close-tickets";

const REPO_ISSUE_LINK =
  /^https:\/\/github\.com\/([\w.-]+\/[\w.-]+)\/issues\/(\d+)$/;

export interface TicketRef {
  readonly repo: string;
  readonly number: number;
}

export interface IdeaPlan {
  readonly name: string;
  readonly ticket: TicketRef | undefined;
}

export interface TicketPlan {
  readonly repo: string;
  readonly refs: readonly TicketRef[];
  readonly idea: IdeaPlan | undefined;
}

export interface LeftOpen {
  readonly url: string;
  readonly command: string;
}

export interface Unclosed {
  readonly url: string;
  readonly title?: string;
  readonly reason: string;
  readonly command: string;
}

export interface TicketOutcome {
  readonly closed: string[];
  readonly leftOpen: LeftOpen[];
  readonly unclosed: Unclosed[];
}

const urlOf = (ref: TicketRef): string =>
  `https://github.com/${ref.repo}/issues/${ref.number}`;

const closeCommand = (ref: TicketRef): string =>
  `gh issue close ${ref.number} --repo ${ref.repo} --reason completed`;

const sameTicket = (a: TicketRef, b: TicketRef | undefined): boolean =>
  b !== undefined &&
  a.repo.toLowerCase() === b.repo.toLowerCase() &&
  a.number === b.number;

function ticketOf(issue: string, repo: string): TicketRef | undefined {
  if (/^\d+$/.test(issue)) {
    return { repo, number: Number(issue) };
  }
  const link = REPO_ISSUE_LINK.exec(issue);
  return link === null
    ? undefined
    : { repo: link[1] ?? repo, number: Number(link[2]) };
}

function uniqueRefs(refs: readonly TicketRef[]): TicketRef[] {
  return [
    ...new Map(refs.map((ref) => [`${ref.repo}#${ref.number}`, ref])).values(),
  ];
}

async function gh(runner: Runner, root: string, args: readonly string[]) {
  return await runner.run("gh", [...args], { cwd: root });
}

function bodyOf(stdout: string): string | undefined {
  try {
    const parsed: unknown = JSON.parse(stdout);
    return typeof parsed === "object" &&
      parsed !== null &&
      "body" in parsed &&
      typeof parsed.body === "string"
      ? parsed.body
      : undefined;
  } catch {
    return undefined;
  }
}

interface Scope {
  readonly repo: string;
  readonly pr: number;
  readonly rerun: string;
}

async function prBodyOf(
  context: CommandContext,
  root: string,
  { repo, pr, rerun }: Scope,
): Promise<string> {
  const done = await gh(context.deps.runner, root, [
    "pr",
    "view",
    String(pr),
    "--repo",
    repo,
    "--json",
    "body",
  ]);
  const body = done.code === 0 ? bodyOf(done.stdout) : undefined;
  if (body === undefined) {
    const why =
      done.code === 0 ? "gh returned unreadable output" : done.stderr.trim();
    throw new JudgeError(
      `gh could not read the body of PR #${pr}, so its tickets are not known: ${why}. Check \`gh auth status\`, then rerun \`${rerun}\`.`,
    );
  }
  return body;
}

async function ideaPlanOf(
  context: CommandContext,
  root: string,
  { repo, pr, rerun }: Scope,
  name: string,
): Promise<IdeaPlan> {
  const numbered = /^#(\d+)$/.exec(name);
  if (numbered !== null) {
    return { name, ticket: { repo, number: Number(numbered[1] ?? "") } };
  }
  const repository = new IdeaRepository(
    context.deps.fs,
    context.deps.clock,
    root,
  );
  let issue: string | undefined;
  try {
    issue = (await repository.get(name)).issue;
  } catch (error) {
    if (!(error instanceof IdeaError)) {
      throw error;
    }
    throw new JudgeError(
      `PR #${pr} was not merged: its Idea line names ${name}, and that idea could not be read: ${error.message} Fix the Idea line, then rerun \`${rerun}\`.`,
    );
  }
  if (issue === undefined) {
    return { name, ticket: undefined };
  }
  const ticket = ticketOf(issue, DEFAULT_REPOSITORY);
  if (ticket === undefined) {
    throw new JudgeError(
      `PR #${pr} was not merged: idea ${name} records its issue as "${issue}", which is not an issue number or link. Set it to e.g. 123 or https://github.com/<owner>/<repo>/issues/123, then rerun \`${rerun}\`.`,
    );
  }
  return { name, ticket };
}

export async function planTickets(
  context: CommandContext,
  root: string,
  target: { repo: string; pr: number; rerun?: string },
  idea: string | undefined,
): Promise<TicketPlan | undefined> {
  const scope: Scope = {
    repo: target.repo,
    pr: target.pr,
    rerun: target.rerun ?? `harness judge merge ${target.pr}`,
  };
  const { repo } = scope;
  if (!(await localFlagOn(context.deps.fs, root, TICKET_CLOSE_FLAG))) {
    return undefined;
  }
  const body = await prBodyOf(context, root, scope);
  const refs = closingReferences(body).map((ref) => ({
    repo: ref.repo ?? repo,
    number: ref.number,
  }));
  return {
    repo,
    refs: uniqueRefs(refs),
    idea:
      idea === undefined
        ? undefined
        : await ideaPlanOf(context, root, scope, idea),
  };
}

type Settled = "closed" | "already" | Unclosed;

function unclosedOf(
  ref: TicketRef,
  title: string | undefined,
  reason: string,
): Unclosed {
  return {
    url: urlOf(ref),
    ...(title === undefined ? {} : { title }),
    reason,
    command: closeCommand(ref),
  };
}

function viewOf(stdout: string): { state?: string; title?: string } {
  try {
    const parsed = JSON.parse(stdout) as { state?: unknown; title?: unknown };
    return {
      ...(typeof parsed.state === "string" ? { state: parsed.state } : {}),
      ...(typeof parsed.title === "string" ? { title: parsed.title } : {}),
    };
  } catch {
    return {};
  }
}

async function closeOne(
  runner: Runner,
  root: string,
  ref: TicketRef,
): Promise<Settled> {
  const view = await gh(runner, root, [
    "issue",
    "view",
    String(ref.number),
    "--repo",
    ref.repo,
    "--json",
    "state,title",
  ]);
  if (view.code !== 0) {
    return unclosedOf(
      ref,
      undefined,
      `gh could not read it: ${view.stderr.trim()}`,
    );
  }
  const { state, title } = viewOf(view.stdout);
  if (state === undefined) {
    return unclosedOf(ref, title, "gh returned unreadable output for it");
  }
  if (state === "CLOSED") {
    return "already";
  }
  const done = await gh(runner, root, [
    "issue",
    "close",
    String(ref.number),
    "--repo",
    ref.repo,
    "--reason",
    "completed",
  ]);
  return done.code === 0
    ? "closed"
    : unclosedOf(ref, title, `gh could not close it: ${done.stderr.trim()}`);
}

async function outcomeCommandOf(
  context: CommandContext,
  root: string,
  name: string,
  ticket: TicketRef,
): Promise<string> {
  if (!name.startsWith("#")) {
    return `harness outcome record --idea ${name}`;
  }
  let records;
  try {
    records = await new IdeaRepository(
      context.deps.fs,
      context.deps.clock,
      root,
    ).list();
  } catch (error) {
    if (error instanceof IdeaError) {
      return "harness idea list";
    }
    throw error;
  }
  const record = records.find(
    (candidate) =>
      candidate.issue !== undefined &&
      sameTicket(ticket, ticketOf(candidate.issue, DEFAULT_REPOSITORY)),
  );
  return record === undefined
    ? "harness idea list"
    : `harness outcome record --idea ${record.number}`;
}

export async function closeTickets(
  context: CommandContext,
  root: string,
  plan: TicketPlan,
): Promise<TicketOutcome> {
  const closed: string[] = [];
  const leftOpen: LeftOpen[] = [];
  const unclosed: Unclosed[] = [];
  for (const ref of plan.refs) {
    if (plan.idea !== undefined && sameTicket(ref, plan.idea.ticket)) {
      leftOpen.push({
        url: urlOf(ref),
        command: await outcomeCommandOf(context, root, plan.idea.name, ref),
      });
      continue;
    }
    const settled = await closeOne(context.deps.runner, root, ref);
    if (settled === "closed") {
      closed.push(urlOf(ref));
    } else if (settled !== "already") {
      unclosed.push(settled);
    }
  }
  return { closed, leftOpen, unclosed };
}
