import { readFile } from "node:fs/promises";
import { join } from "node:path";
import {
  parseRecord,
  readServiceRecord,
  serviceRecordPaths,
} from "../config/index.js";

export interface ServiceSourceRepository {
  file: string;
  repository: string;
  signingRepository: string;
  declaresFrontend: boolean;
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

async function sourceRepositoryOf(
  file: string,
  contents: string,
): Promise<ServiceSourceRepository> {
  const record = (await parseRecord(file, contents)) as {
    spec?: {
      repository?: unknown;
      signingRepository?: unknown;
      components?: unknown;
    };
  } | null;
  const declaresFrontend = declaresFrontendOf(record?.spec?.components);
  const repository = record?.spec?.repository;
  if (typeof repository !== "string" || !repositoryPattern.test(repository)) {
    throw new Error(
      `Service record ${file} has no spec.repository of the form ${repositoryForm}; set spec.repository to the app's source repository in that form`,
    );
  }
  const signingRepository = record?.spec?.signingRepository;
  if (signingRepository === undefined) {
    return {
      file,
      repository,
      signingRepository: repository,
      declaresFrontend,
    };
  }
  if (
    typeof signingRepository !== "string" ||
    !repositoryPattern.test(signingRepository)
  ) {
    throw new Error(
      `Service record ${file} has no spec.signingRepository of the form ${repositoryForm}; set spec.signingRepository to the repository that signs the app's images in that form, or remove the field so the signing repository is spec.repository`,
    );
  }
  return { file, repository, signingRepository, declaresFrontend };
}

function declaresFrontendOf(components: unknown): boolean {
  if (components === undefined) {
    return true;
  }
  return typeof components === "object" && components !== null
    ? "frontend" in components
    : true;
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
  const shared = await readServiceRecord(environment, service, (file) =>
    readRecord(join(root, file)),
  );
  if (shared !== undefined) {
    return sourceRepositoryOf(join(root, shared.file), shared.text);
  }
  const sharedFiles = serviceRecordPaths(environment, service).map((file) =>
    join(root, file),
  );
  throw new Error(
    `no Service record for ${service} at ${environmentFile} or ${sharedFiles.join(" or ")}; create one of them with spec.repository set to ${repositoryForm}`,
  );
}
