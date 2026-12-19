import { mkdtempSync, realpathSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { runCommands } from "../../src/evidence/index.js";
import { ProcessRunner } from "../../src/runtime/index.js";

const original = process.env["CLAUDE_PROJECT_DIR"];
const made: string[] = [];

const tempDir = (): string => {
  const dir = realpathSync(
    mkdtempSync(join(tmpdir(), "evidence-project-dir-")),
  );
  made.push(dir);
  return dir;
};

afterEach(() => {
  if (original === undefined) {
    delete process.env["CLAUDE_PROJECT_DIR"];
  } else {
    process.env["CLAUDE_PROJECT_DIR"] = original;
  }
  for (const dir of made.splice(0)) {
    rmSync(dir, { recursive: true, force: true });
  }
});

describe("an evidence command run for a head reads that checkout", () => {
  it("sees the checkout as CLAUDE_PROJECT_DIR, not the directory the session set", async () => {
    const session = tempDir();
    const checkout = tempDir();
    process.env["CLAUDE_PROJECT_DIR"] = session;
    const [run] = await runCommands(new ProcessRunner(), checkout, [
      "printenv CLAUDE_PROJECT_DIR",
    ]);
    expect(run).toEqual({
      command: "printenv CLAUDE_PROJECT_DIR",
      code: 0,
      output: `${checkout}\n`,
    });
  });
});
