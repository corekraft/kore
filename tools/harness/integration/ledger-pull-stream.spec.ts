import { createHash, randomBytes } from "node:crypto";
import { execFile, type ExecFileException } from "node:child_process";
import {
  chmod,
  mkdir,
  mkdtemp,
  readFile,
  rm,
  stat,
  writeFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { gunzipSync } from "node:zlib";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "../../..");
const STREAM = join(
  ROOT,
  "infra/hosts/vps/roles/agents/files/kore-ledger-stream.py",
);
const SOPS = join(ROOT, ".sops.yaml");

const FAKE_AGE = [
  "#!/bin/sh",
  'printf \'%s\\n\' "$@" > "$AGE_ARGS"',
  'if [ -n "$AGE_EARLY" ]; then exit 1; fi',
  'if [ -n "$AGE_FAIL" ]; then cat > /dev/null; exit 1; fi',
  "cat",
].join("\n");

type Result = { code: number; stdout: Buffer; stderr: string };

function exitCode(error: ExecFileException | null): number {
  if (error === null) {
    return 0;
  }
  return typeof error.code === "number" ? error.code : 1;
}

function runStream(
  args: string[],
  env: Record<string, string>,
): Promise<Result> {
  return new Promise((done) => {
    execFile(
      "python3",
      [STREAM, ...args],
      { env, encoding: "buffer" },
      (error, stdout, stderr) => {
        done({
          code: exitCode(error),
          stdout,
          stderr: stderr.toString(),
        });
      },
    );
  });
}

async function prodRecipients(): Promise<string[]> {
  const text = await readFile(SOPS, "utf8");
  const rule = text
    .split("\n  - path_regex: ")
    .find((block) => block.includes("environments/prod/secrets"));
  const line = rule
    ?.split("\n")
    .find((candidate) => candidate.trimStart().startsWith("age: "));
  if (line === undefined) {
    throw new Error("the prod rule of .sops.yaml has no age line");
  }
  return line.trim().slice("age: ".length).split(",");
}

async function exists(path: string): Promise<boolean> {
  return stat(path).then(
    () => true,
    () => false,
  );
}

type Fixture = {
  dir: string;
  env: Record<string, string>;
  ledger: string;
  note: string;
  ageArgs: string;
};

async function fixture(): Promise<Fixture> {
  const dir = await mkdtemp(join(tmpdir(), "ledger-pull-stream-"));
  const bin = join(dir, "bin");
  await mkdir(bin);
  await writeFile(join(bin, "age"), `${FAKE_AGE}\n`);
  await chmod(join(bin, "age"), 0o755);
  await mkdir(join(dir, "state"));
  const ageArgs = join(dir, "age-args");
  return {
    dir,
    ledger: join(dir, "ledger.jsonl"),
    note: join(dir, "state", "last-pull"),
    ageArgs,
    env: { PATH: `${bin}:${process.env.PATH ?? ""}`, AGE_ARGS: ageArgs },
  };
}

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

  it("writes no note and names the failure when age exits with an error", async () => {
    await writeFile(ledger, "one\n");

    const result = await runStream([ledger, note], {
      ...env,
      AGE_FAIL: "1",
    });

    expect(result.code).toBe(1);
    expect(result.stderr).toContain("gzip or age failed");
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
