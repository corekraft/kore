import type { Api } from "./manifest-source.js";

export const CATALOG_PATH = "infra/catalog/components.yaml";
export const RESERVED_PATH = "infra/catalog/reserved-hostnames.json";
export const RESERVED_SCHEMA_PATH =
  "infra/catalog/schemas/reserved-hostnames.schema.json";

export type ClaimKind =
  "service" | "organization" | "overlay" | "reserved" | "catalog";

const RELEASE = /\.release\.json$/;
const RAW = ["api", "-H", "Accept: application/vnd.github.raw"] as const;
const NOT_FOUND = /HTTP 404|Not Found/;

export function environmentOf(path: string): string | undefined {
  return /^infra\/environments\/([^/]+)\//.exec(path)?.[1];
}

export function claimKind(path: string): ClaimKind | undefined {
  if (path === RESERVED_PATH || path === RESERVED_SCHEMA_PATH) {
    return "reserved";
  }
  if (path === CATALOG_PATH) {
    return "catalog";
  }
  const environment = environmentOf(path);
  if (environment === undefined) {
    return undefined;
  }
  if (path === `infra/environments/${environment}/environment.yaml`) {
    return "overlay";
  }
  if (!path.endsWith(".json")) {
    return undefined;
  }
  const directly = (directory: string) =>
    path.startsWith(`${directory}/`) &&
    !path.slice(directory.length + 1).includes("/");
  if (directly(`infra/environments/${environment}/services`)) {
    return RELEASE.test(path) ? undefined : "service";
  }
  return directly(`infra/environments/${environment}/organizations`)
    ? "organization"
    : undefined;
}

export async function fileAt(
  api: Api,
  repo: string,
  path: string,
  sha: string,
): Promise<string | undefined> {
  try {
    return await api([...RAW, `repos/${repo}/contents/${path}?ref=${sha}`]);
  } catch (error) {
    if (error instanceof Error && NOT_FOUND.test(error.message)) {
      return undefined;
    }
    throw error;
  }
}

export async function foldersAt(
  api: Api,
  repo: string,
  path: string,
  sha: string,
): Promise<string[]> {
  try {
    const listed = await api([
      "api",
      `repos/${repo}/contents/${path}?ref=${sha}`,
      "--jq",
      '.[] | select(.type == "dir") | .name',
    ]);
    return listed.split("\n").filter((name) => name !== "");
  } catch (error) {
    if (error instanceof Error && NOT_FOUND.test(error.message)) {
      return [];
    }
    throw error;
  }
}
