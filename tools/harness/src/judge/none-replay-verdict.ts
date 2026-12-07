export const REPLAY_WINDOW = 300;
export const REPLAY_MIN_MATCHES = 3;

export type ReplayLabel = "fix" | "new-behaviour";
export type ReplayResult = "pass" | "widen" | "fail";

export interface ReplayInput {
  scanned: number;
  matches: readonly number[];
  labels: Readonly<Record<number, ReplayLabel>>;
  reverted: readonly number[];
}

export interface ReplayVerdict {
  result: ReplayResult;
  reasons: string[];
}

function failures({ matches, labels, reverted }: ReplayInput): string[] {
  const unread = matches.flatMap((pr) => {
    const label = labels[pr];
    if (label === undefined) {
      return [
        `pull request ${pr} has no challenger label, so no one has read it`,
      ];
    }
    return label === "new-behaviour"
      ? [`pull request ${pr} adds new behaviour`]
      : [];
  });
  const undone = matches
    .filter((pr) => reverted.includes(pr))
    .map((pr) => `pull request ${pr} was undone by a revert`);
  return [...unread, ...undone];
}

function widenings({ scanned, matches }: ReplayInput): string[] {
  return [
    ...(scanned < REPLAY_WINDOW
      ? [
          `only ${scanned} merged pull requests were read; the window is ${REPLAY_WINDOW}, so widen the range`,
        ]
      : []),
    ...(matches.length < REPLAY_MIN_MATCHES
      ? [
          `only ${matches.length} matches; the rule needs ${REPLAY_MIN_MATCHES}, so widen the range`,
        ]
      : []),
  ];
}

export function replayVerdict(input: ReplayInput): ReplayVerdict {
  const fails = failures(input);
  const widens = widenings(input);
  const reasons = [...fails, ...widens];
  if (fails.length > 0) {
    return { result: "fail", reasons };
  }
  return widens.length > 0
    ? { result: "widen", reasons }
    : { result: "pass", reasons: [] };
}
