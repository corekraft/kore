type TicketFacts = { title: string; url: string; body: string };
type ResultFacts = {
  file: string;
  ticket: number;
  base: string;
  digest: string;
  paths: string[];
  written: string[];
};

export function said(message: string): string {
  return `"${message.trim().replace(/\s+/gu, " ")}"`;
}

export function stopBeforeCommit(
  worktree: string,
  result: ResultFacts,
): string {
  return `The result is unpacked into ${worktree} at base ${result.base}, digest ${result.digest}.
Read the diff with: git -C ${worktree} add --intent-to-add -- . && git -C ${worktree} diff
Then rerun with --digest ${result.digest} to commit, push and open the pull request. Nothing was committed or pushed.
`;
}

export function bodyOf(
  result: ResultFacts,
  ticket: TicketFacts,
  sandboxRun: string,
): string {
  const files = result.paths.map((path) => `- \`${path}\``);
  return [
    `Ticket: [${ticket.title}](${ticket.url})`,
    "",
    "This pull request was written by Claude Code in an agent sandbox. The lead runs the evidence after the lead reads the diff.",
    "",
    `Sandbox run: ${sandboxRun}`,
    `Base: ${result.base}`,
    `Digest: ${result.digest}`,
    "",
    "Changed files:",
    ...files,
  ].join("\n");
}

export function prOpenRefused(branch: string): string {
  return `harness pr open refused the pull request, so none was opened and the branch ${branch} stays pushed; fix the reason shown above, then rerun harness pr from-result with the same arguments.`;
}

export function prOpenMissing(branch: string): string {
  return `harness pr open left no open pull request for ${branch}, so check gh pr list --head ${branch}, then rerun harness pr from-result with the same arguments.`;
}

export function pullClosed(branch: string, state: string, url: string): string {
  return `The branch ${branch} already has a ${state} pull request: ${url}, so nothing was opened; open a new branch for a new result, or reopen that pull request, then rerun.`;
}

export function alreadyOpen(branch: string, url: string): string {
  return `The branch ${branch} has an open pull request: ${url}. Nothing was changed.\n`;
}
