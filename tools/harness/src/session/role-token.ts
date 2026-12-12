import { createSign } from "node:crypto";
import { FlagError, environments, readOverlay } from "../flag/index.js";
import type { CliDeps } from "../runtime/index.js";
import { WIZARD, identityItem } from "./identity-store.js";
import type { RoleToken } from "./identity-store.js";

const REPOSITORY = "kore";
const KORE_AND_UNDERCURRENT = [REPOSITORY, "undercurrent"];
const API = "https://api.github.com";
const JWT_LIFETIME_SECONDS = 540;
const CLOCK_SKEW_SECONDS = 60;
const MINT_TIMEOUT_SECONDS = 20;

const JUDGE_PAT_SERVICE = "kore.judge.pat";

interface AppIdentity {
  readonly label: "writer" | "reviewer" | "orchestrator" | "judge" | "reader";
  readonly app: string;
  readonly service: {
    readonly appId: string;
    readonly installationId: string;
    readonly privateKey: string;
  };
  readonly grant: {
    readonly repositories: readonly string[];
    readonly permissions: Readonly<Record<string, string>>;
  };
}

const APPS = {
  writer: {
    label: "writer",
    app: "kore-writer",
    service: {
      appId: "kore.writer.app-id",
      installationId: "kore.writer.installation-id",
      privateKey: "kore.writer.private-key",
    },
    grant: {
      repositories: [REPOSITORY],
      permissions: {
        contents: "write",
        pull_requests: "write",
        metadata: "read",
      },
    },
  },
  reviewer: {
    label: "reviewer",
    app: "kore-reviewer",
    service: {
      appId: "kore.reviewer.app-id",
      installationId: "kore.reviewer.installation-id",
      privateKey: "kore.reviewer.private-key",
    },
    grant: {
      repositories: KORE_AND_UNDERCURRENT,
      permissions: {
        pull_requests: "write",
        contents: "read",
        metadata: "read",
      },
    },
  },
  judge: {
    label: "judge",
    app: "kore-judge",
    service: {
      appId: "kore.judge.app-id",
      installationId: "kore.judge.installation-id",
      privateKey: "kore.judge.private-key",
    },
    grant: {
      repositories: KORE_AND_UNDERCURRENT,
      permissions: {
        pull_requests: "write",
        contents: "write",
        metadata: "read",
      },
    },
  },
  reader: {
    label: "reader",
    app: "kore-reader",
    service: {
      appId: "kore.reader.app-id",
      installationId: "kore.reader.installation-id",
      privateKey: "kore.reader.private-key",
    },
    grant: {
      repositories: KORE_AND_UNDERCURRENT,
      permissions: {
        contents: "read",
        pull_requests: "read",
        issues: "read",
        checks: "read",
        actions: "read",
        statuses: "read",
        metadata: "read",
      },
    },
  },
  orchestrator: {
    label: "orchestrator",
    app: "kore-orchestrator",
    service: {
      appId: "kore.orchestrator.app-id",
      installationId: "kore.orchestrator.installation-id",
      privateKey: "kore.orchestrator.private-key",
    },
    grant: {
      repositories: [REPOSITORY],
      permissions: {
        issues: "write",
        pull_requests: "write",
        contents: "read",
        metadata: "read",
      },
    },
  },
} as const satisfies Record<string, AppIdentity>;

const IDENTITY_OF_ROLE: ReadonlyMap<string, keyof typeof APPS> = new Map([
  ["writer", "writer"],
  ["judge", "judge"],
  ["principles-review", "reviewer"],
  ["orchestrator", "orchestrator"],
  ["advisor", "orchestrator"],
]);

export type { RoleToken };

export const hasIdentity = (role: string): boolean =>
  IDENTITY_OF_ROLE.has(role);

const base64url = (value: string | Buffer): string =>
  Buffer.from(value).toString("base64url");

function appJwt(appId: string, pem: string, now: Date): string {
  const issued = Math.floor(now.getTime() / 1000) - CLOCK_SKEW_SECONDS;
  const unsigned = `${base64url(JSON.stringify({ alg: "RS256", typ: "JWT" }))}.${base64url(
    JSON.stringify({
      iat: issued,
      exp: issued + JWT_LIFETIME_SECONDS,
      iss: appId,
    }),
  )}`;
  const signature = createSign("RSA-SHA256").update(unsigned).sign(pem);
  return `${unsigned}.${base64url(signature)}`;
}

function githubReason(result: { stdout: string; stderr: string }): string {
  let message = "";
  try {
    const body = JSON.parse(result.stdout) as { message?: unknown };
    message = typeof body.message === "string" ? `: ${body.message}` : "";
  } catch {
    message = "";
  }
  return `${result.stderr.trim()}${message}`;
}

const installedOn = (app: AppIdentity): string =>
  app.grant.repositories.map((name) => `corekraft/${name}`).join(" and ");

const installationsPage = (app: AppIdentity): string =>
  `https://github.com/organizations/corekraft/settings/apps/${app.app}/installations`;

async function mintApp(deps: CliDeps, app: AppIdentity): Promise<RoleToken> {
  const { service, label } = app;
  const [appId, installationId, key] = [
    await identityItem(deps, service.appId, label),
    await identityItem(deps, service.installationId, label),
    await identityItem(deps, service.privateKey, label),
  ];
  for (const item of [appId, installationId, key]) {
    if ("error" in item) {
      return item;
    }
  }
  const [id, installation, stored] = [appId, installationId, key].map(
    (item) => (item as { token: string }).token,
  ) as [string, string, string];
  let jwt: string;
  try {
    jwt = appJwt(
      id,
      Buffer.from(stored, "base64").toString(),
      deps.clock.now(),
    );
  } catch {
    return {
      error: `The ${label} App private key in keychain item ${service.privateKey} could not sign a token. Recreate it with \`bash ${WIZARD}\`.`,
    };
  }
  const minted = await deps.runner.run(
    "curl",
    [
      "--silent",
      "--show-error",
      "--fail-with-body",
      "--max-time",
      String(MINT_TIMEOUT_SECONDS),
      "--request",
      "POST",
      "--config",
      "-",
      "--data",
      JSON.stringify(app.grant),
      `${API}/app/installations/${installation}/access_tokens`,
    ],
    {
      input: [
        `header = "Authorization: Bearer ${jwt}"`,
        'header = "Accept: application/vnd.github+json"',
        'header = "X-GitHub-Api-Version: 2022-11-28"',
        "",
      ].join("\n"),
    },
  );
  const reason = minted.code === 0 ? "" : githubReason(minted);
  let token: unknown;
  try {
    token =
      minted.code === 0
        ? (JSON.parse(minted.stdout) as { token?: unknown }).token
        : undefined;
  } catch {
    token = undefined;
  }
  return typeof token === "string" && token !== ""
    ? { token }
    : {
        error: `Could not mint a ${app.app} installation token (${minted.code === 0 ? "the response carried no token" : reason}). Check the App is installed on ${installedOn(app)} (set its repositories at ${installationsPage(app)}) and its key is current: \`bash ${WIZARD}\`.`,
      };
}

export const readerAppToken = (deps: CliDeps): Promise<RoleToken> =>
  mintApp(deps, APPS.reader);

export const ROLE_TOKENS_FLAG = "role-tokens";
const FLAG_ENVIRONMENT = "local";

export const OWNER_WRITER_FLAG = "owner-writer";

async function localFlag(deps: CliDeps, flag: string): Promise<boolean> {
  const root = await deps.root();
  if (!(await environments(deps.fs, root)).includes(FLAG_ENVIRONMENT)) {
    return false;
  }
  const overlay = await readOverlay(deps.fs, root, FLAG_ENVIRONMENT);
  return overlay.features[flag] === true;
}

export const roleTokensOn = (deps: CliDeps): Promise<boolean> =>
  localFlag(deps, ROLE_TOKENS_FLAG);

async function ownerToken(deps: CliDeps): Promise<RoleToken> {
  const read = await deps.runner.run("gh", ["auth", "token"]);
  const value = read.stdout.trim();
  return read.code === 0 && value !== ""
    ? { token: value }
    : {
        error:
          "The owner-writer flag is on but `gh auth token` returned no token. Run `gh auth login`, then rerun.",
      };
}

export async function roleToken(
  deps: CliDeps,
  role: string,
): Promise<RoleToken | undefined> {
  const identity = IDENTITY_OF_ROLE.get(role);
  if (identity === undefined) {
    return undefined;
  }
  let ownerWriter = false;
  try {
    if (!(await roleTokensOn(deps))) {
      return undefined;
    }
    ownerWriter = await localFlag(deps, OWNER_WRITER_FLAG);
  } catch (error) {
    if (error instanceof FlagError) {
      return { error: `${error.message}` };
    }
    throw error;
  }
  if (ownerWriter && identity === "writer") {
    return await ownerToken(deps);
  }
  return identity === "judge" && !ownerWriter
    ? await identityItem(deps, JUDGE_PAT_SERVICE, "judge")
    : await mintApp(deps, APPS[identity]);
}
