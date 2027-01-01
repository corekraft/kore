import { join } from "node:path";
import type { CliDeps, Clock, FileSystem, Runner } from "../runtime/index.js";
import type { Outcome } from "./publish.js";
import {
  acceptRunText,
  answerWithRunsOf,
  unreadRunsOf,
  verdictsOf,
  type Run,
  type Unread,
} from "./watch-runs.js";

export const POST_GAP_MS = 240_000;
export const HOLD_FILES = ["cockpit-post.hold", "merge.hold"];
const MINUTE_MS = 60_000;
export const minutes = (ms: number) => `${ms / MINUTE_MS} minutes`;

export interface PostTarget {
  flag: string;
  workflow: string;
  command: string;
  name: string;
  subject: string;
  lockPrefix: string;
  stampFile: string;
}

export const LANE_POST: PostTarget = {
  flag: "undercurrent.cockpit-lane-publish",
  workflow: "cockpit-lane-post.yml",
  command: "lane-publish",
  name: "lane",
  subject: "A lane",
  lockPrefix: "cockpit-lane-post.lock.",
  stampFile: "cockpit-lane-posted-at",
};

export const FACTORY_POST: PostTarget = {
  flag: "undercurrent.cockpit-factory",
  workflow: "cockpit-factory-post.yml",
  command: "factory-publish",
  name: "factory",
  subject: "The factory",
  lockPrefix: "cockpit-factory-post.lock.",
  stampFile: "cockpit-factory-posted-at",
};

export interface PostRuleInput {
  runner: Runner;
  clock: Pick<Clock, "now" | "sleep">;
  fs: Pick<FileSystem, "exists">;
  env: CliDeps["env"];
  lanesDir?: string;
  acceptRun?: readonly number[];
}

const refused = (line: string): Extract<Outcome, { ok: false }> => ({
  ok: false,
  stderr: [`${line}\n`],
});

export type HoldAnswer =
  | Extract<Outcome, { ok: false }>
  | { readonly ok: true; readonly looked: readonly string[] };

function lanesDirectoryOf(input: PostRuleInput): string | undefined {
  if (input.lanesDir !== undefined) {
    return input.lanesDir;
  }
  const home = input.env.HOME;
  return home === undefined || home === "" ? undefined : join(home, "lanes");
}

export async function holdRefusal(input: PostRuleInput): Promise<HoldAnswer> {
  const directory = lanesDirectoryOf(input);
  if (directory === undefined) {
    return refused(
      "Nothing is dispatched: HOME is not set, so the hold files cannot be checked. Set HOME to the home folder of the agent user, then run the command again.",
    );
  }
  const looked: string[] = [];
  for (const name of HOLD_FILES) {
    const path = join(directory, name);
    looked.push(path);
    if (await input.fs.exists(path)) {
      const advice =
        name === "merge.hold"
          ? `Wait until whoever set it removes it, and do not delete it. Then run the command again.`
          : `Remove ${path} when the screen reads again, then run the command again.`;
      return refused(
        `Nothing is dispatched: the hold file ${path} exists. ${advice}`,
      );
    }
  }
  return { ok: true, looked };
}

export function lastPostOf(runs: Run[]): { at: number; run: Run } | undefined {
  let latest: { at: number; run: Run } | undefined;
  for (const run of runs) {
    if (run.createdAt === undefined) {
      continue;
    }
    const at = Date.parse(run.createdAt);
    if (!Number.isNaN(at) && (latest === undefined || at > latest.at)) {
      latest = { at, run };
    }
  }
  return latest;
}

function recentRunRefusal(
  now: Date,
  runs: Run[],
  { name, subject }: PostTarget,
): Outcome | undefined {
  const last = lastPostOf(runs);
  if (last === undefined) {
    return undefined;
  }
  const next = last.at + POST_GAP_MS;
  if (now.getTime() >= next) {
    return undefined;
  }
  return refused(
    `The last ${name} post was at ${last.run.createdAt}. ${subject} posts at most once in ${minutes(POST_GAP_MS)}. Run the command again after ${new Date(next).toISOString()}. See ${last.run.url}.`,
  );
}

function busyRunRefusal(
  listed: Run[],
  { workflow }: PostTarget,
): Outcome | undefined {
  const busy = listed.find((run) => run.status !== "completed");
  return busy === undefined
    ? undefined
    : refused(
        `Nothing is dispatched: the ${workflow} run ${busy.url} is ${busy.status.replace("_", " ")}. Run the command again after it finishes.`,
      );
}

export async function earlierAnswerRefusal(
  input: Pick<PostRuleInput, "runner" | "clock" | "acceptRun">,
  listed: Run[],
  workflow: string,
): Promise<Outcome | undefined> {
  const accepted = input.acceptRun ?? [];
  const unread = unreadRunsOf(listed, undefined).filter(
    (run) => !accepted.includes(run.databaseId),
  );
  let firstUnread: { run: Run; answer: Unread } | undefined;
  for (const run of unread) {
    const captured: string[] = [];
    const answer = await verdictsOf(
      {
        runner: input.runner,
        clock: input.clock,
        stderr: (text) => void captured.push(text),
        mode: "post",
        acceptRun: accepted,
      },
      workflow,
      [run],
    );
    if (typeof answer === "number") {
      return {
        ok: false,
        stderr:
          captured.length > 0
            ? captured
            : [
                `The newest earlier run did not answer 202. Read it with \`gh run list --workflow ${workflow}\`, fix the cause, then run the command again with \`--accept-run ${acceptRunText(accepted, run.databaseId)}\` to dispatch once.\n`,
              ],
      };
    }
    if (answer !== undefined && firstUnread === undefined) {
      firstUnread = { run, answer };
    }
  }
  if (firstUnread !== undefined) {
    const { run, answer } = firstUnread;
    return refused(
      `Nothing is dispatched: the earlier answer is not read: ${answer.unread} Read it with \`${answer.command}\`. When you have read it and fixed the cause, run the command again with \`--accept-run ${acceptRunText(accepted, run.databaseId)}\` to dispatch once.`,
    );
  }
  return undefined;
}

export async function preDispatchRefusal(
  input: Pick<PostRuleInput, "runner" | "clock" | "acceptRun">,
  listed: Run[],
  target: PostTarget,
  now: Date,
): Promise<Outcome | undefined> {
  return (
    busyRunRefusal(listed, target) ??
    recentRunRefusal(now, listed, target) ??
    (await earlierAnswerRefusal(input, listed, target.workflow))
  );
}

export async function sentAnswerRefusal(
  input: Pick<PostRuleInput, "runner" | "clock" | "acceptRun">,
  workflow: string,
  before: number | undefined,
): Promise<Outcome | undefined> {
  const captured: string[] = [];
  const { answer, accepted } = await answerWithRunsOf(
    {
      runner: input.runner,
      clock: input.clock,
      stderr: (text) => void captured.push(text),
      mode: "post",
      ...(input.acceptRun === undefined ? {} : { acceptRun: input.acceptRun }),
    },
    workflow,
    before,
  );
  if (typeof answer === "number") {
    return {
      ok: false,
      stderr:
        captured.length > 0
          ? captured
          : [
              `The post answered other than 202. Read it with \`gh run list --workflow ${workflow}\`, fix the cause, then run the command again.\n`,
            ],
      maybeDispatched: true,
    };
  }
  if (answer !== undefined) {
    const runId = /gh run view (\d+)/.exec(answer.command)?.[1];
    const accept =
      runId === undefined
        ? "--accept-run <run id>"
        : `--accept-run ${acceptRunText(accepted, Number(runId))}`;
    return {
      ok: false,
      stderr: [
        `The answer of the post is not read: ${answer.unread} Read it with \`${answer.command}\`. Do not post again until that answer is read. When you have read it and fixed the cause, run the command again with \`${accept}\` to dispatch once.\n`,
      ],
      maybeDispatched: true,
    };
  }
  return undefined;
}
