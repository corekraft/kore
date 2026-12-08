import { briefDigest, parseWriterMarker } from "./markers.js";
import {
  currentVerdicts,
  hasOwnVerdict,
  latestRound,
  pastRoundCap,
  unreadableAlong,
  type RoundPorts,
} from "./verdict-rounds.js";

export interface CarryPorts extends RoundPorts {
  readonly body: (issue: number) => Promise<string>;
}

export interface Carried {
  readonly from: number;
  readonly verdicts: readonly string[];
  readonly unreadable?: readonly string[];
  readonly spent?: true;
}

export type CarriedOf = (
  issue: number,
) => Promise<{ value: Carried | undefined } | { error: string }>;

export async function carriedRound(
  ports: CarryPorts,
  issue: number,
  unreadableOn = false,
): Promise<Carried | undefined> {
  const digest = briefDigest(await ports.body(issue));
  const unreadable = unreadableOn ? await unreadableAlong(ports, issue) : [];
  const spent = await pastRoundCap(ports, issue, digest);
  const ownRound =
    !spent &&
    ((await ports.supersededBriefs(issue)).length === 0 ||
      (await hasOwnVerdict(ports, issue)));
  if (ownRound) {
    return unreadable.length === 0
      ? undefined
      : {
          from: issue,
          verdicts: await currentVerdicts(ports, issue, digest),
          unreadable,
        };
  }
  const round = await latestRound(ports, issue);
  const from = round[0]?.brief;
  if (from === undefined) {
    return unreadable.length === 0
      ? undefined
      : { from: issue, verdicts: [], unreadable };
  }
  const author = parseWriterMarker(await ports.body(from))?.session;
  return {
    from,
    verdicts: round
      .filter((given) => given.session !== author)
      .map((given) => given.body),
    ...(unreadable.length > 0 && { unreadable }),
    ...(spent && { spent }),
  };
}
