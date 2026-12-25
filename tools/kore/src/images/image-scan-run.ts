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
import { ScanFailure } from "./image-scan-spawn.js";

export interface ImageScanRun {
  publicLines: string[];
  verdict: ImageScanVerdict;
}

export class ArgumentError extends Error {}

const ignoreFile = "infra/catalog/image-scan-ignore.json";
const unexpectedLine =
  "The image scan stopped unexpectedly. Its message is not printed, because it can hold scanner output. Run it again with --report <file> on a private machine, then read that report file.";

export function runImageScan(argv: string[], deps: ScanDeps): ImageScanRun {
  const { targets, outDir, reportFile } = parseArguments(argv);
  deps.mkdir(outDir);
  const { ignore, ignoreProblem } = readIgnore(deps.readText(ignoreFile));
  const now = deps.now();
  const database = checkDatabase(deps, outDir);
  const scans = targets.map((target) => scanOne(deps, { ...target, outDir }));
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
  return {
    publicLines: publicOutput(
      scans,
      database,
      now,
      ignoreProblem !== undefined,
    ),
    verdict,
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
): string[] {
  const databaseFault = databaseCause(database, now);
  const lines = [
    "Mode: audit. Nothing is refused.",
    database.status
      ? `Database: schemaVersion ${database.status.schemaVersion}, built ${database.status.built}, from ${database.status.from}.`
      : "Database: not read.",
  ];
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

function parseArguments(argv: string[]): {
  targets: { name: string; reference: string }[];
  outDir: string;
  reportFile: string | undefined;
} {
  const targets: { name: string; reference: string }[] = [];
  let outDir: string | undefined;
  let reportFile: string | undefined;
  for (let index = 0; index < argv.length; index += 2) {
    const flag = argv[index];
    const value = argv[index + 1] ?? "";
    if (flag === "--target") {
      const [name, ...reference] = value.split("=");
      if (!name || reference.length === 0) {
        throw new ArgumentError(
          `--target takes name=reference, got "${value}". Write it as --target reference=ghcr.io/corekraft/kore/reference:v1.2.3.`,
        );
      }
      targets.push({ name, reference: reference.join("=") });
    } else if (flag === "--out") {
      outDir = value;
    } else if (flag === "--report") {
      reportFile = value;
    } else {
      throw new ArgumentError(
        `No flag named ${flag}. Pass --target name=reference and --out dir, and --report file for a private run.`,
      );
    }
  }
  if (targets.length === 0 || !outDir) {
    throw new ArgumentError(
      "The image scan needs at least one --target and an --out directory. Pass both, then run it again.",
    );
  }
  return { targets, outDir, reportFile };
}

export function main(
  argv: string[],
  deps: ScanDeps = realDeps,
  print: (line: string) => void = console.log,
  printError: (line: string) => void = console.error,
): number {
  try {
    const { publicLines } = runImageScan(argv, deps);
    for (const line of publicLines) {
      print(line);
    }
    return 0;
  } catch (error) {
    printError(error instanceof ArgumentError ? error.message : unexpectedLine);
    return 2;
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
