import { judgeLaunch, writerLaunch, type Launch } from "./idea-run.js";
import { judgeReadRule } from "./judge-read-rule.js";
import type { TickPorts } from "./tick.js";

const PREFIX = "ticket-";

const LIVE_PROOF_LABEL = "live-proof";

export type Queue = Awaited<ReturnType<TickPorts["queue"]>>;
export type QueuedIdea = Extract<Queue[number], { kind: "idea" }>;
type Titles = Pick<TickPorts, "issueTitle">;

export const ticketKey = (issue: number): string => `${PREFIX}${issue}`;

export const isTicketKey = (key: string): boolean => key.startsWith(PREFIX);

export const ticketWriterBrief = (issue: number, title: string): string =>
  `Work issue #${issue}: ${title}. Read the issue, follow writer.md, and deliver it as one pull request that says \`Refs #${issue}\`. Do not merge.`;

export const ticketJudgeBrief = (
  pr: number,
  issue: number,
  title: string,
): string =>
  `Judge PR #${pr} for issue #${issue} (${title}): run the precheck, then approve and merge it, or send it back with the reason. ${judgeReadRule(pr)}`;

export async function workedItems(
  queue: Queue,
  ports: Pick<TickPorts, "ticketsOn">,
  only?: string,
): Promise<QueuedIdea[]> {
  const items = await allItems(queue, ports);
  return items.filter((item) => only === undefined || item.idea === only);
}

async function allItems(
  queue: Queue,
  ports: Pick<TickPorts, "ticketsOn">,
): Promise<QueuedIdea[]> {
  const ideas = queue.filter(
    (item): item is QueuedIdea => item.kind === "idea",
  );
  if (
    !queue.some((item) => item.kind === "ticket") ||
    !(await ports.ticketsOn())
  ) {
    return ideas;
  }
  const taken = new Set(ideas.map((i) => i.issue));
  const tickets: QueuedIdea[] = [];
  for (const item of queue) {
    if (
      item.kind === "ticket" &&
      !item.labels.includes(LIVE_PROOF_LABEL) &&
      !taken.has(item.issue)
    ) {
      tickets.push({
        kind: "idea",
        idea: ticketKey(item.issue),
        issue: item.issue,
        since: item.since,
      });
    }
  }
  return [...ideas, ...tickets];
}

export async function writerFor(
  { idea, issue }: Pick<QueuedIdea, "idea" | "issue">,
  ports: Titles,
  model: string | undefined,
  name?: string,
): Promise<Launch> {
  return isTicketKey(idea)
    ? writerLaunch(
        idea,
        issue,
        model,
        name,
        ticketWriterBrief(issue, await ports.issueTitle(issue)),
      )
    : writerLaunch(idea, issue, model, name);
}

export async function judgeFor(
  { idea, issue }: Pick<QueuedIdea, "idea" | "issue">,
  ports: Titles,
  pr: number,
  name: string,
): Promise<Launch> {
  return isTicketKey(idea)
    ? judgeLaunch(
        idea,
        pr,
        issue,
        name,
        ticketJudgeBrief(pr, issue, await ports.issueTitle(issue)),
      )
    : judgeLaunch(idea, pr, issue, name);
}
