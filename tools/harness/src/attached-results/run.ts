import { join } from "node:path";
import {
  CommandError,
  type FileSystem,
  type Runner,
} from "../runtime/index.js";
import {
  recordResult,
  type AttachedResult,
  type TestCounts,
} from "./record.js";

export interface RelatedTestPorts {
  runner: Runner;
  fs: Pick<FileSystem, "writeFile">;
  root: string;
  env: Readonly<Record<string, string | undefined>>;
}

const CI_CHECK_ENV = "KORE_CI_CHECK";

function testEnvironment(
  env: Readonly<Record<string, string | undefined>>,
): Record<string, string> {
  const copy: Record<string, string> = {};
  for (const [name, value] of Object.entries(env)) {
    if (value !== undefined) {
      copy[name] = value;
    }
  }
  return { ...copy, [CI_CHECK_ENV]: "true" };
}

export interface RelatedRun extends AttachedResult {
  record: string;
  output: string;
}

const RESULT_FOLDER = ".kore/report";
const OUTPUT_TAIL = 2000;
const FULL_COMMIT = /^[0-9a-f]{40}$/;
const UNIT_FILE = /^tools\/(harness\/(src|tests)|kore\/src)\/.*\.ts$/;
const NOT_UNIT_FILE =
  /\.live\.spec\.ts$|(^|\/)integration\/|\.integration\.spec\.ts$|\.docker\.spec\.ts$/;
const ESCAPE = String.fromCharCode(27);
const COLOR_CODE = /^\[[0-9;]*m/;
const SUMMARY_LINE = /^[ \t]*Tests[ \t]+(.*)$/gm;
const PASSED = /(\d+) passed/;
const FAILED = /(\d+) failed/;
const SKIPPED = /(\d+) skipped/;

function withoutColor(output: string): string {
  const [first = "", ...rest] = output.split(ESCAPE);
  return [first, ...rest.map((part) => part.replace(COLOR_CODE, ""))].join("");
}

function isCountedUnitFile(name: string): boolean {
  return UNIT_FILE.test(name) && !NOT_UNIT_FILE.test(name);
}

const LISTED_PATHS = 3;

function uncountedMessage(others: string[]): string {
  const shown = others.slice(0, LISTED_PATHS).join(", ");
  const more =
    others.length > LISTED_PATHS
      ? ` and ${others.length - LISTED_PATHS} more`
      : "";
  return `The change names paths that this run does not count: ${shown}${more}. CI can select tests for them, and this run cannot prove those tests, so it writes no passed result. Move those paths to a separate change, then run \`harness pr test\` again.`;
}

async function changedUnitFiles(
  ports: RelatedTestPorts,
  base: string,
): Promise<string[]> {
  const done = await ports.runner.run(
    "git",
    ["diff", "--no-renames", "--name-only", `origin/${base}...HEAD`],
    { cwd: ports.root },
  );
  if (done.code !== 0) {
    throw new CommandError(
      `git could not list the changed files against origin/${base}: ${done.stderr.trim()}. Run \`git fetch origin\`, then run \`harness pr test\` again.`,
    );
  }
  const names = done.stdout
    .split("\n")
    .map((name) => name.trim())
    .filter((name) => name !== "");
  const files = names.filter(isCountedUnitFile);
  if (files.length === 0) {
    throw new CommandError(
      `No changed unit file to test against origin/${base}. A unit file is a .ts source or spec file under tools/harness/src, tools/harness/tests or tools/kore/src, and not an integration or live spec. Change one, commit it, then run \`harness pr test\` again.`,
    );
  }
  const others = names.filter((name) => !isCountedUnitFile(name));
  if (others.length > 0) {
    throw new CommandError(uncountedMessage(others));
  }
  return files;
}

async function refuseDirtyTree(ports: RelatedTestPorts): Promise<void> {
  const done = await ports.runner.run("git", ["status", "--porcelain"], {
    cwd: ports.root,
  });
  if (done.code !== 0) {
    throw new CommandError(
      `git could not read the working tree: ${done.stderr.trim()}. Check that this folder is a git checkout, then run \`harness pr test\` again.`,
    );
  }
  const changes = done.stdout.trim();
  if (changes !== "") {
    const first = changes.split("\n").slice(0, 3).join("; ");
    throw new CommandError(
      `The working tree has uncommitted changes, such as ${first}. The run tests the files on disk, but the record names HEAD. Commit the changes, then run \`harness pr test\` again.`,
    );
  }
}

async function refuseChangeDuringRun(
  ports: RelatedTestPorts,
  commit: string,
): Promise<void> {
  await refuseDirtyTree(ports);
  const now = await headOf(ports);
  if (now !== commit) {
    throw new CommandError(
      `HEAD moved from ${commit} to ${now} during the run, so the tests did not test the commit the record names. No record was written. Run \`harness pr test\` again on the commit you want to test.`,
    );
  }
}

async function headOf(ports: RelatedTestPorts): Promise<string> {
  const done = await ports.runner.run("git", ["rev-parse", "HEAD"], {
    cwd: ports.root,
  });
  const commit = done.stdout.trim();
  if (done.code !== 0 || !FULL_COMMIT.test(commit)) {
    throw new CommandError(
      `HEAD is not a full commit hash: git printed "${commit}". Commit the change, so that HEAD names a commit, then run \`harness pr test\` again.`,
    );
  }
  return commit;
}

function numberOf(summary: string, pattern: RegExp): number {
  const match = pattern.exec(summary);
  return match === null ? 0 : Number(match[1]);
}

function countsOf(output: string): TestCounts {
  const counts: TestCounts = { passed: 0, failed: 0, skipped: 0 };
  for (const [, summary = ""] of withoutColor(output).matchAll(SUMMARY_LINE)) {
    counts.passed += numberOf(summary, PASSED);
    counts.failed += numberOf(summary, FAILED);
    counts.skipped += numberOf(summary, SKIPPED);
  }
  return counts;
}

export async function runRelatedTests(
  ports: RelatedTestPorts,
  base: string,
): Promise<RelatedRun> {
  await refuseDirtyTree(ports);
  const files = await changedUnitFiles(ports, base);
  const commit = await headOf(ports);
  const done = await ports.runner.run(
    "mise",
    ["run", "test-related", ...files],
    {
      cwd: ports.root,
      env: testEnvironment(ports.env),
    },
  );
  const output = `${done.stdout}${done.stderr}`;
  await refuseChangeDuringRun(ports, commit);
  const recorded = recordResult({
    commit,
    commands: [`${CI_CHECK_ENV}=true mise run test-related ${files.join(" ")}`],
    counts: countsOf(output),
    endCode: done.code,
  });
  const record = join(
    ports.root,
    RESULT_FOLDER,
    `attached-result-${commit}.json`,
  );
  await ports.fs.writeFile(record, `${JSON.stringify(recorded, null, 2)}\n`);
  return { ...recorded, record, output: output.trim().slice(-OUTPUT_TAIL) };
}
