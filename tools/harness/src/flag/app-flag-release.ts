import type { FileSystem } from "../runtime/index.js";
import { FlagError } from "./overlay.js";

export interface AppRelease {
  path: string;
  commit: string;
  components: Record<string, string>;
}

const COMMIT_PATTERN = /^[0-9a-f]{40}$/;
const DIGEST_PATTERN = /^sha256:[0-9a-f]{64}$/;

export function releasePath(environment: string, app: string): string {
  return `infra/environments/${environment}/services/${app}.release.json`;
}

export async function readAppRelease(
  fs: FileSystem,
  root: string,
  environment: string,
  app: string,
): Promise<AppRelease> {
  const path = releasePath(environment, app);
  const text = await fs.readFile(`${root}/${path}`).catch((error: unknown) => {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") {
      throw new FlagError(
        `${path} does not exist, so ${app} has no image digests to read. The platform writes this file on a release; activate the flag after the app's first release.`,
      );
    }
    throw error;
  });
  return parseRelease(text, path);
}

function parseRelease(text: string, path: string): AppRelease {
  const value = parseJson(text, path);
  const spec = isObject(value) ? value["spec"] : undefined;
  if (!isObject(spec)) {
    refuse(path, "has no spec object");
  }
  const commit = spec["commit"];
  if (typeof commit !== "string" || !COMMIT_PATTERN.test(commit)) {
    refuse(
      path,
      "has a spec.commit that is not a 40-character lowercase hex commit",
    );
  }
  return {
    path,
    commit,
    components: parseComponents(spec["components"], path),
  };
}

function parseJson(text: string, path: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return refuse(path, "is not JSON");
  }
}

function parseComponents(value: unknown, path: string): Record<string, string> {
  if (!isObject(value) || Object.keys(value).length === 0) {
    refuse(path, "has no spec.components with at least one component");
  }
  const digests: Record<string, string> = {};
  for (const [name, component] of Object.entries(value)) {
    const digest = isObject(component) ? component["digest"] : undefined;
    if (typeof digest !== "string" || !DIGEST_PATTERN.test(digest)) {
      refuse(
        path,
        `has a component ${name} whose digest is not sha256 with 64 lowercase hex characters`,
      );
    }
    digests[name] = digest;
  }
  return digests;
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function refuse(path: string, problem: string): never {
  throw new FlagError(
    `${path} ${problem}, so its image digests cannot be read. The platform writes this file; restore it from git, then rerun.`,
  );
}
