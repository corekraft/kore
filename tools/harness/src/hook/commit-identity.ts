import type { CommandHelp, Runner } from "../runtime/index.js";
import {
  ALLOWED_LIST_PATH,
  parseAllowList,
  refusals,
  type AllowList,
  type CommitIdentity,
} from "./commit-identity-check.js";
import { hookCommand } from "./io.js";

const LOG_FORMAT = "--format=%h%x00%ae%x00%ce";

export async function readCommits(
  runner: Runner,
  root: string,
  base: string,
  head: string,
): Promise<CommitIdentity[]> {
  const done = await runner.run(
    "git",
    ["log", LOG_FORMAT, `${base}..${head}`],
    { cwd: root },
  );
  if (done.code !== 0) {
    throw new Error(
      `git log could not read ${base}..${head}: ${done.stderr.trim()}. Fix: fetch the full history of the pull request (fetch-depth 0), so both commits are in this checkout, then rerun.`,
    );
  }
  return done.stdout
    .split("\n")
    .filter((line) => line !== "")
    .map((line) => {
      const [short = "", author = "", committer = ""] = line.split("\u0000");
      return { short, author, committer };
    });
}

export async function readAllowList(
  runner: Runner,
  root: string,
  base: string,
  head: string,
): Promise<AllowList> {
  const atBase = await runner.run(
    "git",
    ["show", `${base}:${ALLOWED_LIST_PATH}`],
    { cwd: root },
  );
  if (atBase.code === 0) {
    return parseAllowList(atBase.stdout);
  }
  const atHead = await runner.run(
    "git",
    ["show", `${head}:${ALLOWED_LIST_PATH}`],
    { cwd: root },
  );
  if (atHead.code === 0) {
    return parseAllowList(atHead.stdout);
  }
  throw new Error(
    `No ${ALLOWED_LIST_PATH} at the base ${base} or the head ${head}, so the commits cannot be checked: ${atBase.stderr.trim()}. Fix: add the list to the base branch with the addresses and botSuffixes the project allows, then rerun.`,
  );
}

function commitFlag(
  options: Readonly<Record<string, string | boolean>>,
  name: "base" | "head",
): string {
  const value = options[name];
  if (typeof value !== "string" || value === "") {
    const which =
      name === "base"
        ? "the commit before the pull request's first commit"
        : "the last commit of the pull request";
    throw new Error(
      `No --${name} given. Pass ${which}, for example \`harness hook commit-identity --base <sha> --head <sha> --strict\`.`,
    );
  }
  return value;
}

const help: CommandHelp = {
  purpose:
    "Checks the author and committer of each commit between --base and --head. Each one must be an address on the allowed list, or a GitHub bot address that ends in [bot]@users.noreply.github.com. The list is .github/commit-identities.json, read from the base commit, so a pull request cannot allow its own address. Each refused field prints one line with its short hash, the field, and only the part of the address after the @.",
  when: "The check workflow runs it with --strict on each pull request. Run it by hand with the base and head of a pull request, to see which commit the check would refuse.",
  whenNot:
    "To check what a commit changes, use the other checks of the workflow; this hook reads only the author and committer addresses.",
  flags: {
    base: "The commit before the pull request's first commit. Required.",
    head: "The last commit of the pull request. Required.",
    strict:
      "A fault, such as no git history or no allowed list, exits 1 instead of failing open with 0. A refused commit exits 1 either way.",
  },
  examples: [
    {
      command:
        "harness hook commit-identity --base <sha> --head <sha> --strict",
      shows:
        "each refused author or committer on its own line, with exit 1; nothing and exit 0 when every commit is allowed",
    },
  ],
  exits: [
    {
      code: 0,
      meaning:
        "every commit's author and committer are allowed, or the range has no commits",
    },
    {
      code: 1,
      meaning:
        "a commit's author or committer is refused, with the fix on stderr; or a fault under --strict",
    },
  ],
  effects: {
    kind: "read-only",
    detail:
      "runs git log and git show in the repository and writes nothing. It reads standard input and ignores it, so run it by hand with </dev/null",
  },
  seeAlso: ["hook workflow-permissions", "hook skill-links"],
};

export const commitIdentity = hookCommand(
  "commit-identity",
  "refuse commits whose author or committer is not an allowed address",
  async ({ deps, options }) => {
    const base = commitFlag(options, "base");
    const head = commitFlag(options, "head");
    const root = await deps.root();
    const commits = await readCommits(deps.runner, root, base, head);
    if (commits.length === 0) {
      return {};
    }
    const lines = refusals(
      commits,
      await readAllowList(deps.runner, root, base, head),
    );
    if (lines.length === 0) {
      return {};
    }
    return {
      code: 1,
      stderr: `${lines.join("\n")}\nFix: rewrite each commit above so its author and committer are the project identity, then push. The allowed list is ${ALLOWED_LIST_PATH}, read from the base commit. To see which config sets a local identity, run \`git config --show-origin --get-all user.email\`.\n`,
    };
  },
  {
    flags: { base: "string", head: "string" },
    payload: false,
    help,
  },
);
