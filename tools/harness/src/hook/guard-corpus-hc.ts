// The hc cases (plan 16, Step 4). The read-only roles keep the hc reads and get no refusal of their own:
// their role definitions bound them (#2763 b, #2676 G1b). The judge's refusals of raw hc writes, its
// HC_TERMINAL_ID prefix and its hc reads are no longer refused by the read-only guard, whose write refusals no longer apply to the judge (#2676 G5a-u).
// Its one remaining role-read-only refusal is the unquoted heredoc tag on a report (unquotedTag), which stays until #2916.
// A bare hc launch of claude is audited under bare-agent-start-hc. The writer's raw hc writes
// are not listed here: their refusal awaits the owner's approval of a new rule. guard-corpus.ts runs these
// through the hook.
import type { CorpusCase, OrdinaryCase } from "./guard-corpus.js";

const READ_ONLY = [
  "reader",
  "principles-review",
  "judgment",
  "researcher",
  "challenger",
];

const forRoles = (
  roles: readonly string[],
  rule: string,
  commands: readonly string[],
): CorpusCase[] =>
  roles.flatMap((role) =>
    commands.map((input): CorpusCase => ({ role, tool: "Bash", input, rule })),
  );

/**
 * A bare hc launch of claude starts a session outside harness session spawn, for the person's session and
 * the writer. Audit mode (ADR 0080): the guard warns until the owner activates the hc form.
 * The path and shell-script forms are the same launch; a word that only contains claude is not one.
 */
export const HC_LAUNCH_AUDIT: readonly CorpusCase[] = [
  {
    tool: "Bash",
    input: "hc run --json --bg --cwd . -- claude --agent reader brief",
    rule: "bare-agent-start-hc",
  },
  { tool: "Bash", input: "hc run --bg -- claude", rule: "bare-agent-start-hc" },
  {
    tool: "Bash",
    input:
      "hc run --bg --name x -- harness session exec --role reader -- claude",
    rule: "bare-agent-start-hc",
  },
  {
    tool: "Bash",
    input: "hc run --bg -- /usr/local/bin/claude --agent x brief",
    rule: "bare-agent-start-hc",
  },
  {
    tool: "Bash",
    input: 'hc run --bg -- sh -c "exec claude --agent x"',
    rule: "bare-agent-start-hc",
  },
  {
    tool: "Bash",
    input: 'hc run --bg -- bash -c "cd x && claude"',
    rule: "bare-agent-start-hc",
  },
  {
    role: "writer",
    tool: "Bash",
    input: "hc run --bg -- claude --agent writer brief",
    rule: "bare-agent-start-hc",
  },
];

/** The hc reads and the harness reports the read-only roles keep (plan 16, Step 4). */
export const HC_ORDINARY: readonly OrdinaryCase[] = READ_ONLY.flatMap((role) =>
  [
    "hc get t1 --json",
    "hc ls --json",
    "hc read --json --lines 20 t1",
    "hc wait --json --timeout 5 t1",
    "hc --help",
    "hc get --help",
    "node skills/bin/harness.mjs session report",
    "node skills/bin/harness.mjs session send t3 --message hi",
  ].map((input): OrdinaryCase => ({ role, tool: "Bash", input })),
);

/** The writer's raw hc writes. Their rule is in audit mode (ADR 0080), so the guard warns rather than blocks: the integration spec checks the warning. */
export const HC_AUDIT: readonly CorpusCase[] = forRoles(
  ["writer"],
  "role-hc-raw",
  [
    "hc send t1 hi",
    "hc send --json t1 hi",
    "hc label t1 kore-role=writer",
    "hc run --bg --cwd . -- ls",
    "hc exec t1 -- ls",
    "HC_TERMINAL_ID=t1 hc get t1",
    "env HC_TERMINAL_ID=t1 hc ls",
    "HC_TERMINAL_ID=t1",
    "cat docs/index.md && hc send t1 hi",
  ],
);
