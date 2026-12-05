import { readdirSync, readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const HARNESS = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const KORE_CLI_SOURCE = resolve(HARNESS, "../kore/src/cli");
const COMMAND = "backup ledger-copy";
const NAME = '"ledger-copy"';

function sourcesUnder(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) {
      return sourcesUnder(path);
    }
    return entry.name.endsWith(".ts") && !entry.name.endsWith(".spec.ts")
      ? [readFileSync(path, "utf8")]
      : [];
  });
}

const MISSING =
  `kore has no \`${COMMAND}\` command, so harness ledger copy cannot reach the real stage-ledger copy (#1664, data-protection). ` +
  `Ask data-protection to add \`kore ${COMMAND} --environment <env>\` under tools/kore/src/cli: it reads the stage ledger from stdin and calls stageLedgerCopy for that environment. ` +
  "Until it lands, this contract stays red. Run it with KORE_LEDGER_COPY_CONTRACT=1 mise run test-integration-harness.";

const contract = process.env["KORE_LEDGER_COPY_CONTRACT"] === "1";

describe.skipIf(!contract)(
  "kore exposes the stage-ledger copy that harness ledger copy calls (#3190, ADR 0156)",
  () => {
    it(`kore's CLI registers the ${COMMAND} command`, () => {
      const registered = sourcesUnder(KORE_CLI_SOURCE).some((text) =>
        text.includes(NAME),
      );

      expect(registered, MISSING).toBe(true);
    });
  },
);
