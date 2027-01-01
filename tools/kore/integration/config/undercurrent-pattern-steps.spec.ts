import { afterEach, expect, test } from "vitest";
import {
  expectApps,
  fixture,
  judge,
  REPORT,
  removeFixtures,
  runChangedStep,
} from "./undercurrent-pattern-steps-support.js";

afterEach(async () => {
  await removeFixtures();
});

test("reports no changed published app when only an unrelated folder changes", async () => {
  const workspace = await fixture({ "docs/note.md": "one\n" });
  const result = await runChangedStep(workspace);
  expect(result.status).toBe(0);
  expectApps(result.output, "");
});

test("runs the fixture and steps when the caller environment sets GIT_ variables", async () => {
  const names = ["GIT_DIR", "GIT_WORK_TREE", "GIT_INDEX_FILE", "GIT_OBJECT_DIRECTORY", "GIT_CONFIG_GLOBAL"];
  const saved = names.map((name) => [name, process.env[name]] as const);
  for (const name of names) {
    process.env[name] = `/nonexistent/${name}`;
  }
  try {
    const workspace = await fixture({ "apps/lanes/index.ts": "one\n" });
    const result = await runChangedStep(workspace);
    expect(result.status).toBe(0);
    expectApps(result.output, "apps/lanes");
  } finally {
    for (const [name, value] of saved) {
      if (value === undefined) {
        delete process.env[name];
      } else {
        process.env[name] = value;
      }
    }
  }
});

test("reports apps/lanes when only apps/lanes changes", async () => {
  const workspace = await fixture({ "apps/lanes/index.ts": "one\n" });
  const result = await runChangedStep(workspace);
  expect(result.status).toBe(0);
  expectApps(result.output, "apps/lanes");
});

test("reports each changed published app in PUBLISHED_APPS order", async () => {
  const workspace = await fixture({
    "apps/undercurrent/index.ts": "two\n",
    "apps/agent-runtime/index.ts": "one\n",
  });
  const result = await runChangedStep(workspace);
  expect(result.status).toBe(0);
  expectApps(result.output, "apps/agent-runtime apps/undercurrent");
});

test("does not count a folder whose name starts with a published app folder", async () => {
  const workspace = await fixture({ "apps/lanes-other/index.ts": "one\n" });
  const result = await runChangedStep(workspace);
  expect(result.status).toBe(0);
  expectApps(result.output, "");
});

test("reports apps/lanes when a file moves from apps/lanes to docs", async () => {
  const text =
    Array.from({ length: 25 }, (_, index) => `line ${index + 1}`).join("\n") +
    "\n";
  const workspace = await fixture(
    { "apps/lanes/moved.md": null, "docs/moved.md": text },
    { "apps/lanes/moved.md": text },
  );
  const result = await runChangedStep(workspace);
  expect(result.status).toBe(0);
  expectApps(result.output, "apps/lanes");
});

test("reports apps/lanes when a new file below apps/lanes has a non-ASCII name", async () => {
  const workspace = await fixture({ "apps/lanes/\u00e4.txt": "one\n" });
  const result = await runChangedStep(workspace);
  expect(result.status).toBe(0);
  expectApps(result.output, "apps/lanes");
});

test("exits 1 and names the app and squash message when kore reports a failing verdict", async () => {
  const workspace = await fixture({ "apps/lanes/index.ts": "one\n" });
  const { result, calls } = await judge(workspace, "apps/lanes", "fail");
  expect(result.status).toBe(1);
  expect(result.stderr).toContain("apps/lanes");
  expect(result.stderr).toContain("commit-messages");
  expect(calls).toEqual(["apps/lanes commit-messages"]);
});

test("refuses a pull request that changes more than one published app when one app fails", async () => {
  const workspace = await fixture({
    "apps/lanes/index.ts": "one\n",
    "apps/undercurrent/index.ts": "two\n",
  });
  const { result, calls } = await judge(
    workspace,
    "apps/lanes apps/undercurrent",
    "fail-undercurrent",
  );
  expect(result.status).toBe(1);
  expect(result.stderr).toContain(
    "One Identity-test line names a test of one app. When the pull request changes code in more than one published app, make one pull request for each app.",
  );
  expect(calls).toEqual([
    "apps/lanes commit-messages",
    "apps/lanes pull-request-body",
    "apps/undercurrent commit-messages",
  ]);
});

test("passes every changed app and prints each report", async () => {
  const workspace = await fixture({
    "apps/lanes/index.ts": "one\n",
    "apps/undercurrent/index.ts": "two\n",
  });
  const { result, calls } = await judge(
    workspace,
    "apps/lanes apps/undercurrent",
    "pass",
  );
  expect(result.status).toBe(0);
  expect(result.stdout.split("\n").filter((line) => line === REPORT)).toEqual([
    REPORT, REPORT, REPORT, REPORT,
  ]);
  expect(calls).toEqual([
    "apps/lanes commit-messages",
    "apps/lanes pull-request-body",
    "apps/undercurrent commit-messages",
    "apps/undercurrent pull-request-body",
  ]);
});

test("reports apps/lanes for a name with a double quote, a tab, a newline and a backslash", async () => {
  const workspace = await fixture({ "apps/lanes/a\"b\tc\nd\\e.txt": "one\n" });
  expectApps((await runChangedStep(workspace)).output, "apps/lanes");
});

test("exits nonzero when git cannot diff the base", async () => {
  const workspace = await fixture({ "apps/lanes/index.ts": "one\n" });
  const result = await runChangedStep({ ...workspace, base: "0".repeat(40) });
  expect(result.status).not.toBe(0);
  expect(result.stderr).toContain("git diff failed");
});
