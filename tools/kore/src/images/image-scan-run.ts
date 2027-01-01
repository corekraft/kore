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
import { ToolFailure } from "./image-scan-budget.js";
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

type ScanPhase = "ignore file" | "database" | "scan" | "record";

class ArgumentError extends Error {}

class PhaseFailure extends Error {
  readonly phase: ScanPhase;
  readonly original: unknown;

  constructor(phase: ScanPhase, original: unknown) {
    super("The image scan stopped unexpectedly.");
    this.phase = phase;
    this.original = original;
  }
}

function inPhase<T>(phase: ScanPhase, operation: () => T): T {
  try {
    return operation();
  } catch (error) {
    if (error instanceof PhaseFailure) {
      throw error;
    }
    throw new PhaseFailure(phase, error);
  }
}

export const realRunDeps: RunDeps = {
  ...realDeps,
  now: () => new Date().toISOString(),
};

export function runImageScan(argv: string[], deps: RunDeps): ImageScanRun {
  const { targets, outDir, reportFile } = parseArguments(argv);
  const { ignore, ignoreProblem } = inPhase("ignore file", () =>
    readIgnore(deps.readText(ignoreFile)),
  );
  const { database, now } = inPhase("database", () => {
    deps.mkdir(outDir);
    tryUpdateDatabase(deps, outDir);
    return {
      database: checkDatabase(deps, outDir),
      now: deps.now?.() ?? new Date().toISOString(),
    };
  });
  const outcome = inPhase("scan", () => {
    const scans = targets.map((target) => scanOne(deps, { ...target, outDir }));
    return {
      scans,
      verdict: judgeImageScan({
        now,
        database,
        scans,
        ignore,
        ignoreProblem,
      }),
    };
  });
  return inPhase("record", () => {
    const databaseFault = databaseCause(database, now);
    for (const target of targets) {
      deps.write(
        `${outDir}/${target.name}.database.json`,
        `${JSON.stringify(record(target.name, database, databaseFault), null, 2)}\n`,
      );
    }
    if (reportFile) {
      deps.write(reportFile, renderImageScanVerdict(outcome.verdict, database));
    }
    const causes = outcome.scans.map((scan) =>
      failureCause(scan, databaseFault),
    );
    return {
      publicLines: publicOutput(outcome.scans, database, causes),
      scanFailed: causes.some((cause) => cause !== undefined),
      verdict: outcome.verdict,
    };
  });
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
  } catch (error) {
    if (error instanceof ToolFailure) {
      return;
    }
    throw error;
  }
}

function checkDatabase(deps: RunDeps, outDir: string): DatabaseCheck {
  try {
    return readDatabase(deps, outDir);
  } catch (error) {
    if (!(error instanceof ToolFailure)) {
      throw error;
    }
    return { cause: "scan incomplete", problem: problemOf(error.original) };
  }
}

function scanOne(
  deps: RunDeps,
  target: { name: string; reference: string; outDir: string },
): TargetScan {
  try {
    return scanTarget(deps, target);
  } catch (error) {
    if (!(error instanceof ToolFailure)) {
      throw error;
    }
    return {
      target: target.name,
      status: "incomplete",
      findings: [],
      cause: "scan incomplete",
      problem: problemOf(error.original),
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
    printError(
      error instanceof ArgumentError ? error.message : unexpectedLine(error),
    );
    return unexpectedExitCode;
  }
}

function unexpectedLine(error: unknown): string {
  const phase = error instanceof PhaseFailure ? error.phase : "record";
  const original = error instanceof PhaseFailure ? error.original : error;
  const name = original instanceof Error ? original.name : "Error";
  const code = systemCode(original);
  const cause = code ? `${name} ${code}` : name;
  return `The image scan stopped unexpectedly during the ${phase} phase: ${cause}. ${adviceFor(code)}`;
}

function systemCode(error: unknown): string | undefined {
  const code = (error as { code?: unknown } | null | undefined)?.code;
  return typeof code === "string" && code.length > 0 ? code : undefined;
}

function adviceFor(code: string | undefined): string {
  if (code === "ENOSPC") {
    return "Free space on the disk, then run it again.";
  }
  if (code === "EACCES" || code === "EPERM") {
    return "Fix the permissions, then run it again.";
  }
  if (code === "ENOENT") {
    return "Create the missing file or folder, then run it again.";
  }
  return "Fix the cause of the error, then run it again.";
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  process.exitCode = main(process.argv.slice(2));
}
