import type { ChangedFile } from "./diff.js";
import type { BaseOverlay, FlagConstant } from "./hints.js";
import { nonTestSources } from "./source-kind.js";
import type { GateTexts } from "./upstream-gate.js";
import { fileAt } from "./hostname-claims-tree.js";
import { featuresOf, withAppFlags } from "./overlay-features.js";
import { flagConstants, harnessFlagConstantsOf } from "./flag-constants.js";
import { MANIFEST, VERSIONS } from "./tooling.js";

export type Api = (args: readonly string[]) => Promise<string>;

const readable = (f: ChangedFile): boolean =>
  !f.deleted &&
  f.status !== "added" &&
  f.status !== "copied" &&
  f.previousPath === f.path;

export async function gateTextsOf(
  api: Api,
  repo: string,
  baseSha: string,
  headSha: string,
  files: readonly ChangedFile[],
): Promise<GateTexts> {
  const before = new Map<string, string>();
  const after = new Map<string, string>();
  const touched = nonTestSources(files).filter(readable);
  if (touched.length === 0) {
    return { before, after };
  }
  const mergeBase = await mergeBaseOf(api, repo, baseSha, headSha);
  await Promise.all(
    touched.map(async (f) => {
      const base = await fileAt(api, repo, f.path, mergeBase);
      if (base !== undefined) {
        before.set(f.path, base);
      }
      const head = await fileAt(api, repo, f.path, headSha);
      if (head !== undefined) {
        after.set(f.path, head);
      }
    }),
  );
  return { before, after };
}

export interface ManifestSides {
  before: string;
  after: string;
}

const RAW = ["api", "-H", "Accept: application/vnd.github.raw"] as const;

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

export async function mergeBaseOf(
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

export const OVERLAY = /^infra\/environments\/[^/]+\/environment\.yaml$/;

const lines = (text: string): string[] =>
  text.split("\n").filter((line) => line.length > 0);

const FEATURES = "tools/kore/src/config/features.ts";

async function flagConstantsOf(
  api: Api,
  repo: string,
  mergeBase: string,
): Promise<{ constants: FlagConstant[]; unreadable: string[] }> {
  const text = await fileAt(api, repo, FEATURES, mergeBase);
  return text === undefined
    ? { constants: [], unreadable: [FEATURES] }
    : { constants: flagConstants(text), unreadable: [] };
}

export async function baseFlagConstants(
  api: Api,
  repo: string,
  baseSha: string,
  headSha: string,
): Promise<FlagConstant[]> {
  const mergeBase = await mergeBaseOf(api, repo, baseSha, headSha);
  return (await flagConstantsOf(api, repo, mergeBase)).constants;
}

export interface OverlayText {
  environment: string;
  text: string;
}

export async function overlayTextsAt(
  api: Api,
  repo: string,
  ref: string,
): Promise<OverlayText[]> {
  const environments = lines(
    await api([
      "api",
      `repos/${repo}/contents/infra/environments?ref=${ref}`,
      "--jq",
      '.[] | select(.type == "dir") | .name',
    ]),
  );
  const listed = await Promise.all(
    environments.map(async (environment) =>
      (
        await api([
          "api",
          `repos/${repo}/contents/infra/environments/${environment}?ref=${ref}`,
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
      text: await api([...RAW, `repos/${repo}/contents/${path}?ref=${ref}`]),
    })),
  );
}

export async function baseOverlays(
  api: Api,
  repo: string,
  baseSha: string,
  headSha: string,
): Promise<BaseOverlay[]> {
  const mergeBase = await mergeBaseOf(api, repo, baseSha, headSha);
  const overlays = await overlayTextsAt(api, repo, mergeBase);
  return overlays.map(({ environment, text }) => ({
    environment,
    features: featuresOf(text),
    production: /"production"\s*:\s*true\b/.test(text),
  }));
}

export interface FlagSources {
  overlays: BaseOverlay[];
  constants: FlagConstant[];
  unreadable?: string[];
}

export async function flagSources(
  api: Api,
  repo: string,
  { baseSha, headSha }: { baseSha: string; headSha: string },
  files: readonly ChangedFile[],
  readAppFlags = false,
): Promise<FlagSources> {
  const mergeBase = await mergeBaseOf(api, repo, baseSha, headSha);
  const [overlays, found, harness] = await Promise.all([
    baseOverlays(api, repo, baseSha, headSha),
    flagConstantsOf(api, repo, mergeBase),
    harnessFlagConstantsOf(api, repo, mergeBase, headSha, files),
  ]);
  return {
    overlays: readAppFlags
      ? await withAppFlags(overlays, api, repo, mergeBase)
      : overlays,
    constants: [...found.constants, ...harness],
    unreadable: found.unreadable,
  };
}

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
