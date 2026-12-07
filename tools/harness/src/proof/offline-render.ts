import { join } from "node:path";
import { ProofError } from "./error.js";
import { runNodeReadingStdin, THROWAWAY_FLAG } from "../evidence/index.js";
import type { FileSystem, Runner, RunResult } from "../runtime/index.js";

type ReadsOutput = Pick<FileSystem, "readdir" | "readFile">;

export const RENDER_ENVIRONMENT = "local";
export const CHART_LOCK = "platform-charts.lock.json";
export const TEMPLATE_LOCK = "template-images.lock.json";
export const COMMIT_PLACEHOLDER = "<checkout-commit>";

export type OfflineRender =
  { ok: true; text: string } | { ok: false; reason: string };

export interface RehearsalLocks {
  dir: string;
  chart: string;
  template: string;
}

export interface OfflineRenderInput {
  checkout: string;
  kore: string;
  outDir: string;
  locks: Pick<RehearsalLocks, "chart" | "template">;
  commit: string;
  throwawayAdminPassword?: string | undefined;
}

export interface LockDeps {
  runner: Runner;
  fs: Pick<FileSystem, "exists">;
}

export interface LockRequest {
  root: string;
  kore: string;
  main: string;
  locks: RehearsalLocks;
}

export function locksAt(
  stem: string,
  flag: string,
  main: string,
): RehearsalLocks {
  const dir = join(stem, `${flag}-locks-${main.slice(0, 12)}`);
  return {
    dir,
    chart: join(dir, CHART_LOCK),
    template: join(dir, TEMPLATE_LOCK),
  };
}

function lockReasonOf(done: RunResult, lock: string): string {
  if (done.code === 0) {
    return `it reported success but wrote no ${lock}`;
  }
  const text = `${done.stderr}\n${done.stdout}`
    .split("\n")
    .map((line) => line.trim())
    .filter((line) => line !== "")
    .slice(0, 4)
    .join(" ");
  return text === "" ? `it exited ${done.code} with no output` : text;
}

export async function fetchLocks(
  { runner, fs }: LockDeps,
  { root, kore, main, locks }: LockRequest,
): Promise<void> {
  await runner.run("rm", ["-rf", locks.dir]);
  await runner.run("mkdir", ["-p", locks.dir]);
  const chart = await runner.run(
    "node",
    [kore, "local", "fetch-lock", "--output", locks.chart, "--commit", main],
    { cwd: root },
  );
  if (chart.code !== 0 || !(await fs.exists(locks.chart))) {
    throw new ProofError(
      `The platform chart lock ${CHART_LOCK} of main ${main.slice(0, 12)} cannot be obtained: ${lockReasonOf(chart, CHART_LOCK)}. It is supplied by kore local fetch-lock --commit ${main}, which reads main's charts-main artifact: fix the cause it names, then rerun the rehearsal, which runs that command itself.`,
    );
  }
  const template = await runner.run(
    "gh",
    ["release", "download", "--pattern", TEMPLATE_LOCK, "--dir", locks.dir],
    { cwd: root },
  );
  if (template.code !== 0 || !(await fs.exists(locks.template))) {
    throw new ProofError(
      `The platform template lock ${TEMPLATE_LOCK} of the latest release cannot be obtained: ${lockReasonOf(template, TEMPLATE_LOCK)}. It is supplied by gh release download --pattern ${TEMPLATE_LOCK} of the latest release: fix the cause it names, then rerun the rehearsal, which runs that command itself.`,
    );
  }
}

export async function releaseLocks(
  { runner }: { runner: Runner },
  locks: RehearsalLocks,
): Promise<void> {
  await runner.run("rm", ["-rf", locks.dir]);
}

function reasonOf(code: number, output: string): string {
  const lines = output
    .trim()
    .split("\n")
    .filter((line) => line.trim() !== "");
  return `kore exited ${code}: ${lines.slice(0, 8).join(" ")}`;
}

async function listingOf(fs: ReadsOutput, dir: string): Promise<string[]> {
  try {
    return await fs.readdir(dir);
  } catch (error) {
    if (error instanceof Error && "code" in error && error.code === "ENOENT") {
      return [];
    }
    throw error;
  }
}

export async function offlineRender(
  { runner, fs }: { runner: Runner; fs: ReadsOutput },
  {
    checkout,
    kore,
    outDir,
    locks,
    commit,
    throwawayAdminPassword,
  }: OfflineRenderInput,
): Promise<OfflineRender> {
  try {
    const renderArgs = [
      kore,
      "platform",
      "render",
      "--offline",
      "--environment",
      RENDER_ENVIRONMENT,
      "--output",
      outDir,
      "--platform-chart-lock",
      locks.chart,
      "--platform-template-lock",
      locks.template,
      ...(throwawayAdminPassword === undefined ? [] : [THROWAWAY_FLAG]),
    ];
    const done =
      throwawayAdminPassword === undefined
        ? await runner.run("node", renderArgs, { cwd: checkout })
        : await runNodeReadingStdin(runner, renderArgs, {
            cwd: checkout,
            input: throwawayAdminPassword,
          });
    if (done.code !== 0) {
      return {
        ok: false,
        reason: reasonOf(done.code, `${done.stderr}\n${done.stdout}`),
      };
    }
    const names = (await listingOf(fs, outDir))
      .filter((name) => name.endsWith(".yaml"))
      .sort();
    if (names.length === 0) {
      return {
        ok: false,
        reason: `kore platform render --offline wrote no chart to ${outDir}`,
      };
    }
    let text = "";
    for (const name of names) {
      const chart = await fs.readFile(join(outDir, name));
      text += chart.endsWith("\n") ? chart : `${chart}\n`;
    }
    return { ok: true, text: text.split(commit).join(COMMIT_PLACEHOLDER) };
  } finally {
    await runner.run("rm", ["-rf", outDir]);
  }
}
