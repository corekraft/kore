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
  updateDatabase,
  type ScanDeps,
} from "./image-scan-runner.js";

export interface RunDeps extends ScanDeps {
  now?: () => string;
}

export interface ImageScanRun {
  publicLines: string[];
  scanFailed: boolean;
  verdict: ImageScanVerdict;
}

const scanNotRunCode = 1;
const unexpectedExitCode = 2;
const ignoreFile = "infra/catalog/image-scan-ignore.json";
const unexpectedLine =
  "The image scan stopped unexpectedly. Run it again with a readable --out directory, and read that directory or the job log for the cause.";

class ArgumentError extends Error {}

export const realRunDeps: RunDeps = {
  ...realDeps,
  now: () => new Date().toISOString(),
};

export function runImageScan(argv: string[], deps: RunDeps): ImageScanRun {
  const { targets, outDir, reportFile } = parseArguments(argv);
  deps.mkdir(outDir);
  const { ignore, ignoreProblem } = readIgnore(deps.readText(ignoreFile));
  tryUpdateDatabase(deps, outDir);
  const database = checkDatabase(deps, outDir);
  const now = deps.now?.() ?? new Date().toISOString();
  const scans = targets.map((target) => scanOne(deps, { ...target, outDir }));
  const verdict = judgeImageScan({
    now,
    database,
    scans,
    ignore,
    ignoreProblem,
  });
  const databaseFault = databaseCause(database, now);
  for (const target of targets) {
    deps.write(
      `${outDir}/${target.name}.database.json`,
      `${JSON.stringify(record(target.name, database, databaseFault), null, 2)}\n`,
    );
  }
  if (reportFile) {
    deps.write(reportFile, renderImageScanVerdict(verdict, database));
  }
  const causes = scans.map((scan) => failureCause(scan, databaseFault));
  return {
    publicLines: publicOutput(scans, database, causes),
    scanFailed: causes.some((cause) => cause !== undefined),
    verdict,
  };
}

function publicOutput(
  scans: TargetScan[],
  database: DatabaseCheck,
  causes: (ScanCause | undefined)[],
): string[] {
  const lines = [
    "Mode: audit. Nothing is refused.",
    database.status
      ? `Database: schemaVersion ${database.status.schemaVersion}, built ${database.status.built}, from ${database.status.from}.`
      : "Database: not read.",
  ];
  scans.forEach((scan, index) => {
    const cause = causes[index];
    lines.push(
      cause
        ? `${scan.target}: scan failed: ${cause}`
        : `${scan.target}: scan ran`,
    );
  });
  return lines;
}

function record(
  target: string,
  database: DatabaseCheck,
  databaseFault: ScanCause | undefined,
): { target: string; database: unknown } {
  return {
    target,
    database: database.status
      ? database.status
      : {
          cause:
            database.cause ??
            databaseFault ??
            ("database missing" satisfies ScanCause),
        },
  };
}

function failureCause(
  scan: TargetScan,
  databaseFault: ScanCause | undefined,
): ScanCause | undefined {
  return scan.status === "scanned" ? databaseFault : scan.cause;
}

function tryUpdateDatabase(deps: RunDeps, outDir: string): void {
  try {
    updateDatabase(deps, outDir);
  } catch {
    return;
  }
}

function checkDatabase(deps: RunDeps, outDir: string): DatabaseCheck {
  try {
    return readDatabase(deps, outDir);
  } catch (error) {
    return { cause: "scan incomplete", problem: problemOf(error) };
  }
}

function scanOne(
  deps: RunDeps,
  target: { name: string; reference: string; outDir: string },
): TargetScan {
  try {
    return scanTarget(deps, target);
  } catch (error) {
    return {
      target: target.name,
      status: "incomplete",
      findings: [],
      cause: "scan incomplete",
      problem: problemOf(error),
    };
  }
}

function problemOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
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
    return { ignore: [], ignoreProblem: problemOf(error) };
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
  deps: RunDeps = realRunDeps,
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
    printError(error instanceof ArgumentError ? error.message : unexpectedLine);
    return unexpectedExitCode;
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  process.exitCode = main(process.argv.slice(2));
}
