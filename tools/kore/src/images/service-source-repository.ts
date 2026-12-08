import { readFile } from "node:fs/promises";
import { join } from "node:path";

export interface ServiceSourceRepository {
  file: string;
  repository: string;
}

const repositoryPattern = /^github\.com\/[A-Za-z0-9-]+\/[A-Za-z0-9._-]+$/;
const repositoryForm = "github.com/<owner>/<name>";

function environmentRecordPath(
  root: string,
  environment: string,
  service: string,
): string {
  return join(
    root,
    "infra",
    "environments",
    environment,
    "services",
    `${service}.json`,
  );
}

function sharedRecordPath(root: string, service: string): string {
  return join(root, "infra", "services", `${service}.yaml`);
}

async function readRecord(file: string): Promise<string | undefined> {
  try {
    return await readFile(file, "utf8");
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") {
      return undefined;
    }
    throw error;
  }
}

function sourceRepositoryOf(
  file: string,
  contents: string,
): ServiceSourceRepository {
  let record: { spec?: { repository?: unknown } } | null;
  try {
    record = JSON.parse(contents) as typeof record;
  } catch {
    throw new Error(
      `Service record ${file} is not valid JSON; correct the file, then set spec.repository to ${repositoryForm}`,
    );
  }
  const repository = record?.spec?.repository;
  if (typeof repository !== "string" || !repositoryPattern.test(repository)) {
    throw new Error(
      `Service record ${file} has no spec.repository of the form ${repositoryForm}; set spec.repository to the app's source repository in that form`,
    );
  }
  return { file, repository };
}

export async function readServiceSourceRepository(
  root: string,
  environment: string,
  service: string,
): Promise<ServiceSourceRepository> {
  const environmentFile = environmentRecordPath(root, environment, service);
  const environmentContents = await readRecord(environmentFile);
  if (environmentContents !== undefined) {
    return sourceRepositoryOf(environmentFile, environmentContents);
  }
  const sharedFile = sharedRecordPath(root, service);
  const sharedContents = await readRecord(sharedFile);
  if (sharedContents !== undefined) {
    return sourceRepositoryOf(sharedFile, sharedContents);
  }
  throw new Error(
    `no Service record for ${service} at ${environmentFile} or ${sharedFile}; create one of them with spec.repository set to ${repositoryForm}`,
  );
}
