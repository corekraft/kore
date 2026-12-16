import type { FileSystem } from "../runtime/index.js";
import { PlanBlockError, type PlanBlockInput } from "./plan-block.js";
import { readPlanCatalog, serviceNamesOf } from "./plan-catalog.js";
import { buildSnapshot, SnapshotRefusal } from "./snapshot-builder.js";

export type PlanInput = PlanBlockInput;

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
  let snapshot;
  try {
    snapshot = buildSnapshot({ observedAt, plans: read.plans });
  } catch (error) {
    if (error instanceof PlanBlockError) {
      return { ok: false, stderr: [`${error.message}\n`] };
    }
    if (error instanceof SnapshotRefusal) {
      return { ok: false, stderr: refusalLines(error) };
    }
    throw error;
  }
  return { ok: true, stdout: `${JSON.stringify(snapshot, null, 2)}\n` };
}

function refusalLines(refusal: SnapshotRefusal): string[] {
  if (refusal.secretPaths.length === 0) {
    return refusal.schemaProblems.map((problem) => `${problem}\n`);
  }
  return refusal.secretPaths.map(
    (path) =>
      `refused: ${path} holds a token, a key or a private path. No snapshot is printed; remove it from the plan and run the command again.\n`,
  );
}
