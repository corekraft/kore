import {
  ACTIVATION,
  JudgeError,
  NONE,
  PATTERNS,
  STAGED_RELEASE,
} from "../judge/index.js";
import type { Runner } from "../runtime/index.js";

const HTML_COMMENT = /<!--[\s\S]*?-->/g;
const SAFETY_PATTERN_LINE = /^[ \t]*Safety pattern:[ \t]*(.*?)[ \t]*$/im;

export async function readTicketPattern(
  runner: Pick<Runner, "run">,
  root: string,
  repo: string,
  issue: number,
  flags: { activation?: boolean; stagedRelease?: boolean } = {},
): Promise<string | undefined> {
  const done = await runner.run(
    "gh",
    ["issue", "view", String(issue), "--repo", repo, "--json", "body"],
    { cwd: root },
  );
  if (done.code !== 0) {
    throw new JudgeError(
      `gh issue view failed for the --issue ticket in ${repo}: ${done.stderr.trim()}. Check \`gh auth status\` and that --issue names a ticket in ${repo}, then rerun \`harness pr open\`.`,
    );
  }
  const name = patternLineOf(bodyOf(done.stdout, repo));
  if (name === STAGED_RELEASE && flags.stagedRelease !== true) {
    throw new JudgeError(
      "The staged-release pattern is off: the judge-staged-release flag is off in the local overlay. Change the Safety pattern line of the ticket to a pattern that fits the diff, then rerun `harness pr open`. The flag turns on only through `harness flag activate`, never by a hand edit of the overlay.",
    );
  }
  const known = [
    ...KNOWN,
    ...(flags.activation === true ? [ACTIVATION] : []),
    ...(flags.stagedRelease === true ? [STAGED_RELEASE] : []),
  ];
  if (name !== undefined && !known.includes(name)) {
    throw new JudgeError(
      `the ticket's Safety pattern line names "${name}", which is not a safety pattern. Fix that line to one of ${PATTERNS.join(", ")}, or ${NONE}, then rerun \`harness pr open\`.`,
    );
  }
  return name;
}

const KNOWN: readonly string[] = [...PATTERNS, NONE];

function bodyOf(stdout: string, repo: string): string {
  let parsed: unknown;
  try {
    parsed = JSON.parse(stdout);
  } catch {
    parsed = undefined;
  }
  const body =
    typeof parsed === "object" && parsed !== null && "body" in parsed
      ? parsed.body
      : undefined;
  if (typeof body !== "string") {
    throw new JudgeError(
      `gh issue view printed no body for the --issue ticket in ${repo}, so its Safety pattern cannot be checked. Check the ticket on GitHub, then rerun \`harness pr open\`.`,
    );
  }
  return body;
}

function patternLineOf(body: string): string | undefined {
  const value = SAFETY_PATTERN_LINE.exec(body.replace(HTML_COMMENT, ""))?.[1];
  const word = value?.replace(/`/g, "").trim().split(/\s+/)[0];
  const name = word?.replace(/[.,;:]+$/, "");
  return name === undefined || name === "" ? undefined : name;
}
