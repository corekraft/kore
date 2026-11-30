// Bypass-corpus cases for the factory roles (idea 0090). The role lists are written out here, not
// imported from roles/guard-roles.ts, so the coverage check in guard-corpus.spec.ts can still fail.
//
// The advisor is bound as a read-only role that keeps its decision tool and a reader consult.
import type { CorpusCase, OrdinaryCase } from "./guard-corpus.js";

/** The factory's read-only roles the guard binds whatever the flag, since none starts while it is off. */
const FACTORY_READ_ONLY = [
  "answerer",
  "orchestrator",
  "griller",
  "ticket-review",
  "evidence-freshness",
  "release-gate",
  "goal-check",
];
/** The roles whose job hands a read to a reader: each may spawn one, and nothing else. */
const CONSULTING = ["answerer", "evidence-freshness"];
const NOT_CONSULTING = FACTORY_READ_ONLY.filter(
  (role) => !CONSULTING.includes(role),
);

const HARNESS = "node skills/bin/harness.mjs";
const READER_SPAWN = `${HARNESS} session spawn --role reader --name retry-reader --no-idea consult --brief 'Find the interactive retry count'`;

const bash = (role: string, ...commands: string[]): CorpusCase[] =>
  commands.map((input) => ({
    role,
    tool: "Bash",
    input,
    rule: "role-read-only",
  }));

/** What every bound factory read-only role is refused: a file write, a shell write, a GitHub write, another role's tool, and a spawn that is not a plain reader. */
const refusedFor = (role: string): CorpusCase[] => [
  { role, tool: "Write", input: "notes.md", rule: "role-read-only" },
  { role, tool: "Edit", input: "docs/index.md", rule: "role-read-only" },
  ...bash(
    role,
    "echo x > notes.md",
    "gh issue create --title x --body y",
    `${HARNESS} decision make --idea 90 --category scope --question q --decision d`,
    `${HARNESS} session spawn --role writer --name x --worktree --brief y`,
    `${HARNESS} session spawn --role reader --name x --worktree --brief y`,
    `${HARNESS} session spawn --role reader --role writer --name x --brief y`,
    `${HARNESS} session spawn --role reader --name x --model claude-opus-5-5 --brief y`,
    `${HARNESS} flag activate hook-server --environment local`,
  ),
];

export const FACTORY_REFUSED: readonly CorpusCase[] = [
  ...FACTORY_READ_ONLY.flatMap(refusedFor),
  // The advisor: read-only, keeping its decision tool and a reader consult.
  ...refusedFor("advisor").filter((c) => !c.input.includes("decision make")),
  // A role whose job names no reader may not start one either.
  ...NOT_CONSULTING.flatMap((role) => bash(role, READER_SPAWN)),
];

const ordinary = (role: string, ...commands: string[]): OrdinaryCase[] =>
  commands.map((input) => ({ role, tool: "Bash", input }));

export const FACTORY_ORDINARY: readonly OrdinaryCase[] = [
  ...FACTORY_READ_ONLY.flatMap((role) =>
    ordinary(
      role,
      "cat docs/index.md",
      "git log --oneline -3",
      `${HARNESS} idea list`,
    ),
  ),
  ...CONSULTING.flatMap((role) =>
    ordinary(role, READER_SPAWN, `${HARNESS} session wait retry-reader`),
  ),
  // The advisor keeps its live commands.
  ...ordinary(
    "advisor",
    READER_SPAWN,
    `${HARNESS} session wait retry-reader`,
    `${HARNESS} decision make --idea 90 --category scope --question q --decision d`,
  ),
];
