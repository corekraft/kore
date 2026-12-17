import { readFile } from "node:fs/promises";

export const servicePlansPath = "tools/kore/src/config/service-plans.txt";

const planFileName = /^[^/\\]+$/;

function planError(service: string, plan: string): string | undefined {
  if (planFileName.test(plan) && !plan.includes("..")) {
    return undefined;
  }
  return `the plan of ${service} must name a file directly in infra/plans/, with no slash and no "..": ${JSON.stringify(plan)} is not such a file name`;
}

async function catalogText(root: string): Promise<string> {
  try {
    return await readFile(`${root}/${servicePlansPath}`, "utf8");
  } catch (error) {
    if (error instanceof Error && "code" in error && error.code === "ENOENT") {
      return "";
    }
    throw error;
  }
}

async function servicePlans(root: string): Promise<Map<string, string>> {
  const plans = new Map<string, string>();
  const lines = (await catalogText(root)).split("\n");
  for (const [index, line] of lines.entries()) {
    if (line.trim() === "") {
      continue;
    }
    const [name, plan, ...extra] = line.trim().split(/\s+/);
    const where = `${servicePlansPath}: line ${index + 1}`;
    if (name === undefined || plan === undefined || extra.length > 0) {
      throw new Error(
        `${where}: a line holds one service name and one plan file name, separated by a space, for example "undercurrent 24-undercurrent-cockpit.md"`,
      );
    }
    const error = planError(name, plan);
    if (error !== undefined) {
      throw new Error(`${where}: ${error}`);
    }
    plans.set(name, plan);
  }
  return plans;
}

export async function servicePlanOf(
  root: string,
  name: string,
): Promise<string | null> {
  return (await servicePlans(root)).get(name) ?? null;
}
