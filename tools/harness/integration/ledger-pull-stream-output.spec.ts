import { createHash, randomBytes } from "node:crypto";
import { chmod, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { gunzipSync } from "node:zlib";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  exists,
  fixture,
  runStream,
  runStreamClosedStdout,
  runStreamOnTerminal,
  runStreamReaderClosedAtStart,
  runStreamReaderGone,
} from "./ledger-pull-support.js";

const ENCRYPTED_LINE = /^encrypted (\d+) bytes sha256 ([0-9a-f]{64})$/;

function sha256(bytes: Buffer): string {
  return createHash("sha256").update(bytes).digest("hex");
}

function bigLedger(): string {
  const lines = Array.from({ length: 2048 }, () =>
    randomBytes(1024).toString("hex"),
  );
  return `${lines.join("\n")}\n`;
}

describe("the stream command prints the count and sha256 of the bytes it writes to stdout", () => {
  let dir: string;
  let env: Record<string, string>;
  let ledger: string;
  let note: string;

  beforeEach(async () => {
    ({ dir, env, ledger, note } = await fixture());
  });

  afterEach(async () => {
    await rm(dir, { recursive: true, force: true });
  });

  it("prints an encrypted line after the two plain lines, and it agrees with the bytes of stdout", async () => {
    await writeFile(ledger, "first\nsecond\n");

    const result = await runStream([ledger, note], env);

    expect(result.code).toBe(0);
    const lines = result.stderr.trimEnd().split("\n");
    expect(lines).toHaveLength(3);
    expect(lines[0]).toBe("lines 2");
    expect(lines[1]).toMatch(/^sha256 [0-9a-f]{64}$/);
    const encrypted = lines[2]?.match(ENCRYPTED_LINE);
    expect(encrypted).not.toBeNull();
    expect(Number(encrypted?.[1])).toBe(result.stdout.length);
    expect(encrypted?.[2]).toBe(sha256(result.stdout));
  });

  it("ends a large ledger without a hang, and its encrypted line agrees with stdout", async () => {
    const text = bigLedger();
    await writeFile(ledger, text);

    const result = await runStream([ledger, note], env);

    expect(result.code).toBe(0);
    expect(gunzipSync(result.stdout).toString()).toBe(text);
    const encrypted = result.stderr
      .trimEnd()
      .split("\n")
      .at(-1)
      ?.match(ENCRYPTED_LINE);
    expect(Number(encrypted?.[1])).toBe(result.stdout.length);
    expect(encrypted?.[2]).toBe(sha256(result.stdout));
    expect(await exists(note)).toBe(true);
  }, 10_000);
});

describe("the stream command writes no note when its stdout cannot take the stream", () => {
  let dir: string;
  let env: Record<string, string>;
  let ledger: string;
  let note: string;

  beforeEach(async () => {
    ({ dir, env, ledger, note } = await fixture());
  });

  afterEach(async () => {
    await rm(dir, { recursive: true, force: true });
  });

  it("writes no note and names stdout when stdout is closed", async () => {
    await writeFile(ledger, "one\n");

    const result = await runStreamClosedStdout([ledger, note], env);

    expect(result.code).toBe(1);
    expect(result.stderr).toContain("STOP: stdout is closed or is /dev/null");
    expect(result.stderr).toContain("rerun the stream");
    expect(result.stderr).not.toMatch(/Traceback|Exception ignored/);
    expect(await exists(note)).toBe(false);
  });

  it("writes no note and names stdout when its reader goes away mid-stream", async () => {
    await writeFile(ledger, bigLedger());

    const result = await runStreamReaderGone([ledger, note], env);

    expect(result.code).toBe(1);
    expect(result.stderr).toContain(
      "STOP: writing the stream to stdout failed",
    );
    expect(result.stderr).toContain("rerun the stream");
    expect(result.stderr).not.toMatch(/Traceback|Exception ignored/);
    expect(await exists(note)).toBe(false);
  }, 10_000);

  it("exits 1 with no flush error when stdout is gone before a short stream is flushed at the end", async () => {
    await writeFile(ledger, "one\n");

    const result = await runStreamReaderClosedAtStart([ledger, note], env);

    expect(result.code).toBe(1);
    expect(result.stderr).toContain(
      "STOP: writing the stream to stdout failed",
    );
    expect(result.stderr).not.toMatch(/Traceback|Exception ignored/);
    expect(await exists(note)).toBe(false);
  });
});

describe("the stream command refuses a stdout that is a terminal, and writes no note", () => {
  let dir: string;
  let env: Record<string, string>;
  let ledger: string;
  let note: string;

  beforeEach(async () => {
    ({ dir, env, ledger, note } = await fixture());
  });

  afterEach(async () => {
    await rm(dir, { recursive: true, force: true });
  });

  it("stops with the fix when stdout is a terminal, and writes no note", async () => {
    await writeFile(ledger, "one\n");

    const result = await runStreamOnTerminal([ledger, note], env);

    expect(result.code).toBe(1);
    expect(result.stdout.toString()).toContain(
      "STOP: stdout is a terminal; redirect it to a new file",
    );
    expect(await exists(note)).toBe(false);
  });
});

describe("the stream command blames age, not gzip, when age stops early on a one-line ledger", () => {
  let dir: string;
  let env: Record<string, string>;
  let ledger: string;
  let note: string;

  beforeEach(async () => {
    ({ dir, env, ledger, note } = await fixture());
  });

  afterEach(async () => {
    await rm(dir, { recursive: true, force: true });
  });

  it("names age with its exit status, and not gzip, when age exits at once and gzip is stopped by the broken pipe", async () => {
    await writeFile(ledger, "one\n");
    const gzip = join(dir, "bin", "gzip");
    await writeFile(gzip, "#!/bin/sh\ncat > /dev/null\nsleep 0.3\nprintf x\n");
    await chmod(gzip, 0o755);

    const result = await runStream([ledger, note], {
      ...env,
      AGE_EARLY: "1",
    });

    expect(result.code).toBe(1);
    expect(result.stderr).toContain("STOP: age exited with status 1");
    expect(result.stderr).not.toContain("gzip");
    expect(result.stderr).not.toMatch(/Traceback|Exception ignored/);
    expect(await exists(note)).toBe(false);
  });
});
