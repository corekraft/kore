import type { CliDeps, CommandHelp } from "../runtime/index.js";
import { hookCommand, type HookResult } from "./io.js";
import { checkoutOf, loadReport } from "./test-budget-checkout.js";
import { rerunSlow } from "./test-budget-rerun.js";
import type { BudgetReport } from "./test-budget-reporter.js";

const SPEC_MS = 1000;
const SPEC_MARGIN_PERCENT = 40;
const BASE_WORKERS = 2;
const PACKAGE_MS = 120_000;
const HARNESS_PACKAGE_MS = 240_000;
const HARNESS_PACKAGE = "tools/harness";
const SLOWEST = 10;
const LIST = "unconverted.txt";

type SpecResult = BudgetReport["files"][number];

export function specBudgetMs(workers: number): number {
  return SPEC_MS * Math.max(1, workers / BASE_WORKERS);
}

export function specMarginMs(workers: number): number {
  return (specBudgetMs(workers) * SPEC_MARGIN_PERCENT) / 100;
}

const workerText = (workers: number) =>
  `${workers} ${workers === 1 ? "worker" : "workers"}`;

interface Placement {
  listDir: string;
  entry: string;
}

const whole = (ms: number) => String(Math.round(ms));

function sourceOf(spec: string): string | undefined {
  return spec.endsWith(".spec.ts")
    ? `${spec.slice(0, -".spec.ts".length)}.ts`
    : undefined;
}

function placement(source: string, srcDir: string): Placement | undefined {
  const inside = source.startsWith(`${srcDir}/`)
    ? source.slice(srcDir.length + 1)
    : undefined;
  if (inside === undefined) {
    return undefined;
  }
  const parts = inside.split("/");
  const name = parts.pop() ?? "";
  const [domain, ...rest] = parts;
  return domain === undefined
    ? { listDir: srcDir, entry: name }
    : { listDir: `${srcDir}/${domain}`, entry: [...rest, name].join("/") };
}

export function isListed(
  lists: Map<string, string[]>,
  srcDir: string,
  source: string,
): boolean {
  const where = placement(source, srcDir);
  return (
    where !== undefined &&
    (lists.get(`${where.listDir}/${LIST}`) ?? []).includes(where.entry)
  );
}

const entriesOf = (text: string): string[] =>
  text
    .split("\n")
    .map((line) => line.trim())
    .filter((line) => line !== "" && !line.startsWith("#"));

export async function readLists(
  deps: CliDeps,
  srcDir: string,
): Promise<Map<string, string[]>> {
  const dirs = [srcDir];
  for (const name of await deps.fs.readdir(srcDir)) {
    if (await deps.fs.isDirectory(`${srcDir}/${name}`)) {
      dirs.push(`${srcDir}/${name}`);
    }
  }
  const lists = new Map<string, string[]>();
  for (const dir of dirs) {
    if (await deps.fs.exists(`${dir}/${LIST}`)) {
      lists.set(
        `${dir}/${LIST}`,
        entriesOf(await deps.fs.readFile(`${dir}/${LIST}`)),
      );
    }
  }
  return lists;
}

async function staleEntries(
  deps: CliDeps,
  lists: Map<string, string[]>,
  relative: (path: string) => string,
): Promise<string[]> {
  const problems: string[] = [];
  for (const [list, entries] of lists) {
    const dir = list.slice(0, -`/${LIST}`.length);
    for (const entry of entries) {
      if (!(await deps.fs.exists(`${dir}/${entry}`))) {
        problems.push(
          `test-budget: ${relative(list)} names ${entry}, which does not exist; remove the line`,
        );
      }
    }
  }
  return problems;
}

async function isConverted(
  deps: CliDeps,
  lists: Map<string, string[]>,
  spec: string,
  srcDir: string,
): Promise<boolean> {
  const source = sourceOf(spec);
  if (
    source === undefined ||
    placement(source, srcDir) === undefined ||
    !(await deps.fs.exists(source))
  ) {
    return false;
  }
  return !isListed(lists, srcDir, source);
}

function slowestLines(
  results: SpecResult[],
  relative: (path: string) => string,
): string {
  const all = results.flatMap((spec) =>
    spec.tests.map((test) => ({
      ms: test.ms,
      label: `${relative(spec.name)} > ${test.name}`,
    })),
  );
  const top = all.sort((a, b) => b.ms - a.ms).slice(0, SLOWEST);
  return top.length === 0
    ? ""
    : `slowest tests:\n${top.map((t) => `${whole(t.ms).padStart(5)} ms  ${t.label}`).join("\n")}\n`;
}

function specProblems(
  spec: SpecResult,
  file: string,
  workers: number,
): string[] {
  const specMs = specBudgetMs(workers);
  const problems: string[] = [];
  if (spec.ms > specMs + specMarginMs(workers)) {
    problems.push(
      `test-budget: ${file} took ${whole(spec.ms)} ms, ${whole(spec.ms - specMs)} ms over the ${specMs} ms spec file budget and its ${specMarginMs(workers)} ms margin at ${workerText(workers)} (ADR 0200 scales it from ${SPEC_MS} ms at two), import and collection included; mock what the file imports, or split the spec (ADR 0098)`,
    );
  }
  return problems;
}

function specWarnings(
  spec: SpecResult,
  file: string,
  workers: number,
): string[] {
  const specMs = specBudgetMs(workers);
  const margin = specMarginMs(workers);
  return spec.ms > specMs && spec.ms <= specMs + margin
    ? [
        `test-budget: ${file} took ${whole(spec.ms)} ms, ${whole(spec.ms - specMs)} ms over the ${specMs} ms spec file budget at ${workerText(workers)}, within the ${margin} ms margin, so it passes; mock what the file imports, or split the spec before it goes over the margin`,
      ]
    : [];
}

function packageLimitMs(packageDir: string): number {
  return packageDir === HARNESS_PACKAGE ? HARNESS_PACKAGE_MS : PACKAGE_MS;
}

function packageProblems(
  report: BudgetReport,
  lists: Map<string, string[]>,
  packageDir: string,
): string[] {
  const everyListEmpty = [...lists.values()].every((e) => e.length === 0);
  if (!everyListEmpty || report.files.length === 0) {
    return [];
  }
  const total = report.runMs;
  const limit = packageLimitMs(packageDir);
  return total > limit
    ? [
        `test-budget: the ${packageDir} unit run took ${whole(total)} ms, ${whole(total - limit)} ms over the ${limit} ms package budget, startup and global setup included; the slowest specs are printed above, so speed those up or split them (ADR 0098)`,
      ]
    : [];
}

async function check(
  deps: CliDeps,
  packageDir: string,
  reportPath: string,
): Promise<HookResult> {
  const checkout = await checkoutOf(deps);
  const loaded = await loadReport(deps, reportPath, checkout, packageDir);
  if (typeof loaded === "string") {
    return { code: 1, stderr: `${loaded}\n` };
  }
  const { root, report } = loaded;
  const srcDir = `${root}/${packageDir}/src`;
  const relative = (path: string) =>
    path.startsWith(`${root}/`) ? path.slice(root.length + 1) : path;
  const results = report.files;
  const first = results[0];
  if (
    first !== undefined &&
    !results.some((spec) => spec.name.startsWith(`${srcDir}/`))
  ) {
    const seen = first.name.includes("/src/")
      ? first.name.slice(0, first.name.indexOf("/src/") + "/src".length)
      : first.name;
    return {
      code: 1,
      stderr: `test-budget: the report holds specs under ${seen}, but the repository root ${root} puts ${packageDir} at ${srcDir}; run the unit tests and this check from the same checkout\n`,
    };
  }
  const lists = await readLists(deps, srcDir);
  const slow = await rerunSlow(deps, root, packageDir, results, (spec) =>
    isConverted(deps, lists, spec.name, srcDir),
  );
  const problems = [
    ...(await staleEntries(deps, lists, relative)),
    ...slow.problems,
  ];
  const workers = report.workers ?? BASE_WORKERS;
  const warnings: string[] = [...slow.warnings];
  for (const spec of results) {
    if (await isConverted(deps, lists, spec.name, srcDir)) {
      problems.push(...specProblems(spec, relative(spec.name), workers));
      warnings.push(...specWarnings(spec, relative(spec.name), workers));
    }
  }
  problems.push(...packageProblems(report, lists, packageDir));
  const warned = warnings.map((line) => `${line}\n`).join("");
  return {
    code: problems.length === 0 ? 0 : 1,
    stdout: `${warned}${slowestLines(results, relative)}`,
    ...(problems.length === 0 ? {} : { stderr: `${problems.join("\n")}\n` }),
  };
}

const testBudgetHelp: CommandHelp = {
  purpose:
    "Checks the speed budget of a unit run. A converted test over 100 ms is run once more through vitest, alone, when it is one of the five slowest such tests. It passes when that rerun is within 100 ms, with a warning on stdout. It fails when the rerun is over 100 ms, exits non-zero, or leaves no readable time, and a slower test beyond the five fails without a rerun. A converted spec file over its budget by more than a 40% margin (1 s at two workers, scaled up with the workers the run used), or the package's unit run over its limit (120 s, or 240 s for tools/harness; once every unconverted list is empty) fails and names what was slow. A spec file over its budget by no more than the margin passes with a warning on stdout. It prints the ten slowest tests on stdout whether it passes or fails.",
  when: "The package's test:budget script runs it after npm run test:unit writes the report; run it by hand after a unit run to see the slowest tests.",
  whenNot:
    "To check that each converted source file has its spec, use harness hook unit-specs; to run the tests, use the package's npm run test:unit.",
  flags: {
    package:
      "The package directory from the repository root, such as tools/kore. Required: without it the hook exits 1.",
    report:
      "The JSON report the unit run writes, such as test-results/unit.json; a relative path is read from the working directory, and the main checkout's report at the same path only when the commit's checkout has none. Required: without it the hook exits 1.",
    strict:
      "Accepted for uniformity: a fault already exits 1 here, so --strict changes nothing.",
  },
  examples: [
    {
      command:
        "harness hook test-budget --package tools/kore --report test-results/unit.json",
      shows:
        "the ten slowest tests, then exit 0 when every converted test, spec file (within its budget or its margin) and the package run is within its budget",
    },
    {
      command: "harness hook test-budget --package tools/kore",
      shows: "exit 1 with a usage line, since --report is missing",
    },
  ],
  exits: [
    {
      code: 0,
      meaning:
        "every checked speed is within its budget, a rerun of a slow test is within it, or a spec file is within its margin",
    },
    {
      code: 1,
      meaning:
        "a test that its rerun does not clear, a spec file over its budget and margin, or a package run over budget, a stale unconverted-list entry, a report that is missing or holds other paths, a missing --package or --report, or a fault; stderr names each",
    },
  ],
  effects: {
    kind: "mutates",
    detail:
      "reads the report, the unconverted lists and the spec files; it runs vitest on up to five slow converted specs, which writes test-results/budget-rerun.json in the package, and writes nothing else",
  },
  seeAlso: ["hook unit-specs"],
};

export const testBudgetHook = hookCommand(
  "test-budget",
  "fail a unit run that breaks the speed budget",
  ({ deps, options }) => {
    const packageDir = options["package"];
    const report = options["report"];
    if (typeof packageDir !== "string" || typeof report !== "string") {
      return Promise.resolve({
        code: 1,
        stderr:
          "test-budget: pass --package <dir, such as tools/kore> and --report <json file the unit run writes>\n",
      });
    }
    const absolute = report.startsWith("/") ? report : `${deps.cwd}/${report}`;
    return check(deps, packageDir, absolute);
  },
  {
    flags: { package: "string", report: "string" },
    payload: false,
    faultCode: 1,
    help: testBudgetHelp,
  },
);
