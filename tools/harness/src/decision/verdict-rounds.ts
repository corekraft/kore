import { DecisionError } from "./decision.js";
import { parseVerdict, type Verdict } from "./markers.js";
import type { IssueComment } from "./verdict-ports.js";

export const MAX_CHALLENGER_ROUNDS = 2;

export interface RoundPorts {
  readonly comments: (issue: number) => Promise<readonly IssueComment[]>;
  readonly supersededBy: (issue: number) => Promise<readonly number[]>;
}

interface Given {
  readonly round: string;
  readonly verdict: Verdict;
  readonly url: string;
}

async function chainOf(ports: RoundPorts, issue: number): Promise<number[]> {
  const chain = [issue];
  for (const brief of chain) {
    for (const earlier of await ports.supersededBy(brief)) {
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
    const verdict = parseVerdict(body)?.verdict;
    return verdict === undefined || verdict.brief !== issue
      ? []
      : [{ round: `${issue}:${verdict.digest}`, verdict, url }];
  });
}

export async function refuseThirdRound(
  ports: RoundPorts,
  issue: number,
  digest: string,
): Promise<void> {
  const given: Given[] = [];
  for (const brief of await chainOf(ports, issue)) {
    given.push(...(await verdictsOn(ports, brief)));
  }
  const rounds = new Set(given.map((entry) => entry.round));
  const latest = given.at(-1);
  if (
    latest === undefined ||
    rounds.size < MAX_CHALLENGER_ROUNDS ||
    rounds.has(`${issue}:${digest}`)
  ) {
    return;
  }
  const oneWay = given.findLast(
    (entry) =>
      entry.round === latest.round &&
      (entry.verdict.door === "one-way" || entry.verdict.escalates),
  );
  const stands = oneWay ?? latest;
  throw new DecisionError(
    `Brief #${issue} has had ${rounds.size} challenger rounds, counting the briefs it supersedes, and ${MAX_CHALLENGER_ROUNDS} is the most, so nothing is posted. The latest round said ${oneWay === undefined ? "two-way" : "one-way"}, at ${stands.url}. Do not argue the door type again. This brief text has no verdict of its own, so it routes one-way to the owner; run no further command.`,
  );
}
