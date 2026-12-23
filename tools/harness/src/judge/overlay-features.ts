import { isDeepStrictEqual } from "node:util";
import type { ChangedFile } from "./diff.js";
import { JudgeError } from "./errors.js";
import type { BaseOverlay } from "./hints.js";
import { fileAt, foldersAt } from "./hostname-claims-tree.js";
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

export const APP_MANIFEST = /^apps\/[^/]+\/flags\.yaml$/;
export const APP_DECLARATIONS = "apps/*/flags.yaml";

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

async function appFlagsOf(
  ghApi: Api,
  repo: string,
  mergeBase: string,
  environment: string,
): Promise<OverlayFeatures | undefined> {
  const folder = (
    await ghApi([
      "api",
      `repos/${repo}/contents/infra/environments/${environment}?ref=${mergeBase}`,
      "--jq",
      '.[] | select(.type == "dir" and .name == "flags") | .path',
    ])
  ).trim();
  if (folder !== `infra/environments/${environment}/flags`) {
    return undefined;
  }
  const listed = await ghApi([
    "api",
    `repos/${repo}/contents/${folder}?ref=${mergeBase}`,
    "--jq",
    '.[] | select(.type == "file" and (.name | endswith(".json"))) | .path',
  ]);
  const features: OverlayFeatures = {};
  for (const path of listed.split("\n").filter((line) => line !== "")) {
    const text = await ghApi([
      ...RAW,
      `repos/${repo}/contents/${path}?ref=${mergeBase}`,
    ]);
    Object.assign(features, appFlagsIn(text, path));
  }
  return features;
}

export async function withAppFlags(
  overlays: readonly BaseOverlay[],
  ghApi: Api,
  repo: string,
  mergeBase: string,
): Promise<BaseOverlay[]> {
  return Promise.all(
    overlays.map(async (overlay) => {
      const features = await appFlagsOf(
        ghApi,
        repo,
        mergeBase,
        overlay.environment,
      );
      return features === undefined || overlay.features === null
        ? overlay
        : { ...overlay, features: { ...overlay.features, ...features } };
    }),
  );
}

interface Declared {
  name: string;
  off: unknown;
}

function flagList(text: string): unknown[] | undefined {
  try {
    const flags = (JSON.parse(text) as { flags?: unknown } | null)?.flags;
    return Array.isArray(flags) ? flags : undefined;
  } catch (error) {
    if (error instanceof SyntaxError) {
      return undefined;
    }
    throw error;
  }
}

const BASE_SIDE_FIX =
  "Write it in JSON syntax with a flags list on the base branch first, then merge that branch and rerun.";
const HEAD_SIDE_FIX =
  "Write it in JSON syntax with a flags list, commit, then rerun.";

function declaredIn(
  text: string | undefined,
  path: string,
  where: string,
  fix: string,
): Declared[] {
  if (text === undefined) {
    return [];
  }
  const flags = flagList(text);
  if (flags === undefined) {
    throw new JudgeError(
      `${path} at ${where}, is not a JSON object with a flags list, so its flags cannot be read. ${fix}`,
    );
  }
  return flags.flatMap((entry) => {
    const flag = (entry ?? {}) as { name?: unknown; default?: unknown };
    return typeof flag.name === "string"
      ? [{ name: flag.name, off: flag.default }]
      : [];
  });
}

export async function appDeclarations(
  api: Api,
  repo: string,
  { mergeBase, headSha }: { mergeBase: string; headSha: string },
  files: readonly ChangedFile[],
): Promise<BaseOverlay> {
  const touched = new Set(
    files
      .flatMap((f) => [f.path, f.previousPath])
      .filter((path) => APP_MANIFEST.test(path)),
  );
  const apps = await foldersAt(api, repo, "apps", mergeBase);
  const paths = new Set([
    ...apps.map((app) => `apps/${app}/flags.yaml`),
    ...touched,
  ]);
  const manifests = await Promise.all(
    [...paths].map(async (path) => {
      const before = declaredIn(
        await fileAt(api, repo, path, mergeBase),
        path,
        `${mergeBase}, the merge base`,
        BASE_SIDE_FIX,
      );
      const after = touched.has(path)
        ? declaredIn(
            await fileAt(api, repo, path, headSha),
            path,
            `${headSha}, the head of the change`,
            HEAD_SIDE_FIX,
          )
        : before;
      return { before, after };
    }),
  );
  const features: OverlayFeatures = {};
  for (const { before, after } of manifests) {
    for (const { name, off } of after) {
      const defaults = before
        .filter((flag) => flag.name === name)
        .map((flag) => flag.off);
      features[name] ||= [off, ...defaults].some((value) => value !== false);
    }
  }
  return { environment: APP_DECLARATIONS, features };
}
