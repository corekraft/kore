// `decision post brief` ports (ADR 0191, #2251, #2777): the GitHub writes that file a brief and the ledger writes
// that record it, and the supersession reads and writes a brief that names the decision it replaces. Moved out of
// decision-post-commands.ts so that file stays within its line budget.
import {
  BRIEF_LABEL,
  DecisionError,
  decisionResearchFirstOn,
  decisionSupersedesOn,
  type BriefOptions,
  type BriefPorts,
  type FiledBrief,
} from "../decision/index.js";
import { FlagError } from "../flag/index.js";
import type { CommandContext, FileSystem } from "../runtime/index.js";
import type { Opened } from "./ledger-commands.js";

/** The ledger openLedger opens, named through its result so this file needs no import of its own. */
type Ledger = Extract<Opened, { ledger: unknown }>["ledger"];

/** The issue's number from the URL `gh issue create` prints, such as https://github.com/o/r/issues/12. */
const ISSUE_URL = /\/issues\/(\d+)\s*$/;

/** What a brief given --supersedes says while decision-supersedes is off: the flag, the fix, and that nothing is filed (#2777). */
const SUPERSEDES_OFF =
  "--supersedes names the decision this brief replaces, but the decision-supersedes flag is off in the local overlay, so nothing is filed. Drop --supersedes, or have decision-supersedes activated with harness flag activate, then rerun the same command.";

export function briefPorts(
  context: CommandContext,
  root: string,
  ledger: Ledger,
) {
  const { deps } = context;
  const result: BriefPorts = {
    env: deps.env,
    ...supersessionPorts(context, root, ledger),
    ...resumePorts(context, root, ledger),
    async file({ title, body, label }) {
      // The body goes in on stdin, so a long brief never reaches the argument list.
      const done = await deps.runner.run(
        "gh",
        [
          "issue",
          "create",
          "--title",
          title,
          "--label",
          label,
          "--body-file",
          "-",
        ],
        { cwd: root, input: body },
      );
      if (done.code !== 0) {
        throw new DecisionError(
          `gh issue create failed: ${done.stderr.trim()}. Check \`gh auth status\` and that the label ${label} exists, then rerun the same command.`,
        );
      }
      const url = done.stdout.trim();
      const number = ISSUE_URL.exec(url)?.[1];
      if (number === undefined) {
        throw new DecisionError(
          `gh issue create printed "${url}", not an issue URL, so the new issue's number is unknown. Find the brief on GitHub before filing it again.`,
        );
      }
      return { number: Number(number), url };
    },
    async record(event) {
      const written = await ledger.record({
        source: "claude",
        kind: "decision.brief-posted",
        occurredAt: deps.clock.now().toISOString(),
        number: event.number,
        label: event.label,
        role: event.role,
        session: event.session,
        writerModel: event.writerModel,
      });
      return written.ok
        ? { ok: true }
        : { ok: false, message: written.message };
    },
  };
  return result;
}

/** The ports a brief's supersession reads and writes: the earlier issue's labels through gh, and decision.superseded. */
export function supersessionPorts(
  context: CommandContext,
  root: string,
  ledger: Ledger,
): Pick<BriefPorts, "issueLabels" | "supersede"> {
  const { deps } = context;
  return {
    async issueLabels(number) {
      const done = await deps.runner.run(
        "gh",
        ["issue", "view", String(number), "--json", "labels"],
        { cwd: root },
      );
      if (done.code !== 0) {
        return {
          error: `gh issue view #${number} failed: ${done.stderr.trim()}. Check \`gh auth status\` and that issue #${number} exists, then rerun.`,
        };
      }
      const labels = labelsOf(done.stdout);
      return labels === undefined
        ? {
            error: `gh issue view printed no labels for #${number}, so its ${BRIEF_LABEL} label cannot be checked. Check the issue on GitHub, then rerun.`,
          }
        : { labels };
    },
    async supersede(event) {
      const written = await ledger.record({
        source: "claude",
        kind: "decision.superseded",
        occurredAt: deps.clock.now().toISOString(),
        number: event.number,
        supersedes: event.supersedes,
      });
      return written.ok
        ? { ok: true }
        : { ok: false, message: written.message };
    },
  };
}

/**
 * The ports a rerun of a brief with --supersedes reads to find the brief already filed (#2777): the brief issues
 * GitHub holds under the title, through gh, and whether the ledger holds decision.brief-posted for an issue.
 */
export function resumePorts(
  context: CommandContext,
  root: string,
  ledger: Ledger,
): Pick<BriefPorts, "filedWithTitle" | "briefRecorded"> {
  const { deps } = context;
  return {
    async filedWithTitle(title) {
      // The title is one quoted phrase in GitHub's search; a double quote is dropped, and the match is exact.
      const done = await deps.runner.run(
        "gh",
        [
          "issue",
          "list",
          "--label",
          BRIEF_LABEL,
          "--state",
          "all",
          "--search",
          `in:title "${title.replace(/"/g, "")}"`,
          "--limit",
          "100",
          "--json",
          "number,url,title,body",
        ],
        { cwd: root },
      );
      if (done.code !== 0) {
        return {
          error: `gh issue list failed: ${done.stderr.trim()}. Check \`gh auth status\`, then rerun the same command; nothing is filed.`,
        };
      }
      const issues = issuesOf(done.stdout);
      return issues === undefined
        ? {
            error:
              "gh issue list printed no issue list, so a brief filed under this title cannot be found. Check GitHub, then rerun the same command; nothing is filed.",
          }
        : { issues };
    },
    async briefRecorded(number) {
      const { events } = await ledger.list({ kind: "decision.brief-posted" });
      return events.some((event) => event.number === number);
    },
  };
}

/** The issues of a `gh issue list --json number,url,title,body` reply, or undefined when any entry is not one. */
function issuesOf(stdout: string): FiledBrief[] | undefined {
  let parsed: unknown;
  try {
    parsed = JSON.parse(stdout);
  } catch {
    return undefined;
  }
  if (!Array.isArray(parsed) || !parsed.every(isFiledIssue)) {
    return undefined;
  }
  return parsed;
}

function isFiledIssue(value: unknown): value is FiledBrief {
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

/** The label names of a `gh issue view --json labels` reply, or undefined when it names none. */
function labelsOf(stdout: string): string[] | undefined {
  let parsed: unknown;
  try {
    parsed = JSON.parse(stdout);
  } catch {
    return undefined;
  }
  if (typeof parsed !== "object" || parsed === null || !("labels" in parsed)) {
    return undefined;
  }
  if (!Array.isArray(parsed.labels)) {
    return undefined;
  }
  return parsed.labels.flatMap((label: unknown) =>
    typeof label === "object" &&
    label !== null &&
    "name" in label &&
    typeof label.name === "string"
      ? [label.name]
      : [],
  );
}

/**
 * The options a brief is filed with: the --supersedes it names, and whether decision-research-first is on at this
 * checkout (#2471), read from its local overlay. A --supersedes is refused, with nothing filed, while
 * decision-supersedes is off (#2777), and only then is that flag read. A malformed overlay is refused with the flag's
 * message, so the brief files nothing.
 */
export async function briefOptionsOf(
  fs: FileSystem,
  root: string,
  supersedes: BriefOptions,
): Promise<BriefOptions> {
  try {
    const researchFirst = await decisionResearchFirstOn(fs, root);
    if (
      supersedes.supersedes !== undefined &&
      !(await decisionSupersedesOn(fs, root))
    ) {
      throw new DecisionError(SUPERSEDES_OFF);
    }
    return { ...supersedes, researchFirst };
  } catch (error) {
    if (error instanceof FlagError) {
      throw new DecisionError(error.message);
    }
    throw error;
  }
}

/**
 * The earlier decision --supersedes names, as the brief's options. Refused, with the fix, when the value is
 * not an issue number; absent, it names no decision and the brief supersedes none (#2777).
 */
export function supersedesOf(
  options: CommandContext["options"],
): { options: BriefOptions } | { error: string } {
  const raw = options["supersedes"];
  if (raw === undefined) {
    return { options: {} };
  }
  const text = typeof raw === "string" ? raw.trim() : "";
  if (!/^[1-9]\d*$/.test(text)) {
    return {
      error: `--supersedes "${String(raw)}" is not an issue number: give the earlier decision's number alone, such as --supersedes 2189.`,
    };
  }
  return { options: { supersedes: Number(text) } };
}
