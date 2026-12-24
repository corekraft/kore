import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { afterAll, beforeAll, describe, expect, test } from "vitest";
import {
  plaintextFailures,
  type PlaintextSource,
} from "../../src/delivery/plaintext-scan.js";
import { ProcessRunner } from "../../src/runtime/index.js";

const enabled = process.env["KORE_CHECK_SCANNER_OPTIONS"] === "1";

const TOKEN = [
  "sk",
  "live",
  ["Qm7x", "Lp2s", "Vw9k", "Rt4b", "Zn8c", "Yj3h"].join(""),
].join("_");
const IGNORE_COMMENT = `# ${["trufflehog", "ignore"].join(":")}`;
const ACTION =
  ": remove the value and reference it from the secrets store by name";
const REFERENCES = [
  "env:",
  "  - name: DATABASE_PASSWORD",
  "    valueFrom:",
  "      secretKeyRef:",
  "        name: leads-db",
  "        key: password",
].join("\n");

describe.runIf(enabled)(
  "the plaintext scan refuses a made-up secret with the real pinned scanner",
  () => {
    let root: string;

    beforeAll(async () => {
      root = await mkdtemp(join(tmpdir(), "plaintext-scan-options-"));
    });

    afterAll(async () => {
      await rm(root, { recursive: true, force: true });
    });

    async function scan(files: Record<string, string>): Promise<string[]> {
      for (const [path, text] of Object.entries(files)) {
        await mkdir(dirname(join(root, path)), { recursive: true });
        await writeFile(join(root, path), text);
      }
      const source: PlaintextSource = {
        trackedPaths: async () => Object.keys(files),
        headText: async (path) => readFile(join(root, path), "utf8"),
      };
      return plaintextFailures(source, {
        runner: new ProcessRunner(),
        dir: root,
      });
    }

    test("a made-up secret on its own line is refused by file and line, with what to do, and never by value", async () => {
      const report = await scan({
        "plain/config.yaml": `name: leads\nstripe: ${TOKEN}\n`,
      });
      expect(report).toEqual([
        `plain/config.yaml:2: plaintext-secret:Stripe${ACTION}`,
      ]);
      expect(JSON.stringify(report)).not.toContain(TOKEN);
    });

    test("a made-up secret is refused on any line, whatever comment sits beside it", async () => {
      const report = await scan({
        "tagged/config.yaml": `name: leads\nstripe: ${TOKEN} ${IGNORE_COMMENT}\n`,
      });
      expect(report).toEqual([
        `tagged/config.yaml:2: plaintext-secret:Stripe${ACTION}`,
      ]);
      expect(JSON.stringify(report)).not.toContain(TOKEN);
    });

    test("an application with only secret names and secretKeyRef references passes the real scan", async () => {
      expect(await scan({ "refs/app.yaml": `${REFERENCES}\n` })).toEqual([]);
    });
  },
);
