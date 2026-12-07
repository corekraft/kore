import { featureEnabled, type Environment } from "../config/index.js";
import {
  CommandError,
  CommandTimeoutError,
  type Runner,
  type RunResult,
} from "../runtime/index.js";

export const shadowMigrationFlag = "shadow-migration";

export interface ShadowMigration {
  path: string;
  kind: "schema" | "data";
}

export interface ShadowClone {
  database: string;
  url: string;
}

export type CloneResult =
  { ok: true; clone: ShadowClone } | { ok: false; reason: string };

export interface ShadowCloneSource {
  sizeOf(database: string): Promise<number>;
  clone(database: string): Promise<CloneResult>;
  discard(clone: ShadowClone): Promise<void>;
}

export interface ShadowSteps {
  apply: string;
  previousSuite: string;
  newSuite: string;
}

export interface ShadowMigrationInputs {
  environment: Pick<Environment, "features">;
  database: string;
  migrations: readonly ShadowMigration[];
  ceilingBytes: number;
  source: ShadowCloneSource;
  runner: Runner;
  dir: string;
  baseEnv: NodeJS.ProcessEnv;
  steps: ShadowSteps;
}

export type ShadowOutcome =
  | { outcome: "not-gated" }
  | { outcome: "refused"; message: string }
  | { outcome: "failed"; message: string }
  | { outcome: "passed"; message: string };

const REDACTED = "<redacted>";

export function realMigrationRuns(outcome: ShadowOutcome): boolean {
  return outcome.outcome === "not-gated" || outcome.outcome === "passed";
}

export async function shadowMigration(
  inputs: ShadowMigrationInputs,
): Promise<ShadowOutcome> {
  if (!featureEnabled(inputs.environment, shadowMigrationFlag)) {
    return { outcome: "not-gated" };
  }
  const sizeBytes = await inputs.source.sizeOf(inputs.database);
  if (sizeBytes > inputs.ceilingBytes) {
    return {
      outcome: "refused",
      message: `the shadow run of ${inputs.database} is refused before any copy is made: the database is ${sizeBytes} bytes, over the shadow size ceiling of ${inputs.ceilingBytes} bytes that this app sets, so the real migration is stopped. Raise this app's shadow size ceiling or reduce the database, then sync again`,
    };
  }
  const cloned = await inputs.source.clone(inputs.database);
  if (!cloned.ok) {
    return {
      outcome: "failed",
      message: `the shadow run of ${inputs.database} failed: the clone could not be made (${cloned.reason}), so the real migration is stopped. Fix the copy of the database, then sync again`,
    };
  }
  const clone = cloned.clone;
  let ran: RanOutcome;
  try {
    ran = await runSteps(inputs, clone);
  } catch (error) {
    const leftover = await discardClone(inputs.source, clone);
    if (leftover === undefined) {
      throw error;
    }
    throw new Error(
      `${redact(messageOf(error), clone.url)}; ${leftoverNote(inputs.database, leftover, clone.url)}`,
      { cause: error },
    );
  }
  const leftover = await discardClone(inputs.source, clone);
  if (leftover === undefined) {
    return ran;
  }
  return {
    ...ran,
    message: `${ran.message}; ${leftoverNote(inputs.database, leftover, clone.url)}`,
  };
}

type RanOutcome = Extract<ShadowOutcome, { message: string }>;

async function discardClone(
  source: ShadowCloneSource,
  clone: ShadowClone,
): Promise<string | undefined> {
  try {
    await source.discard(clone);
    return undefined;
  } catch (error) {
    return messageOf(error);
  }
}

function leftoverNote(database: string, leftover: string, url: string): string {
  return `the clone of ${database} could not be discarded (${redact(leftover, url)}), so remove that scratch copy before the next sync`;
}

function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function redact(text: string, url: string): string {
  return text.split(url).join(REDACTED);
}

async function runSteps(
  inputs: ShadowMigrationInputs,
  clone: ShadowClone,
): Promise<RanOutcome> {
  const paths = inputs.migrations.map((migration) => migration.path);
  const steps: [string, string, string[]][] = [
    ["applying the release's migrations", inputs.steps.apply, paths],
    ["the previous release's suite", inputs.steps.previousSuite, []],
    ["the new release's suite", inputs.steps.newSuite, []],
  ];
  for (const [label, command, args] of steps) {
    const failure = await runStep(inputs, clone, command, args, label);
    if (failure !== undefined) {
      return {
        outcome: "failed",
        message: `the shadow run of ${inputs.database} failed at ${failure}; the real migration is stopped. Fix the failing step against a copy of the database, then sync again`,
      };
    }
  }
  return {
    outcome: "passed",
    message: `the shadow run of ${inputs.database} passed: the migrations, the previous suite and the new suite succeeded on a shadow copy, so the real migration runs`,
  };
}

async function runStep(
  inputs: ShadowMigrationInputs,
  clone: ShadowClone,
  command: string,
  args: string[],
  label: string,
): Promise<string | undefined> {
  try {
    await inputs.runner.run(command, args, {
      cwd: inputs.dir,
      env: { ...inputs.baseEnv, DATABASE_URL: clone.url },
    });
    return undefined;
  } catch (error) {
    if (!(error instanceof CommandError)) {
      throw error;
    }
    if (error instanceof CommandTimeoutError) {
      return `${label} (timed out after ${error.timeoutMs} ms, ${error.escalatedToKill ? "escalated to a kill" : "stopped"}): ${output(error.result, clone.url)}`;
    }
    return `${label} (exit ${error.result.code}): ${output(error.result, clone.url)}`;
  }
}

function output(result: RunResult, url: string): string {
  const text = result.stderr.trim() || result.stdout.trim() || "no output";
  return redact(text, url);
}
