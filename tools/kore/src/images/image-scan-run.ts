import { join } from "node:path";
import { fileURLToPath } from "node:url";
import {
  parseImageScanIgnore,
  type ImageScanIgnoreEntry,
} from "./image-scan-ignore.js";
import {
  databaseCause,
  fixByCause,
  judgeImageScan,
  renderImageScanVerdict,
  type DatabaseCheck,
  type ImageScanVerdict,
  type ScanCause,
  type TargetScan,
} from "./image-scan-judge.js";
import {
  imageScanIgnoreFile,
  readDatabase,
  realDeps,
  scanTarget,
  updateDatabase,
  type ScanDeps,
} from "./image-scan-runner.js";

export interface ImageScanRun {
  publicLines: string[];
  scanFailed: boolean;
  verdict: ImageScanVerdict;
}

export const databaseUpdateWarning =
  "Warning: the vulnerability database did not update. Run grype db update, then scan again.";

const scanNotRunCode = 1;

export function runImageScan(argv: string[], deps: ScanDeps): ImageScanRun {
  const { targets, outDir, reportFile } = parseArguments(argv);
  deps.mkdir(outDir);
  const ignorePath = join(deps.repositoryRoot, imageScanIgnoreFile);
  const { ignore, ignoreProblem } = readIgnore(
    ignorePath,
    deps.readText(ignorePath),
  );
  const databaseUpdated = updateDatabase(deps);
  const database = readDatabase(deps);
  const now = deps.now();
  const scans = targets.map((target) =>
    scanTarget(deps, { ...target, outDir }),
  );
  const verdict = judgeImageScan({
    now,
    database,
    scans,
    ignore,
    ignoreProblem,
  });
  for (const target of targets) {
    deps.write(
      `${outDir}/${target.name}.database.json`,
      `${JSON.stringify({ target: target.name, database: database.status ?? { problem: database.problem } }, null, 2)}\n`,
    );
  }
  if (reportFile) {
    deps.write(reportFile, renderImageScanVerdict(verdict, database));
  }
  const output = publicOutput(
    scans,
    database,
    now,
    ignoreProblem !== undefined,
    databaseUpdated,
  );
  return { publicLines: output.lines, scanFailed: output.failed, verdict };
}

function publicOutput(
  scans: TargetScan[],
  database: DatabaseCheck,
  now: string,
  ignoreUnread: boolean,
  databaseUpdated: boolean,
): { lines: string[]; failed: boolean } {
  const databaseFault = databaseCause(database, now);
  const causes = scans.map((scan) =>
    scan.status === "scanned" ? databaseFault : scan.cause,
  );
  const lines = [
    "Mode: audit. Nothing is refused.",
    database.status
      ? `Database: schemaVersion ${database.status.schemaVersion}, built ${database.status.built}, from ${database.status.from}.`
      : "Database: not read.",
  ];
  if (!databaseUpdated) {
    lines.push(databaseUpdateWarning);
  }
  scans.forEach((scan, index) => {
    const cause = causes[index];
    lines.push(
      cause
        ? `${scan.target}: scan failed: ${cause}`
        : `${scan.target}: scan ran`,
    );
  });
  if (ignoreUnread) {
    lines.push(
      `Ignore file: not read. Restore ${imageScanIgnoreFile} as JSON with an entries array, then scan again.`,
    );
  }
  const distinct = [...new Set(causes)].filter(
    (cause): cause is ScanCause => cause !== undefined,
  );
  for (const cause of distinct) {
    lines.push(`Warning: ${cause}. ${fixByCause[cause]}`);
  }
  return { lines, failed: distinct.length > 0 };
}

function readIgnore(
  path: string,
  text: string | undefined,
): {
  ignore: ImageScanIgnoreEntry[];
  ignoreProblem?: string | undefined;
} {
  if (text === undefined) {
    return {
      ignore: [],
      ignoreProblem: `The image scan ignore file ${path} cannot be read. Restore it with an entries array, then scan again.`,
    };
  }
  try {
    return { ignore: parseImageScanIgnore(text) };
  } catch (error) {
    return {
      ignore: [],
      ignoreProblem: error instanceof Error ? error.message : String(error),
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
        throw new Error(
          `--target takes name=reference, got "${value}". Write it as --target reference=ghcr.io/corekraft/kore/reference:v1.2.3.`,
        );
      }
      targets.push({ name, reference: reference.join("=") });
    } else if (flag === "--out") {
      outDir = value;
    } else if (flag === "--report") {
      reportFile = value;
    } else {
      throw new Error(
        `No flag named ${flag}. Pass --target name=reference and --out dir, and --report file for a private run.`,
      );
    }
  }
  if (targets.length === 0 || !outDir) {
    throw new Error(
      "The image scan needs at least one --target and an --out directory. Pass both, then run it again.",
    );
  }
  return { targets, outDir, reportFile };
}

export function main(
  argv: string[],
  deps: ScanDeps = realDeps,
  print: (line: string) => void = console.log,
): number {
  const { publicLines, scanFailed } = runImageScan(argv, deps);
  for (const line of publicLines) {
    print(line);
  }
  return scanFailed ? scanNotRunCode : 0;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  try {
    process.exitCode = main(process.argv.slice(2));
  } catch (error) {
    console.error(error instanceof Error ? error.message : String(error));
    process.exitCode = 2;
  }
}
