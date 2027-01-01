import type { ChangedFile } from "./diff.js";
import { defaultsOf } from "./app-flag-declarations.js";
import { appOf, isAppSource } from "./app-declared-source.js";
import type { AppDeclaredSources } from "./app-declared-flags.js";
import { fileAt } from "./hostname-claims-tree.js";
import type { Api } from "./manifest-source.js";

const flagsFileOf = (app: string): string => `apps/${app}/flags.yaml`;
const CONFIG_FILE = /^application[^/]*\.(ya?ml|properties)$/;
const SRC_MAIN = "/src/main/";
const NOT_FOUND = /HTTP 404|Not Found/;

async function listedFiles(
  api: Api,
  repo: string,
  dir: string,
  headSha: string,
): Promise<string[]> {
  try {
    const listed = await api([
      "api",
      "--jq",
      '.[] | select(.type == "file") | .path',
      `repos/${repo}/contents/${dir}?ref=${headSha}`,
    ]);
    return listed.split("\n").filter((path) => path !== "");
  } catch (error) {
    if (error instanceof Error && NOT_FOUND.test(error.message)) {
      return [];
    }
    throw error;
  }
}

export const moduleFolderOf = (path: string): string | undefined => {
  const at = path.indexOf(SRC_MAIN);
  return at === -1 ? undefined : path.slice(0, at);
};

function foldersOf(app: string, sources: readonly ChangedFile[]): string[] {
  const modules = sources
    .filter((file) => appOf(file) === app)
    .map((file) => moduleFolderOf(file.path))
    .filter((folder): folder is string => folder !== undefined);
  return [...new Set([`apps/${app}`, ...modules])];
}

async function configPathsIn(
  api: Api,
  repo: string,
  folder: string,
  headSha: string,
): Promise<string[]> {
  const listed = [
    ...(await listedFiles(api, repo, folder, headSha)),
    ...(await listedFiles(api, repo, `${folder}/src/main/resources`, headSha)),
  ];
  return listed.filter((path) =>
    CONFIG_FILE.test(path.slice(path.lastIndexOf("/") + 1)),
  );
}

export async function appDeclaredSourcesOf(
  api: Api,
  repo: string,
  headSha: string,
  files: readonly ChangedFile[],
): Promise<AppDeclaredSources | undefined> {
  const sources = files.filter(isAppSource);
  if (sources.length === 0) {
    return undefined;
  }
  const apps = new Set(sources.map(appOf));
  const declared = new Map<string, ReadonlyMap<string, boolean | undefined>>();
  const config = new Map<string, string | undefined>();
  for (const app of apps) {
    const text = await fileAt(api, repo, flagsFileOf(app), headSha);
    const defaults = text === undefined ? undefined : defaultsOf(text);
    if (defaults !== undefined) {
      declared.set(app, defaults);
    }
    for (const folder of foldersOf(app, sources)) {
      for (const path of await configPathsIn(api, repo, folder, headSha)) {
        config.set(path, await fileAt(api, repo, path, headSha));
      }
    }
  }
  const texts = new Map<string, string>();
  for (const file of sources) {
    const text = await fileAt(api, repo, file.path, headSha);
    if (text !== undefined) {
      texts.set(file.path, text);
    }
  }
  return { declared, texts, config };
}

export async function appDeclaredGatesOf(
  api: Api,
  repo: string,
  headSha: string,
  files: readonly ChangedFile[],
): Promise<{ appDeclared?: AppDeclaredSources }> {
  const appDeclared = await appDeclaredSourcesOf(api, repo, headSha, files);
  return appDeclared === undefined ? {} : { appDeclared };
}
