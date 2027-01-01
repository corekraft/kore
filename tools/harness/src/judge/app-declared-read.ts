import type { ChangedFile } from "./diff.js";
import { defaultsOf } from "./app-flag-declarations.js";
import {
  appOf,
  isAppSource,
  type AppDeclaredSources,
} from "./app-declared-flags.js";
import { fileAt } from "./hostname-claims-tree.js";
import type { Api } from "./manifest-source.js";

const flagsFileOf = (app: string): string => `apps/${app}/flags.yaml`;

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
  const declared = new Map<string, ReadonlyMap<string, boolean | undefined>>();
  for (const app of new Set(sources.map(appOf))) {
    const text = await fileAt(api, repo, flagsFileOf(app), headSha);
    const defaults = text === undefined ? undefined : defaultsOf(text);
    if (defaults !== undefined) {
      declared.set(app, defaults);
    }
  }
  const texts = new Map<string, string>();
  for (const file of sources) {
    const text = await fileAt(api, repo, file.path, headSha);
    if (text !== undefined) {
      texts.set(file.path, text);
    }
  }
  return { declared, texts };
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
