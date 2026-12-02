import type { ChangedFile } from "./diff.js";
import { MANIFEST, VERSIONS } from "./tooling.js";

export type Api = (args: readonly string[]) => Promise<string>;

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
  const mergeBase = (
    await api([
      "api",
      `repos/${repo}/compare/${baseSha}...${headSha}`,
      "--jq",
      ".merge_base_commit.sha",
    ])
  ).trim();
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

const OVERLAY = /^infra\/environments\/[^/]+\/environment\.yaml$/;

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
