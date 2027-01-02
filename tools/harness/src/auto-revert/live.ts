export type ProdFlags = Record<string, boolean>;

export type ProdFlagsReader = (app: string) => Promise<ProdFlags | undefined>;

export interface LiveVerdict {
  readonly live: boolean;
  readonly reason: string;
}

type PathJudgement =
  | { readonly live: true; readonly reason: string }
  | { readonly live: false; readonly app: string };

const PRODUCTION_LAYER = "infra/environments/prod/";
const APP_PATH = /^apps\/([^/]+)\//;
const SOURCE_UNDER_SRC = /(^|\/)src\/.*\.(ts|tsx|js|jsx|kt|java)$/;
const MIGRATION_FOLDER = /(^|\/)db\/migration\//;
const MIGRATION_NAME_UNDER_SRC = /(^|\/)src\/(?:[^/]+\/)*migrat/i;

export class LiveChange {
  constructor(private readonly readProdFlags: ProdFlagsReader) {}

  async isLive(
    changedPaths: readonly string[],
    carryingFlags: readonly string[],
  ): Promise<LiveVerdict> {
    if (changedPaths.length === 0) {
      return {
        live: true,
        reason:
          "No changed path was read, so no path shows that the change is not live. Read the changed paths again.",
      };
    }
    const flagsByApp = new Map<string, ProdFlags | undefined>();
    const offApps = new Set<string>();
    for (const path of changedPaths) {
      const judgement = await this.judgePath(path, flagsByApp, carryingFlags);
      if (judgement.live) {
        return { live: true, reason: judgement.reason };
      }
      offApps.add(judgement.app);
    }
    return {
      live: false,
      reason: `Every changed path is an app change whose named flags are all off in prod: ${[...offApps].join(", ")}.`,
    };
  }

  private async judgePath(
    path: string,
    flagsByApp: Map<string, ProdFlags | undefined>,
    carryingFlags: readonly string[],
  ): Promise<PathJudgement> {
    if (path.startsWith(PRODUCTION_LAYER)) {
      return {
        live: true,
        reason: `${path} is in the production layer, so the change reaches production when it merges.`,
      };
    }
    const app = APP_PATH.exec(path)?.[1];
    if (app === undefined) {
      return {
        live: true,
        reason: `${path} is outside the production layer and the app folders, so its route to production is unknown.`,
      };
    }
    if (!isHeldByFlag(path.slice(`apps/${app}/`.length))) {
      return {
        live: true,
        reason: `${path} is not source code below a src folder of ${app}, or it is a migration below a src folder, so no named flag holds it back. The change counts as live.`,
      };
    }
    const flags = await this.prodFlagsOf(app, flagsByApp);
    return judgeAppPath(app, flags, carryingFlags);
  }

  private async prodFlagsOf(
    app: string,
    flagsByApp: Map<string, ProdFlags | undefined>,
  ): Promise<ProdFlags | undefined> {
    if (!flagsByApp.has(app)) {
      flagsByApp.set(app, await this.readProdFlags(app));
    }
    return flagsByApp.get(app);
  }
}

function isHeldByFlag(inApp: string): boolean {
  return (
    SOURCE_UNDER_SRC.test(inApp) &&
    !MIGRATION_FOLDER.test(inApp) &&
    !MIGRATION_NAME_UNDER_SRC.test(inApp)
  );
}

function judgeAppPath(
  app: string,
  flags: ProdFlags | undefined,
  carryingFlags: readonly string[],
): PathJudgement {
  if (flags === undefined) {
    return {
      live: true,
      reason: `The prod flags of ${app} cannot be read, so its change counts as live. Repair the prod flag values of ${app} so the check can read them.`,
    };
  }
  if (carryingFlags.length === 0) {
    return {
      live: true,
      reason: `No flag is named for the change to ${app}, so it counts as live. Name each flag that carries the change.`,
    };
  }
  const unknown = carryingFlags.find((name) => !Object.hasOwn(flags, name));
  if (unknown !== undefined) {
    return {
      live: true,
      reason: `Flag ${unknown} has no prod value for ${app}, so the change counts as live. Check the flag name against the flags of ${app}.`,
    };
  }
  const onFlag = carryingFlags.find((name) => flags[name] === true);
  if (onFlag !== undefined) {
    return {
      live: true,
      reason: `Flag ${onFlag} is on in prod for ${app}, so the change reaches users.`,
    };
  }
  return { live: false, app };
}
