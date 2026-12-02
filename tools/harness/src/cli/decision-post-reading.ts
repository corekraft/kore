// `decision post reading --issue <n>` (#2259): a reading read from stdin, posted as one sender-lined comment on
// decision <n> under the recorded model marker. Nothing is recorded in the ledger. The post command in
// decision-post-commands.ts dispatches this operand, so the post group stays in one file.
import {
  DecisionError,
  postReading,
  renderWriterMarker,
  type ReadingPorts,
} from "../decision/index.js";
import { numberedIssue } from "../idea/index.js";
import type { CommandContext } from "../runtime/index.js";

const FAILED = 1;
const USAGE = 2;

/** Prints an expected failure as the command's message, plus a JSON object first under --json. */
function fail({ json, deps }: CommandContext, message: string, code: number) {
  deps.stderr(
    `${json ? `${JSON.stringify({ error: message })}\n` : ""}${message}\n`,
  );
  return code;
}

/** The reading's ports: the comment through gh with the body on stdin, and the writer marker the decision barrel renders. */
function readingPorts(
  context: CommandContext,
  root: string,
  issue: number,
): ReadingPorts {
  const { deps } = context;
  return {
    env: deps.env,
    async comment(body) {
      const { number, repo } = await numberedIssue(
        deps.runner,
        root,
        String(issue),
      );
      // The body goes in on stdin, so a long reading never reaches the argument list.
      const done = await deps.runner.run(
        "gh",
        ["issue", "comment", number, "--repo", repo, "--body-file", "-"],
        { cwd: root, input: body },
      );
      if (done.code !== 0) {
        throw new DecisionError(
          `gh issue comment failed for issue #${issue}: ${done.stderr.trim()}. Check \`gh auth status\`, then rerun the same command.`,
        );
      }
      return done.stdout.trim();
    },
    marker: renderWriterMarker,
  };
}

/**
 * `decision post reading --issue <n>`: a reading on decision <n>, read from stdin and posted as one comment under
 * the sender line and the recorded model. Returns the exit code.
 */
export async function postOneReading(context: CommandContext): Promise<number> {
  const { options, deps, json } = context;
  const issue =
    typeof options["issue"] === "string" ? options["issue"].trim() : "";
  if (issue === "") {
    return fail(
      context,
      "decision post reading needs --issue <number>: the decision's issue, such as --issue 2259, with the reading on stdin.",
      USAGE,
    );
  }
  if (!/^[1-9]\d*$/.test(issue)) {
    return fail(
      context,
      `--issue "${issue}" is not an issue number: give the number alone, such as 2259.`,
      USAGE,
    );
  }
  try {
    const posted = await postReading(
      readingPorts(context, await deps.root(), Number(issue)),
      await deps.stdin(),
    );
    deps.stdout(
      json
        ? `${JSON.stringify({ number: Number(issue), url: posted.url })}\n`
        : `Posted reading on issue #${issue}: ${posted.url}\n`,
    );
    return 0;
  } catch (error) {
    if (error instanceof DecisionError) {
      return fail(context, error.message, FAILED);
    }
    throw error;
  }
}
