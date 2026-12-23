import { access } from "node:fs/promises";
import type { Repository } from "../config/index.js";

const lanesRecord = "infra/services/lanes.yaml";

async function lanesRecordExists(root: string): Promise<boolean> {
  try {
    await access(`${root}/${lanesRecord}`);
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
  return (await lanesRecordExists(repository.root))
    ? { heldServices: ["lanes"] }
    : {};
}
