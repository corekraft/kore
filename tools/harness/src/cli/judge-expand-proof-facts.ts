import { JudgeError } from "../judge/index.js";

export type Api = (args: readonly string[]) => Promise<string>;

type Obj = Record<string, unknown>;
type Row = readonly [status: string, file: string];

const MAIN = "main";
const CHECK = "check";
const CI_APP = "github-actions";
const NOT_FOUND = /HTTP 404|Not Found/;
const FILES_JQ = ".[] | [.status, .filename] | @json";

const again = (pr: number) => `Then check expand PR #${pr} again.`;

function unreadable(what: string, pr: number): JudgeError {
  return new JudgeError(
    `gh returned unreadable output for ${what} of expand PR #${pr}. Check \`gh auth status\`, then check expand PR #${pr} again.`,
  );
}

function isObj(value: unknown): value is Obj {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isRow(value: unknown): value is Row {
  return (
    Array.isArray(value) &&
    value.length === 2 &&
    value.every((cell) => typeof cell === "string")
  );
}

function parseJson(text: string, what: string, pr: number): unknown {
  try {
    return JSON.parse(text);
  } catch {
    throw unreadable(what, pr);
  }
}

function objectOf(text: string, what: string, pr: number): Obj {
  const value = parseJson(text, what, pr);
  if (!isObj(value)) {
    throw unreadable(what, pr);
  }
  return value;
}

function listOf(value: unknown, what: string, pr: number): Obj[] {
  if (!Array.isArray(value)) {
    throw unreadable(what, pr);
  }
  const items: unknown[] = value;
  if (!items.every(isObj)) {
    throw unreadable(what, pr);
  }
  return items;
}

function linesOf(text: string): string[] {
  return text.split("\n").filter((line) => line !== "");
}

function rowOf(line: string, pr: number): Row {
  const row = parseJson(line, "the changed files", pr);
  if (!isRow(row)) {
    throw unreadable("the changed files", pr);
  }
  return row;
}

function encodedPath(file: string): string {
  return file.split("/").map(encodeURIComponent).join("/");
}

async function onMain(api: Api, repo: string, file: string): Promise<boolean> {
  try {
    await api([
      "api",
      `repos/${repo}/contents/${encodedPath(file)}?ref=${MAIN}`,
      "--jq",
      ".path",
    ]);
    return true;
  } catch (error) {
    if (error instanceof Error && NOT_FOUND.test(error.message)) {
      return false;
    }
    throw error;
  }
}

async function mergeCommitOf(
  api: Api,
  repo: string,
  pr: number,
): Promise<string | undefined> {
  const view = objectOf(
    await api([
      "pr",
      "view",
      String(pr),
      "--repo",
      repo,
      "--json",
      "state,baseRefName,mergeCommit",
    ]),
    "the PR",
    pr,
  );
  const merge = view["mergeCommit"];
  const sha = isObj(merge) ? merge["oid"] : undefined;
  const merged = view["state"] === "MERGED" && view["baseRefName"] === MAIN;
  return merged && typeof sha === "string" ? sha : undefined;
}

function isCiRun(run: Obj): boolean {
  const app = run["app"];
  return run["name"] === CHECK && isObj(app) && app["slug"] === CI_APP;
}

async function checkRefusals(
  api: Api,
  repo: string,
  sha: string,
  pr: number,
): Promise<string[]> {
  const runs = listOf(
    objectOf(
      await api([
        "api",
        `repos/${repo}/commits/${sha}/check-runs?check_name=${CHECK}`,
      ]),
      "the check runs",
      pr,
    )["check_runs"],
    "the check runs",
    pr,
  ).filter(isCiRun);
  if (runs.length === 0) {
    return [
      `no check run named ${CHECK} from ${CI_APP} ran on merge commit ${sha} of expand PR #${pr}. If the check workflow's push run on merge commit ${sha} is still running, wait for it to finish, then check expand PR #${pr} again. If no such push run exists, the proof stays refused.`,
    ];
  }
  if (runs.some((run) => typeof run["conclusion"] !== "string")) {
    return [
      `the check run named ${CHECK} on merge commit ${sha} of expand PR #${pr} has not finished; wait for it to finish. ${again(pr)}`,
    ];
  }
  return runs.some((run) => run["conclusion"] !== "success")
    ? [
        `the check run named ${CHECK} on merge commit ${sha} of expand PR #${pr} did not succeed; rerun the failed check on merge commit ${sha}, and the proof stays refused if it fails again.`,
      ]
    : [];
}

async function fileRefusals(
  api: Api,
  repo: string,
  rows: readonly Row[],
  pr: number,
): Promise<string[]> {
  const refusals: string[] = [];
  for (const [status, file] of rows) {
    if (status === "added" && !(await onMain(api, repo, file))) {
      refusals.push(
        `${file}, added by expand PR #${pr}, is not on main: it was removed or renamed after the merge. Restore it on main, then check expand PR #${pr} again.`,
      );
    }
  }
  return refusals;
}

export async function expandProofRefusals(
  api: Api,
  repo: string,
  pr: number,
): Promise<string[]> {
  const sha = await mergeCommitOf(api, repo, pr);
  if (sha === undefined) {
    return [
      `expand PR #${pr} is not merged into main, so it proves nothing yet; merge it into main. ${again(pr)}`,
    ];
  }
  const rows = linesOf(
    await api([
      "api",
      "--paginate",
      `repos/${repo}/pulls/${pr}/files`,
      "--jq",
      FILES_JQ,
    ]),
  ).map((line) => rowOf(line, pr));
  return [
    ...(await checkRefusals(api, repo, sha, pr)),
    ...(await fileRefusals(api, repo, rows, pr)),
  ];
}
