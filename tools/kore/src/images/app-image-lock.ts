import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { dirname } from "node:path";
import { environmentStatePath } from "../runtime/index.js";

export const appImageComponentNames = ["frontend", "bff"] as const;

export interface AppImageComponent {
  repository: string;
  digest: string;
}

export interface AppImageMigrationFile {
  path: string;
  sha256: string;
}

export interface AppImageService {
  commit: string;
  components: { bff: AppImageComponent; frontend?: AppImageComponent };
  migrations?: "expand-only";
  migrationFiles?: AppImageMigrationFile[];
}

export interface AppImageLock {
  version: 1;
  services: Record<string, AppImageService>;
}

type Fix = "rewrite" | "delete";

const fileName = "app-images.lock.json";
const commitPattern = /^[0-9a-f]{40}$/;
const digestPattern = /^sha256:[a-f0-9]{64}$/;
const servicePattern = /^[a-z0-9-]+$/;
const migrationDigestPattern = /^[a-f0-9]{64}$/;

function buildCommand(environment: string, service: string): string {
  return `kore images lock --environment ${environment} --service ${service} --commit <40 hex> [--frontend sha256:<hex>] --bff sha256:<hex> --source <folder>`;
}

function refusal(
  source: string,
  problem: string,
  environment: string,
  service: string,
  fix: Fix,
): Error {
  const command = buildCommand(environment, service);
  const instruction =
    fix === "rewrite"
      ? `rewrite it with ${command}`
      : `delete it, then run ${command} for each service`;
  return new Error(`app image lock ${source} ${problem}; ${instruction}`);
}

function checkMigrations(
  service: string,
  entry: unknown,
  source: string,
  environment: string,
): void {
  const { migrations, migrationFiles } = entry as {
    migrations?: unknown;
    migrationFiles?: unknown;
  };
  const refuse = (problem: string) =>
    refusal(source, problem, environment, service, "rewrite");
  if (migrations === undefined && migrationFiles === undefined) {
    return;
  }
  if (migrationFiles === undefined) {
    throw refuse(
      `has a migrations field for ${service} with no migrationFiles field`,
    );
  }
  if (migrations === undefined) {
    throw refuse(
      `has a migrationFiles field for ${service} with no migrations field`,
    );
  }
  if (migrations !== "expand-only") {
    throw refuse(
      `has a migrations value for ${service} that is not "expand-only"`,
    );
  }
  if (!Array.isArray(migrationFiles) || migrationFiles.length === 0) {
    throw refuse(
      `has a migrationFiles field for ${service} that is not a non-empty list`,
    );
  }
  const files = migrationFiles as Array<Partial<AppImageMigrationFile> | null>;
  for (const file of files) {
    if (
      typeof file?.path !== "string" ||
      !file.path.startsWith("migrations/")
    ) {
      throw refuse(
        `has a migrationFiles path for ${service} that does not start with migrations/`,
      );
    }
    if (
      typeof file.sha256 !== "string" ||
      !migrationDigestPattern.test(file.sha256)
    ) {
      throw refuse(
        `has a migrationFiles sha256 for ${service} that is not 64 lowercase hex characters`,
      );
    }
  }
  const paths = files.map((file) => file?.path ?? "");
  if (new Set(paths).size !== paths.length) {
    throw refuse(`has migrationFiles for ${service} that repeat a path`);
  }
  const ascending = [...paths].sort();
  if (paths.some((path, index) => path !== ascending[index])) {
    throw refuse(
      `has migrationFiles for ${service} that are not in ascending path order`,
    );
  }
}

function checkService(
  service: string,
  entry: unknown,
  source: string,
  environment: string,
  fix: Fix,
): void {
  const refuse = (problem: string) =>
    refusal(source, problem, environment, service, fix);
  if (!servicePattern.test(service)) {
    throw refusal(
      source,
      `has an invalid service name ${service}, and a service name must match [a-z0-9-]+`,
      environment,
      "<name>",
      fix,
    );
  }
  const commit = (entry as { commit?: unknown } | null)?.commit;
  if (typeof commit !== "string" || !commitPattern.test(commit)) {
    throw refuse(
      `has a commit for ${service} that is not 40 lowercase hex characters (a tag or a short commit is refused)`,
    );
  }
  const components = (entry as { components?: unknown }).components;
  if (!components || typeof components !== "object") {
    throw refuse(`has no components for ${service}`);
  }
  for (const name of appImageComponentNames) {
    const component = (components as Record<string, unknown>)[name];
    if (name === "frontend" && component === undefined) {
      continue;
    }
    if (!component || typeof component !== "object") {
      throw refuse(`has no ${name} component for ${service}`);
    }
    const { repository, digest } = component as Partial<AppImageComponent>;
    if (typeof repository !== "string" || !repository.includes("/")) {
      throw refuse(`has an invalid repository for ${service} ${name}`);
    }
    if (
      repository.includes("@") ||
      repository.slice(repository.lastIndexOf("/") + 1).includes(":")
    ) {
      throw refuse(`has a tag in the repository of ${service} ${name}`);
    }
    if (typeof digest !== "string" || !digestPattern.test(digest)) {
      throw refuse(
        `has a digest for ${service} ${name} that is not sha256 (a tag is refused)`,
      );
    }
  }
  checkMigrations(service, entry, source, environment);
}

function checkLock(
  value: unknown,
  source: string,
  environment: string,
  fix: Fix,
): AppImageLock {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    throw refusal(source, "is not a JSON object", environment, "<name>", fix);
  }
  const candidate = value as { version?: unknown; services?: unknown };
  if (candidate.version !== 1) {
    throw refusal(
      source,
      `has version ${String(candidate.version)}, and only version 1 is known`,
      environment,
      "<name>",
      fix,
    );
  }
  if (
    !candidate.services ||
    typeof candidate.services !== "object" ||
    Array.isArray(candidate.services)
  ) {
    throw refusal(source, "has no services object", environment, "<name>", fix);
  }
  for (const [service, entry] of Object.entries(candidate.services)) {
    checkService(service, entry, source, environment, fix);
  }
  return candidate as AppImageLock;
}

function lockPath(root: string, environment: string): string {
  return environmentStatePath(root, environment, fileName);
}

export async function readAppImageLock(
  root: string,
  environment: string,
): Promise<AppImageLock | undefined> {
  const source = lockPath(root, environment);
  let contents: string;
  try {
    contents = await readFile(source, "utf8");
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") {
      return undefined;
    }
    throw error;
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(contents);
  } catch {
    throw refusal(source, "is not valid JSON", environment, "<name>", "delete");
  }
  return checkLock(parsed, source, environment, "delete");
}

export async function writeAppImageService(
  root: string,
  environment: string,
  service: string,
  entry: AppImageService,
): Promise<AppImageLock> {
  const source = lockPath(root, environment);
  checkService(service, entry, source, environment, "rewrite");
  const current = (await readAppImageLock(root, environment)) ?? {
    version: 1 as const,
    services: {},
  };
  const next = checkLock(
    { version: 1, services: { ...current.services, [service]: entry } },
    source,
    environment,
    "rewrite",
  );
  await mkdir(dirname(source), { recursive: true });
  await writeFile(source, `${JSON.stringify(next, null, 2)}\n`, {
    mode: 0o600,
  });
  return next;
}

export async function removeAppImageLock(
  root: string,
  environment: string,
): Promise<void> {
  await rm(lockPath(root, environment), { force: true });
}
