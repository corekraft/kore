import type { ChangedFile } from "./diff.js";
import { defaultsOf } from "./app-flag-declarations.js";
import { appOf, isAppSource } from "./app-declared-source.js";
import type { AppDeclaredSources } from "./app-declared-flags.js";
import { fileAt } from "./hostname-claims-tree.js";
import type { Api } from "./manifest-source.js";

const flagsFileOf = (app: string): string => `apps/${app}/flags.yaml`;
const CONFIG_FILE = /^application[^/]*\.ya?ml$/;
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

async function configOf(
  api: Api,
  repo: string,
  headSha: string,
  app: string,
): Promise<string> {
  const texts: string[] = [];
  for (const path of await listedFiles(
    api,
    repo,
    `apps/${app}/src/main/resources`,
    headSha,
  )) {
    if (CONFIG_FILE.test(path.slice(path.lastIndexOf("/") + 1))) {
      const text = await fileAt(api, repo, path, headSha);
      if (text !== undefined) {
        texts.push(text);
      }
    }
  }
  return texts.join("\n");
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
  const config = new Map<string, string>();
  for (const app of apps) {
    const text = await fileAt(api, repo, flagsFileOf(app), headSha);
    const defaults = text === undefined ? undefined : defaultsOf(text);
    if (defaults !== undefined) {
      declared.set(app, defaults);
    }
    config.set(app, await configOf(api, repo, headSha, app));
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
