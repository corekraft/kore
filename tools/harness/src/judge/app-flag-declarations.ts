import type { ChangedFile } from "./diff.js";
import { appFlagChanges } from "./feature-flags.js";
import type { BaseOverlay } from "./hints.js";
import { fileAt } from "./hostname-claims-tree.js";
import { mergeBaseOf, type Api } from "./manifest-source.js";

export interface AppFlagDeclaration {
  flag: string;
  environment: string;
}

export type AppFlagForm = keyof typeof REFUSAL | "ownerHold";

export interface AppFlagRefusal extends AppFlagDeclaration {
  reason: string;
  form: AppFlagForm;
  file: string;
}

export interface AppFlagReading {
  off: AppFlagDeclaration[];
  refused: AppFlagRefusal[];
}

const ENTRY_ROUTE =
  "Turn on this one flag in its own pull request: main must hold it as false in this flag file, and the diff adds its entry to infra/activations.yaml, with the proof that an activation needs";

export const REFUSAL = {
  prodOn: "prod has it on. Take the turn-on out of this pull request",
  declaredUnreadable:
    "the tool cannot read what the app declares at the merge base. Make the nonprod release file on main name a commit that holds the app's flags.yaml",
  prodUnreadable:
    "the tool cannot read prod's value at the merge base. Repair a prod value that is not true or false, or move prod's release to a commit whose flags.yaml gives the flag a true or false default",
  noFalseDefault: (app: string) =>
    `prod's release of ${app} does not declare it, and ${app}'s flags.yaml at nonprod's release commit does not give it the default false. Declare it there with the default false, release the app to nonprod, then rerun this turn-on`,
  prodOverlayUnreadable:
    "the tool cannot read the prod overlay. Repair infra/environments/prod/environment.yaml on main",
  diffHoldsMore:
    "the diff holds more than nonprod app flag files. Put the turn-on in its own pull request",
  notNonprod: `this reading covers nonprod only. ${ENTRY_ROUTE}`,
  undeclared: (app: string) =>
    `${app}'s flags.yaml does not declare it at nonprod's release commit. Declare it there with the default false and release the app, or take it out of ${app}'s flag file`,
} as const;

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

const isNamed = (entry: unknown): boolean =>
  typeof (entry as { name?: unknown } | null)?.name === "string";

export function defaultsOf(text: string): Defaults | undefined {
  try {
    const list: unknown = (JSON.parse(text) as { flags?: unknown }).flags;
    if (!Array.isArray(list) || !list.every(isNamed)) {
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
): boolean | "undeclared" | undefined {
  if (Object.hasOwn(prodOverlay, flag)) {
    const set = prodOverlay[flag];
    return typeof set === "boolean" ? set : undefined;
  }
  return prodDefaults?.has(flag) === false
    ? "undeclared"
    : prodDefaults?.get(flag);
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
    if (environment === undefined || app === undefined || flags.length === 0) {
      return [];
    }
    return [{ environment, app, flags }];
  });
}

const reachesPastFlagFiles = (file: ChangedFile): boolean =>
  [file.path, file.previousPath].some(
    (path) => FLAG_FILE.exec(path)?.[1] !== TURNED_ON_IN,
  );

const flagFileOf = (environment: string, app: string): string =>
  `infra/environments/${environment}/flags/${app}.json`;

const refuseAll = (
  candidates: readonly TurnOnIn[],
  reason: string,
  form: AppFlagForm,
): AppFlagReading => ({
  off: [],
  refused: candidates.flatMap(({ environment, app, flags }) =>
    flags.map((flag) => ({
      flag,
      environment,
      reason,
      form,
      file: flagFileOf(environment, app),
    })),
  ),
});

interface AppFlagRead {
  api: Api;
  repo: string;
  baseSha: string;
  headSha: string;
  files: readonly ChangedFile[];
  overlays: readonly BaseOverlay[];
  stop?: (() => Promise<string | undefined>) | undefined;
}

export async function readAppFlags(read: AppFlagRead): Promise<AppFlagReading> {
  const turnOns = turnsOnIn(read.files);
  const covered = turnOns.filter((t) => t.environment === TURNED_ON_IN);
  const elsewhere = turnOns.filter((t) => t.environment !== TURNED_ON_IN);
  const reading = await readCovered(read, covered);
  return {
    off: reading.off,
    refused: [
      ...refuseAll(elsewhere, REFUSAL.notNonprod, "notNonprod").refused,
      ...reading.refused,
    ],
  };
}

async function readCovered(
  read: AppFlagRead,
  candidates: readonly TurnOnIn[],
): Promise<AppFlagReading> {
  if (candidates.length === 0) {
    return { off: [], refused: [] };
  }
  if (read.files.some(reachesPastFlagFiles)) {
    return refuseAll(candidates, REFUSAL.diffHoldsMore, "diffHoldsMore");
  }
  const held = await read.stop?.();
  if (held !== undefined) {
    return refuseAll(candidates, held, "ownerHold");
  }
  const prodOverlay = read.overlays.find(
    (o) => o.environment === PROD,
  )?.features;
  if (prodOverlay === undefined || prodOverlay === null) {
    return refuseAll(
      candidates,
      REFUSAL.prodOverlayUnreadable,
      "prodOverlayUnreadable",
    );
  }
  const mergeBase = await mergeBaseOf(
    read.api,
    read.repo,
    read.baseSha,
    read.headSha,
  );
  const reading: AppFlagReading = { off: [], refused: [] };
  const uncounted = new Set<string>();
  for (const candidate of candidates) {
    const one = await readCandidate(read, mergeBase, prodOverlay, candidate);
    reading.off.push(...one.off);
    reading.refused.push(...one.refused);
    for (const flag of candidate.flags) {
      if (!one.off.some((o) => o.flag === flag)) {
        uncounted.add(flag);
      }
    }
  }
  return { ...reading, off: reading.off.filter((o) => !uncounted.has(o.flag)) };
}

async function readCandidate(
  read: { api: Api; repo: string },
  mergeBase: string,
  prodOverlay: Record<string, unknown>,
  { environment, app, flags }: TurnOnIn,
): Promise<AppFlagReading> {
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
  const reading: AppFlagReading = { off: [], refused: [] };
  const refuse = (flag: string, form: AppFlagForm, reason: string) =>
    reading.refused.push({
      flag,
      environment,
      reason,
      form,
      file: flagFileOf(environment, app),
    });
  for (const flag of flags) {
    if (declared === undefined) {
      refuse(flag, "declaredUnreadable", REFUSAL.declaredUnreadable);
    } else if (declared.has(flag)) {
      const prod = prodValue(flag, prodOverlay, prodDefaults);
      if (prod === undefined) {
        refuse(flag, "prodUnreadable", REFUSAL.prodUnreadable);
      } else if (prod === "undeclared" && declared.get(flag) !== false) {
        refuse(flag, "noFalseDefault", REFUSAL.noFalseDefault(app));
      } else if (prod === true) {
        refuse(flag, "prodOn", REFUSAL.prodOn);
      } else {
        reading.off.push({ flag, environment });
      }
    } else {
      refuse(flag, "undeclared", REFUSAL.undeclared(app));
    }
  }
  return reading;
}
