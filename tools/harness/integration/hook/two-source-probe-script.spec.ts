import { spawnSync } from "node:child_process";
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, describe, expect, it } from "vitest";
import { cleanGitEnv } from "../../src/testing/index.js";

const repo = resolve(dirname(fileURLToPath(import.meta.url)), "../../../..");
const SCRIPT = join(repo, "tools/kore/scripts/two-source-probe.sh");
const PUBLIC_NAME = "undercurrent.platform.nonprod.corekraft.ca";
const ADDRESS = "203.0.113.7";
const START = 1_800_000_000;
const THROTTLED_FIRST = "0 0 1\n1 0 1\n2 0 1\n";
const SERVED_RUNNER = "0 1 0\n1 1 0\n2 1 0\n";
const OUTSIDE_RANGES = `{"actions":["198.51.100.0/24"]}`;
const INSIDE_RANGES = `{"actions":["203.0.113.0/24"]}`;
const LOOKUP = `printf '%s STREAM %s\\n' '${ADDRESS}' '${PUBLIC_NAME}'`;
const HOST_PATH = process.env.PATH ?? "";

const roots: string[] = [];

afterEach(() => {
  for (const root of roots.splice(0)) {
    rmSync(root, { recursive: true, force: true });
  }
});

const fakeCurl = (code: string): string =>
  `echo "$*" >> "$CALLS"\necho 1 >> "$FAKE_TICKS"\nprintf '%s' '${code}'`;

const FAKE_DATE = `awk -v base="$FAKE_BASE" '{ total += $1 } END { print base + total }' "$FAKE_TICKS"`;
const FAKE_SLEEP = 'echo "$1" >> "$FAKE_TICKS"';

interface Setup {
  readonly args: readonly string[];
  readonly stdin?: string;
  readonly stubs?: Record<string, string>;
  readonly files?: Record<string, string>;
  readonly base?: number;
}

interface Run {
  readonly status: number | null;
  readonly out: string;
  readonly err: string;
  readonly root: string;
}

function run(setup: Setup): Run {
  const root = mkdtempSync(join(tmpdir(), "two-source-probe-"));
  roots.push(root);
  const bin = join(root, "bin");
  mkdirSync(bin);
  const stubs = {
    date: FAKE_DATE,
    sleep: FAKE_SLEEP,
    curl: fakeCurl("200"),
    ...setup.stubs,
  };
  for (const [name, body] of Object.entries(stubs)) {
    writeFileSync(join(bin, name), `#!/usr/bin/env bash\n${body}\n`, {
      mode: 0o755,
    });
  }
  writeFileSync(join(root, "ticks"), "");
  for (const [name, body] of Object.entries(setup.files ?? {})) {
    writeFileSync(join(root, name), body);
  }
  const base = setup.base ?? START - 180;
  const result = spawnSync("bash", [SCRIPT, ...setup.args], {
    cwd: root,
    encoding: "utf8",
    input: setup.stdin ?? "",
    timeout: 20_000,
    env: cleanGitEnv({
      PATH: `${bin}:${HOST_PATH}`,
      HOME: root,
      FAKE_BASE: String(base),
      FAKE_TICKS: join(root, "ticks"),
      CALLS: join(root, "calls"),
      GITHUB_STEP_SUMMARY: join(root, "summary"),
    }),
  });
  return {
    status: result.status,
    out: result.stdout,
    err: result.stderr,
    root,
  };
}

function send(extra: Partial<Setup> = {}): Run {
  return run({ args: ["send", String(START)], ...extra });
}

function record(
  first: string | undefined,
  runner: string,
  stubs: Record<string, string> = {},
): Run {
  return run({
    args: ["record", "first-source.txt"],
    stdin: runner,
    stubs: {
      getent: LOOKUP,
      curl: `printf '%s' '${OUTSIDE_RANGES}'`,
      ...stubs,
    },
    files: first === undefined ? {} : { "first-source.txt": first },
  });
}

function fileLines(result: Run, name: string): string[] {
  const path = join(result.root, name);
  return existsSync(path)
    ? readFileSync(path, "utf8").split("\n").filter(Boolean)
    : [];
}

describe("send mode prints one line a second: the offset, the requests served and the requests answered 429", () => {
  it("prints one line for each second of the window, and counts a 429 apart from served", () => {
    const result = send({ stubs: { curl: fakeCurl("429") } });
    expect(result.status).toBe(0);
    const lines = result.out.split("\n").filter(Boolean);
    expect(lines).toHaveLength(30);
    expect(lines[0]).toBe("0 0 1");
    expect(lines[1]).toBe("1 0 0");
  });

  it("counts an answer other than 429 as served", () => {
    const result = send({ stubs: { curl: fakeCurl("200") } });
    expect(result.out.split("\n")[0]).toBe("0 1 0");
  });

  it("sends more requests in flood mode than in paced mode", () => {
    const paced = fileLines(send(), "calls");
    const flood = fileLines(
      send({ args: ["send", String(START), "flood"] }),
      "calls",
    );
    expect(flood.length).toBeGreaterThan(paced.length);
  });

  it("prints no address, and no word that names a verdict or an egress", () => {
    const result = send({ stubs: { curl: fakeCurl("429") } });
    expect(result.out + result.err).not.toMatch(
      /\d{1,3}\.\d{1,3}\.\d{1,3}\.\d{1,3}/,
    );
    expect(result.out).not.toMatch(/separated|differ|same|inconclusive/);
  });

  it("sends to the public name over normal DNS, with no resolve option", () => {
    const calls = fileLines(send(), "calls").join("\n");
    expect(calls).toContain(`https://${PUBLIC_NAME}/`);
    expect(calls).not.toContain("--resolve");
  });

  it("refuses a window in which no request reaches the public name, and names the public name", () => {
    const result = send({ stubs: { curl: fakeCurl("000") } });
    expect(result.status).toBe(1);
    expect(result.err).toContain(`no request reached ${PUBLIC_NAME}`);
    expect(result.out).toBe("");
  });
});

describe("send mode refuses a start time that breaks the rule, and names the rule", () => {
  it.each([
    [
      "is not UTC epoch seconds",
      { args: ["send", "soon"] },
      "UTC epoch seconds",
    ],
    [
      "is not on a minute boundary",
      { args: ["send", String(START + 1)] },
      "minute boundary",
    ],
    [
      "is less than three minutes ahead",
      { args: ["send", String(START)], base: START - 179 },
      "three minutes",
    ],
  ])(
    "refuses a start time that %s, and names the rule",
    (_label, setup, rule) => {
      const result = run(setup);
      expect(result.status).toBe(1);
      expect(result.err).toContain(rule);
    },
  );
});

describe("record mode writes separated only when three shared seconds show a 429 for the first source and a served answer for the second", () => {
  it("writes separated when three shared seconds show a 429 for the first source and a served answer for the second", () => {
    const result = record(THROTTLED_FIRST, SERVED_RUNNER);
    expect(result.status).toBe(0);
    expect(fileLines(result, "summary")).toEqual(["separated"]);
  });

  it.each([
    ["only two seconds overlap", "0 0 1\n1 0 1\n2 0 0\n", SERVED_RUNNER],
    [
      "the first source was never throttled",
      "0 1 0\n1 1 0\n2 1 0\n",
      SERVED_RUNNER,
    ],
    [
      "the second source is throttled in every shared second",
      THROTTLED_FIRST,
      "0 0 1\n1 0 1\n2 0 1\n",
    ],
  ])("writes not separated when %s", (_label, first, runner) => {
    expect(fileLines(record(first, runner), "summary")).toEqual([
      "not separated",
    ]);
  });
});

describe("record mode checks the public name against the GitHub runner ranges and prints the word differ or same", () => {
  it("prints differ, and writes the outcome, when the public name resolves outside every runner range", () => {
    const result = record(THROTTLED_FIRST, SERVED_RUNNER);
    expect(result.out.split("\n")[0]).toBe("differ");
    expect(fileLines(result, "summary")).toEqual(["separated"]);
  });

  it("prints same, and writes inconclusive, when the public name resolves inside a runner range", () => {
    const result = record(THROTTLED_FIRST, SERVED_RUNNER, {
      curl: `printf '%s' '${INSIDE_RANGES}'`,
    });
    expect(result.out.split("\n")[0]).toBe("same");
    expect(fileLines(result, "summary")).toEqual(["inconclusive"]);
  });

  it.each([
    ["does not resolve", { getent: "exit 2" }],
    ["cannot be read", { curl: "exit 22" }],
  ])(
    "prints same, and writes inconclusive, when the public name %s",
    (_label, stubs) => {
      const result = record(THROTTLED_FIRST, SERVED_RUNNER, stubs);
      expect(result.out.split("\n")[0]).toBe("same");
      expect(fileLines(result, "summary")).toEqual(["inconclusive"]);
    },
  );
});

describe("no address appears in the log or the outcome", () => {
  it("writes one outcome line, and no address, to the log and the summary", () => {
    const result = record(THROTTLED_FIRST, SERVED_RUNNER);
    expect(result.out + result.err).not.toContain(ADDRESS);
    expect(fileLines(result, "summary")).toHaveLength(1);
    expect(fileLines(result, "summary").join("\n")).not.toContain(ADDRESS);
  });
});

describe("record mode refuses an input it cannot join, and names the input", () => {
  it.each([
    ["the runner lines are empty", THROTTLED_FIRST, "", "runner_lines"],
    [
      "a runner line is not offset served throttled",
      THROTTLED_FIRST,
      "0 one 0\n",
      "offset served throttled",
    ],
    ["the send record is missing", undefined, SERVED_RUNNER, "send record"],
  ])(
    "refuses when %s, and writes no outcome",
    (_label, first, runner, named) => {
      const result = record(first, runner);
      expect(result.status).toBe(1);
      expect(result.err).toContain(named);
      expect(fileLines(result, "summary")).toEqual([]);
    },
  );
});
