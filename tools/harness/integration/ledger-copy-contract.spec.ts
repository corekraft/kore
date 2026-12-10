import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const HARNESS = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const KORE_CLI = resolve(HARNESS, "../kore/dist/src/cli/cli.js");
const LINE = "kore backup ledger-copy --environment <name>";

const NOT_BUILT =
  "kore is not built, so its usage cannot be read. Build it with npm --prefix tools/kore run build, then rerun with KORE_LEDGER_COPY_CONTRACT=1 mise run test-integration-harness.";

const MISSING =
  `kore's usage (kore --help) has no \`${LINE}\` line, so harness ledger copy cannot reach the stage-ledger copy. ` +
  `Restore that command under tools/kore/src/cli: it reads the stage ledger from stdin, calls stageLedgerCopy for the named environment, and lists itself in the usage text. ` +
  "Until it is restored, this contract stays red. Run it with KORE_LEDGER_COPY_CONTRACT=1 mise run test-integration-harness.";

const contract = process.env["KORE_LEDGER_COPY_CONTRACT"] === "1";

describe.skipIf(!contract)(
  "kore exposes the stage-ledger copy that harness ledger copy calls",
  () => {
    it("kore's usage lists backup ledger-copy with --environment", () => {
      expect(existsSync(KORE_CLI), NOT_BUILT).toBe(true);

      const done = spawnSync("node", [KORE_CLI, "--help"], {
        encoding: "utf8",
      });

      expect(done.status, MISSING).toBe(0);
      expect(done.stdout, MISSING).toContain(LINE);
    });
  },
);
