import { environments, readOverlay } from "../flag/index.js";
import type { FileSystem } from "../runtime/index.js";

const FACTORY_MERGE = "factory-merge";
const LOCAL_ENVIRONMENT = "local";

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
  fs: FileSystem;
  root: string;
  changes: AsyncIterable<CheckChange>;
}

export async function* pullRequestEvents(
  options: EventsOptions,
): AsyncGenerator<CheckEvent> {
  if (!(await factoryMergeOn(options.fs, options.root))) {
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

async function factoryMergeOn(fs: FileSystem, root: string): Promise<boolean> {
  if (!(await environments(fs, root)).includes(LOCAL_ENVIRONMENT)) {
    return false;
  }
  const overlay = await readOverlay(fs, root, LOCAL_ENVIRONMENT);
  return overlay.features[FACTORY_MERGE] === true;
}

function assertStatus(change: CheckChange): void {
  if (!CHECK_STATUSES.includes(change.status)) {
    throw new Error(
      `Check "${change.name}" has status "${change.status}", which is not a check status. Use ${CHECK_STATUSES.join(", ")}. Fix the check feed that sent it.`,
    );
  }
}
