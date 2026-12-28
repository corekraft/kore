import { createHash, randomBytes } from "node:crypto";
import { chmod, readFile, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { gunzipSync } from "node:zlib";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  exists,
  fixture,
  prodRecipients,
  runStream,
} from "./ledger-pull-support.js";

describe("the stream command sends the whole lines of the ledger, gzipped through age", () => {
  let dir: string;
  let env: Record<string, string>;
  let ledger: string;
  let note: string;
  let ageArgs: string;

  beforeEach(async () => {
    ({ dir, env, ledger, note, ageArgs } = await fixture());
  });

  afterEach(async () => {
    await rm(dir, { recursive: true, force: true });
  });

  it("streams each whole line and no partial line, as gzip, to stdout", async () => {
    await writeFile(ledger, "first\nsecond\nthird\npartial");

    const result = await runStream([ledger, note], env);

    expect(result.code).toBe(0);
    expect(gunzipSync(result.stdout).toString()).toBe("first\nsecond\nthird\n");
    expect(result.stderr).toMatch(/^lines 3$/m);
    const digest = createHash("sha256")
      .update("first\nsecond\nthird\n")
      .digest("hex");
    expect(result.stderr).toContain(`sha256 ${digest}`);
  });

  it("encrypts to the two prod recipients of the prod rule in .sops.yaml by default", async () => {
    await writeFile(ledger, "only\n");

    const result = await runStream([ledger, note], env);

    expect(result.code).toBe(0);
    const recipients = await prodRecipients();
    expect(recipients).toHaveLength(2);
    const args = (await readFile(ageArgs, "utf8")).split("\n").filter(Boolean);
    expect(args).toEqual(recipients.flatMap((one) => ["-r", one]));
  });

  it("encrypts to the recipients that the command line gives, when it gives any", async () => {
    await writeFile(ledger, "only\n");

    const result = await runStream([ledger, note, "age1testrecipient"], env);

    expect(result.code).toBe(0);
    const args = (await readFile(ageArgs, "utf8")).split("\n").filter(Boolean);
    expect(args).toEqual(["-r", "age1testrecipient"]);
  });

  it("streams the ledger, and ignores the command that ssh passed in SSH_ORIGINAL_COMMAND", async () => {
    await writeFile(ledger, "kept\n");

    const result = await runStream([ledger, note], {
      ...env,
      SSH_ORIGINAL_COMMAND: "cat /etc/hostname",
    });

    expect(result.code).toBe(0);
    expect(gunzipSync(result.stdout).toString()).toBe("kept\n");
  });

  it("runs the age binary that --age names, with no PATH from a login profile", async () => {
    await writeFile(ledger, "forced\n");

    const result = await runStream(
      ["--age", join(dir, "bin", "age"), ledger, note],
      { PATH: "/usr/local/bin:/usr/bin:/bin", AGE_ARGS: ageArgs },
    );

    expect(result.code).toBe(0);
    expect(gunzipSync(result.stdout).toString()).toBe("forced\n");
    const args = (await readFile(ageArgs, "utf8")).split("\n").filter(Boolean);
    expect(args).toEqual(
      (await prodRecipients()).flatMap((one) => ["-r", one]),
    );
  });
});

describe("the stream command records the pull time, and writes no note when a stream fails", () => {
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

  it("writes the pull time to the note once the whole stream has passed", async () => {
    await writeFile(ledger, "one\ntwo\n");
    const before = Math.floor(Date.now() / 1000);

    const result = await runStream([ledger, note], env);

    expect(result.code).toBe(0);
    const text = await readFile(note, "utf8");
    expect(text).toMatch(/^\d+\n$/);
    const written = Number(text.trim());
    expect(written).toBeGreaterThanOrEqual(before);
    expect(written).toBeLessThanOrEqual(before + 120);
  });

  it("writes no note and names the cause when the ledger has no whole line", async () => {
    await writeFile(ledger, "partial only");

    const result = await runStream([ledger, note], env);

    expect(result.code).toBe(1);
    expect(result.stderr).toContain("the ledger has no whole line");
    expect(await exists(note)).toBe(false);
  });

  it("writes no note and names age with its exit status when age exits with an error", async () => {
    await writeFile(ledger, "one\n");

    const result = await runStream([ledger, note], {
      ...env,
      AGE_FAIL: "1",
    });

    expect(result.code).toBe(1);
    expect(result.stderr).toContain("STOP: age exited with status 1");
    expect(result.stderr).toContain("Read the error above");
    expect(result.stderr).toContain("run the stream again");
    expect(await exists(note)).toBe(false);
  });

  it("writes no note and names gzip with its exit status when gzip exits with an error", async () => {
    await writeFile(ledger, "one\n");
    const gzip = join(dir, "bin", "gzip");
    await writeFile(gzip, "#!/bin/sh\ncat > /dev/null\nexit 1\n");
    await chmod(gzip, 0o755);

    const result = await runStream([ledger, note], env);

    expect(result.code).toBe(1);
    expect(result.stderr).toContain("STOP: gzip exited with status 1");
    expect(result.stderr).toContain("Read the error above");
    expect(await exists(note)).toBe(false);
  });

  it("names the arguments it needs when the note file is not given", async () => {
    await writeFile(ledger, "one\n");

    const result = await runStream([ledger], env);

    expect(result.code).toBe(1);
    expect(result.stderr).toContain("<ledger> <note>");
    expect(result.stdout.length).toBe(0);
  });

  it("leaves the ledger as it was", async () => {
    const text = "one\ntwo\npartial";
    await writeFile(ledger, text);

    await runStream([ledger, note], env);

    expect(await readFile(ledger, "utf8")).toBe(text);
  });
});

describe("the stream command names gzip, not age, when gzip stops early on a large ledger", () => {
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

  it("names gzip with its exit status, not age, when gzip stops at once on a large ledger", async () => {
    const lines = Array.from({ length: 2048 }, () =>
      randomBytes(1024).toString("hex"),
    );
    await writeFile(ledger, `${lines.join("\n")}\n`);
    const gzip = join(dir, "bin", "gzip");
    await writeFile(gzip, "#!/bin/sh\nexit 1\n");
    await chmod(gzip, 0o755);

    const result = await runStream([ledger, note], env);

    expect(result.code).toBe(1);
    expect(result.stderr).toContain("STOP: gzip exited with status 1");
    expect(result.stderr).not.toContain("age exited");
    expect(result.stderr).toContain("Read the error above");
    expect(await exists(note)).toBe(false);
  });
});

describe("the stream command stops with the path, the cause and the fix when the ledger cannot be read", () => {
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

  it("stops with the path and the cause when the ledger is missing, and writes no note", async () => {
    const result = await runStream([ledger, note], env);

    expect(result.code).toBe(1);
    expect(result.stderr).toContain(
      `STOP: the ledger at ${ledger} cannot be read`,
    );
    expect(result.stderr).toContain("No such file");
    expect(result.stderr).toContain("rerun the stream");
    expect(result.stderr).not.toMatch(/Traceback|Exception ignored/);
    expect(await exists(note)).toBe(false);
  });

  it("stops with the path and the cause when the ledger is unreadable, and writes no note", async () => {
    await writeFile(ledger, "one\n");
    await chmod(ledger, 0o000);

    const result = await runStream([ledger, note], env);

    expect(result.code).toBe(1);
    expect(result.stderr).toContain(
      `STOP: the ledger at ${ledger} cannot be read`,
    );
    expect(result.stderr).toContain("Permission denied");
    expect(result.stderr).toContain("rerun the stream");
    expect(result.stderr).not.toMatch(/Traceback|Exception ignored/);
    expect(await exists(note)).toBe(false);
  });
});

describe("the stream command stops with the cause and the fix, and writes no note, when age cannot finish", () => {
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

  it("stops with the cause and the fix when no age binary is at the path that --age names", async () => {
    await writeFile(ledger, "one\n");
    const missing = join(dir, "bin", "no-such-age");

    const result = await runStream(["--age", missing, ledger, note], env);

    expect(result.code).toBe(1);
    expect(result.stderr).toContain(`STOP: no age binary at ${missing}`);
    expect(result.stderr).toContain("--age");
    expect(result.stderr).toContain("rerun the stream");
    expect(result.stderr).not.toMatch(/Traceback|Exception ignored/);
    expect(await exists(note)).toBe(false);
  });

  it("stops with the exit status and the fix when age ends before it reads a large ledger", async () => {
    const lines = Array.from({ length: 2048 }, () =>
      randomBytes(1024).toString("hex"),
    );
    await writeFile(ledger, `${lines.join("\n")}\n`);

    const result = await runStream([ledger, note], {
      ...env,
      AGE_EARLY: "1",
    });

    expect(result.code).toBe(1);
    expect(result.stderr).toContain(
      "STOP: age exited with status 1 before it read the whole ledger",
    );
    expect(result.stderr).toContain("rerun the stream");
    expect(result.stderr).not.toMatch(/Traceback|Exception ignored/);
    expect(await exists(note)).toBe(false);
  });

  it("names the fix when --age is given with no path", async () => {
    await writeFile(ledger, "one\n");

    const result = await runStream(["--age"], env);

    expect(result.code).toBe(1);
    expect(result.stderr).toContain("--age has no path");
    expect(result.stdout.length).toBe(0);
  });
});

describe("the stream command refuses a ledger that changes while it streams", () => {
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

  it("writes no note when the ledger changes while the stream runs", async () => {
    const lines = Array.from({ length: 2048 }, () =>
      randomBytes(1024).toString("hex"),
    );
    await writeFile(ledger, `${lines.join("\n")}\n`);

    const result = await runStream([ledger, note], {
      ...env,
      AGE_TRUNCATE: ledger,
    });

    expect(result.code).toBe(1);
    expect(result.stderr).toContain("the ledger changed");
    expect(await exists(note)).toBe(false);
  });
});
