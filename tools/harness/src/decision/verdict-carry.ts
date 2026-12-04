import { briefDigest, parseWriterMarker } from "./markers.js";
import {
  hasOwnVerdict,
  latestRound,
  pastRoundCap,
  type RoundPorts,
} from "./verdict-rounds.js";

export interface CarryPorts extends RoundPorts {
  readonly body: (issue: number) => Promise<string>;
}

export interface Carried {
  readonly from: number;
  readonly verdicts: readonly string[];
}

export type CarriedOf = (
  issue: number,
) => Promise<{ value: Carried | undefined } | { error: string }>;

export async function carriedRound(
  ports: CarryPorts,
  issue: number,
): Promise<Carried | undefined> {
  const digest = briefDigest(await ports.body(issue));
  if (
    !(await pastRoundCap(ports, issue, digest)) &&
    ((await ports.supersededBy(issue)).length === 0 ||
      (await hasOwnVerdict(ports, issue)))
  ) {
    return undefined;
  }
  const round = await latestRound(ports, issue);
  const from = round[0]?.brief;
  if (from === undefined) {
    return undefined;
  }
  const author = parseWriterMarker(await ports.body(from))?.session;
  return {
    from,
    verdicts: round
      .filter((given) => given.session !== author)
      .map((given) => given.body),
  };
}
