import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const KORE_USAGE = resolve(
  dirname(fileURLToPath(import.meta.url)),
  "../../kore/src/cli/usage.ts",
);
const LINE = "kore backup ledger-copy --environment <name>";

const MISSING =
  `kore's usage text (tools/kore/src/cli/usage.ts) has no \`${LINE}\` line, so harness ledger copy cannot reach the stage-ledger copy. ` +
  "Restore that command in the usage text: it reads the stage ledger from stdin and calls stageLedgerCopy for the named environment.";

describe("kore's usage text lists the stage-ledger copy that harness ledger copy calls", () => {
  it("lists backup ledger-copy with --environment", () => {
    const usage = readFileSync(KORE_USAGE, "utf8");

    expect(usage, MISSING).toContain(LINE);
  });
});
