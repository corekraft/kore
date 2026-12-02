import { readFile, readdir } from "node:fs/promises";
import { join } from "node:path";
import { servicesDirectory } from "./app-records.js";
import {
  applicationImagesOf,
  type ApplicationRecord,
} from "./application-images.js";
import { featureEnabled, suborgImagePolicyFlag } from "./features.js";
import type { ApplicationImage, Environment } from "./types.js";

const specSuffix = ".json";
const releaseSuffix = ".release.json";

async function manifest(path: string): Promise<unknown> {
  try {
    return JSON.parse(await readFile(path, "utf8")) as unknown;
  } catch (error) {
    if (
      error instanceof SyntaxError ||
      (error as NodeJS.ErrnoException).code === "ENOENT"
    ) {
      return undefined;
    }
    throw error;
  }
}

async function entries(path: string): Promise<string[]> {
  try {
    return await readdir(path);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") {
      return [];
    }
    throw error;
  }
}

export async function loadApplicationImages(
  root: string,
  environment: Pick<Environment, "name" | "features">,
): Promise<ApplicationImage[] | undefined> {
  if (!featureEnabled(environment, suborgImagePolicyFlag)) {
    return undefined;
  }
  const directory = servicesDirectory(environment.name);
  const services = (await entries(join(root, directory)))
    .filter(
      (name) => name.endsWith(specSuffix) && !name.endsWith(releaseSuffix),
    )
    .map((name) => name.slice(0, -specSuffix.length))
    .sort();
  const records: ApplicationRecord[] = [];
  for (const service of services) {
    const file = `${directory}/${service}${specSuffix}`;
    records.push({
      service,
      file,
      spec: await manifest(join(root, file)),
      release: await manifest(
        join(root, directory, `${service}${releaseSuffix}`),
      ),
    });
  }
  return applicationImagesOf(records);
}
