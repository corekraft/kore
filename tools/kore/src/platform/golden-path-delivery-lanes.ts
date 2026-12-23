import { access } from "node:fs/promises";
import {
  committedEnvironment,
  servicesDirectory,
  type Repository,
} from "../config/index.js";

const lanesRecord = "infra/services/lanes.yaml";

async function fileExists(path: string): Promise<boolean> {
  try {
    await access(path);
    return true;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") {
      return false;
    }
    throw error;
  }
}

export async function lanesDeliveryValues(
  repository: Repository,
): Promise<{ heldServices?: string[] }> {
  if (repository.environment.features?.["lanes-delivery"] === true) {
    return {};
  }
  const suborgRecord = `${servicesDirectory(committedEnvironment(repository.environment))}/lanes.json`;
  for (const record of [lanesRecord, suborgRecord]) {
    if (await fileExists(`${repository.root}/${record}`)) {
      return { heldServices: ["lanes"] };
    }
  }
  return {};
}
