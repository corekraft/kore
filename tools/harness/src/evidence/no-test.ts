import { inlineCode, plainText } from "./output.js";
import type { Run } from "./section.js";

const TEST_RELATED =
  /(?:^|&&|\|\||;|\n)[ \t]*(?:[A-Za-z_]\w*=\S*[ \t]+)*(?:mise run test-related|node (?:\S*\/)?test-related\.mjs|npm (?:--prefix[ =]\S+ )?run (?:--silent )?test:related)(?![\w:-])([^;&|\n]*)/g;

const PACKAGE_PREFIX = /--prefix[ =](\S+)/;

const INTEGRATION_SPEC = /^(?:(.*?)\/)?(integration\/.*\.spec\.ts)$/;

const LIVE_SPEC = /\.live\.spec\.ts$/;

const NO_TEST_LINES = [
  /^\s*No (?:affected )?test files found, exiting with code \d+/m,
  /^\s*No tests found\b/m,
  /^\s*Tests\s+\d+ skipped \(\d+\)\s*$/m,
];

const TESTS_RAN = /^\s*Tests\s[^\n]*\b\d+ (?:passed|failed|expected fail)\b/m;

const nameASpec = (): string =>
  `ran no test. Name a spec that holds the test: ${inlineCode("mise run test-related <path>")} for a unit spec, ${inlineCode("npm --prefix <package> run test:integration -- <path inside the package>")} for an integration spec.`;

interface Unrunnable {
  specs: string[];
  fixes: string[];
}

function unrunnableOf(command: string): Unrunnable {
  const specs: string[] = [];
  const inPackage = new Map<string, string[]>();
  let live = false;
  for (const [invocation, args = ""] of command.matchAll(TEST_RELATED)) {
    const prefix = PACKAGE_PREFIX.exec(invocation)?.[1];
    for (const word of args.split(/\s+/)) {
      const path = word.replaceAll(/["']/g, "");
      const [, dir = prefix ?? "<package>", spec] =
        INTEGRATION_SPEC.exec(path) ?? [];
      if (spec !== undefined) {
        specs.push(path);
        inPackage.set(dir, [...(inPackage.get(dir) ?? []), spec]);
      } else if (LIVE_SPEC.test(path)) {
        specs.push(path);
        live = true;
      }
    }
  }
  const fixes = [...inPackage].map(
    ([dir, files]) =>
      `Run ${inlineCode(`npm --prefix ${dir} run test:integration -- ${files.join(" ")}`)} instead.`,
  );
  if (live) {
    fixes.push(
      "A live spec runs against a cluster, which evidence never reaches, so remove it from the command.",
    );
  }
  return { specs, fixes };
}

function showsNoTest(run: Run): boolean {
  const text = plainText(run.output);
  if (TESTS_RAN.test(text)) {
    return false;
  }
  return (
    NO_TEST_LINES.some((line) => line.test(text)) ||
    (run.code === 0 && [...run.command.matchAll(TEST_RELATED)].length > 0)
  );
}

export function noTestLine(why: string, fails: boolean | undefined): string {
  return `${fails === true ? "This evidence run fails: " : "Ran no test (report only): "}${why}`;
}

export function noTestsIn(runs: readonly Run[]): string[] {
  return [...new Set(runs.flatMap((run) => noTestOf(run) ?? []))];
}

export function noTestOf(run: Run): string | undefined {
  const { specs, fixes } = unrunnableOf(run.command);
  if (specs.length > 0) {
    return `${inlineCode(run.command)} ran no test of ${specs.map(inlineCode).join(", ")}, because test-related runs only unit specs. ${fixes.join(" ")}`;
  }
  return showsNoTest(run)
    ? `${inlineCode(run.command)} ${nameASpec()}`
    : undefined;
}
