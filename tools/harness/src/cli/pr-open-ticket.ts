import { JudgeError } from "../judge/index.js";
import type { Runner } from "../runtime/index.js";

const HTML_COMMENT = /<!--[\s\S]*?-->/g;
const SAFETY_PATTERN_LINE = /^[ \t]*Safety pattern:[ \t]*(.*?)[ \t]*$/im;

export async function readTicketPattern(
  runner: Pick<Runner, "run">,
  root: string,
  repo: string,
  issue: number,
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
  return patternLineOf(bodyOf(done.stdout, repo));
}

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
  return value === undefined || value === "" ? undefined : value;
}
