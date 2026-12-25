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
  timedOut?: boolean;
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
  now(): string;
  environment(): Record<string, string | undefined>;
}

export const commandLimitMs = 5 * 60 * 1000;
const scanBudgetMs = 10 * 60 * 1000;
const scanBudgetFile = "scan-budget.json";
const emptyDockerConfigFolder = "docker-config";
const toolVariables = [
  "PATH",
  "HOME",
  "TMPDIR",
  "DOCKER_HOST",
  "GRYPE_DB_CACHE_DIR",
];
const missingToolCode = 127;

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
  const syftBudget = budgetFailure(deps, outDir, name, "Syft");
  if (syftBudget) {
    return syftBudget;
  }
  const syft = deps.run(
    "syft",
    [
      `docker:${reference}`,
      "-o",
      `spdx-json=${spdx}`,
      "-o",
      `cyclonedx-json=${cyclonedx}`,
    ],
    { timeoutMs: commandLimitMs, env },
  );
  const syftFailed = syftFailure(name, syft);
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
  const grypeBudget = budgetFailure(deps, outDir, name, "Grype");
  if (grypeBudget) {
    return grypeBudget;
  }
  const grype = deps.run("grype", [`sbom:${spdx}`, "-o", "json"], {
    timeoutMs: commandLimitMs,
    env,
  });
  if (grype.timedOut) {
    return timeLimitFailure(name, "Grype");
  }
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

export function readDatabase(deps: ScanDeps, outDir: string): DatabaseCheck {
  const budgetProblem = scanBudgetProblem(deps, outDir, "grype db status");
  if (budgetProblem) {
    return { cause: "scan incomplete", problem: budgetProblem };
  }
  const result = deps.run("grype", ["db", "status", "-o", "json"], {
    timeoutMs: commandLimitMs,
    env: toolEnvironment(deps, outDir),
  });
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
    const result = spawnSync(command, args, {
      encoding: "utf8",
      maxBuffer: 512 * 1024 * 1024,
      timeout: options.timeoutMs,
      env: options.env,
    });
    if (result.error?.message.includes("ENOENT")) {
      return { code: missingToolCode, stdout: "" };
    }
    return {
      code: result.status ?? 1,
      stdout: result.stdout ?? "",
      timedOut: result.error?.message.includes("ETIMEDOUT") ?? false,
    };
  },
  readText: (path) =>
    existsSync(path) ? readFileSync(path, "utf8") : undefined,
  write(path, text) {
    mkdirSync(dirname(path), { recursive: true });
    writeFileSync(path, text);
  },
  mkdir: (path) => mkdirSync(path, { recursive: true }),
  now: () => new Date().toISOString(),
  environment: () => process.env,
};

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
    : failure(
        name,
        "failed",
        "image not readable",
        `Syft exited with code ${syft.code}.`,
      );
}

function scanBudgetProblem(
  deps: ScanDeps,
  outDir: string,
  tool: string,
): string | undefined {
  const path = `${outDir}/${scanBudgetFile}`;
  const stored = deps.readText(path);
  const endsAt =
    stored === undefined ? startScanBudget(deps, path) : storedEndsAt(stored);
  if (Number.isNaN(endsAt)) {
    return `The scan budget file ${path} cannot be read.`;
  }
  return Date.parse(deps.now()) < endsAt
    ? undefined
    : `The scan budget of the job ended before ${tool} started. The end is kept in ${path}.`;
}

function startScanBudget(deps: ScanDeps, path: string): number {
  const endsAt = new Date(Date.parse(deps.now()) + scanBudgetMs).toISOString();
  deps.write(path, JSON.stringify({ endsAt }));
  return Date.parse(endsAt);
}

function storedEndsAt(text: string): number {
  try {
    const { endsAt } = JSON.parse(text) as { endsAt?: unknown };
    return typeof endsAt === "string" ? Date.parse(endsAt) : Number.NaN;
  } catch {
    return Number.NaN;
  }
}

function budgetFailure(
  deps: ScanDeps,
  outDir: string,
  target: string,
  tool: string,
): TargetScan | undefined {
  const problem = scanBudgetProblem(deps, outDir, tool);
  return problem === undefined
    ? undefined
    : failure(target, "incomplete", "scan incomplete", problem);
}

function timeLimitFailure(target: string, tool: string): TargetScan {
  return failure(
    target,
    "incomplete",
    "scan incomplete",
    `${tool} ran past its time limit.`,
  );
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
