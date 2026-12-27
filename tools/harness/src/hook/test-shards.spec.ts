import { describe, expect, it, vi } from "vitest";
import { hookCommand } from "./io.js";
import "./test-shards.js";
import {
  ROOT,
  callHandler,
  depsOf,
  gitAnswer,
  type Handler,
} from "./test-budget-support.js";

vi.mock("./io.js");

const [, , handler] = vi.mocked(hookCommand).mock.calls[0] as Parameters<
  typeof hookCommand
>;

const PACKAGE = "tools/harness";
const PACKAGE_ROOT = `${ROOT}/${PACKAGE}`;
const JOB_1 = "unit-harness-shard-1";
const JOB_2 = "unit-harness-shard-2";
const MERGE = "unit-harness-merge";
const MAIN = "a".repeat(40);
const OTHER_MAIN = "b".repeat(40);

interface Setup {
  shard1?: string[] | null;
  shard2?: string[] | null;
  unsharded?: string[];
  vitest?: { code: number; stderr: string };
  env?: Record<string, string>;
}

const reportText = (index: number, files: string[]) =>
  JSON.stringify({
    runMs: 1000,
    workers: 4,
    shard: { index, count: 2 },
    files: files.map((file) => ({
      name: `${PACKAGE_ROOT}/${file}`,
      ms: 1,
      tests: [],
    })),
  });

const listText = (files: string[]) =>
  JSON.stringify(
    files.map((file) => ({
      file: `${PACKAGE_ROOT}/${file}`,
      projectName: "unit",
    })),
  );

function run(setup: Setup, options: Record<string, string | boolean> = {}) {
  const files: Record<string, string> = {};
  for (const [index, list] of [
    [1, setup.shard1],
    [2, setup.shard2],
  ] as const) {
    if (list !== null) {
      files[`${PACKAGE_ROOT}/test-results/unit-${index}.json`] = reportText(
        index,
        list ?? [],
      );
    }
  }
  const { deps } = depsOf({ files });
  const vitest = setup.vitest ?? { code: 0, stderr: "" };
  deps.runner = {
    run: vi.fn(async (command: string, args: readonly string[]) =>
      command === "npx" && args.includes("list")
        ? {
            code: vitest.code,
            stdout: listText(setup.unsharded ?? []),
            stderr: vitest.stderr,
          }
        : gitAnswer(args),
    ),
  };
  deps.env = setup.env ?? {};
  return callHandler(handler as Handler, deps, {
    package: PACKAGE,
    ...options,
  });
}

const needsOf = (
  jobs: Record<string, { result?: string; main?: string }>,
): string =>
  JSON.stringify(
    Object.fromEntries(
      Object.entries(jobs).map(([name, { result, main }]) => [
        name,
        {
          result,
          outputs: main === undefined ? {} : { "main-commit": main },
        },
      ]),
    ),
  );

const passedJobs = (mainOf: Record<string, string> = {}) =>
  needsOf({
    [JOB_1]: { result: "success", main: mainOf[JOB_1] ?? MAIN },
    [JOB_2]: { result: "success", main: mainOf[JOB_2] ?? MAIN },
  });

const TWO_FILES = {
  shard1: ["src/a.spec.ts"],
  shard2: ["src/b.spec.ts"],
  unsharded: ["src/a.spec.ts", "src/b.spec.ts"],
};

describe("harness hook test-shards: each spec file runs in one shard", () => {
  it("passes two shards that split the unsharded list, each file once", async () => {
    const result = await run({
      shard1: ["src/a.spec.ts", "src/b.spec.ts"],
      shard2: ["src/c.spec.ts", "src/d.spec.ts"],
      unsharded: [
        "src/a.spec.ts",
        "src/b.spec.ts",
        "src/c.spec.ts",
        "src/d.spec.ts",
      ],
    });
    expect(result.code).toBe(0);
    expect(result.stdout).toBe(
      "test-shards: the 2 shards ran 4 spec files, each once, the same as the unsharded list\n",
    );
    expect(result.stderr).toBeUndefined();
  });

  it("refuses a spec file that runs in two shards, and names the file and its count", async () => {
    const result = await run({
      shard1: ["src/a.spec.ts", "src/b.spec.ts"],
      shard2: ["src/a.spec.ts"],
      unsharded: ["src/a.spec.ts", "src/b.spec.ts"],
    });
    expect(result.code).toBe(1);
    expect(result.stderr).toBe(
      "test-shards: the shards ran 3 spec files, and the unsharded list has 2; the two counts must be equal. Run mise run harness-test-sharded, then check again\n" +
        "test-shards: tools/harness/src/a.spec.ts runs 2 times across the shards; each spec file must run in exactly one shard. Run mise run harness-test-sharded, then check again\n",
    );
  });

  it("refuses an unsharded spec file that no shard ran, and names it", async () => {
    const result = await run({
      shard1: ["src/a.spec.ts"],
      shard2: ["src/c.spec.ts"],
      unsharded: ["src/a.spec.ts", "src/b.spec.ts", "src/c.spec.ts"],
    });
    expect(result.code).toBe(1);
    expect(result.stderr).toBe(
      "test-shards: the shards ran 2 spec files, and the unsharded list has 3; the two counts must be equal. Run mise run harness-test-sharded, then check again\n" +
        "test-shards: tools/harness/src/b.spec.ts runs in no shard, but the unsharded list has it; each spec file must run in exactly one shard. Run mise run harness-test-sharded, then check again\n",
    );
  });

  it("refuses a file that a shard ran but the unsharded list does not have, and names it", async () => {
    const result = await run({
      shard1: ["src/a.spec.ts", "src/x.spec.ts"],
      shard2: [],
      unsharded: ["src/a.spec.ts", "src/b.spec.ts"],
    });
    expect(result.code).toBe(1);
    expect(result.stderr).toBe(
      "test-shards: tools/harness/src/b.spec.ts runs in no shard, but the unsharded list has it; each spec file must run in exactly one shard. Run mise run harness-test-sharded, then check again\n" +
        "test-shards: tools/harness/src/x.spec.ts ran in a shard, but the unsharded list does not have it. The unsharded list is what vitest list --filesOnly --json prints. Run mise run harness-test-sharded to write new reports and to check again. If the message stays, compare the include globs in tools/harness/vitest.config.ts\n",
    );
  });
});

describe("harness hook test-shards: the reports and the unsharded list it reads", () => {
  it("refuses a shard that wrote no unit report, and names the report it lacks", async () => {
    const result = await run({ ...TWO_FILES, shard2: null });
    expect(result.code).toBe(1);
    expect(result.stderr).toBe(
      "test-shards: shard 2 of 2 wrote no unit report at tools/harness/test-results/unit-2.json, so its spec files are unknown. Run mise run harness-test-sharded to write both reports, then check again\n",
    );
  });

  it("refuses when vitest cannot list the unsharded files, and names its error", async () => {
    const result = await run({
      ...TWO_FILES,
      vitest: { code: 1, stderr: "Cannot find config\n" },
    });
    expect(result.code).toBe(1);
    expect(result.stderr).toBe(
      "test-shards: vitest list --filesOnly --json failed with exit 1, so the unsharded list is unknown: Cannot find config. Run npx vitest list --filesOnly --json in tools/harness to see the cause\n",
    );
  });
});

describe("harness hook test-shards --jobs: the results of the shard jobs", () => {
  const withJobs = (env: Record<string, string>) =>
    run({ ...TWO_FILES, env }, { jobs: true });

  it("passes when both shards passed and the three jobs tested one main commit", async () => {
    const result = await withJobs({
      UNIT_SHARD_JOBS: passedJobs(),
      UNIT_SHARD_MAIN: MAIN,
    });
    expect(result.code).toBe(0);
    expect(result.stdout).toBe(
      "test-shards: the 2 shards ran 2 spec files, each once, the same as the unsharded list\n" +
        `test-shards: ${JOB_1} and ${JOB_2} passed, and every job tested main commit ${MAIN}\n`,
    );
  });

  it("refuses a shard that was cancelled, and names its job and its result", async () => {
    const result = await withJobs({
      UNIT_SHARD_JOBS: needsOf({
        [JOB_1]: { result: "success", main: MAIN },
        [JOB_2]: { result: "cancelled", main: MAIN },
      }),
      UNIT_SHARD_MAIN: MAIN,
    });
    expect(result.code).toBe(1);
    expect(result.stderr).toBe(
      `test-shards: ${JOB_2} concluded cancelled, so its spec files did not all pass. Open that job for its failing step, then dispatch the full run again\n`,
    );
  });

  it("refuses a shard that was skipped, and names its job and its result", async () => {
    const result = await withJobs({
      UNIT_SHARD_JOBS: needsOf({
        [JOB_1]: { result: "skipped", main: MAIN },
        [JOB_2]: { result: "success", main: MAIN },
      }),
      UNIT_SHARD_MAIN: MAIN,
    });
    expect(result.code).toBe(1);
    expect(result.stderr).toBe(
      `test-shards: ${JOB_1} concluded skipped, so its spec files did not all pass. Open that job for its failing step, then dispatch the full run again\n`,
    );
  });

  it("refuses a shard that is missing from the needs, and names it", async () => {
    const result = await withJobs({
      UNIT_SHARD_JOBS: needsOf({ [JOB_1]: { result: "success", main: MAIN } }),
      UNIT_SHARD_MAIN: MAIN,
    });
    expect(result.code).toBe(1);
    expect(result.stderr).toBe(
      `test-shards: ${JOB_2} is not in the needs of ${MERGE}, so its result is unknown. Add it to needs in .github/workflows/full.yml\n`,
    );
  });
});

describe("harness hook test-shards --jobs: the main commit each job tested", () => {
  const withJobs = (env: Record<string, string>) =>
    run({ ...TWO_FILES, env }, { jobs: true });

  it("refuses jobs that tested different main commits, and names each commit with its job", async () => {
    const result = await withJobs({
      UNIT_SHARD_JOBS: passedJobs({ [JOB_2]: OTHER_MAIN }),
      UNIT_SHARD_MAIN: MAIN,
    });
    expect(result.code).toBe(1);
    expect(result.stderr).toBe(
      `test-shards: the jobs tested different main commits: ${JOB_1} ${MAIN}, ${JOB_2} ${OTHER_MAIN}, ${MERGE} ${MAIN}. Dispatch the full run again, so the three jobs merge one origin/main\n`,
    );
  });

  it("refuses a shard that recorded no main commit", async () => {
    const result = await withJobs({
      UNIT_SHARD_JOBS: needsOf({
        [JOB_1]: { result: "success", main: MAIN },
        [JOB_2]: { result: "success" },
      }),
      UNIT_SHARD_MAIN: MAIN,
    });
    expect(result.code).toBe(1);
    expect(result.stderr).toBe(
      `test-shards: ${JOB_2} recorded no main commit, so the tree it tested is unknown. Open its record step\n`,
    );
  });

  it("refuses a run with no UNIT_SHARD_JOBS, and names the variable to set", async () => {
    const result = await withJobs({ UNIT_SHARD_MAIN: MAIN });
    expect(result.code).toBe(1);
    expect(result.stderr).toBe(
      "test-shards: --jobs needs UNIT_SHARD_JOBS, the needs of the merge job as JSON. Set it to toJSON(needs) in the merge job's step\n",
    );
  });

  it("refuses a run with no UNIT_SHARD_MAIN, and names the variable to set", async () => {
    const result = await withJobs({ UNIT_SHARD_JOBS: passedJobs() });
    expect(result.code).toBe(1);
    expect(result.stderr).toBe(
      "test-shards: --jobs needs UNIT_SHARD_MAIN, the main commit the merge job tested. Set it to the output of the merge job's record step\n",
    );
  });
});

describe("harness hook test-shards --jobs: a shard report the merge job lacks", () => {
  it("names the CI cause and the workflow steps to open when the merge job has no shard report", async () => {
    const result = await run(
      {
        ...TWO_FILES,
        shard2: null,
        env: { UNIT_SHARD_JOBS: passedJobs(), UNIT_SHARD_MAIN: MAIN },
      },
      { jobs: true },
    );
    expect(result.code).toBe(1);
    expect(result.stderr).toBe(
      `test-shards: shard 2 of 2 wrote no unit report at tools/harness/test-results/unit-2.json, so its spec files are unknown. In CI the merge job does not have that report. The download step of ${MERGE} has continue-on-error, and the artifact of ${JOB_2} expires after 1 day (retention-days: 1). Open the download step of ${MERGE} and the upload step of ${JOB_2} in .github/workflows/full.yml, then dispatch the full run again\n`,
    );
  });
});
