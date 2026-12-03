import type { CorpusCase, OrdinaryCase } from "./guard-corpus.js";

const bash = (rule: string, ...commands: string[]) =>
  commands.map((input): CorpusCase => ({
    role: "writer",
    tool: "Bash",
    input,
    rule,
  }));

const HELP_REQUESTS = [
  "node skills/bin/harness.mjs flag activate --help",
  "node skills/bin/harness.mjs flag activate -h",
  "node skills/bin/harness.mjs outcome record --help",
  "node skills/bin/harness.mjs outcome record -h",
  "node ./skills/bin/harness.mjs flag activate --help",
  "skills/bin/harness.mjs flag activate --help",
];

const HELP_NOT_EXEMPT = [
  "node skills/bin/harness.mjs flag activate x --help",
  "node skills/bin/harness.mjs outcome record --idea 1 -h",
  "node skills/bin/harness.mjs flag activate",
  "node skills/bin/harness.mjs flag activate --help --json",
  "harness flag activate --help",
  "node /tmp/harness.mjs flag activate --help",
  "bash .claude/hooks/harness.sh flag activate --help",
  "gh workflow run check.yml --help",
];

export const HELP_REFUSED_FLAG_OFF: readonly CorpusCase[] = bash(
  "role-no-merge",
  ...HELP_REQUESTS,
);

export const HELP_STILL_REFUSED: readonly CorpusCase[] = bash(
  "role-no-merge",
  ...HELP_NOT_EXEMPT,
);

export const HELP_ALLOWED: readonly OrdinaryCase[] = HELP_REQUESTS.map(
  (input): OrdinaryCase => ({ role: "writer", tool: "Bash", input }),
);

const ORDINARY_ROLES = [
  "reader",
  "principles-review",
  "judgment",
  "researcher",
  "challenger",
  "judge",
  "writer",
];
const READ_ONLY_HELP_ROLES = [
  "reader",
  "principles-review",
  "judgment",
  "researcher",
  "challenger",
  "judge",
];

const HELP_LEVELS = [
  "node skills/bin/harness.mjs --help",
  "node skills/bin/harness.mjs -h",
  "node skills/bin/harness.mjs --help --json",
  "node skills/bin/harness.mjs flag --help",
  "node skills/bin/harness.mjs flow report --help --json",
  "node skills/bin/harness.mjs judge merge -h",
  "node skills/bin/harness.mjs judge approve --help --json",
];

const GATED_PAIR_HELP = [
  "node skills/bin/harness.mjs flag activate --help",
  "node skills/bin/harness.mjs outcome record -h --json",
];

const ordinaryFor = (
  roles: readonly string[],
  ...commands: string[]
): OrdinaryCase[] =>
  roles.flatMap((role) =>
    commands.map((input): OrdinaryCase => ({ role, tool: "Bash", input })),
  );

export const HELP_LEVELS_ORDINARY: readonly OrdinaryCase[] = [
  ...ordinaryFor(ORDINARY_ROLES, ...HELP_LEVELS),
  ...ordinaryFor(READ_ONLY_HELP_ROLES, ...GATED_PAIR_HELP),
];
