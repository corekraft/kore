import { existsSync, readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import {
  READER_TOKEN,
  box,
  gh,
  mints,
  removeBox,
  type Box,
} from "./gh-reader-wrapper-support.js";

const boxes: Box[] = [];
const fresh = (mode: "on" | "off" = "on", guard: "on" | "off" = "on"): Box => {
  const made = box(mode);
  made.env["KORE_GH_CALL_GUARD"] = guard;
  boxes.push(made);
  return made;
};

afterEach(() => {
  for (const made of boxes.splice(0)) {
    removeBox(made);
  }
});

const KORE = ["-R", "corekraft/kore"];
const read = ["pr", "view", "1", ...KORE];

describe("the gh wrapper refuses a command that polls GitHub every few seconds", () => {
  it.each([
    ["run", "watch", "9"],
    ["run", "watch", "9", "--exit-status", ...KORE],
    ["run", ...KORE, "watch", "9"],
    ["run", "--repo=corekraft/kore", "watch", "9"],
  ])("refuses gh %s %s %s, and names the slow loop", (...args) => {
    const made = gh(fresh(), args);

    expect(made.status).toBe(64);
    expect(made.stdout).toBe("");
    expect(made.stderr).toMatch(/gh run watch .*refused/);
    expect(made.stderr).toContain(
      'while s=$(gh run view <id> -R <owner/repo> --json status --jq .status) && [ "$s" != completed ]; do sleep 60; done',
    );
    expect(made.stderr).toContain("A failed read ends the loop");
  });

  it.each([
    ["pr", "checks", "12", "--watch"],
    ["pr", "checks", "--watch=true", "12"],
    ["pr", ...KORE, "checks", "12", "--watch", "--fail-fast"],
  ])("refuses gh %s %s %s, and names harness pr checks", (...args) => {
    const made = gh(fresh(), args);

    expect(made.status).toBe(64);
    expect(made.stdout).toBe("");
    expect(made.stderr).toContain("harness pr checks <pr> --wait");
    expect(made.stderr).toContain(
      "from a checkout of the repository that holds the pull request",
    );
  });

  it("refuses it while the reader is off, and with a preset token", () => {
    expect(gh(fresh("off"), ["run", "watch", "9"]).status).toBe(64);
    expect(
      gh(fresh(), ["run", "watch", "9"], { GH_TOKEN: "preset" }).status,
    ).toBe(64);
  });

  it.each([
    ["pr", "checks", "12", ...KORE],
    ["pr", "checks", "12", "--watch=false", ...KORE],
    ["run", "view", "9", ...KORE],
    ["issue", "list", "--search", "run watch", ...KORE],
  ])("runs gh %s %s %s", (...args) => {
    expect(gh(fresh(), args).status).toBe(0);
  });
});

describe("the gh wrapper while gh-call-guard is off or not set", () => {
  const unset = (): Box => {
    const where = fresh();
    delete where.env["KORE_GH_CALL_GUARD"];
    return where;
  };

  it.each([
    ["off", () => fresh("on", "off")],
    ["not set", unset],
  ])(
    "runs the watch commands, logs nothing and holds each failure: %s",
    (_case, make) => {
      const where = make();
      const log = { KORE_GH_CALL_LOG: join(where.root, "state") };

      expect(gh(where, ["run", "watch", "9", ...KORE], log).status).toBe(0);
      expect(gh(where, ["pr", "checks", "1", "--watch"], log).status).toBe(0);
      expect(existsSync(join(where.root, "state"))).toBe(false);

      const failing = make();
      gh(failing, read, { FAKE_MINT_EXIT: "127" });
      gh(failing, read);
      expect(mints(failing)).toBe(1);
    },
  );
});

describe("the gh wrapper and a mint that could not start", () => {
  it.each(["126", "127"])(
    "holds no failure for the other callers after exit %s, so the next caller mints",
    (exit) => {
      const where = fresh();

      const broken = gh(where, read, { FAKE_MINT_EXIT: exit });
      const next = gh(where, read);

      expect(broken.stdout).toContain("token=none");
      expect(broken.stderr).toContain(`exit ${exit}`);
      expect(next.stdout).toContain(`token=${READER_TOKEN}`);
      expect(mints(where)).toBe(2);
    },
  );

  it("still holds a failure that GitHub gave, so callers do not retry at once", () => {
    const where = fresh();

    gh(where, read, { FAKE_MINT_EXIT: "1" });
    gh(where, read);

    expect(mints(where)).toBe(1);
  });
});

function calls(
  where: Box,
  args: string[],
  extra: Record<string, string> = {},
): string[][] {
  const directory = join(where.root, "state", "gh-calls");
  gh(where, args, { KORE_GH_CALL_LOG: directory, ...extra });
  return readdirSync(directory).flatMap((name) => {
    expect(name).toMatch(/^\d{4}-\d{2}-\d{2}\.tsv$/);
    return readFileSync(join(directory, name), "utf8")
      .trimEnd()
      .split("\n")
      .map((line) => line.split("\t"));
  });
}

describe("the gh wrapper logs each call, and never its content", () => {
  it("writes the time, the login used, the session, the role and the command", () => {
    const rows = calls(fresh(), read, {
      CLAUDE_CODE_SESSION_ID: "session-1",
      KORE_ROLE: "writer",
    });

    expect(rows).toEqual([
      [
        expect.stringMatching(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$/),
        "reader",
        "session-1",
        "writer",
        "pr view",
      ],
    ]);
  });

  it.each([
    [["pr", "merge", "1", "--body", "private words"], "login", "pr merge"],
    [["run", "watch", "9"], "refused", "run watch"],
    [["pr", "checks", "12", "--watch"], "refused", "pr checks"],
    [
      ["api", "-H", "X: private", "repos/corekraft/kore/pulls/12?x=private"],
      "login",
      "api repos/corekraft/kore/pulls/:number",
    ],
    [
      ["api", "graphql", "-f", "query=mutation { private }"],
      "login",
      "api graphql",
    ],
  ])("logs %j as %s, %s", (args, login, label) => {
    const rows = calls(fresh(), args, {
      CLAUDE_CODE_SESSION_ID: "",
      HC_TERMINAL_ID: "",
      KORE_ROLE: "",
    });

    expect(rows.map((row) => row.slice(1))).toEqual([[login, "-", "-", label]]);
    expect(JSON.stringify(rows)).not.toContain("private");
  });

  it("names the login, not the reader, when the token cannot be minted", () => {
    const rows = calls(fresh(), read, { FAKE_MINT_EXIT: "1" });

    expect(rows.map((row) => row[1])).toEqual(["login"]);
  });

  it("writes no log while none is configured", () => {
    const where = fresh();

    expect(gh(where, read).status).toBe(0);
    expect(existsSync(join(where.root, "state"))).toBe(false);
  });

  it("runs the call when the log cannot be written, and names the log and the fix", () => {
    const made = gh(fresh(), read, { KORE_GH_CALL_LOG: "/dev/null/calls" });

    expect(made.status).toBe(0);
    expect(made.stdout).toContain(`token=${READER_TOKEN}`);
    expect(made.stderr.trim().split("\n")).toEqual([
      expect.stringMatching(/call log \/dev\/null\/calls, .*KORE_GH_CALL_LOG/),
    ]);
  });
});
