import { createHash } from "node:crypto";
import { copyFile, mkdir, mkdtemp, readFile, rm } from "node:fs/promises";
import { basename, dirname, join } from "node:path";
import { featureEnabled, type Repository } from "../config/index.js";
import type { Runner } from "../runtime/index.js";
import { fetchNewestMainChartLock } from "./chart-lock-fetch.js";
import {
  agentRuntimeServiceFlag,
  agentSubstrateFlag,
  localSubstrateOpeningFlag,
} from "./substrate-up.js";

const templateLockFile = "template-images.lock.json";
const startFlags = [
  agentSubstrateFlag,
  agentRuntimeServiceFlag,
  localSubstrateOpeningFlag,
];

export interface StartLockFlags {
  chartLock?: string | undefined;
  templateLock?: string | undefined;
}

interface LockFetch {
  output: string;
  byHand: string;
  flag: string;
  run: () => Promise<string>;
}

async function fetchLock({ output, byHand, flag, run }: LockFetch) {
  await rm(output, { force: true });
  try {
    const source = await run();
    const text = await readFile(output, "utf8");
    try {
      JSON.parse(text);
    } catch {
      throw new Error("it is not JSON");
    }
    const digest = createHash("sha256").update(text).digest("hex");
    process.stderr.write(`${source}, written to ${output}, sha256:${digest}\n`);
    return output;
  } catch (error) {
    await rm(output, { force: true });
    const cause = error instanceof Error ? error.message : String(error);
    throw new Error(
      `${basename(output)} at ${output} was not fetched: ${cause}. Fetch it by hand with \`${byHand}\`, then pass it with ${flag}, or fix the cause and rerun.`,
    );
  }
}

async function fetchLatestTemplateLock(
  runner: Runner,
  root: string,
  output: string,
): Promise<string> {
  const scratch = await mkdtemp(join(dirname(output), ".fetch-"));
  try {
    const view = await runner.run(
      "gh",
      ["release", "view", "--json", "tagName,assets"],
      { cwd: root, capture: true },
    );
    const release = JSON.parse(view.stdout) as {
      tagName: string;
      assets: { name: string }[];
    };
    if (!release.assets.some((asset) => asset.name === templateLockFile)) {
      throw new Error(
        `release ${release.tagName} has no ${templateLockFile} asset`,
      );
    }
    await runner.run(
      "gh",
      [
        "release",
        "download",
        release.tagName,
        "--pattern",
        templateLockFile,
        "--dir",
        scratch,
      ],
      { cwd: root, capture: true },
    );
    await copyFile(join(scratch, templateLockFile), output);
    return `template image lock: release ${release.tagName}, asset ${templateLockFile}`;
  } finally {
    await rm(scratch, { force: true, recursive: true });
  }
}

export async function fetchLocalStartLocks(
  repository: Repository,
  runner: Runner,
  given: StartLockFlags,
): Promise<StartLockFlags> {
  const { environment, root } = repository;
  const koreLocal =
    environment.name === "local" &&
    environment.k3d?.clusterName === "kore-local";
  if (
    !koreLocal ||
    !startFlags.every((flag) => featureEnabled(environment, flag))
  ) {
    return given;
  }
  const directory = join(root, ".kore", "start-locks");
  await mkdir(directory, { recursive: true });
  const chartOutput = join(directory, "platform-charts.lock.json");
  const templateOutput = join(directory, templateLockFile);
  return {
    chartLock:
      given.chartLock ??
      (await fetchLock({
        output: chartOutput,
        byHand: `kore local fetch-lock --output ${chartOutput} --newest-on-main`,
        flag: "--platform-chart-lock",
        run: async () => {
          const lock = await fetchNewestMainChartLock(runner, {
            root,
            output: chartOutput,
          });
          return `platform chart lock: main commit ${lock.commit}, artifact ${lock.artifact}, run ${lock.runId}`;
        },
      })),
    templateLock:
      given.templateLock ??
      (await fetchLock({
        output: templateOutput,
        byHand:
          "gh release download --pattern template-images.lock.json --dir <directory>",
        flag: "--platform-template-lock",
        run: () => fetchLatestTemplateLock(runner, root, templateOutput),
      })),
  };
}
