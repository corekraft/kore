import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import {
  parseGrypeFindings,
  type DatabaseCheck,
  type DatabaseStatus,
  type TargetScan,
} from "./image-scan-judge.js";

export interface CommandResult {
  code: number;
  stdout: string;
  stderr: string;
}

export interface ScanDeps {
  run(command: string, args: string[]): CommandResult;
  readText(path: string): string | undefined;
  write(path: string, text: string): void;
  mkdir(path: string): void;
  now(): string;
}

const missingToolCode = 127;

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
          exitProblem("Syft", syft),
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
      : failure(name, "failed", "scan incomplete", exitProblem("Grype", grype));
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

export function readDatabase(deps: ScanDeps): DatabaseCheck {
  const result = deps.run("grype", ["db", "status", "-o", "json"]);
  if (result.code === missingToolCode) {
    return {
      cause: "tool missing",
      problem: "Grype is not on PATH.",
    };
  }
  if (result.code !== 0) {
    return {
      cause: "database missing",
      problem: `grype db status exited with code ${result.code}.`,
    };
  }
  const status = databaseStatus(result.stdout);
  return status
    ? { status }
    : {
        cause: "database missing",
        problem: "grype db status printed no schemaVersion, built and from.",
      };
}

export const outputLimitBytes = 512 * 1024 * 1024;

export function resultOfSpawn(
  command: string,
  spawned: {
    status: number | null;
    stdout: string | null;
    stderr: string | null;
    error?: NodeJS.ErrnoException;
  },
): CommandResult {
  if (spawned.error?.code === "ENOENT") {
    return { code: missingToolCode, stdout: "", stderr: "" };
  }
  if (spawned.error?.code === "ENOBUFS") {
    throw new Error(
      `${command} wrote more output than the ${outputLimitBytes} byte limit. Raise outputLimitBytes in image-scan-runner.ts, then scan again.`,
    );
  }
  if (spawned.error) {
    throw new Error(
      `${command} could not start: ${spawned.error.message}. Check that ${command} is installed and can run, then scan again.`,
    );
  }
  return {
    code: spawned.status ?? 1,
    stdout: spawned.stdout ?? "",
    stderr: spawned.stderr ?? "",
  };
}

export const realDeps: ScanDeps = {
  run(command, args) {
    return resultOfSpawn(
      command,
      spawnSync(command, args, {
        encoding: "utf8",
        maxBuffer: outputLimitBytes,
      }),
    );
  },
  readText: (path) =>
    existsSync(path) ? readFileSync(path, "utf8") : undefined,
  write(path, text) {
    mkdirSync(dirname(path), { recursive: true });
    writeFileSync(path, text);
  },
  mkdir: (path) => mkdirSync(path, { recursive: true }),
  now: () => new Date().toISOString(),
};

function exitProblem(tool: string, result: CommandResult): string {
  const lines = result.stderr.trim().split("\n").filter(Boolean).slice(-3);
  const exit = `${tool} exited with code ${result.code}.`;
  return lines.length === 0
    ? exit
    : `${exit} Last output: ${lines.join(" | ")}`;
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
