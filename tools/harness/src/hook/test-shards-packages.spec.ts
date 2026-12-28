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

const PACKAGE = "tools/kore";
const JOB_1 = "unit-kore-shard-1";
const JOB_2 = "unit-kore-shard-2";
const MERGE = "unit-kore";
const MAIN = "a".repeat(40);

interface Setup {
  package?: string;
  shard1?: string[] | null;
  shard2?: string[] | null;
  unsharded?: string[];
  vitest?: { code: number; stderr: string };
  env?: Record<string, string>;
}

const reportText = (index: number, files: string[], root: string) =>
  JSON.stringify({
    runMs: 1000,
    workers: 4,
    shard: { index, count: 2 },
    files: files.map((file) => ({ name: `${root}/${file}`, ms: 1, tests: [] })),
  });

const listText = (files: string[], root: string) =>
  JSON.stringify(
    files.map((file) => ({ file: `${root}/${file}`, projectName: "unit" })),
  );

function run(setup: Setup, options: Record<string, string | boolean> = {}) {
  const packageDir = setup.package ?? PACKAGE;
  const root = `${ROOT}/${packageDir}`;
  const files: Record<string, string> = {};
  for (const [index, list] of [
    [1, setup.shard1],
    [2, setup.shard2],
  ] as const) {
    if (list !== null) {
      files[`${root}/test-results/unit-${index}.json`] = reportText(
        index,
        list ?? [],
        root,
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
            stdout: listText(setup.unsharded ?? [], root),
            stderr: vitest.stderr,
          }
        : gitAnswer(args),
    ),
  };
  deps.env = setup.env ?? {};
  return callHandler(handler as Handler, deps, {
    package: packageDir,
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

const TWO_FILES = {
  shard1: ["src/a.spec.ts"],
  shard2: ["src/b.spec.ts"],
  unsharded: ["src/a.spec.ts", "src/b.spec.ts"],
};

describe("kore hook test-shards: the packages it checks", () => {
  it("refuses a package with no shard jobs, and names the two sharded packages", async () => {
    const result = await run({ package: "tools/flagger" });
    expect(result.code).toBe(1);
    expect(result.stderr).toBe(
      "test-shards: tools/flagger has no shard jobs. Pass --package tools/harness or --package tools/kore, the sharded packages\n",
    );
  });
});

describe("kore hook test-shards: each spec file runs in one shard", () => {
  it("passes two kore shards that split the unsharded list, each file once", async () => {
    const result = await run({
      shard1: ["src/a.spec.ts", "src/b.spec.ts"],
      shard2: ["src/c.spec.ts"],
      unsharded: ["src/a.spec.ts", "src/b.spec.ts", "src/c.spec.ts"],
    });
    expect(result.code).toBe(0);
    expect(result.stdout).toBe(
      "test-shards: the 2 shards ran 3 spec files, each once, the same as the unsharded list\n",
    );
    expect(result.stderr).toBeUndefined();
  });

  it("refuses a kore spec file that runs in two shards, and names the kore task to run", async () => {
    const result = await run({
      shard1: ["src/a.spec.ts", "src/b.spec.ts"],
      shard2: ["src/a.spec.ts"],
      unsharded: ["src/a.spec.ts", "src/b.spec.ts"],
    });
    expect(result.code).toBe(1);
    expect(result.stderr).toBe(
      "test-shards: the shards ran 3 spec files, and the unsharded list has 2; the two counts must be equal. Run mise run test-kore-sharded, then check again\n" +
        "test-shards: tools/kore/src/a.spec.ts runs 2 times across the shards; each spec file must run in exactly one shard. Run mise run test-kore-sharded, then check again\n",
    );
  });
});

describe("kore hook test-shards: the reports and the unsharded list it reads", () => {
  it("refuses a kore shard that wrote no unit report, and names the kore report it lacks", async () => {
    const result = await run({ ...TWO_FILES, shard2: null });
    expect(result.code).toBe(1);
    expect(result.stderr).toBe(
      "test-shards: shard 2 of 2 wrote no unit report at tools/kore/test-results/unit-2.json, so its spec files are unknown. Run mise run test-kore-sharded to write both reports, then check again\n",
    );
  });

  it("refuses when vitest cannot list the kore files, and names the kore package to run it in", async () => {
    const result = await run({
      ...TWO_FILES,
      vitest: { code: 1, stderr: "Cannot find config\n" },
    });
    expect(result.code).toBe(1);
    expect(result.stderr).toBe(
      "test-shards: vitest list --filesOnly --json failed with exit 1, so the unsharded list is unknown: Cannot find config. Run npx vitest list --filesOnly --json in tools/kore to see the cause\n",
    );
  });
});

describe("kore hook test-shards --jobs: the results of the kore shard jobs", () => {
  const withJobs = (env: Record<string, string>) =>
    run({ ...TWO_FILES, env }, { jobs: true });

  it("passes when both kore shard jobs passed and the three jobs tested one main commit", async () => {
    const result = await withJobs({
      UNIT_SHARD_JOBS: needsOf({
        [JOB_1]: { result: "success", main: MAIN },
        [JOB_2]: { result: "success", main: MAIN },
      }),
      UNIT_SHARD_MAIN: MAIN,
    });
    expect(result.code).toBe(0);
    expect(result.stdout).toBe(
      "test-shards: the 2 shards ran 2 spec files, each once, the same as the unsharded list\n" +
        `test-shards: ${JOB_1} and ${JOB_2} passed, and every job tested main commit ${MAIN}\n`,
    );
  });

  it("refuses a kore shard job that is missing from the needs of unit-kore, and names the workflow to add it to", async () => {
    const result = await withJobs({
      UNIT_SHARD_JOBS: needsOf({ [JOB_1]: { result: "success", main: MAIN } }),
      UNIT_SHARD_MAIN: MAIN,
    });
    expect(result.code).toBe(1);
    expect(result.stderr).toBe(
      `test-shards: ${JOB_2} is not in the needs of ${MERGE}, so its result is unknown. Add it to needs in .github/workflows/full.yml\n`,
    );
  });

  it("refuses a kore shard job that was cancelled, and names its job and its result", async () => {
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
});

describe("kore hook test-shards --jobs: a kore shard report the merge job lacks", () => {
  it("names the CI cause and the workflow steps to open when the unit-kore merge job has no kore shard report", async () => {
    const result = await run(
      {
        shard1: ["src/a.spec.ts"],
        shard2: null,
        unsharded: ["src/a.spec.ts"],
        env: {
          UNIT_SHARD_JOBS: needsOf({
            [JOB_1]: { result: "success", main: MAIN },
            [JOB_2]: { result: "success", main: MAIN },
          }),
          UNIT_SHARD_MAIN: MAIN,
        },
      },
      { jobs: true },
    );
    expect(result.code).toBe(1);
    expect(result.stderr).toBe(
      `test-shards: shard 2 of 2 wrote no unit report at tools/kore/test-results/unit-2.json, so its spec files are unknown. In CI the merge job does not have that report. The download step of ${MERGE} has continue-on-error, and the artifact of ${JOB_2} expires after 1 day (retention-days: 1). Open the download step of ${MERGE} and the upload step of ${JOB_2} in .github/workflows/full.yml, then dispatch the full run again\n`,
    );
  });
});
