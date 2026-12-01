// Bypass-corpus cases for the factory roles (idea 0090). The role lists are written out here, not
// imported from guard-roles.ts, so the coverage check in guard-corpus.spec.ts can still fail.
//
// The factory's read-only roles hold no refusal of the retired read-only guard any more: their role definitions bound
// them (#2763 b, #2676 G1b). What stays is the calls each keeps: the reads, a consulting role's reader
// spawn and wait, and the advisor's decision tool.
import type { OrdinaryCase } from "./guard-corpus.js";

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

const HARNESS = "node skills/bin/harness.mjs";
const READER_SPAWN = `${HARNESS} session spawn --role reader --name retry-reader --no-idea consult --brief 'Find the interactive retry count'`;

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
