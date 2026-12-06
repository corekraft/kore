import {
  BRIEF_LABEL,
  type DedupePorts,
  type OpenBrief,
  type RoundPorts,
} from "../decision/index.js";
import type { Ledger } from "../ledger/index.js";
import type { CommandContext } from "../runtime/index.js";
import { supersessionEvents } from "./decision-supersessions.js";

type Gh = (
  args: string[],
) => ReturnType<CommandContext["deps"]["runner"]["run"]>;

function linkPorts(gh: Gh): Pick<DedupePorts, "dependentsOf" | "addBlocker"> {
  return {
    async dependentsOf(issue) {
      const done = await gh([
        "api",
        "--paginate",
        `repos/{owner}/{repo}/issues/${issue}/dependencies/blocking`,
        "--jq",
        '.[] | select(.state == "open") | .html_url',
      ]);
      return done.code === 0
        ? { dependents: done.stdout.split("\n").filter((line) => line !== "") }
        : { error: done.stderr.trim() };
    },
    async addBlocker(dependent, blocker) {
      const found = await gh([
        "api",
        `repos/{owner}/{repo}/issues/${blocker}`,
        "--jq",
        ".id",
      ]);
      if (found.code !== 0) {
        return { ok: false, message: found.stderr.trim() };
      }
      const path = new URL(dependent).pathname.slice(1);
      const done = await gh([
        "api",
        "--method",
        "POST",
        `repos/${path}/dependencies/blocked_by`,
        "-F",
        `issue_id=${found.stdout.trim()}`,
      ]);
      return done.code === 0
        ? { ok: true }
        : { ok: false, message: done.stderr.trim() };
    },
  };
}

export function dedupePorts(
  context: CommandContext,
  root: string,
  ledger: Pick<Ledger, "listOfKind">,
): DedupePorts {
  const gh = (args: string[]) =>
    context.deps.runner.run("gh", args, { cwd: root });
  return {
    async supersessionRecorded(number, supersedes) {
      const events = await supersessionEvents(ledger);
      return events.some(
        (event) => event.number === number && event.supersedes === supersedes,
      );
    },
    async openBriefs() {
      const done = await gh([
        "issue",
        "list",
        "--label",
        BRIEF_LABEL,
        "--state",
        "open",
        "--limit",
        "500",
        "--json",
        "number,url,title,body",
      ]);
      const issues = done.code === 0 ? openBriefsOf(done.stdout) : undefined;
      return issues === undefined
        ? {
            error: `The open ${BRIEF_LABEL} issues cannot be listed, so a duplicate brief cannot be ruled out and nothing is filed: ${done.stderr.trim()} Check \`gh auth status\`, then rerun the same command.`,
          }
        : { issues };
    },
    ...linkPorts(gh),
    async closeBrief(number, comment) {
      const issue = String(number);
      const view = await gh(["issue", "view", issue, "--json", "state"]);
      if (view.code !== 0) {
        return { ok: false, message: view.stderr.trim() };
      }
      if (view.stdout.includes('"CLOSED"')) {
        return { ok: true };
      }
      const done = await gh(["issue", "close", issue, "--comment", comment]);
      return done.code === 0
        ? { ok: true }
        : { ok: false, message: done.stderr.trim() };
    },
  };
}

function openBriefsOf(stdout: string): OpenBrief[] | undefined {
  let parsed: unknown;
  try {
    parsed = JSON.parse(stdout);
  } catch {
    return undefined;
  }
  return Array.isArray(parsed) && parsed.every(isOpenBrief)
    ? parsed
    : undefined;
}

function isOpenBrief(value: unknown): value is OpenBrief {
  return (
    typeof value === "object" &&
    value !== null &&
    "number" in value &&
    typeof value.number === "number" &&
    "url" in value &&
    typeof value.url === "string" &&
    "title" in value &&
    typeof value.title === "string" &&
    "body" in value &&
    typeof value.body === "string"
  );
}

export function roundPorts(
  ledger: Pick<Ledger, "listOfKind">,
  comments: RoundPorts["comments"],
): RoundPorts {
  return {
    comments,
    async supersededBriefs(issue) {
      const events = await supersessionEvents(ledger);
      return events.flatMap((event) =>
        event.number === issue && typeof event.supersedes === "number"
          ? [event.supersedes]
          : [],
      );
    },
  };
}
