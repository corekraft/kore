import { fileURLToPath } from "node:url";
import {
  parseImageScanIgnore,
  type ImageScanIgnoreEntry,
} from "./image-scan-ignore.js";
import {
  databaseCause,
  judgeImageScan,
  renderImageScanVerdict,
  type DatabaseCheck,
  type ImageScanVerdict,
  type ScanCause,
  type TargetScan,
} from "./image-scan-judge.js";
import {
  readDatabase,
  realDeps,
  scanTarget,
  type ScanDeps,
} from "./image-scan-runner.js";
import { ArgumentError, parseArguments } from "./image-scan-arguments.js";
import { ScanFailure } from "./image-scan-spawn.js";

export interface ImageScanRun {
  publicLines: string[];
  scanFailed: boolean;
  verdict: ImageScanVerdict;
}

export const minimumFreeGiB = 10;
export const minimumFreeBytes = minimumFreeGiB * 1024 ** 3;

const scanNotRunCode = 1;
const ignoreFile = "infra/catalog/image-scan-ignore.json";
const unexpectedLine =
  "The image scan stopped unexpectedly. Its message is not printed, because it can hold scanner output. Run it again with --report <file> on a private machine, then read that report file.";
const reportNotWrittenLine =
  "The image scan stopped unexpectedly, and the report file was not written. Run it again with --report <file> in a writable folder, then read that report file.";

export function runImageScan(argv: string[], deps: ScanDeps): ImageScanRun {
  const { targets, outDir, reportFile } = parseArguments(argv);
  deps.mkdir(outDir);
  const { ignore, ignoreProblem } = readIgnore(deps.readText(ignoreFile));
  const now = deps.now();
  const lowSpace = deps.freeBytes(outDir) < minimumFreeBytes;
  const database = lowSpace
    ? { cause: "scan incomplete" as const, problem: lowSpaceProblem(outDir) }
    : checkDatabase(deps, outDir);
  const scans = targets.map((target) =>
    lowSpace
      ? incompleteScan(target.name, lowSpaceProblem(outDir))
      : scanOne(deps, { ...target, outDir }),
  );
  const verdict = judgeImageScan({
    now,
    database,
    scans,
    ignore,
    ignoreProblem,
  });
  const databaseFault = databaseCause(database, now);
  for (const scan of scans) {
    deps.write(
      `${outDir}/${scan.target}.json`,
      `${JSON.stringify(record(scan, database, databaseFault))}\n`,
    );
  }
  if (reportFile) {
    deps.write(reportFile, renderImageScanVerdict(verdict, database));
  }
  const failed = scans.some(
    (scan) => failureCause(scan, databaseCause(database, now)) !== undefined,
  );
  return {
    scanFailed: failed && !lowSpace,
    publicLines: publicOutput(
      scans,
      database,
      now,
      ignoreProblem !== undefined,
      lowSpace,
    ),
    verdict,
  };
}

function lowSpaceProblem(outDir: string): string {
  return `The out folder ${outDir} has less than ${minimumFreeGiB} GiB free, so no scan ran. Free space in it, then run again.`;
}

function incompleteScan(name: string, problem: string): TargetScan {
  return {
    target: name,
    status: "incomplete",
    findings: [],
    cause: "scan incomplete",
    problem,
  };
}

function checkDatabase(deps: ScanDeps, outDir: string): DatabaseCheck {
  try {
    return readDatabase(deps, outDir);
  } catch (error) {
    rethrowUnexpected(error);
    return { cause: "scan incomplete", problem: messageOf(error) };
  }
}

function scanOne(
  deps: ScanDeps,
  target: { name: string; reference: string; outDir: string },
): TargetScan {
  try {
    return scanTarget(deps, target);
  } catch (error) {
    rethrowUnexpected(error);
    return {
      target: target.name,
      status: "incomplete",
      findings: [],
      cause: "scan incomplete",
      problem: messageOf(error),
    };
  }
}

function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function failureCause(
  scan: TargetScan,
  databaseFault: ScanCause | undefined,
): ScanCause | undefined {
  return scan.status === "scanned" ? databaseFault : scan.cause;
}

function record(
  scan: TargetScan,
  database: DatabaseCheck,
  databaseFault: ScanCause | undefined,
): Record<string, unknown> {
  const cause = failureCause(scan, databaseFault);
  return {
    target: scan.target,
    database: database.status ?? {
      cause: database.cause ?? "database missing",
    },
    ...(cause ? { scan: { cause } } : {}),
  };
}

function publicOutput(
  scans: TargetScan[],
  database: DatabaseCheck,
  now: string,
  ignoreUnread: boolean,
  lowSpace: boolean,
): string[] {
  const databaseFault = databaseCause(database, now);
  const lines = [
    "Mode: audit. Nothing is refused.",
    database.status
      ? `Database: schemaVersion ${database.status.schemaVersion}, built ${database.status.built}, from ${database.status.from}.`
      : "Database: not read.",
  ];
  if (lowSpace) {
    lines.push(
      `The out folder has less than ${minimumFreeGiB} GiB free, so no scan ran. Free space in the out folder, then run again.`,
    );
  }
  for (const scan of scans) {
    const cause = failureCause(scan, databaseFault);
    lines.push(
      cause
        ? `${scan.target}: scan failed: ${cause}`
        : `${scan.target}: scan ran`,
    );
  }
  if (ignoreUnread) {
    lines.push("Ignore file: not read. The private report says why.");
  }
  return lines;
}

function readIgnore(text: string | undefined): {
  ignore: ImageScanIgnoreEntry[];
  ignoreProblem?: string | undefined;
} {
  if (text === undefined) {
    return {
      ignore: [],
      ignoreProblem: `The image scan ignore file ${ignoreFile} cannot be read. Restore it with an entries array, then scan again.`,
    };
  }
  try {
    return { ignore: parseImageScanIgnore(text) };
  } catch (error) {
    return {
      ignore: [],
      ignoreProblem: messageOf(error),
    };
  }
}

export function main(
  argv: string[],
  deps: ScanDeps = realDeps,
  print: (line: string) => void = console.log,
  printError: (line: string) => void = console.error,
): number {
  try {
    const { publicLines, scanFailed } = runImageScan(argv, deps);
    for (const line of publicLines) {
      print(line);
    }
    return scanFailed ? scanNotRunCode : 0;
  } catch (error) {
    printError(
      error instanceof ArgumentError
        ? error.message
        : unexpectedErrorLine(argv, deps, error),
    );
    return 2;
  }
}

function unexpectedErrorLine(
  argv: string[],
  deps: ScanDeps,
  error: unknown,
): string {
  const reportFile = reportFileOf(argv);
  if (reportFile === undefined) {
    return unexpectedLine;
  }
  try {
    deps.write(
      reportFile,
      `unexpected error: ${messageOf(error).replace(/\s+/g, " ")}\n`,
    );
    return unexpectedLine;
  } catch {
    return reportNotWrittenLine;
  }
}

function reportFileOf(argv: string[]): string | undefined {
  try {
    return parseArguments(argv).reportFile;
  } catch {
    return undefined;
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  process.exitCode = main(process.argv.slice(2));
}

function rethrowUnexpected(error: unknown): void {
  if (!(error instanceof ScanFailure)) {
    throw error;
  }
}
