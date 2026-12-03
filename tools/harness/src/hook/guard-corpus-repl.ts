import type { OrdinaryCase } from "./guard-corpus.js";

const READ_ONLY = [
  "reader",
  "principles-review",
  "judgment",
  "researcher",
  "challenger",
];

const REPORT =
  "node skills/bin/harness.mjs session report --outcome done --summary - <<'EOF'";

export const REPORT_ORDINARY: readonly OrdinaryCase[] = READ_ONLY.map(
  (role): OrdinaryCase => ({
    role,
    tool: "Bash",
    input: `${REPORT}\nThe verdict cites \`src/a.ts:3\` and $(not run)\nEOF`,
  }),
);
