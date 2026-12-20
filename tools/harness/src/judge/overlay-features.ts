import { isDeepStrictEqual } from "node:util";
import { JudgeError } from "./errors.js";
import type { BaseOverlay } from "./hints.js";
import type { Api } from "./manifest-source.js";

export type OverlayFeatures = Record<string, unknown>;

export type OverlayComparison = "same" | "different" | "unreadable";

const VALUES_KEY = "componentValues";

export function featuresOf(text: string | undefined): OverlayFeatures | null {
  if (text === undefined) {
    return null;
  }
  try {
    const features = (JSON.parse(text) as { features?: unknown } | null)
      ?.features;
    if (features === undefined) {
      return {};
    }
    return typeof features === "object" &&
      features !== null &&
      !Array.isArray(features)
      ? (features as OverlayFeatures)
      : null;
  } catch (error) {
    if (error instanceof SyntaxError) {
      return null;
    }
    throw error;
  }
}

function isJsonObject(text: string): boolean {
  try {
    const value: unknown = JSON.parse(text);
    return typeof value === "object" && value !== null && !Array.isArray(value);
  } catch (error) {
    if (error instanceof SyntaxError) {
      return false;
    }
    throw error;
  }
}

export function strictFeaturesOf(
  text: string | undefined,
): OverlayFeatures | null {
  if (text === undefined || !isJsonObject(text)) {
    return null;
  }
  return featuresOf(text);
}

function parseObject(text: string | undefined): OverlayFeatures | undefined {
  if (text === undefined) {
    return undefined;
  }
  try {
    const value: unknown = JSON.parse(text);
    return typeof value === "object" && value !== null && !Array.isArray(value)
      ? (value as OverlayFeatures)
      : undefined;
  } catch (error) {
    if (error instanceof SyntaxError) {
      return undefined;
    }
    throw error;
  }
}

function outsideValues(overlay: OverlayFeatures): OverlayFeatures {
  return Object.fromEntries(
    Object.entries(overlay).filter(([key]) => key !== VALUES_KEY),
  );
}

export function compareOutsideValues(
  before: string | undefined,
  after: string | undefined,
): OverlayComparison {
  const base = parseObject(before);
  const head = parseObject(after);
  if (base === undefined || head === undefined) {
    return "unreadable";
  }
  return isDeepStrictEqual(outsideValues(base), outsideValues(head))
    ? "same"
    : "different";
}

export const APP_FLAG_FILE =
  /^infra\/environments\/([^/]+)\/flags\/[^/]+\.json$/;

export const appFlagPath = (environment: string, app: string): string =>
  `infra/environments/${environment}/flags/${app}.json`;

export interface AppFlags {
  environment: string;
  features: OverlayFeatures;
}

const RAW = ["api", "-H", "Accept: application/vnd.github.raw"] as const;

function appFlagsIn(text: string, path: string): OverlayFeatures {
  const flags: unknown = parseObject(text)?.["flags"];
  if (
    typeof flags !== "object" ||
    flags === null ||
    Array.isArray(flags) ||
    !Object.values(flags).every((state) => typeof state === "boolean")
  ) {
    throw new JudgeError(
      `${path} must be a JSON object whose flags key maps each flag name to true or false, so its app flags cannot be read. Fix the file, then rerun \`harness pr open\`.`,
    );
  }
  return flags as OverlayFeatures;
}

async function flagsOfEnvironment(
  api: Api,
  repo: string,
  mergeBase: string,
  environment: string,
): Promise<AppFlags | undefined> {
  const folder = (
    await api([
      "api",
      `repos/${repo}/contents/infra/environments/${environment}?ref=${mergeBase}`,
      "--jq",
      '.[] | select(.type == "dir" and .name == "flags") | .path',
    ])
  ).trim();
  if (folder === "") {
    return undefined;
  }
  const listed = await api([
    "api",
    `repos/${repo}/contents/${folder}?ref=${mergeBase}`,
    "--jq",
    '.[] | select(.type == "file" and (.name | endswith(".json"))) | .path',
  ]);
  const features: OverlayFeatures = {};
  for (const path of listed.split("\n").filter((line) => line !== "")) {
    const text = await api([
      ...RAW,
      `repos/${repo}/contents/${path}?ref=${mergeBase}`,
    ]);
    Object.assign(features, appFlagsIn(text, path));
  }
  return { environment, features };
}

export async function appFlagsOf(
  api: Api,
  repo: string,
  mergeBase: string,
  environments: readonly string[],
): Promise<AppFlags[]> {
  const found = await Promise.all(
    environments.map((environment) =>
      flagsOfEnvironment(api, repo, mergeBase, environment),
    ),
  );
  return found.filter((app): app is AppFlags => app !== undefined);
}

export function withAppFlags(
  overlays: readonly BaseOverlay[],
  apps: readonly AppFlags[],
): BaseOverlay[] {
  return overlays.map((overlay) => {
    const app = apps.find((a) => a.environment === overlay.environment);
    return app === undefined || overlay.features === null
      ? overlay
      : { ...overlay, features: { ...overlay.features, ...app.features } };
  });
}
