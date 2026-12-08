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

export const HC_AUDIT: readonly CorpusCase[] = forRoles(
  ["writer", "decision-page"],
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
