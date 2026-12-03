import type { OrdinaryCase } from "./guard-corpus.js";

const FACTORY_READ_ONLY = [
  "answerer",
  "orchestrator",
  "griller",
  "ticket-review",
  "evidence-freshness",
  "release-gate",
  "goal-check",
];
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
  ...ordinary(
    "advisor",
    READER_SPAWN,
    `${HARNESS} session wait retry-reader`,
    `${HARNESS} decision make --idea 90 --category scope --question q --decision d`,
  ),
];
