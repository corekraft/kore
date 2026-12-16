import { expect, test, vi } from "vitest";
import type { Runner } from "../runtime/index.js";
import { checkAppChange } from "./app-change-check.js";
import type { AppSource } from "./app-source.js";

const dir = "/work/leads";
const URL_LINE = "postgres://app:hunter2@db.internal:5432/leads";

function tree(files: Record<string, string>): AppSource {
  return {
    flagsText: async () => "service: leads\nflags: []\n",
    baseFlagsText: async () => "service: leads\nflags: []\n",
    trackedPaths: async () => Object.keys(files),
    changedPaths: async () => Object.keys(files),
    changes: async () => [],
    headText: async (path) => files[path] ?? "",
    headMessage: async () =>
      "test: add a fixture\n\nSafety-pattern: no-behaviour-change\n",
    commits: async () => [],
  };
}

function trufflehogFinding(path: string, line: number, detector: string) {
  const run = vi.fn<Runner["run"]>().mockResolvedValue({
    stdout: `${JSON.stringify({
      SourceMetadata: {
        Data: { Filesystem: { file: `${dir}/${path}`, line } },
      },
      DetectorName: detector,
    })}\n`,
    stderr: "",
    code: 0,
  });
  return { run } satisfies Runner;
}

test("a private key header added to a test file fails the change and names the file and line", async () => {
  const runner = {
    run: vi.fn<Runner["run"]>().mockResolvedValue({
      stdout: "",
      stderr: "",
      code: 0,
    }),
  } satisfies Runner;
  const report = await checkAppChange(
    tree({
      "src/test/kotlin/RedactionTest.kt": [
        "class RedactionTest {",
        '  val key = """',
        "-----BEGIN PRIVATE KEY-----",
        '"""',
        "}",
      ].join("\n"),
    }),
    { identitySource: false, plaintextScan: { runner, dir } },
  );
  expect(report).toEqual({
    verdict: "fail",
    failures: ["src/test/kotlin/RedactionTest.kt:3: private-key"],
  });
});

test("a Postgres URL with a password in a test file fails the change and names the file, line and detector", async () => {
  const report = await checkAppChange(
    tree({ "tests/n1-scripts.test.mjs": `const url = "${URL_LINE}";\n` }),
    {
      identitySource: false,
      plaintextScan: {
        runner: trufflehogFinding("tests/n1-scripts.test.mjs", 1, "Postgres"),
        dir,
      },
    },
  );
  expect(report).toEqual({
    verdict: "fail",
    failures: ["tests/n1-scripts.test.mjs:1: plaintext-secret:Postgres"],
  });
  expect(JSON.stringify(report)).not.toContain("hunter2");
});

test("a commit that adds a migration and a new flag under a pattern the gate refuses fails the change and names the commit", async () => {
  const flags = (names: string[]) =>
    `service: leads\nflags: [${names.map((name) => `{name: ${name}}`).join(", ")}]\n`;
  const commit = (sha: string, message: string, changedPaths: string[]) => ({
    sha,
    message,
    changedPaths,
    flagsText: flags(["leads.new-checkout"]),
    parentFlagsText: flags([]),
  });
  const source: AppSource = {
    ...tree({}),
    commits: async () => [
      commit(
        "1111111aaaa",
        "docs: note\n\nSafety-pattern: no-behaviour-change\n",
        ["README.md"],
      ),
      commit(
        "2222222bbbb",
        "feat: add a table\n\nSafety-pattern: no-behaviour-change\n",
        ["migrations/001_create_leads.sql", "flags.yaml"],
      ),
    ],
  };
  const report = await checkAppChange(source, { identitySource: false });
  expect(report.verdict).toBe("fail");
  expect(report.failures.join("\n")).toContain(
    "commit 2222222 (feat: add a table)",
  );
});
