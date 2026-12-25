import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import {
  parseGrypeFindings,
  type DatabaseCheck,
  type DatabaseStatus,
  type TargetScan,
} from "./image-scan-judge.js";

export interface CommandResult {
  code: number;
  stdout: string;
}

export interface ScanDeps {
  run(command: string, args: string[]): CommandResult;
  readText(path: string): string | undefined;
  write(path: string, text: string): void;
  mkdir(path: string): void;
  now(): string;
  repositoryRoot: string;
}

const missingToolCode = 127;
export const imageScanIgnoreFile = "infra/catalog/image-scan-ignore.json";

export function scanTarget(
  deps: ScanDeps,
  input: { name: string; reference: string; outDir: string },
): TargetScan {
  const { name } = input;
  const spdx = `${input.outDir}/${name}.spdx.json`;
  const cyclonedx = `${input.outDir}/${name}.cdx.json`;
  const syft = deps.run("syft", [
    `docker:${input.reference}`,
    "-o",
    `spdx-json=${spdx}`,
    "-o",
    `cyclonedx-json=${cyclonedx}`,
  ]);
  if (syft.code !== 0) {
    return syft.code === missingToolCode
      ? failure(name, "failed", "tool missing", "Syft is not on PATH.")
      : failure(
          name,
          "failed",
          "image not readable",
          `Syft exited with code ${syft.code}.`,
        );
  }
  if (!sbomHasPackages(deps.readText(spdx))) {
    return failure(
      name,
      "incomplete",
      "scan incomplete",
      "the SBOM lists no package.",
    );
  }
  const grype = deps.run("grype", [`sbom:${spdx}`, "-o", "json"]);
  if (grype.code !== 0) {
    return grype.code === missingToolCode
      ? failure(name, "failed", "tool missing", "Grype is not on PATH.")
      : failure(
          name,
          "failed",
          "scan incomplete",
          `Grype exited with code ${grype.code}.`,
        );
  }
  const findings = readFindings(name, grype.stdout);
  if (!findings) {
    return failure(
      name,
      "incomplete",
      "scan incomplete",
      "the Grype report has no match list.",
    );
  }
  return { target: name, status: "scanned", findings };
}

export function updateDatabase(deps: ScanDeps): void {
  deps.run("grype", ["db", "update"]);
}

export function readDatabase(deps: ScanDeps): DatabaseCheck {
  const result = deps.run("grype", ["db", "status", "-o", "json"]);
  if (result.code === missingToolCode) {
    return {
      cause: "tool missing",
      problem: "Grype is not on PATH. Install Grype, then scan again.",
    };
  }
  if (result.code !== 0) {
    return {
      cause: "database missing",
      problem: `grype db status exited with code ${result.code}. Run grype db update, then scan again.`,
    };
  }
  const status = databaseStatus(result.stdout);
  return status
    ? { status }
    : {
        cause: "database missing",
        problem:
          "grype db status printed no schemaVersion, built and from. Run grype db update, then scan again.",
      };
}

export const realDeps: ScanDeps = {
  run(command, args) {
    const result = spawnSync(command, args, {
      encoding: "utf8",
      maxBuffer: 512 * 1024 * 1024,
    });
    if (result.error?.message.includes("ENOENT")) {
      return { code: missingToolCode, stdout: "" };
    }
    return { code: result.status ?? 1, stdout: result.stdout ?? "" };
  },
  readText: (path) =>
    existsSync(path) ? readFileSync(path, "utf8") : undefined,
  write(path, text) {
    mkdirSync(dirname(path), { recursive: true });
    writeFileSync(path, text);
  },
  mkdir: (path) => mkdirSync(path, { recursive: true }),
  now: () => new Date().toISOString(),
  repositoryRoot: findRepositoryRoot(dirname(fileURLToPath(import.meta.url))),
};

function findRepositoryRoot(start: string): string {
  let directory = start;
  while (!existsSync(join(directory, imageScanIgnoreFile))) {
    const parent = dirname(directory);
    if (parent === directory) {
      return start;
    }
    directory = parent;
  }
  return directory;
}

function failure(
  target: string,
  status: "failed" | "incomplete",
  cause: NonNullable<TargetScan["cause"]>,
  problem: string,
): TargetScan {
  return { target, status, findings: [], problem, cause };
}

function sbomHasPackages(text: string | undefined): boolean {
  try {
    const { packages } = JSON.parse(text ?? "{}") as { packages?: unknown[] };
    return Array.isArray(packages) && packages.length > 0;
  } catch {
    return false;
  }
}

function readFindings(target: string, report: string) {
  try {
    return parseGrypeFindings(target, report);
  } catch {
    return undefined;
  }
}

function databaseStatus(stdout: string): DatabaseStatus | undefined {
  try {
    const status = JSON.parse(stdout) as Partial<DatabaseStatus>;
    if (
      typeof status.schemaVersion === "string" &&
      typeof status.built === "string" &&
      typeof status.from === "string"
    ) {
      return {
        schemaVersion: status.schemaVersion,
        built: status.built,
        from: status.from,
      };
    }
  } catch {
    return undefined;
  }
  return undefined;
}
