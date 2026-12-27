import type { ChangedFile } from "./diff.js";
import { appFlagChanges } from "./feature-flags.js";
import type { BaseOverlay } from "./hints.js";
import { fileAt } from "./hostname-claims-tree.js";
import { mergeBaseOf, type Api } from "./manifest-source.js";

export interface AppFlagDeclaration {
  flag: string;
  environment: string;
}

type Defaults = Map<string, boolean | undefined>;

const FLAG_FILE = /^infra\/environments\/([^/]+)\/flags\/([^/]+)\.json$/;
const TURNED_ON_IN = "nonprod";
const PROD = "prod";

const releasePath = (environment: string, app: string): string =>
  `infra/environments/${environment}/services/${app}.release.json`;

const appFlagsPath = (app: string): string => `apps/${app}/flags.yaml`;

function commitOf(release: string | undefined): string | undefined {
  try {
    const commit: unknown = (
      JSON.parse(release ?? "") as { spec?: { commit?: unknown } }
    ).spec?.commit;
    return typeof commit === "string" ? commit : undefined;
  } catch (error) {
    if (error instanceof SyntaxError) {
      return undefined;
    }
    throw error;
  }
}

function defaultsOf(text: string): Defaults | undefined {
  try {
    const list: unknown = (JSON.parse(text) as { flags?: unknown }).flags;
    if (!Array.isArray(list)) {
      return undefined;
    }
    return new Map(
      list.flatMap((entry: unknown) => {
        const { name, default: value } = (entry ?? {}) as {
          name?: unknown;
          default?: unknown;
        };
        return typeof name === "string"
          ? [[name, typeof value === "boolean" ? value : undefined] as const]
          : [];
      }),
    );
  } catch (error) {
    if (error instanceof SyntaxError) {
      return undefined;
    }
    throw error;
  }
}

async function defaultsAt(
  api: Api,
  repo: string,
  mergeBase: string,
  environment: string,
  app: string,
): Promise<Defaults | undefined> {
  const commit = commitOf(
    await fileAt(api, repo, releasePath(environment, app), mergeBase),
  );
  if (commit === undefined) {
    return undefined;
  }
  const text = await fileAt(api, repo, appFlagsPath(app), commit);
  return text === undefined ? undefined : defaultsOf(text);
}

function prodValue(
  flag: string,
  prodOverlay: Record<string, unknown>,
  prodDefaults: Defaults | undefined,
): boolean | undefined {
  if (Object.hasOwn(prodOverlay, flag)) {
    const set = prodOverlay[flag];
    return typeof set === "boolean" ? set : undefined;
  }
  return prodDefaults?.get(flag);
}

interface TurnOnIn {
  environment: string;
  app: string;
  flags: string[];
}

function turnsOnIn(files: readonly ChangedFile[]): TurnOnIn[] {
  return files.flatMap((file) => {
    const match = FLAG_FILE.exec(file.path);
    const environment = match?.[1];
    const app = match?.[2];
    const flags = appFlagChanges([file])
      .filter((f) => f.value)
      .map((f) => f.flag);
    if (
      environment !== TURNED_ON_IN ||
      app === undefined ||
      flags.length === 0
    ) {
      return [];
    }
    return [{ environment, app, flags }];
  });
}

export async function declaredOffInProd(read: {
  api: Api;
  repo: string;
  baseSha: string;
  headSha: string;
  files: readonly ChangedFile[];
  overlays: readonly BaseOverlay[];
}): Promise<AppFlagDeclaration[]> {
  const prodOverlay = read.overlays.find(
    (o) => o.environment === PROD,
  )?.features;
  if (prodOverlay === undefined || prodOverlay === null) {
    return [];
  }
  const candidates = turnsOnIn(read.files);
  if (candidates.length === 0) {
    return [];
  }
  const mergeBase = await mergeBaseOf(
    read.api,
    read.repo,
    read.baseSha,
    read.headSha,
  );
  const found: AppFlagDeclaration[] = [];
  for (const { environment, app, flags } of candidates) {
    const declared = await defaultsAt(
      read.api,
      read.repo,
      mergeBase,
      environment,
      app,
    );
    const prodDefaults = await defaultsAt(
      read.api,
      read.repo,
      mergeBase,
      PROD,
      app,
    );
    for (const flag of flags) {
      if (declared?.has(flag) !== true) {
        continue;
      }
      if (prodValue(flag, prodOverlay, prodDefaults) === false) {
        found.push({ flag, environment });
      }
    }
  }
  return found;
}
