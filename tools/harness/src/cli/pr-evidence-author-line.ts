import { JudgeError } from "../judge/index.js";
import type { CommandContext } from "../runtime/index.js";
import { repoOf } from "./judge-shared.js";
import { evidenceSigned, writerAuthorOf } from "./pr-author-marker.js";

const RETRY = "Check `gh auth status`, then rerun harness pr evidence.";

function bodyOf(stdout: string, pr: number): string {
  let view: unknown;
  try {
    view = JSON.parse(stdout);
  } catch {
    throw new JudgeError(
      `gh returned unreadable output for PR #${pr}. ${RETRY}`,
    );
  }
  const body =
    typeof view === "object" && view !== null && "body" in view
      ? view.body
      : undefined;
  if (typeof body !== "string") {
    throw new JudgeError(`gh returned no body for PR #${pr}. ${RETRY}`);
  }
  return body;
}

export async function writerLineOnBody(
  context: CommandContext,
  pr: number,
): Promise<void> {
  const author = await writerAuthorOf(context);
  if (author === undefined) {
    return;
  }
  const { deps } = context;
  const repo = await repoOf(context);
  const root = await deps.root();
  const view = await deps.runner.run(
    "gh",
    ["pr", "view", String(pr), "--repo", repo, "--json", "body"],
    { cwd: root },
  );
  if (view.code !== 0) {
    throw new JudgeError(
      `gh pr view failed for PR #${pr}: ${view.stderr.trim()}. ${RETRY}`,
    );
  }
  const body = bodyOf(view.stdout, pr);
  const signed = evidenceSigned(deps.env, body, author);
  if ("error" in signed) {
    throw new JudgeError(signed.error);
  }
  if (signed.body === body) {
    return;
  }
  const edit = await deps.runner.run(
    "gh",
    ["pr", "edit", String(pr), "--repo", repo, "--body-file", "-"],
    { cwd: root, input: signed.body },
  );
  if (edit.code !== 0) {
    throw new JudgeError(
      `gh pr edit failed for PR #${pr}: ${edit.stderr.trim()}. ${RETRY}`,
    );
  }
}
