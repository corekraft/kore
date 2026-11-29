import { describe, expect, it, vi } from "vitest";
import type { RunResult } from "../runtime/index.js";
import { CommandError } from "../runtime/index.js";
import { contextWith } from "./command-support.js";
import { graphCheckCommand } from "./plan-graph-check.js";

// The command runs through the runner seam: a fake runner answers each gh call, and the real graph
// reader and rules run on top of it. Only gh's GET answers and the repository name are faked.
const ok = (stdout: string): RunResult => ({ code: 0, stdout, stderr: "" });
const notFound: RunResult = {
  code: 1,
  stdout: "",
  stderr: "gh: HTTP 404: Not Found",
};

interface GhCall {
  command: string;
  args: string[];
}

function fakeGh(endpoints: Record<string, unknown>) {
  const calls: GhCall[] = [];
  const answer = (command: string, args: readonly string[]) => {
    calls.push({ command, args: [...args] });
    if (command === "gh" && args[0] === "repo") {
      return Promise.resolve(ok('{"nameWithOwner":"corekraft/kore"}'));
    }
    const path = (args.at(-1) ?? "").split("?")[0] ?? "";
    if (path in endpoints) {
      return Promise.resolve(ok(JSON.stringify(endpoints[path])));
    }
    if (path.endsWith("/sub_issues") || path.endsWith("/blocked_by")) {
      return Promise.resolve(ok("[]"));
    }
    return Promise.resolve(notFound);
  };
  return { calls, runner: { run: answer } };
}

const REPO = "repos/corekraft/kore";

/** A GitHub issue object as gh's REST answer carries it. */
const issue = (
  number: number,
  options: { state?: string; labels?: string[]; body?: string } = {},
) => ({
  number,
  state: options.state ?? "open",
  labels: (options.labels ?? ["shape:impl"]).map((name) => ({ name })),
  body: options.body ?? "",
  assignees: [],
  created_at: "2026-11-01T00:00:00Z",
});

const blockers = (number: number, ...by: number[]) => [
  [
    `${REPO}/issues/${number}/dependencies/blocked_by`,
    by.map((n) => ({ number: n })),
  ],
];

/** Feature 10 with two sub-issues, 11 then 12, where 12 is blocked by 11: a clean chain of depth 2. */
function cleanEndpoints(): Record<string, unknown> {
  return {
    [`${REPO}/issues/10`]: issue(10, { labels: ["shape:contract"] }),
    [`${REPO}/issues/10/sub_issues`]: [
      issue(11, { labels: ["shape:contract"] }),
      issue(12),
    ],
    ...Object.fromEntries(blockers(12, 11)),
  };
}

function run(
  options: {
    operand?: string;
    json?: boolean;
    from?: string;
    endpoints?: Record<string, unknown>;
    files?: Record<string, string>;
  } = {},
) {
  const out: string[] = [];
  const err: string[] = [];
  const gh = fakeGh(options.endpoints ?? {});
  const readFile = vi.fn((path: string) => {
    const text = options.files?.[path];
    return text === undefined
      ? Promise.reject(new Error(`ENOENT: no such file ${path}`))
      : Promise.resolve(text);
  });
  const context = contextWith(
    {
      runner: gh.runner,
      root: () => Promise.resolve("/repo"),
      cwd: "/work",
      fs: { readFile },
      stdout: (text: string) => out.push(text),
      stderr: (text: string) => err.push(text),
    },
    options.from === undefined ? {} : { from: options.from },
    options.json ?? false,
    options.operand,
  );
  return {
    exit: () => graphCheckCommand.run(context),
    calls: gh.calls,
    readFile,
    out: () => out.join(""),
    err: () => err.join(""),
  };
}

const draft = (nodes: unknown[]) => JSON.stringify({ nodes });

describe("plan graph-check on one feature", () => {
  it("exits 0 and prints the critical path on a clean feature", async () => {
    const check = run({ operand: "10", endpoints: cleanEndpoints() });
    expect(await check.exit()).toBe(0);
    expect(check.out()).toBe(
      "Critical path: 2 tickets deep: #11 blocks #12; proof tail 0 links.\nNo findings.\n",
    );
  });

  it("exits 1 and names each finding with its fix on a bad feature", async () => {
    const endpoints = cleanEndpoints();
    endpoints[`${REPO}/issues/10/sub_issues`] = [
      issue(11, { labels: ["shape:contract"] }),
      issue(12),
      issue(13, { labels: [] }),
    ];
    const check = run({ operand: "10", endpoints });
    expect(await check.exit()).toBe(1);
    expect(check.out()).toContain("shape #13: #13 has no shape");
    expect(check.out()).toContain("\n  Add one shape label to #13: shape:");
  });
});

describe("plan graph-check on one feature: its reports", () => {
  it("prints the structured report under --json, with the critical path and no info line", async () => {
    const check = run({
      operand: "10",
      json: true,
      endpoints: cleanEndpoints(),
    });
    expect(await check.exit()).toBe(0);
    expect(JSON.parse(check.out())).toEqual({
      feature: 10,
      criticalPath: { depth: 2, tickets: [11, 12], proofTail: 0 },
      cycles: [],
      findings: [],
    });
  });

  it("reports each loop as a cycle, with no critical path, and exits 1", async () => {
    const endpoints = cleanEndpoints();
    endpoints[`${REPO}/issues/11/dependencies/blocked_by`] = [{ number: 12 }];
    const check = run({ operand: "10", json: true, endpoints });
    expect(await check.exit()).toBe(1);
    const report = JSON.parse(check.out()) as {
      criticalPath: unknown;
      cycles: { rule: string; issue: number }[];
    };
    expect(report.criticalPath).toBeNull();
    expect(report.cycles).toEqual([
      expect.objectContaining({ rule: "cycle", issue: 11 }),
    ]);
  });

  it("checks a decision's brief through decide's parser, failing on a body with no brief", async () => {
    const endpoints = cleanEndpoints();
    endpoints[`${REPO}/issues/10/sub_issues`] = [
      issue(11, { labels: ["shape:decision"], body: "no brief here" }),
    ];
    const check = run({ operand: "10", endpoints });
    expect(await check.exit()).toBe(1);
    expect(check.out()).toContain("decision #11");
    expect(check.out()).toContain("without a usable brief");
  });

  it("reads only GitHub's GET calls and the repository name, never a write", async () => {
    const check = run({ operand: "10", endpoints: cleanEndpoints() });
    await check.exit();
    expect(check.calls.every((call) => call.command === "gh")).toBe(true);
    const methods = check.calls
      .filter((call) => call.args.includes("--method"))
      .map((call) => call.args[call.args.indexOf("--method") + 1]);
    expect(methods.length).toBeGreaterThan(0);
    expect(methods.every((method) => method === "GET")).toBe(true);
  });

  it("refuses a feature GitHub cannot find, naming the issue and the fix", async () => {
    const check = run({ operand: "10" });
    await expect(check.exit()).rejects.toThrow(
      /Issue #10 was not found in corekraft\/kore/,
    );
    await expect(check.exit()).rejects.toBeInstanceOf(CommandError);
  });

  it("refuses a missing or non-numeric feature, naming the usage", async () => {
    await expect(run().exit()).rejects.toThrow(/Missing or invalid feature/);
    await expect(run({ operand: "abc" }).exit()).rejects.toThrow(
      /Missing or invalid feature/,
    );
  });

  it("refuses a feature given together with --from, since a draft is checked on its own", async () => {
    await expect(
      run({ operand: "10", from: "draft.json" }).exit(),
    ).rejects.toThrow(/not both/);
  });
});

describe("plan graph-check --from a draft graph", () => {
  it("checks the draft with no GitHub call, reading the file from the working directory", async () => {
    const check = run({
      from: "draft.json",
      files: {
        "/work/draft.json": draft([
          { number: 1, state: "open", labels: ["shape:contract"] },
          { number: 2, state: "open", labels: ["shape:impl"], blockedBy: [1] },
        ]),
      },
    });
    expect(await check.exit()).toBe(0);
    expect(check.readFile).toHaveBeenCalledWith("/work/draft.json");
    expect(check.calls).toEqual([]);
    expect(check.out()).toContain("#1 blocks #2");
  });

  it("reports the draft's findings with exit 1, and its feature as null under --json", async () => {
    const check = run({
      from: "draft.json",
      json: true,
      files: { "/work/draft.json": draft([{ number: 5, state: "open" }]) },
    });
    expect(await check.exit()).toBe(1);
    const report = JSON.parse(check.out()) as {
      feature: unknown;
      findings: { rule: string; issue: number }[];
    };
    expect(report.feature).toBeNull();
    expect(report.findings).toEqual([
      expect.objectContaining({ rule: "shape", issue: 5 }),
    ]);
  });

  it("refuses a draft file it cannot read, naming the path", async () => {
    await expect(run({ from: "missing.json" }).exit()).rejects.toThrow(
      /Cannot read the draft graph \/work\/missing\.json/,
    );
  });

  it("refuses a draft that names a blocker it does not list, naming the issue to add", async () => {
    const check = run({
      from: "draft.json",
      files: {
        "/work/draft.json": draft([
          { number: 2, state: "open", labels: ["shape:impl"], blockedBy: [9] },
        ]),
      },
    });
    await expect(check.exit()).rejects.toThrow(
      /#2 is blocked by #9, which is not in the issue list/,
    );
  });
});
