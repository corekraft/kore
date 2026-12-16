import type { PrComment, PrView } from "./checks.js";

export const HEAD = "abc1234def5678abc1234def5678abc1234def56";
export const OTHER_HEAD = "fff0000000000000000000000000000000000000";
export const COMMITTED = "2026-11-14T10:00:00Z";
export const REVIEWERS = ["reviewer-bot"];
export const RUN_URL =
  "https://github.com/corekraft/kore/actions/runs/777/job/1";

export const view = (over: Partial<PrView> = {}): PrView => ({
  baseSha: "base0000",
  body: "",
  comments: [],
  headCommittedAt: COMMITTED,
  headSha: HEAD,
  rollup: [],
  ...over,
});

export const review = (
  body: string,
  author = "reviewer-bot",
  createdAt = "2026-11-14T11:00:00Z",
  account: Pick<PrComment, "type" | "appSlug"> = {},
): PrComment => ({ body, author, createdAt, ...account });

export const rollupCheck = (
  name: string,
  status = "COMPLETED",
  conclusion = "SUCCESS",
  url = RUN_URL,
  startedAt = "",
) => ({ name, status, conclusion, url, startedAt });

export const runList = (runs: { id: number; headSha: string }[]) =>
  ok(
    JSON.stringify(
      runs.map((run) => ({
        databaseId: run.id,
        headSha: run.headSha,
        url: `https://github.com/corekraft/kore/actions/runs/${run.id}`,
      })),
    ),
  );

export const runView = (
  jobs: { name: string; conclusion: string }[],
  status = "completed",
) =>
  ok(
    JSON.stringify({
      status,
      url: "https://github.com/corekraft/kore/actions/runs/777",
      jobs,
    }),
  );

export const ok = (stdout: string) => ({ stdout, stderr: "", code: 0 });
