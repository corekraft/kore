import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, expect, it } from "vitest";
import { run } from "../../src/cli/index.js";
import { judgeEvidence } from "../../src/evidence/index.js";
import { renderPrBody } from "../../src/judge/index.js";
import { cleanGitEnv } from "../../src/testing/index.js";
import {
  FakeGh,
  PR,
  REPO,
  RepoRunner,
  SECRET,
  depsFor,
  makeFixture,
  type Fixture,
} from "./pr-evidence-support.js";

const TEST_COMMAND = "node tests/greeting.spec.mjs";

let fixture: Fixture;
let gh: FakeGh;
let runner: RepoRunner;
let out: string[];
let err: string[];
let diagram: string;
let originalBody: string;

beforeEach(async () => {
  fixture = await makeFixture();
  originalBody = renderPrBody({
    body: "Greet the world.",
    pattern: "no-behaviour-change",
    issue: 2201,
  }).body;
  gh = new FakeGh({
    head: fixture.head,
    base: fixture.base,
    labels: ["shape:impl"],
    body: originalBody,
  });
  runner = new RepoRunner(gh);
  out = [];
  err = [];
  diagram = join(fixture.scratch, "diagram.mmd");
  writeFileSync(diagram, "flowchart LR\n  greet --> world\n");
});

afterEach(() => {
  fixture.remove();
});

const evidence = (flags: readonly string[]): Promise<number> =>
  run(
    ["pr", "evidence", String(PR), ...flags],
    depsFor(runner, fixture, out, err),
  );

it("runs each command in a clean checkout of the head, not the working tree", async () => {
  const code = await evidence([
    "--run",
    "git rev-parse HEAD",
    "--run",
    "test -e scratch.txt; echo exit=$?",
    "--run",
    TEST_COMMAND,
    "--diagram",
    diagram,
    "--test",
    TEST_COMMAND,
  ]);

  expect(err).toEqual([]);
  expect(code).toBe(0);
  const [body] = gh.edits;
  expect(body).toContain(`Head: \`${fixture.head}\``);
  expect(body).toMatch(
    new RegExp(
      `\`git rev-parse HEAD\` exits 0\\n\\n\`\`\`text\\n${fixture.head}\\n\`\`\``,
    ),
  );
  expect(body).toMatch(/^exit=1$/m);
  const worktrees = await runner.run(
    "git",
    ["worktree", "list", "--porcelain"],
    { cwd: fixture.root, env: cleanGitEnv() },
  );
  expect(worktrees.stdout.match(/^worktree /gm)).toHaveLength(1);
});

it("proves a named test that fails at the merge base, with only the test files applied", async () => {
  const code = await evidence([
    "--run",
    TEST_COMMAND,
    "--diagram",
    diagram,
    "--test",
    TEST_COMMAND,
  ]);

  expect(code).toBe(0);
  expect(out.join("")).toContain("1 test(s) at the merge base");
  const [body] = gh.edits;
  expect(body).toContain(fixture.mergeBase);
  expect(body).not.toContain(fixture.base);
  expect(body).toContain("tests/greeting.spec.mjs");
  expect(body).toContain(
    `\`${TEST_COMMAND}\` exits 1 at the merge base \`${fixture.mergeBase}\`, so it proves the change.`,
  );
  expect(body).toContain("AssertionError");
});

it("refuses a secret the scan finds, and posts neither the body nor the status", async () => {
  const code = await evidence([
    "--run",
    `echo ${SECRET}`,
    "--diagram",
    diagram,
    "--test",
    TEST_COMMAND,
  ]);

  expect(code).toBe(1);
  expect(err.join("")).toContain("matched a secret the scan flags (FakeToken)");
  expect(err.join("")).not.toContain(SECRET);
  expect(gh.edits).toEqual([]);
  expect(gh.statuses).toEqual([]);
  expect(gh.body).toBe(originalBody);
});

it("links the kore/evidence status to its run and names the run, head and main start in the Evidence text", async () => {
  const runUrl = "https://github.com/corekraft/kore/actions/runs/4242";
  const code = await run(
    [
      "pr",
      "evidence",
      String(PR),
      "--run",
      TEST_COMMAND,
      "--diagram",
      diagram,
      "--test",
      TEST_COMMAND,
    ],
    depsFor(runner, fixture, out, err, {
      PATH: process.env["PATH"] ?? "",
      GITHUB_SERVER_URL: "https://github.com",
      GITHUB_REPOSITORY: "corekraft/kore",
      GITHUB_RUN_ID: "4242",
      GITHUB_REF: "refs/heads/main",
    }),
  );

  expect(code).toBe(0);
  const [body] = gh.edits;
  expect(body).toContain(
    `Run ${runUrl}, started from main. The run checks out head \`${fixture.head}\`.`,
  );
  expect(gh.statuses).toEqual([
    expect.objectContaining({
      sha: fixture.head,
      context: "kore/evidence",
      state: "success",
      targetUrl: runUrl,
    }),
  ]);
});

it("posts a kore/evidence digest that matches the Evidence section the body now holds", async () => {
  const code = await evidence([
    "--run",
    TEST_COMMAND,
    "--diagram",
    diagram,
    "--test",
    TEST_COMMAND,
  ]);

  expect(code).toBe(0);
  expect(gh.statuses).toEqual([
    expect.objectContaining({
      sha: fixture.head,
      context: "kore/evidence",
      state: "success",
      description: expect.stringMatching(/^sha256:[0-9a-f]{64}$/) as string,
    }),
  ]);
  expect(gh.statuses[0]?.targetUrl).toBeUndefined();
  const judged = {
    pr: PR,
    repo: REPO,
    root: fixture.root,
    head: fixture.head,
  };
  expect(await judgeEvidence(runner, judged)).toEqual([]);

  gh.body = gh.body.replace("exits 0", "exits 9");
  expect(await judgeEvidence(runner, judged)).toEqual([
    expect.objectContaining({ item: "evidence-stale" }),
  ]);
});
