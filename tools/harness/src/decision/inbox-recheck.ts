import {
  readResume,
  ResumeError,
  type ReadResume,
  type ResumeComment,
} from "../plan/index.js";
import type { Runner } from "../runtime/index.js";

type Resume = ReadResume["resume"];

export interface HeldBrief {
  readonly issue: number;
  readonly researcher: string;
  readonly checkedAgainst: string;
  readonly main: string;
}

export type Checked<T> =
  | { readonly ok: true; readonly value: T }
  | { readonly ok: false; readonly error: string };

const SHA = /^[0-9a-f]{40}$/;
const NO_RESEARCHER = "no researcher named on its Resume comment";

export function researcherOf(resume: Resume): string {
  const session = resume.sender?.session;
  return session === undefined
    ? NO_RESEARCHER
    : `${session.role} ${session.name}`;
}

async function neverWrites(): Promise<never> {
  throw new Error(
    "The decision inbox reads a brief's Resume state and never writes it, so a write reached the read-only check. Report this with the brief's issue number.",
  );
}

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
