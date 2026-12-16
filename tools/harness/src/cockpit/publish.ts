import type { FileSystem } from "../runtime/index.js";
import {
  PlanBlockError,
  planBlockOf,
  type PlanBlock,
  type PlanBlockInput,
} from "./plan-block.js";
import { readPlanCatalog, serviceNamesOf } from "./plan-catalog.js";
import { findSecrets } from "./redaction.js";
import { checkSnapshot } from "./snapshot-check.js";

export type PlanInput = PlanBlockInput;

export interface Snapshot {
  schemaVersion: 1;
  observedAt: string;
  generatedAt: string;
  services: Array<{
    name: string;
    ideas: [];
    features: [];
    uptime: Record<string, never>;
  }>;
  plans: PlanBlock[];
  changes: [];
}

export function dryRunSnapshot(
  observedAt: string,
  plans: PlanInput[],
): Snapshot {
  return {
    schemaVersion: 1,
    observedAt,
    generatedAt: observedAt,
    services: plans.map(({ service }) => ({
      name: service,
      ideas: [],
      features: [],
      uptime: {},
    })),
    plans: plans.map((plan) => planBlockOf(plan)),
    changes: [],
  };
}

export type DryRun =
  { ok: true; stdout: string } | { ok: false; stderr: string[] };

type PlanRead =
  { ok: true; plans: PlanInput[] } | { ok: false; stderr: string[] };

async function readPlans(fs: FileSystem, root: string): Promise<PlanRead> {
  const services = await serviceNamesOf(fs, root);
  const catalog = await readPlanCatalog(fs, root);
  const plans: PlanInput[] = [];
  for (const service of services) {
    const planFile = catalog.get(service);
    if (planFile === undefined) {
      continue;
    }
    try {
      plans.push({
        service,
        planFile,
        text: await fs.readFile(`${root}/infra/plans/${planFile}`),
      });
    } catch (error) {
      if (
        error instanceof Error &&
        "code" in error &&
        error.code === "ENOENT"
      ) {
        return {
          ok: false,
          stderr: [
            `infra/plans/${planFile} is named for the service ${service} in tools/kore/src/config/service-plans.txt, but no such file exists. Add the plan file, or remove its line from the catalog.\n`,
          ],
        };
      }
      throw error;
    }
  }
  return { ok: true, plans };
}

export async function dryRunOf(
  fs: FileSystem,
  root: string,
  observedAt: string,
): Promise<DryRun> {
  const read = await readPlans(fs, root);
  if (!read.ok) {
    return read;
  }
  const plans = read.plans;
  let snapshot: Snapshot;
  try {
    snapshot = dryRunSnapshot(observedAt, plans);
  } catch (error) {
    if (error instanceof PlanBlockError) {
      return { ok: false, stderr: [`${error.message}\n`] };
    }
    throw error;
  }
  const secrets = findSecrets(snapshot);
  if (secrets.length > 0) {
    return {
      ok: false,
      stderr: secrets.map(
        (path) =>
          `refused: ${path} holds a token, a key or a private path. No snapshot is printed; remove it from the plan and run the command again.\n`,
      ),
    };
  }
  const problems = checkSnapshot(JSON.stringify(snapshot));
  if (problems.length > 0) {
    return { ok: false, stderr: problems.map((problem) => `${problem}\n`) };
  }
  return { ok: true, stdout: `${JSON.stringify(snapshot, null, 2)}\n` };
}
