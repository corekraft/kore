export const KNOWN_APP_LOGINS: readonly string[] = [
  "kore-writer[bot]",
  "kore-reviewer[bot]",
  "kore-judge[bot]",
  "kore-orchestrator[bot]",
];

export const MARKER_AUTHORS_HELP =
  "With the local overlay's marker-known-authors flag on (off by default, ADR 0220), a marker counts only from the ownerLogin in .claude/harness.json as a user, or from a kore app account as a bot; other comments are ignored, and the command refuses when no ownerLogin is set or a comment's author cannot be read.";
