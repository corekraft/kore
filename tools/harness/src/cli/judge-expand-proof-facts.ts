import { outcomeSection } from "../idea/index.js";
import { JudgeError } from "../judge/index.js";

export type Api = (args: readonly string[]) => Promise<string>;

type Obj = Record<string, unknown>;
type Row = readonly [status: string, file: string, patch: string];

const MAIN = "main";
const CHECK = "check";
const CI_APP = "github-actions";
const CATALOG = "infra/catalog/flags.yaml";
const IDEAS = "docs/ideas";
const RAW = "Accept: application/vnd.github.raw";
const FILES_JQ = '.[] | [.status, .filename, (.patch // "")] | @json';
const IDEA_FILES_JQ = '.[] | select(.type == "file") | .path';
const NAME = /"name"\s*:\s*"([^"]+)"/;
const FIELD = /^- ([A-Za-z]+):\s*(.*)$/;

const rerun = (pr: number) =>
  `Then rerun \`harness judge expand-proof ${pr}\`.`;

function unreadable(what: string, pr: number): JudgeError {
  return new JudgeError(
    `gh returned unreadable output for ${what} of expand PR #${pr}. Check \`gh auth status\`, then rerun \`harness judge expand-proof ${pr}\`.`,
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
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    throw unreadable(what, pr);
  }
  return value as Obj;
}

function listOf(value: unknown, what: string, pr: number): Obj[] {
  if (!Array.isArray(value)) {
    throw unreadable(what, pr);
  }
  return value as Obj[];
}

function linesOf(text: string): string[] {
  return text.split("\n").filter((line) => line !== "");
}

function rowOf(line: string, pr: number): Row {
  const row = parseJson(line, "the changed files", pr);
  const ok =
    Array.isArray(row) &&
    row.length === 3 &&
    row.every((cell) => typeof cell === "string");
  if (!ok) {
    throw unreadable("the changed files", pr);
  }
  return row as unknown as Row;
}

function namesOn(lines: readonly string[], sign: "+" | "-"): string[] {
  return lines
    .filter((line) => line.startsWith(sign))
    .flatMap((line) => NAME.exec(line)?.[1] ?? []);
}

function flagsAdded(patch: string): string[] | undefined {
  if (patch === "") {
    return undefined;
  }
  const lines = patch.split("\n");
  const removed = namesOn(lines, "-");
  return namesOn(lines, "+").filter((name) => !removed.includes(name));
}

function fieldsOf(section: string): Map<string, string> {
  const fields = new Map<string, string>();
  for (const line of section.split("\n")) {
    const match = FIELD.exec(line);
    if (match?.[1] !== undefined && !fields.has(match[1])) {
      fields.set(match[1], (match[2] ?? "").trim());
    }
  }
  return fields;
}

async function verifiedFlags(api: Api, repo: string): Promise<Set<string>> {
  const paths = linesOf(
    await api([
      "api",
      `repos/${repo}/contents/${IDEAS}?ref=${MAIN}`,
      "--jq",
      IDEA_FILES_JQ,
    ]),
  );
  const found = new Set<string>();
  for (const path of paths) {
    const text = await api([
      "api",
      "-H",
      RAW,
      `repos/${repo}/contents/${path}?ref=${MAIN}`,
    ]);
    const section = outcomeSection(text);
    const fields =
      section === undefined ? new Map<string, string>() : fieldsOf(section);
    const flag = fields.get("Flag");
    if (
      flag !== undefined &&
      fields.get("Kind") === "verification" &&
      fields.get("Result") === "confirmed" &&
      fields.get("Environment") === "local"
    ) {
      found.add(flag);
    }
  }
  return found;
}

async function onMain(api: Api, repo: string, file: string): Promise<boolean> {
  try {
    await api([
      "api",
      `repos/${repo}/contents/${file}?ref=${MAIN}`,
      "--jq",
      ".path",
    ]);
    return true;
  } catch {
    return false;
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
  const sha =
    typeof merge === "object" && merge !== null
      ? (merge as Obj)["oid"]
      : undefined;
  const merged = view["state"] === "MERGED" && view["baseRefName"] === MAIN;
  return merged && typeof sha === "string" ? sha : undefined;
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
  ).filter(
    (run) =>
      run["name"] === CHECK &&
      (run["app"] as Obj | undefined)?.["slug"] === CI_APP,
  );
  if (runs.length === 0) {
    return [
      `no check run named ${CHECK} from ${CI_APP} ran on merge commit ${sha} of expand PR #${pr}; rerun the check on main. ${rerun(pr)}`,
    ];
  }
  return runs.some((run) => run["conclusion"] !== "success")
    ? [
        `the check run named ${CHECK} on merge commit ${sha} of expand PR #${pr} did not succeed; fix it on main. ${rerun(pr)}`,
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
        `${file}, added by expand PR #${pr}, is not on main, or GitHub cannot read it there; merge the PR into main first. ${rerun(pr)}`,
      );
    }
  }
  return refusals;
}

async function flagRefusals(
  api: Api,
  repo: string,
  rows: readonly Row[],
  pr: number,
): Promise<string[]> {
  const catalog = rows.find(([, file]) => file === CATALOG);
  if (catalog === undefined) {
    return [];
  }
  const added = flagsAdded(catalog[2]);
  if (added === undefined) {
    return [
      `GitHub gave no diff for ${CATALOG} in expand PR #${pr}, so its new flags cannot be read. ${rerun(pr)}`,
    ];
  }
  if (added.length === 0) {
    return [];
  }
  const verified = await verifiedFlags(api, repo);
  return added
    .filter((flag) => !verified.has(flag))
    .map(
      (flag) =>
        `${flag}, added to the flag catalog by expand PR #${pr}, has no confirmed local verification outcome recorded on main; record one in an idea record (Kind: verification, Result: confirmed, Environment: local), merge it, then rerun \`harness judge expand-proof ${pr}\`.`,
    );
}

export async function expandProofRefusals(
  api: Api,
  repo: string,
  pr: number,
): Promise<string[]> {
  const sha = await mergeCommitOf(api, repo, pr);
  if (sha === undefined) {
    return [
      `expand PR #${pr} is not merged into main, so it proves nothing yet; merge it into main. ${rerun(pr)}`,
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
    ...(await flagRefusals(api, repo, rows, pr)),
  ];
}
