import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import { runWithinBudget } from "./image-scan-budget.js";
import {
  parseGrypeFindings,
  type DatabaseCheck,
  type DatabaseStatus,
  type TargetScan,
} from "./image-scan-judge.js";
import {
  missingToolCode,
  outputLimitBytes,
  resultOfSpawn,
} from "./image-scan-spawn.js";

export interface CommandResult {
  code: number;
  stdout: string;
  stderr: string;
  timedOut?: boolean;
  durationMs: number;
}

export interface CommandOptions {
  timeoutMs: number;
  env: Record<string, string>;
}

export interface ScanDeps {
  run(command: string, args: string[], options: CommandOptions): CommandResult;
  readText(path: string): string | undefined;
  write(path: string, text: string): void;
  mkdir(path: string): void;
  environment(): Record<string, string | undefined>;
  processId(): number;
}

const emptyDockerConfigFolder = "docker-config";
const toolVariables = [
  "PATH",
  "HOME",
  "TMPDIR",
  "DOCKER_HOST",
  "GRYPE_DB_CACHE_DIR",
];

export function scanTarget(
  deps: ScanDeps,
  {
    name,
    reference,
    outDir,
  }: { name: string; reference: string; outDir: string },
): TargetScan {
  const spdx = `${outDir}/${name}.spdx.json`;
  const cyclonedx = `${outDir}/${name}.cdx.json`;
  const env = toolEnvironment(deps, outDir);
  const syftRun = runWithinBudget(deps, outDir, "Syft", {
    command: "syft",
    args: [
      syftSource(reference),
      "-o",
      `spdx-json=${spdx}`,
      "-o",
      `cyclonedx-json=${cyclonedx}`,
    ],
    env,
  });
  if ("problem" in syftRun) {
    return budgetFailure(name, syftRun.problem);
  }
  const syftFailed = syftFailure(name, syftRun.result);
  if (syftFailed) {
    return syftFailed;
  }
  if (!sbomHasPackages(deps.readText(spdx))) {
    return failure(
      name,
      "incomplete",
      "scan incomplete",
      "the SBOM lists no package.",
    );
  }
  const grypeRun = runWithinBudget(deps, outDir, "Grype", {
    command: "grype",
    args: [`sbom:${spdx}`, "-o", "json"],
    env,
  });
  if ("problem" in grypeRun) {
    return budgetFailure(name, grypeRun.problem);
  }
  return grypeOutcome(name, reference, grypeRun.result);
}

export function updateDatabase(deps: ScanDeps, outDir: string): boolean {
  const run = runWithinBudget(deps, outDir, "grype db update", {
    command: "grype",
    args: ["db", "update"],
    env: toolEnvironment(deps, outDir),
  });
  return "result" in run && !run.result.timedOut && run.result.code === 0;
}

export function readDatabase(deps: ScanDeps, outDir: string): DatabaseCheck {
  const run = runWithinBudget(deps, outDir, "grype db status", {
    command: "grype",
    args: ["db", "status", "-o", "json"],
    env: toolEnvironment(deps, outDir),
  });
  if ("problem" in run) {
    return { cause: "scan incomplete", problem: run.problem };
  }
  const { result } = run;
  if (result.timedOut) {
    return {
      cause: "scan incomplete",
      problem: "grype db status ran past its time limit.",
    };
  }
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

export const realDeps: ScanDeps = {
  run(command, args, options) {
    const started = Date.now();
    const result = spawnSync(command, args, {
      encoding: "utf8",
      maxBuffer: outputLimitBytes,
      timeout: options.timeoutMs,
      env: options.env,
      killSignal: "SIGKILL",
    });
    return resultOfSpawn(command, result, Date.now() - started);
  },
  readText: (path) =>
    existsSync(path) ? readFileSync(path, "utf8") : undefined,
  write(path, text) {
    mkdirSync(dirname(path), { recursive: true });
    writeFileSync(path, text);
  },
  mkdir: (path) => mkdirSync(path, { recursive: true }),
  environment: () => process.env,
  processId: () => process.pid,
};

function grypeOutcome(
  name: string,
  reference: string,
  grype: CommandResult,
): TargetScan {
  if (grype.timedOut) {
    return timeLimitFailure(name, "Grype");
  }
  if (grype.code !== 0) {
    return grype.code === missingToolCode
      ? failure(name, "failed", "tool missing", "Grype is not on PATH.")
      : failure(name, "failed", "scan incomplete", exitProblem("Grype", grype));
  }
  const findings = readFindings(name, reference, grype.stdout);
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

function toolEnvironment(
  deps: ScanDeps,
  outDir: string,
): Record<string, string> {
  const dockerConfig = `${outDir}/${emptyDockerConfigFolder}`;
  deps.mkdir(dockerConfig);
  const environment = deps.environment();
  const env: Record<string, string> = { DOCKER_CONFIG: dockerConfig };
  for (const name of toolVariables) {
    const value = environment[name];
    if (value !== undefined) {
      env[name] = value;
    }
  }
  return env;
}

function syftFailure(
  name: string,
  syft: CommandResult,
): TargetScan | undefined {
  if (syft.timedOut) {
    return timeLimitFailure(name, "Syft");
  }
  if (syft.code === 0) {
    return undefined;
  }
  return syft.code === missingToolCode
    ? failure(name, "failed", "tool missing", "Syft is not on PATH.")
    : failure(name, "failed", "image not readable", exitProblem("Syft", syft));
}

function budgetFailure(target: string, problem: string): TargetScan {
  return failure(target, "incomplete", "scan incomplete", problem);
}

function timeLimitFailure(target: string, tool: string): TargetScan {
  return failure(
    target,
    "incomplete",
    "scan incomplete",
    `${tool} ran past its time limit.`,
  );
}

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

function readFindings(target: string, reference: string, report: string) {
  try {
    return parseGrypeFindings(target, report, imageDigest(reference));
  } catch {
    return undefined;
  }
}

function syftSource(reference: string): string {
  return /^(docker|registry):/.test(reference)
    ? reference
    : `docker:${reference}`;
}

function imageDigest(reference: string): string | undefined {
  return /@(sha256:[0-9a-f]{64})$/.exec(reference)?.[1];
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
