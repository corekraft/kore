import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, describe, expect, it } from "vitest";
import { run } from "../../src/cli/index.js";
import { SECRET_OUTPUT_FLAG } from "../../src/hook/guard-secrets.js";
import { testHarness } from "../../src/testing/index.js";
import { ProcessRunner, nodeFileSystem } from "../../src/runtime/index.js";
import { removeTemps, repoRoot, temp } from "./retro-hook-support.js";

afterEach(removeTemps);

const PLANTED = ["ghp", "Qx7Lm2Pz9Rt4Vb8Nc1Dk6Hj3Wf5Ys0Ga2Ue9Iw"].join("_");
const STAMP = "2026-11-03T00:00:00.000Z";

function writeLocalOverlay(root: string, features: Record<string, boolean>) {
  const dir = join(root, "infra", "environments", "local");
  mkdirSync(dir, { recursive: true });
  writeFileSync(
    join(dir, "environment.yaml"),
    JSON.stringify({ name: "local", features }),
  );
}

function plantedTranscript(): { dir: string; file: string } {
  const dir = join(temp(), "transcripts");
  mkdirSync(dir, { recursive: true });
  const file = join(dir, "charlie.jsonl");
  writeFileSync(
    file,
    [
      JSON.stringify({ type: "user", timestamp: STAMP, message: "check it" }),
      JSON.stringify({
        type: "user",
        timestamp: STAMP,
        message: { content: `token=${PLANTED}` },
      }),
      "",
    ].join("\n"),
  );
  return { dir, file };
}

async function retroWithScanner(root: string, args: string[]) {
  const h = testHarness({ env: { HOME: temp() } });
  h.deps.fs = nodeFileSystem;
  h.deps.root = () => Promise.resolve(root);
  h.deps.runner = new ProcessRunner();
  h.deps.stdin = () => Promise.reject(new Error("stdin must not be read"));
  const code = await run(["hook", "retro-scan", ...args], h.deps);
  return { code, out: h.out(), err: h.err() };
}

describe("hook retro-scan with secret-output-check on", () => {
  it("reports a planted secret in a transcript by file and line, and never its value", async () => {
    const root = repoRoot();
    writeLocalOverlay(root, { [SECRET_OUTPUT_FLAG]: true });
    const { dir, file } = plantedTranscript();

    const result = await retroWithScanner(root, ["--dir", dir]);

    expect(result).toMatchObject({ code: 0 });
    expect(JSON.parse(result.out).secrets).toEqual([
      { file, line: 2, detector: expect.any(String) },
    ]);
    expect(result.out).not.toContain(PLANTED);
    expect(result.err).not.toContain(PLANTED);
  });
});

describe("hook retro-scan with secret-output-check off", () => {
  it("adds no secrets list to the report while the flag is off", async () => {
    const root = repoRoot();
    writeLocalOverlay(root, { [SECRET_OUTPUT_FLAG]: false });
    const { dir } = plantedTranscript();

    const result = await retroWithScanner(root, ["--dir", dir]);

    expect(result).toMatchObject({ code: 0 });
    expect(JSON.parse(result.out)).not.toHaveProperty("secrets");
  });
});

describe("secret-output-check in the repository", () => {
  it("is false in the local overlay the repository commits", () => {
    const overlay = JSON.parse(
      readFileSync(
        fileURLToPath(
          new URL(
            "../../../../infra/environments/local/environment.yaml",
            import.meta.url,
          ),
        ),
        "utf8",
      ),
    ) as { features: Record<string, unknown> };
    expect(overlay.features[SECRET_OUTPUT_FLAG]).toBe(false);
  });
});
