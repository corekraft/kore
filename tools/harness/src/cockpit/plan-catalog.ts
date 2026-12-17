import type { FileSystem } from "../runtime/index.js";

export const planCatalogPath = "tools/kore/src/config/service-plans.txt";

const planFileName = /^[^/\\]+$/;

export async function readPlanCatalog(
  fs: FileSystem,
  root: string,
): Promise<Map<string, string>> {
  const plans = new Map<string, string>();
  const lines = (await catalogText(fs, root)).split("\n");
  for (const [index, line] of lines.entries()) {
    if (line.trim() === "") {
      continue;
    }
    const [name, plan, ...extra] = line.trim().split(/\s+/);
    const where = `${planCatalogPath}: line ${index + 1}`;
    if (name === undefined || plan === undefined || extra.length > 0) {
      throw new Error(
        `${where}: a line holds one service name and one plan file name, separated by a space, for example "undercurrent 24-undercurrent-cockpit.md"`,
      );
    }
    if (!planFileName.test(plan) || plan.includes("..")) {
      throw new Error(
        `${where}: the plan of ${name} must name a file directly in infra/plans/, with no slash and no "..": ${JSON.stringify(plan)} is not such a file name`,
      );
    }
    plans.set(name, plan);
  }
  return plans;
}

async function catalogText(fs: FileSystem, root: string): Promise<string> {
  try {
    return await fs.readFile(`${root}/${planCatalogPath}`);
  } catch (error) {
    if (error instanceof Error && "code" in error && error.code === "ENOENT") {
      return "";
    }
    throw error;
  }
}

export async function serviceNamesOf(
  fs: FileSystem,
  root: string,
): Promise<string[]> {
  return (await fs.readdir(`${root}/infra/services`))
    .filter((file) => file.endsWith(".yaml"))
    .map((file) => file.slice(0, -".yaml".length))
    .sort();
}
