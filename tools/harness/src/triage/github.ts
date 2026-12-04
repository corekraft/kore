import type { Runner } from "../runtime/index.js";
import { TriageError } from "./error.js";
import { NEEDS_TRIAGE, type TriageIssue } from "./plan.js";
import type { TriagePorts } from "./run.js";

const LIST_LIMIT = 1000;
const ISSUES = "repos/{owner}/{repo}/issues";

interface Listed {
  number: number;
  title: string;
  body: string;
  labels: { name: string }[];
}

function parse<T>(stdout: string, what: string): T {
  try {
    return JSON.parse(stdout) as T;
  } catch {
    throw new TriageError(
      `gh returned unreadable output for the ${what}; rerun triage run.`,
    );
  }
}

type Gh = (args: string[], input?: string) => Promise<string>;

function ghIn(runner: Runner, root: string): Gh {
  return async (args, input) => {
    const done = await runner.run("gh", args, {
      cwd: root,
      ...(input === undefined ? {} : { input }),
    });
    if (done.code !== 0) {
      throw new TriageError(
        `gh ${args.slice(0, 3).join(" ")} failed: ${done.stderr.trim()}. Check gh auth status, then rerun triage run.`,
      );
    }
    return done.stdout;
  };
}

function readsOf(
  gh: Gh,
): Pick<TriagePorts, "issues" | "comments" | "blockers"> {
  return {
    async issues(): Promise<TriageIssue[]> {
      const listed = parse<Listed[]>(
        await gh([
          "issue",
          "list",
          "--state",
          "open",
          "--label",
          NEEDS_TRIAGE,
          "--limit",
          String(LIST_LIMIT),
          "--json",
          "number,title,body,labels",
        ]),
        "issue list",
      );
      if (listed.length >= LIST_LIMIT) {
        throw new TriageError(
          `gh listed ${LIST_LIMIT} issues, the most one read takes, so some may be missing; nothing is changed. Triage some of them by hand until fewer than ${LIST_LIMIT} carry ${NEEDS_TRIAGE}, then rerun triage run.`,
        );
      }
      return listed.map((issue) => ({
        ...issue,
        labels: issue.labels.map((label) => label.name),
      }));
    },
    async comments(issue) {
      const view = parse<{ comments: { body: string }[] }>(
        await gh(["issue", "view", String(issue), "--json", "comments"]),
        "comments",
      );
      return view.comments.map((comment) => comment.body);
    },
    async blockers(issue) {
      const listed = await gh([
        "api",
        "--paginate",
        `${ISSUES}/${issue}/dependencies/blocked_by`,
        "--jq",
        ".[].number",
      ]);
      return listed.split("\n").filter(Boolean).map(Number);
    },
  };
}

export function githubTriagePorts(runner: Runner, root: string): TriagePorts {
  const gh = ghIn(runner, root);
  return {
    ...readsOf(gh),
    async link(issue, blocker) {
      const id = (
        await gh(["api", `${ISSUES}/${blocker}`, "--jq", ".id"])
      ).trim();
      await gh([
        "api",
        "--method",
        "POST",
        `${ISSUES}/${issue}/dependencies/blocked_by`,
        "-F",
        `issue_id=${id}`,
      ]);
    },
    async comment(issue, body) {
      await gh(["issue", "comment", String(issue), "--body-file", "-"], body);
    },
    async relabel(issue, add, remove) {
      await gh([
        "issue",
        "edit",
        String(issue),
        ...add.flatMap((label) => ["--add-label", label]),
        ...remove.flatMap((label) => ["--remove-label", label]),
      ]);
    },
  };
}
