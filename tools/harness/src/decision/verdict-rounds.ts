import { DecisionError } from "./decision.js";
import { parseVerdict, type Verdict } from "./markers.js";
import { unreadableVerdicts } from "./two-way-check.js";
import type { IssueComment } from "./verdict-ports.js";

export const MAX_CHALLENGER_ROUNDS = 2;

export interface RoundPorts {
  readonly comments: (issue: number) => Promise<readonly IssueComment[]>;
  readonly supersededBriefs: (issue: number) => Promise<readonly number[]>;
}

interface Given {
  readonly round: string;
  readonly verdict: Verdict;
  readonly url: string;
  readonly brief: number;
  readonly session: string;
  readonly body: string;
}

async function chainOf(ports: RoundPorts, issue: number): Promise<number[]> {
  const chain = [issue];
  for (const brief of chain) {
    for (const earlier of await ports.supersededBriefs(brief)) {
      if (!chain.includes(earlier)) {
        chain.push(earlier);
      }
    }
  }
  return chain.reverse();
}

async function verdictsOn(ports: RoundPorts, issue: number): Promise<Given[]> {
  const comments = await ports.comments(issue);
  return comments.flatMap(({ body, url }) => {
    const read = parseVerdict(body);
    if (read === undefined || read.verdict.brief !== issue) {
      return [];
    }
    const { verdict, writer } = read;
    const round = `${issue}:${verdict.digest}`;
    return [
      { round, verdict, url, brief: issue, session: writer.session, body },
    ];
  });
}

function postedOrder({ url }: Given): number {
  return Number(/#issuecomment-(\d+)$/.exec(url)?.[1] ?? 0);
}

async function givenAlong(ports: RoundPorts, issue: number): Promise<Given[]> {
  const given: Given[] = [];
  for (const brief of await chainOf(ports, issue)) {
    given.push(...(await verdictsOn(ports, brief)));
  }
  return given.toSorted((a, b) => postedOrder(a) - postedOrder(b));
}

export async function hasOwnVerdict(
  ports: RoundPorts,
  issue: number,
): Promise<boolean> {
  return (await verdictsOn(ports, issue)).length > 0;
}

export async function currentVerdicts(
  ports: RoundPorts,
  issue: number,
  digest: string,
): Promise<string[]> {
  return (await verdictsOn(ports, issue))
    .filter((given) => given.round === `${issue}:${digest}`)
    .map((given) => given.body);
}

export async function unreadableAlong(
  ports: RoundPorts,
  issue: number,
): Promise<string[]> {
  const earlier = (await chainOf(ports, issue)).filter(
    (brief) => brief !== issue,
  );
  const bodies: string[] = [];
  for (const brief of earlier) {
    const comments = await ports.comments(brief);
    bodies.push(...unreadableVerdicts(comments.map(({ body }) => body)));
  }
  return bodies;
}

export async function latestRound(
  ports: RoundPorts,
  issue: number,
): Promise<{ brief: number; session: string; body: string }[]> {
  const given = await givenAlong(ports, issue);
  const last = given.at(-1)?.round;
  return given
    .filter((entry) => entry.round === last)
    .map(({ brief, session, body }) => ({ brief, session, body }));
}

function spent(
  given: readonly Given[],
  issue: number,
  digest: string,
): boolean {
  const rounds = new Set(given.map((entry) => entry.round));
  return (
    rounds.size >= MAX_CHALLENGER_ROUNDS && !rounds.has(`${issue}:${digest}`)
  );
}

export async function pastRoundCap(
  ports: RoundPorts,
  issue: number,
  digest: string,
): Promise<boolean> {
  const given = await givenAlong(ports, issue);
  const rounds = new Set(given.map((entry) => entry.round));
  return (
    rounds.size >= MAX_CHALLENGER_ROUNDS &&
    given.at(-1)?.round !== `${issue}:${digest}`
  );
}

export async function refuseThirdRound(
  ports: RoundPorts,
  issue: number,
  digest: string,
): Promise<void> {
  const given = await givenAlong(ports, issue);
  const latest = given.at(-1);
  if (latest === undefined || !spent(given, issue, digest)) {
    return;
  }
  const rounds = new Set(given.map((entry) => entry.round));
  const oneWay = given.findLast(
    (entry) =>
      entry.round === latest.round &&
      (entry.verdict.door === "one-way" || entry.verdict.escalates),
  );
  const stands = oneWay ?? latest;
  throw new DecisionError(
    `Brief #${issue} has had ${rounds.size} challenger rounds, counting the briefs it supersedes, and ${MAX_CHALLENGER_ROUNDS} is the most, so nothing is posted. The latest round said ${oneWay === undefined ? "two-way" : "one-way"}, at ${stands.url}, and that verdict stands: do not argue the door type again. decision inbox, decision default and decision answer route this brief by that round, so run no further command.`,
  );
}
