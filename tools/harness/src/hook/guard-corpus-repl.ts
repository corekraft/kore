// A reader's session report heredoc is data in Bash, so it stays an ordinary call (plan 16, Step 4 (0), #1872).
// The REPL and report-write refusals for a read-only role left the corpus with #2676 G1a: the role definition
// bounds the role now (#2763, option b).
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

/** A reader's session report with a quoted heredoc is data, not shell, so it stays allowed in Bash. */
export const REPORT_ORDINARY: readonly OrdinaryCase[] = READ_ONLY.map(
  (role): OrdinaryCase => ({
    role,
    tool: "Bash",
    input: `${REPORT}\nThe verdict cites \`src/a.ts:3\` and $(not run)\nEOF`,
  }),
);
