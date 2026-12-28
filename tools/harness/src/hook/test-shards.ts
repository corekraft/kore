import type { CliDeps, CommandHelp } from "../runtime/index.js";
import { hookCommand, type HookResult } from "./io.js";
import { checkoutOf } from "./test-budget-checkout.js";
import type { BudgetReport } from "./test-budget-reporter.js";
import {
  SHARDED_PACKAGES,
  type ShardedPackage,
} from "./test-shards-packages.js";

export const SHARD_COUNT = 2;

const PREFIX = "test-shards: ";
const LIST_COMMAND = ["vitest", "list", "--filesOnly", "--json"];

interface NeedsEntry {
  result?: string;
  outputs?: Record<string, unknown>;
}

type Needs = Record<string, NeedsEntry | undefined>;

function relativeTo(root: string, path: string): string {
  return path.startsWith(`${root}/`) ? path.slice(root.length + 1) : path;
}

async function readIfPresent(
  deps: CliDeps,
  path: string,
): Promise<string | undefined> {
  try {
    return await deps.fs.readFile(path);
  } catch (error) {
    if ((error as { code?: unknown }).code === "ENOENT") {
      return undefined;
    }
    throw error;
  }
}

function missingReportRepair(
  index: number,
  pkg: ShardedPackage,
  jobs: boolean,
): string {
  if (!jobs) {
    return `Run mise run ${pkg.task} to write both reports, then check again`;
  }
  const job = pkg.shardJobs[index - 1];
  return `In CI the merge job does not have that report. The download step of ${pkg.mergeJob} has continue-on-error, and the artifact of ${job} expires after 1 day (retention-days: 1). Open the download step of ${pkg.mergeJob} and the upload step of ${job} in .github/workflows/full.yml, then dispatch the full run again`;
}

async function shardRuns(
  deps: CliDeps,
  root: string,
  packageDir: string,
  pkg: ShardedPackage,
  jobs: boolean,
): Promise<{ ran: string[]; problems: string[] }> {
  const ran: string[] = [];
  const problems: string[] = [];
  for (let index = 1; index <= SHARD_COUNT; index += 1) {
    const report = `${packageDir}/test-results/unit-${index}.json`;
    const text = await readIfPresent(deps, `${root}/${report}`);
    if (text === undefined) {
      problems.push(
        `${PREFIX}shard ${index} of ${SHARD_COUNT} wrote no unit report at ${report}, so its spec files are unknown. ${missingReportRepair(index, pkg, jobs)}`,
      );
      continue;
    }
    const parsed = JSON.parse(text) as BudgetReport;
    ran.push(...parsed.files.map((file) => relativeTo(root, file.name)));
  }
  return { ran, problems };
}

async function unshardedFiles(
  deps: CliDeps,
  root: string,
  packageDir: string,
): Promise<{ files: string[] } | { problem: string }> {
  const answer = await deps.runner.run("npx", LIST_COMMAND, {
    cwd: `${root}/${packageDir}`,
  });
  if (answer.code !== 0) {
    return {
      problem: `${PREFIX}vitest list --filesOnly --json failed with exit ${answer.code}, so the unsharded list is unknown: ${answer.stderr.trim()}. Run npx vitest list --filesOnly --json in ${packageDir} to see the cause`,
    };
  }
  const entries = JSON.parse(answer.stdout) as { file: string }[];
  return { files: entries.map((entry) => relativeTo(root, entry.file)) };
}

function compareFiles(
  ran: string[],
  unsharded: string[],
  packageDir: string,
  task: string,
): string[] {
  const eachOnce = `each spec file must run in exactly one shard. Run mise run ${task}, then check again`;
  const problems: string[] = [];
  if (ran.length !== unsharded.length) {
    problems.push(
      `${PREFIX}the shards ran ${ran.length} spec files, and the unsharded list has ${unsharded.length}; the two counts must be equal. Run mise run ${task}, then check again`,
    );
  }
  const times = new Map<string, number>();
  for (const file of ran) {
    times.set(file, (times.get(file) ?? 0) + 1);
  }
  for (const file of unsharded) {
    if (!times.has(file)) {
      problems.push(
        `${PREFIX}${file} runs in no shard, but the unsharded list has it; ${eachOnce}`,
      );
    }
  }
  const listed = new Set(unsharded);
  for (const [file, count] of times) {
    if (count > 1) {
      problems.push(
        `${PREFIX}${file} runs ${count} times across the shards; ${eachOnce}`,
      );
    }
    if (!listed.has(file)) {
      problems.push(
        `${PREFIX}${file} ran in a shard, but the unsharded list does not have it. The unsharded list is what vitest list --filesOnly --json prints. Run mise run ${task} to write new reports and to check again. If the message stays, compare the include globs in ${packageDir}/vitest.config.ts`,
      );
    }
  }
  return problems;
}

function jobsCheck(
  env: Readonly<Record<string, string | undefined>>,
  pkg: ShardedPackage,
): {
  problems: string[];
  main: string;
} {
  const jobsText = env["UNIT_SHARD_JOBS"];
  if (jobsText === undefined || jobsText === "") {
    return {
      problems: [
        `${PREFIX}--jobs needs UNIT_SHARD_JOBS, the needs of the merge job as JSON. Set it to toJSON(needs) in the merge job's step`,
      ],
      main: "",
    };
  }
  const own = env["UNIT_SHARD_MAIN"];
  if (own === undefined || own === "") {
    return {
      problems: [
        `${PREFIX}--jobs needs UNIT_SHARD_MAIN, the main commit the merge job tested. Set it to the output of the merge job's record step`,
      ],
      main: "",
    };
  }
  const needs = JSON.parse(jobsText) as Needs;
  const problems: string[] = [];
  const mains: [string, string][] = [];
  for (const job of pkg.shardJobs) {
    const entry = needs[job];
    if (entry === undefined) {
      problems.push(
        `${PREFIX}${job} is not in the needs of ${pkg.mergeJob}, so its result is unknown. Add it to needs in .github/workflows/full.yml`,
      );
      continue;
    }
    if (entry.result !== "success") {
      problems.push(
        `${PREFIX}${job} concluded ${entry.result ?? "with no result"}, so its spec files did not all pass. Open that job for its failing step, then dispatch the full run again`,
      );
    }
    const main = entry.outputs?.["main-commit"];
    if (typeof main === "string" && main !== "") {
      mains.push([job, main]);
    } else {
      problems.push(
        `${PREFIX}${job} recorded no main commit, so the tree it tested is unknown. Open its record step`,
      );
    }
  }
  mains.push([pkg.mergeJob, own]);
  if (new Set(mains.map(([, main]) => main)).size > 1) {
    problems.push(
      `${PREFIX}the jobs tested different main commits: ${mains.map(([job, main]) => `${job} ${main}`).join(", ")}. Dispatch the full run again, so the three jobs merge one origin/main`,
    );
  }
  return { problems, main: own };
}

async function check(
  deps: CliDeps,
  packageDir: string,
  jobs: boolean,
  pkg: ShardedPackage,
): Promise<HookResult> {
  const root = await checkoutOf(deps);
  const shards = await shardRuns(deps, root, packageDir, pkg, jobs);
  const problems = [...shards.problems];
  let stdout = "";
  if (shards.problems.length === 0) {
    const list = await unshardedFiles(deps, root, packageDir);
    if ("problem" in list) {
      problems.push(list.problem);
    } else {
      const fileProblems = compareFiles(
        shards.ran,
        list.files,
        packageDir,
        pkg.task,
      );
      problems.push(...fileProblems);
      if (fileProblems.length === 0) {
        stdout += `${PREFIX}the ${SHARD_COUNT} shards ran ${shards.ran.length} spec files, each once, the same as the unsharded list\n`;
      }
    }
  }
  if (jobs) {
    const result = jobsCheck(deps.env, pkg);
    problems.push(...result.problems);
    if (result.problems.length === 0) {
      stdout += `${PREFIX}${pkg.shardJobs.join(" and ")} passed, and every job tested main commit ${result.main}\n`;
    }
  }
  return {
    code: problems.length === 0 ? 0 : 1,
    stdout,
    ...(problems.length === 0 ? {} : { stderr: `${problems.join("\n")}\n` }),
  };
}

const testShardsHelp: CommandHelp = {
  purpose:
    "Checks the two shards of the unit run of a sharded package: tools/harness or tools/kore. Each shard's report must exist, and together the shards must run each spec file of the unsharded list once: the same count, no file missing and no file twice. With --jobs, it reads the needs of the merge job from UNIT_SHARD_JOBS and the main commit the merge job tested from UNIT_SHARD_MAIN: each shard job must conclude success, and the three jobs must have tested one main commit. It prints one line per passed part on stdout and every problem on stderr.",
  when: "The merge job of full.yml runs it with --jobs before it merges the coverage, and the merge job of check.yml runs it without --jobs. Run it by hand after mise run harness-test-sharded or mise run test-kore-sharded to check the split of the spec files.",
  whenNot:
    "To run the shards, use mise run harness-test-sharded or mise run test-kore-sharded; to check the speed of one run, use the package's test:budget.",
  flags: {
    package:
      "The package directory from the repository root, tools/harness or tools/kore. Required: without it the hook exits 1.",
    jobs: "Also check the shard jobs and the main commit, read from UNIT_SHARD_JOBS and UNIT_SHARD_MAIN. Without it, only the spec files are checked.",
    strict:
      "Accepted for uniformity: a fault already exits 1 here, so --strict changes nothing.",
  },
  examples: [
    {
      command: "harness hook test-shards --package tools/harness",
      shows:
        "exit 0 with one line, when the two shards ran each spec file once, the same as the unsharded list",
    },
    {
      command: "harness hook test-shards --package tools/kore --jobs",
      shows:
        "exit 1 with a line for each shard job that did not conclude success, or each main commit that differs, when UNIT_SHARD_JOBS or UNIT_SHARD_MAIN is set wrong",
    },
  ],
  exits: [
    {
      code: 0,
      meaning:
        "both shards ran every spec file of the unsharded list once, and with --jobs, each shard job passed on one main commit",
    },
    {
      code: 1,
      meaning:
        "a shard report is missing, a spec file runs in no shard or twice, the counts differ, vitest list fails, the package is not sharded, or with --jobs a shard job did not pass or the main commits differ; stderr names each",
    },
  ],
  effects: {
    kind: "read-only",
    detail:
      "reads the two shard reports and the environment, and runs vitest list --filesOnly --json once in the package; writes nothing",
  },
  seeAlso: ["hook test-budget"],
};

export const testShardsHook = hookCommand(
  "test-shards",
  "check that the two unit shards of a package ran each spec file once, and that the jobs tested one main commit",
  ({ deps, options }) => {
    const packageDir = options["package"];
    if (typeof packageDir !== "string") {
      return Promise.resolve({
        code: 1,
        stderr: "test-shards: pass --package <dir, such as tools/harness>\n",
      });
    }
    const pkg = SHARDED_PACKAGES.get(packageDir);
    if (pkg === undefined) {
      const named = [...SHARDED_PACKAGES.keys()]
        .map((key) => `--package ${key}`)
        .join(" or ");
      return Promise.resolve({
        code: 1,
        stderr: `${PREFIX}${packageDir} has no shard jobs. Pass ${named}, the sharded packages\n`,
      });
    }
    return check(deps, packageDir, options["jobs"] === true, pkg);
  },
  {
    flags: { package: "string", jobs: "boolean" },
    payload: false,
    faultCode: 1,
    help: testShardsHelp,
  },
);
