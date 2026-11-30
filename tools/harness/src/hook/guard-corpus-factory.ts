// Bypass-corpus cases for the factory roles (idea 0090). The role lists are written out here, not
// imported from guard-roles.ts, so the coverage check in guard-corpus.spec.ts can still fail.
//
// The advisor is bound only while factory-roles is on, so its refused cases sit apart in
// FACTORY_FLAGGED_REFUSED, which the integration spec runs with that flag on in the local overlay.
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
    `${HARNESS} flag activate factory-roles --environment local`,
  ),
];

export const FACTORY_REFUSED: readonly CorpusCase[] = [
  ...FACTORY_READ_ONLY.flatMap(refusedFor),
  // A role whose job names no reader may not start one either.
  ...NOT_CONSULTING.flatMap((role) => bash(role, READER_SPAWN)),
];

/** The live advisor's bounds once factory-roles is on: read-only, its decision tool and a reader consult kept. */
export const FACTORY_FLAGGED_REFUSED: readonly CorpusCase[] = refusedFor(
  "advisor",
).filter((c) => !c.input.includes("decision make"));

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
  // The advisor keeps its live commands whether or not the flag binds it.
  ...ordinary(
    "advisor",
    READER_SPAWN,
    `${HARNESS} session wait retry-reader`,
    `${HARNESS} decision make --idea 90 --category scope --question q --decision d`,
  ),
];
