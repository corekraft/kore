import { tmpdir } from "node:os";
import { LOCAL_ENVIRONMENT, readOverlay } from "../flag/index.js";
import {
  BranchReview,
  classifyLightPath,
  JudgeError,
  LIGHT_PATH_FLAG,
  parseDeclaration,
  SAMPLE_WINDOW_DAYS,
  type LightSamplePorts,
  type ReviewPorts,
  type SampledMerge,
  type SampleReview,
} from "../judge/index.js";
import type { CommandContext } from "../runtime/index.js";
import { openJudgeLedger } from "./judge-shared.js";
import {
  dayOf,
  readDayWindows,
  type ListWindow,
} from "./decision-two-way-digest-windows.js";
import {
  BREAK_TITLE,
  BreakFiler,
  FLAG_OFF_QUERY,
} from "./review-sample-break.js";
import { sessionReviewPorts } from "./review-run-io.js";

const DAY_MS = 24 * 60 * 60 * 1000;
const LABEL = "light-sample:";

function firstUrl(listed: string): string | undefined {
  return (JSON.parse(listed) as { url: string }[])[0]?.url;
}
const LIST_LIMIT = 500;

type Ledger = Awaited<ReturnType<typeof openJudgeLedger>>;
type Gh = (...args: string[]) => Promise<string>;

interface Listed {
  readonly number: number;
  readonly title: string;
  readonly url: string;
  readonly mergedAt: string;
  readonly body: string;
  readonly files: readonly { readonly path: string }[];
}

function isLight(merge: Listed): boolean {
  const declared = parseDeclaration(merge.body);
  return (
    declared.ok &&
    classifyLightPath({
      flagOn: true,
      pattern: declared.pattern,
      changedPaths: merge.files.map((file) => file.path),
      flagValueEdits: [],
      loopChallengeRequested: false,
    }).light
  );
}

function listingOf(gh: Gh): ListWindow<Listed> {
  return async (from, to) => {
    const entries: Listed[] = JSON.parse(
      await gh(
        "pr",
        "list",
        "--state",
        "merged",
        "--search",
        `merged:${from}..${to}`,
        "--limit",
        String(LIST_LIMIT),
        "--json",
        "number,title,url,mergedAt,body,files",
      ),
    );
    return { entries, full: entries.length >= LIST_LIMIT };
  };
}

async function listMerges(
  gh: Gh,
  now: Date,
  ledger: Ledger,
): Promise<SampledMerge[]> {
  const since = new Date(now.getTime() - SAMPLE_WINDOW_DAYS * DAY_MS);
  const listed = await readDayWindows(
    dayOf(since.getTime()),
    dayOf(now.getTime()),
    listingOf(gh),
    (day, count) =>
      `gh pr list printed ${count} merged pull requests on ${day}, the most one listing reads, so the rule-break rate would be measured on part of that day. Raise LIST_LIMIT in tools/harness/src/cli/review-sample-io.ts, then run the sample again.`,
  );
  if (typeof listed === "string") {
    throw new JudgeError(listed);
  }
  const { events } = await ledger.list({ kind: "review.run" });
  const verdicts = new Map(
    events.flatMap((event) =>
      event.label?.startsWith(LABEL)
        ? [
            [
              Number(event.label.slice(LABEL.length)),
              (event.findings ?? 0) > 0,
            ] as const,
          ]
        : [],
    ),
  );
  return listed.filter(isLight).map((merge) => ({
    pr: merge.number,
    title: merge.title,
    url: merge.url,
    mergedAt: new Date(merge.mergedAt),
    ruleBreak: verdicts.get(merge.number),
  }));
}

async function reviewMerge(
  pr: number,
  gh: Gh,
  session: ReviewPorts,
  record: (findings: number) => Promise<void>,
): Promise<SampleReview> {
  const head = (
    await gh(
      "pr",
      "view",
      String(pr),
      "--json",
      "headRefOid",
      "--jq",
      ".headRefOid",
    )
  ).trim();
  const diff = await gh("pr", "diff", String(pr));
  const done = await new BranchReview({
    snapshot: async () => ({ head, diff }),
    spawn: (name, brief) => session.spawn(name, brief),
    wait: (name) => session.wait(name),
    read: (name) => session.read(name),
    close: (name) => session.close(name),
    record: (_head, findings) => record(findings),
  }).run();
  return { ruleBreak: done.findings.length > 0, findings: done.findings };
}

async function recordVerdict(
  ledger: Ledger,
  now: Date,
  pr: number,
  findings: number,
): Promise<void> {
  const event = await ledger.record({
    source: "claude",
    kind: "review.run",
    occurredAt: now.toISOString(),
    number: pr,
    label: `${LABEL}${pr}`,
    stage: "review",
    findings,
  });
  if (!event.ok) {
    throw new JudgeError(
      `The review.run event for ${LABEL}${pr} was rejected: ${event.message} Fix the ledger, then run the sample again.`,
    );
  }
}

function ghOf(context: CommandContext, root: string): Gh {
  return async (...args) => {
    const done = await context.deps.runner.run("gh", args, { cwd: root });
    if (done.code !== 0) {
      throw new JudgeError(
        `\`gh ${args[0] ?? ""}\` failed: ${done.stderr.trim() || "no output"}. Fix that, then run the sample again.`,
      );
    }
    return done.stdout;
  };
}

export async function samplePorts(
  context: CommandContext,
): Promise<LightSamplePorts> {
  const { deps } = context;
  const root = await deps.root();
  const gh = ghOf(context, root);
  const ledger = await openJudgeLedger(context);
  const session = await sessionReviewPorts(context);
  const filer = new BreakFiler(deps.runner, deps.fs, root, tmpdir(), deps.env);
  return {
    merges: () => listMerges(gh, deps.clock.now(), ledger),
    review: (pr) =>
      reviewMerge(pr, gh, session, (findings) =>
        recordVerdict(ledger, deps.clock.now(), pr, findings),
      ),
    lightPathOn: async () =>
      (await readOverlay(deps.fs, root, LOCAL_ENVIRONMENT)).features[
        LIGHT_PATH_FLAG
      ] === true,
    openIssue: async () =>
      firstUrl(
        await gh(
          "issue",
          "list",
          "--state",
          "open",
          "--search",
          `${BREAK_TITLE} in:title`,
          "--json",
          "url",
        ),
      ),
    fileIssue: (found, measure) => filer.fileIssue(found, measure),
    openFlagOff: async () =>
      firstUrl(
        await gh(
          "pr",
          "list",
          "--state",
          "open",
          "--search",
          `${FLAG_OFF_QUERY} in:title`,
          "--json",
          "url",
        ),
      ),
    turnOff: (issue) => filer.turnOff(issue),
  };
}
