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

export class LiveChange {
  constructor(private readonly readProdFlags: ProdFlagsReader) {}

  async isLive(changedPaths: readonly string[]): Promise<LiveVerdict> {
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
      const judgement = await this.judgePath(path, flagsByApp);
      if (judgement.live) {
        return { live: true, reason: judgement.reason };
      }
      offApps.add(judgement.app);
    }
    return {
      live: false,
      reason: `Every changed path is an app change whose prod flags are all off: ${[...offApps].join(", ")}.`,
    };
  }

  private async judgePath(
    path: string,
    flagsByApp: Map<string, ProdFlags | undefined>,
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
    return this.judgeAppPath(app, await this.prodFlagsOf(app, flagsByApp));
  }

  private judgeAppPath(
    app: string,
    flags: ProdFlags | undefined,
  ): PathJudgement {
    if (flags === undefined) {
      return {
        live: true,
        reason: `The prod flags of ${app} cannot be read, so its change counts as live. Repair the prod flag values of ${app} so the check can read them.`,
      };
    }
    const flagEntries = Object.entries(flags);
    if (flagEntries.length === 0) {
      return {
        live: true,
        reason: `${app} has no prod flag value, so its change counts as live. Give each flag of ${app} a prod value.`,
      };
    }
    const onFlag = flagEntries.find(([, on]) => on);
    if (onFlag !== undefined) {
      return {
        live: true,
        reason: `Flag ${onFlag[0]} is on in prod for ${app}, so the change reaches users.`,
      };
    }
    return { live: false, app };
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
