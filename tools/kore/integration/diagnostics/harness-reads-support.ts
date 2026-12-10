import {
  repositoryPathPattern,
  repositoryPathSpans,
} from "./operations-pages-support.js";

export interface HarnessRead {
  readonly spec: string;
  readonly path: string;
  readonly kind: "existence" | "content";
}

const harnessPrefix = "tools/harness/";
const pagesModule = "operations-pages-support.js";
const sinkWindow = 160;
const callsThatReadNoFile = new Set(["commands"]);

const callPattern = /\b(\w+)\s*\(/g;
const readSink =
  /\b(existsSync|readFileSync|readFile|readdirSync|readdir|statSync|lstatSync|readRoot|read|readJson|import|spawn|spawnSync|execFile|execFileSync|exec|execSync|open|openSync|createReadStream)\s*\(/g;
const directArgument = /^\s*(?:new\s+URL\(\s*)?$/;
const pageSpanCall = /(\w+)\(\s*new URL\(\s*span\s*,\s*root\s*\)/g;
const quoted = /(["'`])([^"'`\n]+)\1/g;

function nearestCall(
  source: string,
  index: number,
  pattern: RegExp,
): { name: string; rest: string } | undefined {
  const before = source.slice(Math.max(0, index - sinkWindow), index);
  const last = [...before.matchAll(pattern)].at(-1);
  if (last === undefined || last[1] === undefined) {
    return undefined;
  }
  const rest = before.slice((last.index ?? 0) + last[0].length);
  return rest.includes(";") ? undefined : { name: last[1], rest };
}

function literalReads(spec: string, source: string): HarnessRead[] {
  return [...source.matchAll(quoted)].flatMap((match) => {
    const path = match[2] ?? "";
    if (!path.startsWith(harnessPrefix) || !repositoryPathPattern.test(path)) {
      return [];
    }
    const index = match.index ?? 0;
    const caller = nearestCall(source, index, callPattern);
    if (caller !== undefined && callsThatReadNoFile.has(caller.name)) {
      return [];
    }
    const sink = nearestCall(source, index, readSink);
    const existence =
      sink?.name === "existsSync" && directArgument.test(sink.rest);
    return [{ spec, path, kind: existence ? "existence" : "content" }];
  });
}

function pageReads(
  spec: string,
  source: string,
  pageTexts: readonly string[],
): HarnessRead[] {
  if (!source.includes(pagesModule)) {
    return [];
  }
  const names = [...source.matchAll(pageSpanCall)].map((m) => m[1]);
  const existence =
    names.length > 0 && names.every((name) => name === "existsSync");
  const kind = existence ? "existence" : "content";
  return pageTexts
    .flatMap(repositoryPathSpans)
    .filter((path) => path.startsWith(harnessPrefix))
    .map((path) => ({ spec, path, kind }));
}

export function harnessReadsIn(input: {
  readonly spec: string;
  readonly source: string;
  readonly pageTexts: readonly string[];
}): HarnessRead[] {
  return [
    ...literalReads(input.spec, input.source),
    ...pageReads(input.spec, input.source, input.pageTexts),
  ];
}

export function koreListPattern(workflow: string): RegExp {
  const line = /^\s*kore_paths='(.+)'\s*$/m.exec(workflow);
  if (line?.[1] === undefined) {
    throw new Error(
      "No kore_paths line in .github/workflows/integration.yml. Keep the integration-kore path filter in one kore_paths='<pattern>' line of the changes job.",
    );
  }
  return new RegExp(line[1]);
}

export function unlistedReadFailures(
  reads: readonly HarnessRead[],
  listed: RegExp,
): string[] {
  const failures = reads
    .filter((read) => read.kind === "content" && !listed.test(read.path))
    .map(
      (read) =>
        `${read.spec} reads ${read.path}, which the integration-kore path list in .github/workflows/integration.yml does not name. Add a pattern for ${read.path} to kore_paths, or check it only with existsSync.`,
    );
  return [...new Set(failures)];
}
