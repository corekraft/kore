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
import { afterEach, beforeEach, describe, expect, it } from "vitest";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "../../..");
const WARN = join(
  ROOT,
  "infra/hosts/vps/roles/agents/files/kore-ledger-pull-warn.py",
);

const FAKE_HC = [
  "#!/bin/sh",
  'printf \'TERMINAL=%s\\nTEXT=%s\\n---\\n\' "$2" "$3" >> "$HC_LOG"',
  "for failing in $HC_FAIL; do",
  '  if [ "$2" = "$failing" ]; then echo "no terminal named $2" >&2; exit 1; fi',
  "done",
].join("\n");

const HOUR = 3600;
const SENDER = "kore-agent-runner";

type Result = { code: number; stderr: string };
type Sent = { terminal: string; text: string };
type Fixture = {
  dir: string;
  env: Record<string, string>;
  note: string;
  warned: string;
  log: string;
};

function exitCode(error: ExecFileException | null): number {
  if (error === null) {
    return 0;
  }
  return typeof error.code === "number" ? error.code : 1;
}

function runWarn(args: string[], env: Record<string, string>): Promise<Result> {
  return new Promise((done) => {
    execFile("python3", [WARN, ...args], { env }, (error, _stdout, stderr) => {
      done({ code: exitCode(error), stderr });
    });
  });
}

function parseLog(log: string): Sent[] {
  return log
    .split("---\n")
    .filter((record) => record.trim() !== "")
    .map((record) => {
      const [terminal = "", body = ""] = record.split("\n");
      return {
        terminal: terminal.slice("TERMINAL=".length),
        text: body.slice("TEXT=".length),
      };
    });
}

async function exists(path: string): Promise<boolean> {
  return stat(path).then(
    () => true,
    () => false,
  );
}

function secondsAgo(hours: number): string {
  return `${Math.floor(Date.now() / 1000) - hours * HOUR}\n`;
}

async function fixture(): Promise<Fixture> {
  const dir = await mkdtemp(join(tmpdir(), "ledger-pull-warn-"));
  const bin = join(dir, "bin");
  await mkdir(bin);
  await writeFile(join(bin, "hc"), `${FAKE_HC}\n`);
  await chmod(join(bin, "hc"), 0o755);
  const state = join(dir, "state");
  await mkdir(state);
  const log = join(dir, "hc-log");
  return {
    dir,
    note: join(state, "last-pull"),
    warned: join(state, "last-warning"),
    log,
    env: {
      PATH: `${bin}:${process.env.PATH ?? ""}`,
      HC_LOG: log,
      HC_FAIL: "",
    },
  };
}

describe("the warning command tells the lead when the stage ledger pull has gone quiet", () => {
  let f: Fixture;

  beforeEach(async () => {
    f = await fixture();
  });

  afterEach(async () => {
    await rm(f.dir, { recursive: true, force: true });
  });

  const warn = (): Promise<Result> =>
    runWarn([f.note, f.warned, "lanes-lead", "owner-main", SENDER], f.env);

  const sent = async (): Promise<Sent[]> =>
    (await exists(f.log)) ? parseLog(await readFile(f.log, "utf8")) : [];

  it("sends one warning to the lead when no pull is on record, and the message names the sender", async () => {
    const result = await warn();

    expect(result.code).toBe(0);
    const messages = await sent();
    expect(messages).toHaveLength(1);
    expect(messages[0]?.terminal).toBe("lanes-lead");
    expect(messages[0]?.text).toContain(SENDER);
  });

  it("holds no path and no key in the message", async () => {
    await warn();

    const [message] = await sent();
    expect(message?.text).not.toContain("/");
    expect(message?.text).not.toContain(f.note);
    expect(message?.text).not.toContain(f.warned);
    expect(message?.text).not.toMatch(/ssh-(ed25519|rsa)|AAAA/);
  });

  it("warns when the last pull is older than 48 hours", async () => {
    await writeFile(f.note, secondsAgo(49));

    await warn();

    expect(await sent()).toHaveLength(1);
  });

  it("stays silent when the last pull is within 48 hours", async () => {
    await writeFile(f.note, secondsAgo(47));

    const result = await warn();

    expect(result.code).toBe(0);
    expect(await sent()).toHaveLength(0);
    expect(await exists(f.warned)).toBe(false);
  });

  it("treats a note that holds no time as no pull on record", async () => {
    await writeFile(f.note, "yesterday\n");

    await warn();

    expect(await sent()).toHaveLength(1);
  });
});

describe("the warning command falls back to owner-main, and records a warning only once one reaches a terminal", () => {
  let f: Fixture;

  beforeEach(async () => {
    f = await fixture();
  });

  afterEach(async () => {
    await rm(f.dir, { recursive: true, force: true });
  });

  const warn = (): Promise<Result> =>
    runWarn([f.note, f.warned, "lanes-lead", "owner-main", SENDER], f.env);

  const sent = async (): Promise<Sent[]> =>
    (await exists(f.log)) ? parseLog(await readFile(f.log, "utf8")) : [];

  it("sends to owner-main when the send to the lead fails", async () => {
    f.env = { ...f.env, HC_FAIL: "lanes-lead" };

    const result = await warn();

    expect(result.code).toBe(0);
    expect((await sent()).map((message) => message.terminal)).toEqual([
      "lanes-lead",
      "owner-main",
    ]);
    expect(await exists(f.warned)).toBe(true);
  });

  it("fails and names the terminal when both sends fail", async () => {
    f.env = { ...f.env, HC_FAIL: "lanes-lead owner-main" };

    const result = await warn();

    expect(result.code).toBe(1);
    expect(result.stderr).toContain("hc send to owner-main failed");
    expect(result.stderr).toContain("no terminal named owner-main");
    expect(await exists(f.warned)).toBe(false);
  });

  it("names the fix when no warning reaches the lead or the owner", async () => {
    f.env = { ...f.env, HC_FAIL: "lanes-lead owner-main" };

    const result = await warn();

    expect(result.code).toBe(1);
    expect(result.stderr).toContain(
      "STOP: no warning reached lanes-lead or owner-main",
    );
    expect(result.stderr).toContain("`hc ls`");
    expect(result.stderr).toContain("live");
    expect(result.stderr).toContain("`hc send`");
    expect(result.stderr).toContain("the next hourly run tries again");
    expect(result.stderr).not.toMatch(/Traceback/);
  });

  it("sends at most one warning in 24 hours", async () => {
    await warn();
    await warn();

    expect(await sent()).toHaveLength(1);
  });

  it("warns again once the last warning is more than 24 hours old", async () => {
    await writeFile(f.warned, secondsAgo(25));

    await warn();

    expect(await sent()).toHaveLength(1);
  });
});

describe("the warning command refuses a wrong count of arguments, names the usage, and sends nothing", () => {
  let f: Fixture;

  beforeEach(async () => {
    f = await fixture();
  });

  afterEach(async () => {
    await rm(f.dir, { recursive: true, force: true });
  });

  it("names the usage and sends nothing when the sender argument is missing", async () => {
    const result = await runWarn(
      [f.note, f.warned, "lanes-lead", "owner-main"],
      f.env,
    );

    expect(result.code).toBe(1);
    expect(result.stderr).toContain(
      "STOP: usage: kore-ledger-pull-warn.py <note> <warned> <lead> <owner> <sender>",
    );
    expect(result.stderr).toContain(
      "Name the note, the state file, both recipients and the sender",
    );
    expect(await exists(f.log)).toBe(false);
  });
});
