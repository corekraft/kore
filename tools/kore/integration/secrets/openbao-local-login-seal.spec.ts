import { execFileSync } from "node:child_process";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, test, vi } from "vitest";
import { ProofCalls } from "../../src/platform/openbao-local-login-calls.js";
import { sealPath } from "../../src/platform/openbao-local-login-names.js";
import { SealKey } from "../../src/platform/openbao-local-login-seal.js";
import type { Runner, RunResult } from "../../src/runtime/index.js";

const ok: RunResult = { stdout: "", stderr: "", code: 0 };

async function makeScript(): Promise<string> {
  let script = "";
  const runner = {
    run: vi.fn(async (_command: string, args: readonly string[]) => {
      script = args.at(-1) ?? "";
      return ok;
    }),
  } as unknown as Runner;
  await new SealKey(new ProofCalls(runner)).make();
  return script;
}

function keyCommand(script: string, keyFile: string): string {
  const group = /\(umask 077; [^)]*\)/.exec(script);
  if (group === null) {
    throw new Error("The seal script has no umask 077 key command to run");
  }
  return group[0].replace(sealPath, keyFile);
}

describe("SealKey on a shell", () => {
  test("writes a seal key file that OpenBao reads as 32 bytes, with no newline", async () => {
    const script = await makeScript();
    const directory = await mkdtemp(join(tmpdir(), "seal-key-"));
    try {
      const keyFile = join(directory, "static-seal.key");
      execFileSync("sh", ["-c", keyCommand(script, keyFile)]);
      const key = await readFile(keyFile, "utf8");
      expect(key, "the key file must hold no newline").not.toContain("\n");
      expect(Buffer.from(key, "base64")).toHaveLength(32);
    } finally {
      await rm(directory, { recursive: true, force: true });
    }
  });
});
