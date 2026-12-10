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
