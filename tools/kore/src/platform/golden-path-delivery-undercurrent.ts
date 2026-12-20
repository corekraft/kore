import { readFile } from "node:fs/promises";
import { parseRecord, type Repository } from "../config/index.js";

const undercurrentRecord = "infra/services/undercurrent.yaml";

async function undercurrentRecordEnvironments(
  root: string,
): Promise<unknown[]> {
  let text: string;
  try {
    text = await readFile(`${root}/${undercurrentRecord}`, "utf8");
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") {
      return [];
    }
    throw error;
  }
  const manifest = (await parseRecord(undercurrentRecord, text)) as {
    spec?: { environments?: unknown };
  } | null;
  if (manifest === null) {
    throw new Error(
      `${undercurrentRecord} is empty, so it has no spec. Write its metadata and spec fields, then run the command again.`,
    );
  }
  const environments = manifest.spec?.environments;
  return Array.isArray(environments) ? environments : [];
}

export async function undercurrentDeliveryValues(
  repository: Repository,
): Promise<{ undercurrentDelivery?: true }> {
  const { name, features } = repository.environment;
  if (features?.["undercurrent-delivery"] !== true) {
    return {};
  }
  if (features?.["suborg-tenancy"] !== true) {
    const environments = await undercurrentRecordEnvironments(repository.root);
    if (!environments.includes(name)) {
      throw new Error(
        `undercurrent-delivery is on in ${name} but suborg-tenancy is off, so the sync delivers ${undercurrentRecord}, which does not name ${name} in spec.environments; turn suborg-tenancy on, or turn undercurrent-delivery off`,
      );
    }
  }
  return { undercurrentDelivery: true };
}
