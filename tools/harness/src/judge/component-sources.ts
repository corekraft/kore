import { componentReaderOf } from "./component-readers.js";
import { NO_COMPONENTS, type ComponentReader } from "./component-reach.js";
import type { BaseOverlay } from "./hints.js";
import { fileAt } from "./hostname-claims-tree.js";
import { mergeBaseOf, type Api } from "./manifest-source.js";
import { testPath } from "./source-kind.js";

export const COMPONENT_REACH_FLAG = "judge-component-reach";

const LOCAL = "local";
const SCRIPT = /\.[cm]?[jt]sx?$/;
const BLOB_PATHS = '.tree[] | select(.type == "blob") | .path';

export function componentReachOn(overlays: readonly BaseOverlay[]): boolean {
  return overlays.some(
    (overlay) =>
      overlay.environment === LOCAL &&
      overlay.features?.[COMPONENT_REACH_FLAG] === true,
  );
}

async function sourcesAt(
  api: Api,
  repo: string,
  sha: string,
): Promise<string[]> {
  const paths = (
    await api([
      "api",
      `repos/${repo}/git/trees/${sha}?recursive=1`,
      "--jq",
      BLOB_PATHS,
    ])
  ).split("\n");
  return paths.filter((path) => SCRIPT.test(path) && !testPath(path));
}

export async function componentsFor(
  api: Api,
  repo: string,
  view: { baseSha: string; headSha: string },
  overlays: readonly BaseOverlay[],
): Promise<ComponentReader> {
  if (!componentReachOn(overlays)) {
    return NO_COMPONENTS;
  }
  const mergeBase = await mergeBaseOf(api, repo, view.baseSha, view.headSha);
  return componentReaderOf((path) => fileAt(api, repo, path, mergeBase), {
    list: () => sourcesAt(api, repo, view.headSha),
    read: (path) => fileAt(api, repo, path, view.headSha),
  });
}
