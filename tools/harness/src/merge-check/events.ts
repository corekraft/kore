export const CHECK_STATUSES = ["queued", "in_progress", "completed"] as const;
export type CheckStatus = (typeof CHECK_STATUSES)[number];

export interface CheckChange {
  pullRequests: readonly number[];
  head: string;
  name: string;
  status: CheckStatus;
  conclusion: string | null;
  url: string;
}

export interface CheckEvent {
  pullRequest: number;
  head: string;
  name: string;
  status: CheckStatus;
  conclusion: string | null;
  url: string;
}

export interface EventsOptions {
  pullRequest: number;
  flagOn: boolean;
  changes: AsyncIterable<CheckChange>;
}

export async function* pullRequestEvents(
  options: EventsOptions,
): AsyncGenerator<CheckEvent> {
  if (!options.flagOn) {
    return;
  }
  const lastSeen = new Map<string, { rank: number; state: string }>();
  for await (const change of options.changes) {
    if (!change.pullRequests.includes(options.pullRequest)) {
      continue;
    }
    assertStatus(change);
    const key = JSON.stringify([change.head, change.name, change.url]);
    const state = JSON.stringify([change.status, change.conclusion]);
    const rank = CHECK_STATUSES.indexOf(change.status);
    const previous = lastSeen.get(key);
    if (
      previous !== undefined &&
      (rank < previous.rank || previous.state === state)
    ) {
      continue;
    }
    lastSeen.set(key, { rank, state });
    yield {
      pullRequest: options.pullRequest,
      head: change.head,
      name: change.name,
      status: change.status,
      conclusion: change.conclusion,
      url: change.url,
    };
  }
}

function assertStatus(change: CheckChange): void {
  if (!CHECK_STATUSES.includes(change.status)) {
    throw new Error(
      `Check "${change.name}" has status "${change.status}", which is not a check status. Use ${CHECK_STATUSES.join(", ")}. Fix the check feed that sent it.`,
    );
  }
}
