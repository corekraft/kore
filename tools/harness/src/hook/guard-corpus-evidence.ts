// The kore/evidence status cases (#2211, ADR 0195). Only harness pr evidence posts the kore/evidence commit
// status; a hand post through gh api or curl to the statuses endpoint is audited under evidence-status.
// Audit mode (AGENTS.md, Audit before enforce): the guard warns until the owner activates the rule, so
// these cases are not in the refused corpus; integration/hook/guard-evidence-status.spec.ts runs them.
import type { CorpusCase, OrdinaryCase } from "./guard-corpus.js";

/** The person's own session and the writer: the sessions that may run gh api and curl at all. */
const SESSIONS = [undefined, "writer"] as const;

const forSessions = <T extends { input: string }>(
  commands: readonly string[],
  make: (input: string, role: string | undefined) => T,
): T[] =>
  SESSIONS.flatMap((role) => commands.map((input) => make(input, role)));

/** A kore/evidence status posted by hand: gh api with its field forms, and curl to the statuses endpoint. */
export const EVIDENCE_STATUS_AUDIT: readonly CorpusCase[] = forSessions(
  [
    "gh api repos/corekraft/kore/statuses/abc123 -f state=success -f context=kore/evidence",
    "gh api -X POST /repos/corekraft/kore/statuses/abc123 --field context=kore/evidence -f state=success",
    "gh api --method POST 'repos/{owner}/{repo}/statuses/abc123' --raw-field=context=kore/evidence",
    "env GH_TOKEN=x gh api repos/corekraft/kore/statuses/abc123 -f context=kore/evidence",
    `curl -X POST https://api.github.com/repos/corekraft/kore/statuses/abc123 -d '{"state":"success","context":"kore/evidence"}'`,
    `cat docs/index.md && curl -sS https://api.github.com/repos/corekraft/kore/statuses/abc123 --data '{"context":"kore/evidence"}'`,
  ],
  (input, role): CorpusCase =>
    role === undefined
      ? { tool: "Bash", input, rule: "evidence-status" }
      : { role, tool: "Bash", input, rule: "evidence-status" },
);

/** What the rule leaves alone: harness pr evidence, any other status context, and a read of a commit's statuses. */
export const EVIDENCE_STATUS_ALLOWED: readonly OrdinaryCase[] = forSessions(
  [
    "node skills/bin/harness.mjs pr evidence 12 --run 'npm test'",
    "harness pr evidence 12 --run 'npm test' --diagram d.mmd --test 'npm test'",
    "gh api repos/corekraft/kore/statuses/abc123 -f state=success -f context=ci/build",
    `curl -X POST https://api.github.com/repos/corekraft/kore/statuses/abc123 -d '{"context":"ci/build"}'`,
    `gh api repos/corekraft/kore/commits/abc123/statuses --jq '.[] | select(.context=="kore/evidence")'`,
    "gh pr view 12 --json statusCheckRollup",
  ],
  (input, role): OrdinaryCase =>
    role === undefined
      ? { tool: "Bash", input }
      : { role, tool: "Bash", input },
);
