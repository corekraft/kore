import type { Runner } from "../runtime/index.js";
import {
  dispatchedMainRunListArgs,
  FULL_JOB,
  fullRunListArgs,
  viewArgs,
} from "./full-run-args.js";
import {
  CHECK_WORKFLOW,
  redRunsOf,
  repairsOf,
  type PushRun,
  type RedRun,
} from "./main-red.js";

const PAGE = 100;

export type MainRedRead =
  { ok: true; red: RedRun[] } | { ok: false; error: string };

export class ReadError extends Error {}

type Row = Record<string, unknown>;

const isRow = (value: unknown): value is Row =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const asRow = (value: unknown): Row => (isRow(value) ? value : {});

function rowsOf(value: unknown, what: string): Row[] {
  if (!Array.isArray(value)) {
    throw new ReadError(`gh could not ${what}: its output is not a list.`);
  }
  return value.filter(isRow);
}

async function ghJson(
  runner: Runner,
  root: string,
  args: readonly string[],
  what: string,
): Promise<unknown> {
  const done = await runner.run("gh", args, { cwd: root });
  if (done.code !== 0) {
    throw new ReadError(
      `gh could not ${what}: ${done.stderr.trim()}. Check \`gh auth status\`, then rerun the command.`,
    );
  }
  try {
    return JSON.parse(done.stdout) as unknown;
  } catch {
    throw new ReadError(`gh could not ${what}: it printed no JSON.`);
  }
}

function pushRunOf(row: Row): PushRun {
  return {
    id: Number(row.id),
    status: String(row.status),
    conclusion: typeof row.conclusion === "string" ? row.conclusion : null,
    headSha: String(row.head_sha),
    url: String(row.html_url),
    attempt: Number(row.run_attempt),
  };
}

async function pushRuns(
  runner: Runner,
  root: string,
  repo: string,
): Promise<PushRun[]> {
  const what = `list the push runs of ${CHECK_WORKFLOW} on main`;
  const path = `repos/${repo}/actions/workflows/${CHECK_WORKFLOW}/runs?branch=main&event=push&per_page=${PAGE}&page=1`;
  const answer = asRow(await ghJson(runner, root, ["api", path], what));
  const total = answer["total_count"];
  const rows = rowsOf(answer["workflow_runs"], what);
  if (typeof total !== "number" || rows.length < Math.min(PAGE, total)) {
    throw new ReadError(
      `GitHub reports ${String(total)} push runs of ${CHECK_WORKFLOW} on main, but the page holds ${rows.length}, so the red state cannot be read in full. Rerun the command, then check the listing with \`gh run list --workflow ${CHECK_WORKFLOW} --branch main --event push\`.`,
    );
  }
  return rows.map(pushRunOf);
}

export async function fullRunPassed(
  runner: Runner,
  root: string,
  repo: string,
  head: string,
): Promise<boolean> {
  const listed = rowsOf(
    await ghJson(runner, root, fullRunListArgs(repo), "list the full runs"),
    "list the full runs",
  );
  const own = listed.find((row) => row["headSha"] === head);
  if (own === undefined) {
    return false;
  }
  const id = Number(own["databaseId"]);
  const what = `view full run ${id}`;
  const view = asRow(await ghJson(runner, root, viewArgs(repo, id), what));
  return rowsOf(view["jobs"], what).some(
    (job) => job["name"] === FULL_JOB && job["conclusion"] === "success",
  );
}

async function repairClears(
  runner: Runner,
  root: string,
  repo: string,
  failed: readonly number[],
): Promise<Set<number>> {
  const cleared = new Set<number>();
  if (failed.length === 0) {
    return cleared;
  }
  const what = "list the merged pull requests of main";
  const pulls = rowsOf(
    await ghJson(
      runner,
      root,
      [
        "pr",
        "list",
        "--repo",
        repo,
        "--state",
        "merged",
        "--base",
        "main",
        "--limit",
        String(PAGE),
        "--json",
        "number,body,headRefOid",
      ],
      what,
    ),
    what,
  );
  for (const pull of pulls) {
    const body = typeof pull["body"] === "string" ? pull["body"] : "";
    const named = repairsOf(body).filter((id) => failed.includes(id));
    const head = String(pull["headRefOid"]);
    if (named.length > 0 && (await fullRunPassed(runner, root, repo, head))) {
      named.forEach((id) => cleared.add(id));
    }
  }
  return cleared;
}

async function atOrAfter(
  runner: Runner,
  root: string,
  repo: string,
  base: string,
  head: string,
): Promise<boolean> {
  const done = await runner.run(
    "gh",
    ["api", `repos/${repo}/compare/${base}...${head}`, "--jq", ".status"],
    { cwd: root },
  );
  return done.code === 0 && ["ahead", "identical"].includes(done.stdout.trim());
}

type Ancestor = (base: string, head: string) => Promise<boolean>;

async function ancestorAsker(
  runner: Runner,
  root: string,
  repo: string,
): Promise<Ancestor> {
  await runner.run("git", ["fetch", "--quiet", "origin", "main"], {
    cwd: root,
  });
  const shallow = await runner.run(
    "git",
    ["rev-parse", "--is-shallow-repository"],
    { cwd: root },
  );
  const localIsFull = shallow.code === 0 && shallow.stdout.trim() === "false";
  const isAncestor = async (base: string, head: string): Promise<boolean> => {
    if (localIsFull) {
      const local = await runner.run(
        "git",
        ["merge-base", "--is-ancestor", base, head],
        { cwd: root },
      );
      if (local.code === 0) {
        return true;
      }
      if (local.code === 1) {
        return false;
      }
    }
    return atOrAfter(runner, root, repo, base, head);
  };
  const asked = new Map<string, Promise<boolean>>();
  return (base, head) => {
    const pair = `${base} ${head}`;
    const answer = asked.get(pair) ?? isAncestor(base, head);
    asked.set(pair, answer);
    return answer;
  };
}

async function dispatchClears(
  runner: Runner,
  root: string,
  repo: string,
  failed: readonly PushRun[],
): Promise<Set<number>> {
  const cleared = new Set<number>();
  if (failed.length === 0) {
    return cleared;
  }
  const what = "list the full runs dispatched on main";
  const passed = rowsOf(
    await ghJson(runner, root, dispatchedMainRunListArgs(repo), what),
    what,
  ).filter(
    (row) => row["status"] === "completed" && row["conclusion"] === "success",
  );
  const ancestor = await ancestorAsker(runner, root, repo);
  for (const run of failed) {
    for (const row of passed) {
      if (await ancestor(run.headSha, String(row["headSha"]))) {
        cleared.add(run.id);
        break;
      }
    }
  }
  return cleared;
}

export async function readMainRed(
  runner: Runner,
  root: string,
  repo: string,
): Promise<MainRedRead> {
  try {
    const red = redRunsOf(await pushRuns(runner, root, repo));
    const failed = red
      .filter((entry) => entry.reason !== "running")
      .map((entry) => entry.run);
    const cleared = new Set([
      ...(await repairClears(
        runner,
        root,
        repo,
        failed.map((run) => run.id),
      )),
      ...(await dispatchClears(runner, root, repo, failed)),
    ]);
    return {
      ok: true,
      red: red.filter((entry) => !cleared.has(entry.run.id)),
    };
  } catch (error) {
    if (error instanceof ReadError) {
      return { ok: false, error: error.message };
    }
    throw error;
  }
}
