import type { ChangedFile } from "./diff.js";
import { JudgeError } from "./errors.js";
import type { BaseOverlay, FlagConstant } from "./hints.js";
import { MANIFEST, VERSIONS } from "./tooling.js";

/** Runs one `gh api` call with these arguments and returns its stdout. */
export type Api = (args: readonly string[]) => Promise<string>;

export interface ManifestSides {
  before: string;
  after: string;
}

const RAW = ["api", "-H", "Accept: application/vnd.github.raw"] as const;

/** The manifest at the merge base of the PR and at its head, read whole so a section header is never missing. */
export async function manifestSides(
  api: Api,
  repo: string,
  baseSha: string,
  headSha: string,
  path: string = MANIFEST,
): Promise<ManifestSides> {
  const mergeBase = await mergeBaseOf(api, repo, baseSha, headSha);
  const before = await api([
    ...RAW,
    `repos/${repo}/contents/${path}?ref=${mergeBase}`,
  ]);
  const after = await api([
    ...RAW,
    `repos/${repo}/contents/${path}?ref=${headSha}`,
  ]);
  return { before, after };
}

async function mergeBaseOf(
  api: Api,
  repo: string,
  baseSha: string,
  headSha: string,
): Promise<string> {
  return (
    await api([
      "api",
      `repos/${repo}/compare/${baseSha}...${headSha}`,
      "--jq",
      ".merge_base_commit.sha",
    ])
  ).trim();
}

const OVERLAY = /^infra\/environments\/[^/]+\/environment\.yaml$/;

function featuresOf(text: string): Record<string, unknown> | null {
  try {
    const features = (JSON.parse(text) as { features?: unknown } | null)
      ?.features;
    if (features === undefined) {
      return {};
    }
    return typeof features === "object" &&
      features !== null &&
      !Array.isArray(features)
      ? (features as Record<string, unknown>)
      : null;
  } catch (error) {
    if (error instanceof SyntaxError) {
      return null;
    }
    throw error;
  }
}

const lines = (text: string): string[] =>
  text.split("\n").filter((line) => line.length > 0);

const FEATURES = "tools/kore/src/config/features.ts";

const EXPORTED_STRING =
  /^export const ([A-Za-z_$][\w$]*)\s*(?::\s*string\s*)?=\s*(["'`])([^"'`\n]*)\2/gm;

function flagConstants(text: string): FlagConstant[] {
  return [...text.matchAll(EXPORTED_STRING)].flatMap((m) =>
    m[1] === undefined || m[3] === undefined
      ? []
      : [{ name: m[1], flag: m[3] }],
  );
}

export async function baseFlagConstants(
  api: Api,
  repo: string,
  baseSha: string,
  headSha: string,
): Promise<FlagConstant[]> {
  const mergeBase = await mergeBaseOf(api, repo, baseSha, headSha);
  try {
    return flagConstants(
      await api([
        ...RAW,
        `repos/${repo}/contents/${FEATURES}?ref=${mergeBase}`,
      ]),
    );
  } catch (error) {
    if (error instanceof JudgeError) {
      return [];
    }
    throw error;
  }
}

export async function baseOverlays(
  api: Api,
  repo: string,
  baseSha: string,
  headSha: string,
): Promise<BaseOverlay[]> {
  const mergeBase = await mergeBaseOf(api, repo, baseSha, headSha);
  const environments = lines(
    await api([
      "api",
      `repos/${repo}/contents/infra/environments?ref=${mergeBase}`,
      "--jq",
      '.[] | select(.type == "dir") | .name',
    ]),
  );
  const listed = await Promise.all(
    environments.map(async (environment) =>
      (
        await api([
          "api",
          `repos/${repo}/contents/infra/environments/${environment}?ref=${mergeBase}`,
          "--jq",
          '.[] | select(.type == "file" and .name == "environment.yaml") | .path',
        ])
      ).trim(),
    ),
  );
  const paths = listed.filter((p) => OVERLAY.test(p));
  return Promise.all(
    paths.map(async (path) => ({
      environment: path.split("/")[2] ?? "",
      features: featuresOf(
        await api([...RAW, `repos/${repo}/contents/${path}?ref=${mergeBase}`]),
      ),
    })),
  );
}

export interface FlagSources {
  overlays: BaseOverlay[];
  constants: FlagConstant[];
}

export async function flagSources(
  api: Api,
  repo: string,
  baseSha: string,
  headSha: string,
): Promise<FlagSources> {
  const [overlays, constants] = await Promise.all([
    baseOverlays(api, repo, baseSha, headSha),
    baseFlagConstants(api, repo, baseSha, headSha),
  ]);
  return { overlays, constants };
}

/**
 * Attaches the manifest's sides to the diff's manifest entry, and the head text to each environment
 * overlay, whose hunk can start inside `features` with its opening line out of view. A deleted file has
 * no head text, so it is left bare.
 */
export async function withManifestSides(
  files: readonly ChangedFile[],
  api: Api,
  repo: string,
  baseSha: string,
  headSha: string,
): Promise<ChangedFile[]> {
  const touched = (f: ChangedFile) => f.path === MANIFEST && !f.deleted;
  const versions = (f: ChangedFile) => f.path === VERSIONS && !f.deleted;
  const overlay = (f: ChangedFile) => OVERLAY.test(f.path) && !f.deleted;
  const sides = files.some(touched)
    ? await manifestSides(api, repo, baseSha, headSha)
    : undefined;
  const versionsSides = files.some(versions)
    ? await manifestSides(api, repo, baseSha, headSha, VERSIONS)
    : undefined;
  return Promise.all(
    files.map(async (f) => {
      if (versions(f) && versionsSides !== undefined) {
        return { ...f, sides: versionsSides };
      }
      if (touched(f) && sides !== undefined) {
        return { ...f, sides };
      }
      if (overlay(f)) {
        const after = await api([
          ...RAW,
          `repos/${repo}/contents/${f.path}?ref=${headSha}`,
        ]);
        return { ...f, sides: { before: undefined, after } };
      }
      return f;
    }),
  );
}
