import type { ChangedFile } from "./diff.js";
import type { BaseOverlay, FlagConstant } from "./hints.js";
import { nonTestSources } from "./source-kind.js";
import type { GateTexts } from "./upstream-gate.js";
import { CATALOG_PATH, fileAt } from "./hostname-claims-tree.js";
import { featuresOf } from "./overlay-features.js";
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

const OVERLAY = /^infra\/environments\/[^/]+\/environment\.yaml$/;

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

async function flagConstantsOf(
  api: Api,
  repo: string,
  baseSha: string,
  headSha: string,
): Promise<{ constants: FlagConstant[]; unreadable: string[] }> {
  const mergeBase = await mergeBaseOf(api, repo, baseSha, headSha);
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
  return (await flagConstantsOf(api, repo, baseSha, headSha)).constants;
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
  unreadable?: string[];
  catalog?: string | undefined;
}

export async function flagSources(
  api: Api,
  repo: string,
  baseSha: string,
  headSha: string,
): Promise<FlagSources> {
  const mergeBase = await mergeBaseOf(api, repo, baseSha, headSha);
  const [overlays, found, catalog] = await Promise.all([
    baseOverlays(api, repo, baseSha, headSha),
    flagConstantsOf(api, repo, baseSha, headSha),
    fileAt(api, repo, CATALOG_PATH, mergeBase),
  ]);
  return {
    overlays,
    constants: found.constants,
    unreadable: found.unreadable,
    catalog,
  };
}

export async function overlayBeforesOf(
  api: Api,
  repo: string,
  baseSha: string,
  headSha: string,
  files: readonly ChangedFile[],
): Promise<Map<string, string>> {
  const edited = files.filter(
    (f) => OVERLAY.test(f.path) && !f.deleted && f.previousPath === f.path,
  );
  if (edited.length === 0) {
    return new Map();
  }
  const mergeBase = await mergeBaseOf(api, repo, baseSha, headSha);
  const texts = await Promise.all(
    edited.map(async (f): Promise<[string, string | undefined]> => [
      f.path,
      await fileAt(api, repo, f.path, mergeBase),
    ]),
  );
  return new Map(
    texts.flatMap(([path, text]) =>
      text === undefined ? [] : [[path, text] as const],
    ),
  );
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
