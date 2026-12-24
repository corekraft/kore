import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { secretLineMessage, secretLines } from "../src/evidence/index.js";
import { ProcessRunner } from "../src/runtime/index.js";
import { copyRuleFile } from "./rule-file-support.js";

const PLANTED = ["ghp", "Qx7Lm2Pz9Rt4Vb8Nc1Dk6Hj3Wf5Ys0Ga2Ue9Iw"].join("_");

let root: string;

beforeEach(async () => {
  root = await mkdtemp(join(tmpdir(), "secret-scan-"));
  await copyRuleFile(root);
});

afterEach(async () => {
  await rm(root, { recursive: true, force: true });
});

async function scanFile(relative: string, body: string) {
  const path = join(root, relative);
  await mkdir(dirname(path), { recursive: true });
  await writeFile(path, body);
  const text = await readFile(path, "utf8");
  return secretLines(relative, text, new ProcessRunner(), root);
}

describe("the secret scan over an agent transcript", () => {
  it("reports a planted secret by file and line, and never its value", async () => {
    const transcript = [
      '{"type":"user","message":"check the deploy"}',
      '{"type":"assistant","message":"running it"}',
      `{"type":"tool_result","content":"token=${PLANTED}"}`,
      "",
    ].join("\n");

    const found = await scanFile("transcripts/session.jsonl", transcript);

    expect(found).toEqual([
      expect.objectContaining({
        file: "transcripts/session.jsonl",
        line: 3,
      }),
    ]);
    const output = found.map(secretLineMessage).join("\n");
    expect(output).toContain("transcripts/session.jsonl");
    expect(output).toContain("at line 3");
    expect(output).not.toContain(PLANTED);
    expect(JSON.stringify(found)).not.toContain(PLANTED);
  });
});

describe("the secret scan over a telemetry batch before export", () => {
  it("reports a planted secret in the batch by file and line, and never its value", async () => {
    const batch = [
      "{",
      '  "resourceLogs": [',
      "    {",
      '      "scopeLogs": [',
      `        { "logRecords": [{ "body": "auth ${PLANTED}" }] }`,
      "      ]",
      "    }",
      "  ]",
      "}",
      "",
    ].join("\n");

    const found = await scanFile("telemetry/batch-0001.json", batch);

    expect(found).toEqual([
      expect.objectContaining({
        file: "telemetry/batch-0001.json",
        line: 5,
      }),
    ]);
    const output = found.map(secretLineMessage).join("\n");
    expect(output).toContain("telemetry/batch-0001.json");
    expect(output).toContain("at line 5");
    expect(output).not.toContain(PLANTED);
    expect(JSON.stringify(found)).not.toContain(PLANTED);
  });
});
