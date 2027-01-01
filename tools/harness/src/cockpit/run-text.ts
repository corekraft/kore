import { LANE } from "./lane-record.js";

const COMMANDS: Record<string, string> = {
  "cockpit-factory-post.yml": "factory-publish",
  "cockpit-lane-post.yml": "lane-publish",
};

export const RUN_NAMES: Record<string, string> = {
  "cockpit-lane-post.yml": `cockpit-lane-post ${LANE}`,
};

export interface Run {
  databaseId: number;
  status: string;
  conclusion: string;
  url: string;
  displayTitle: string;
  createdAt?: string;
}

export interface Unread {
  unread: string;
  command: string;
  retry?: string | undefined;
}

export type Answer = number | Unread | undefined;

function otherLaneOf(workflow: string, title = ""): string | undefined {
  const own = RUN_NAMES[workflow];
  const bare = `${workflow.replace(".yml", "")} `;
  return own !== undefined && title !== own && title.startsWith(bare)
    ? title.slice(bare.length)
    : undefined;
}

export function handPostOf(
  workflow: string,
  title?: string,
  runId?: number,
): string {
  const lane = otherLaneOf(workflow, title);
  if (lane !== undefined) {
    return `have the lane \`${lane}\` post again`;
  }
  const accept = runId === undefined ? "" : ` --accept-run ${runId}`;
  return `post once by hand with \`harness cockpit ${COMMANDS[workflow]}${accept}\``;
}

export function acceptRunText(
  accepted: readonly number[] | undefined,
  runId: number,
): string {
  const ids: number[] = [];
  for (const id of [...(accepted ?? []), runId]) {
    if (!ids.includes(id)) {
      ids.push(id);
    }
  }
  return ids.join(",");
}

export function newestAcceptedOf(
  accepted: readonly number[] | undefined,
  runs: Run[],
): number[] {
  if (accepted === undefined) {
    return [];
  }
  const newest = new Map<string, number>();
  for (const run of runs) {
    const title = run.displayTitle ?? "";
    const latest = newest.get(title);
    if (latest === undefined || run.databaseId > latest) {
      newest.set(title, run.databaseId);
    }
  }
  const newestIds = new Set(newest.values());
  return accepted.filter((id) => newestIds.has(id));
}

export function unreadRunsOf(runs: Run[], after: number | undefined): Run[] {
  if (after !== undefined) {
    return runs.filter((run) => run.databaseId > after);
  }
  return runs.filter(({ displayTitle }, at) => {
    const title = displayTitle ?? "";
    return (
      runs.findIndex((each) => (each.displayTitle ?? "") === title) === at &&
      (at === 0 || title.includes(" "))
    );
  });
}
