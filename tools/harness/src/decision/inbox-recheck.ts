// The inbox re-check of a brief prepared ahead (plan 18, #2232; working ahead in plan 18's Coordination): a brief whose
// Resume state was checked against an older main is held back from the owner's list until a researcher refreshes it.
// The check reads the brief's one Resume comment through the plan's readResume, with read-only ports: nothing posts
// or updates a comment here. Only the inbox's flag turns it on (inbox-recheck-flag.ts); with it off nothing is read.
import {
  readResume,
  ResumeError,
  type ReadResume,
  type ResumeComment,
} from "../plan/index.js";
import type { Runner } from "../runtime/index.js";

/** A stored Resume comment as readResume reads it: its sender, the main commit it was checked against and its state. */
type Resume = ReadResume["resume"];

/** A brief held back from the owner's list: its issue, the researcher named on its Resume comment, and the two commits. */
export interface HeldBrief {
  readonly issue: number;
  readonly researcher: string;
  readonly checkedAgainst: string;
  readonly main: string;
}

/** The result of a check that can be refused: its value, or the message that says what is wrong and how to fix it. */
export type Checked<T> =
  | { readonly ok: true; readonly value: T }
  | { readonly ok: false; readonly error: string };

const SHA = /^[0-9a-f]{40}$/;
const NO_RESEARCHER = "no researcher named on its Resume comment";

/** The researcher a Resume comment names: its sender's session as `role name`, or a note that the sender line names none. */
export function researcherOf(resume: Resume): string {
  const session = resume.sender?.session;
  return session === undefined
    ? NO_RESEARCHER
    : `${session.role} ${session.name}`;
}

/** Thrown by a write port the inbox must never reach: the check only reads, so reaching one is a bug to report. */
async function neverWrites(): Promise<never> {
  throw new Error(
    "The decision inbox reads a brief's Resume state and never writes it, so a write reached the read-only check. Report this with the brief's issue number.",
  );
}

/**
 * Checks one brief's Resume state against main. A brief with no Resume comment, or one checked against the main
 * commit that is still main, holds nothing and is listed. A stale one is held, naming its researcher. A Resume
 * comment that cannot be read refuses, naming the brief and the fix. Reads only; it posts and updates nothing.
 */
export async function briefRecheck(
  issue: number,
  comments: readonly ResumeComment[],
  main: string,
): Promise<Checked<HeldBrief | undefined>> {
  let found: ReadResume | undefined;
  try {
    found = await readResume({
      env: {},
      comments: async () => comments,
      main: async () => main,
      post: neverWrites,
      update: neverWrites,
    });
  } catch (error) {
    if (error instanceof ResumeError) {
      return {
        ok: false,
        error: `Brief #${issue}: its Resume state cannot be read. ${error.message}`,
      };
    }
    throw error;
  }
  if (found === undefined || !found.recheck) {
    return { ok: true, value: undefined };
  }
  return {
    ok: true,
    value: {
      issue,
      researcher: researcherOf(found.resume),
      checkedAgainst: found.resume.checkedAgainst,
      main: found.main,
    },
  };
}

/**
 * main's head commit, read with gh. Refused, naming the fix, when gh fails or prints something that is not a commit
 * SHA, so a brief is never checked against an unknown commit.
 */
export async function mainHeadOf(
  runner: Runner,
  repo: string,
  cwd: string,
): Promise<Checked<string>> {
  const done = await runner.run(
    "gh",
    ["api", `repos/${repo}/commits/main`, "--jq", ".sha"],
    { cwd },
  );
  if (done.code !== 0) {
    return {
      ok: false,
      error: `gh api failed to read main's head commit: ${done.stderr.trim()}. Check gh auth status and the repository, then rerun the decision inbox.`,
    };
  }
  const sha = done.stdout.trim();
  if (!SHA.test(sha)) {
    return {
      ok: false,
      error: `main's head commit cannot be read: gh printed "${sha.slice(0, 80)}", which is not a commit SHA. Check gh auth status, then rerun the decision inbox.`,
    };
  }
  return { ok: true, value: sha };
}

/** The lines the inbox prints for the briefs it holds, each saying what to do; empty when it holds none. */
export function heldLines(held: readonly HeldBrief[]): string {
  if (held.length === 0) {
    return "";
  }
  const lines = held.map(
    (brief) =>
      `- #${brief.issue}: ${brief.researcher}, checked against main ${brief.checkedAgainst}, main is now ${brief.main}. The researcher re-checks it against main and runs \`harness plan resume write --issue ${brief.issue}\`, which brings it back into the list.`,
  );
  return [
    "Held for re-check, not listed until a researcher refreshes it:",
    ...lines,
    "",
  ].join("\n");
}
