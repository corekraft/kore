import { resolve } from "node:path";
import { GuardrailError } from "../guardrail/index.js";
import { markerAuthorsOn } from "../marker-author/index.js";
import type { CommandContext } from "../runtime/index.js";
import { issueNumberOf, trustedIssueComments } from "./marker-author-reads.js";
import { markerTrustOf } from "./poll-helpers.js";

export { MARKER_AUTHORS_HELP } from "../marker-author/index.js";

export function ghFailure(
  verb: string,
  issue: string,
  stderr: string,
): GuardrailError {
  return new GuardrailError(
    `gh issue ${verb} failed for issue #${issue}: ${stderr.trim()}. Check \`gh auth status\` and the issue number, then rerun the same command.`,
  );
}

async function commentBodies(
  context: CommandContext,
  root: string,
  repo: string,
  issue: string,
): Promise<string[]> {
  const { deps } = context;
  const trust = await markerTrustOf(
    context,
    (await markerAuthorsOn(deps.fs, root)) === true,
  );
  if ("error" in trust) {
    throw new GuardrailError(trust.error);
  }
  if (trust.value !== undefined) {
    const number = issueNumberOf(issue);
    if ("error" in number) {
      throw new GuardrailError(number.error);
    }
    const read = await trustedIssueComments(
      context,
      repo,
      number.value,
      trust.value,
    );
    if ("error" in read) {
      throw new GuardrailError(read.error);
    }
    return read.value.map((comment) => comment.body);
  }
  const done = await deps.runner.run(
    "gh",
    ["issue", "view", issue, "--repo", repo, "--json", "comments"],
    { cwd: root },
  );
  if (done.code !== 0) {
    throw ghFailure("view", issue, done.stderr);
  }
  const parsed = JSON.parse(done.stdout) as {
    comments?: { body?: string }[];
  };
  return (parsed.comments ?? []).map((c) => c.body ?? "");
}

export function ghPorts(context: CommandContext, root: string, repo: string) {
  return {
    comments: (issue: string) => commentBodies(context, root, repo, issue),
    async comment(issue: string, body: string): Promise<string> {
      const done = await context.deps.runner.run(
        "gh",
        ["issue", "comment", issue, "--repo", repo, "--body", body],
        { cwd: root },
      );
      if (done.code !== 0) {
        throw ghFailure("comment", issue, done.stderr);
      }
      return done.stdout.trim();
    },
  };
}

export async function readScan(context: CommandContext, path: string) {
  const text = await context.deps.fs.readFile(resolve(context.deps.cwd, path));
  try {
    return JSON.parse(text) as unknown;
  } catch {
    throw new GuardrailError(
      `${path} is not JSON. Pass the output of \`harness hook retro-scan --strict\`.`,
    );
  }
}
