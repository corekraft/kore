export const migrations: { id: string; sql: string }[] = [
  {
    id: "0001_create_orders",
    sql: "CREATE TABLE orders (id bigint PRIMARY KEY)",
  },
];

export interface SqlSession {
  exec(sql: string): Promise<void>;
}

export interface RecordingDatabase {
  connected: { username: string; password: string }[];
  statements: string[];
  connect(username: string, password: string): Promise<SqlSession>;
}

export function recordingDatabase(
  options: { failOn?: string } = {},
): RecordingDatabase {
  const connected: { username: string; password: string }[] = [];
  const statements: string[] = [];
  return {
    connected,
    statements,
    async connect(username, password) {
      connected.push({ username, password });
      return {
        async exec(sql) {
          statements.push(sql);
          if (options.failOn !== undefined && sql.includes(options.failOn)) {
            throw new Error(`the database refused: ${sql}`);
          }
        },
      };
    },
  };
}

export interface HookOutcome {
  exitCode: 0 | 1;
  message: string;
}

export interface HookOptions {
  openbaoUrl: string;
  service: string;
  database: string;
  migrations: { id: string; sql: string }[];
  readToken(): Promise<string>;
  connect(username: string, password: string): Promise<SqlSession>;
  log(line: string): void;
}

interface LoginBody {
  auth: { client_token: string; lease_duration: number };
}

interface CredentialBody {
  lease_id: string;
  lease_duration: number;
  data: { username: string; password: string };
}

class HookFailure extends Error {}

async function call(
  options: HookOptions,
  method: string,
  path: string,
  token: string | undefined,
  body: unknown,
): Promise<unknown> {
  const headers: Record<string, string> = {};
  if (token !== undefined) {
    headers["X-Vault-Token"] = token;
  }
  const init: RequestInit = { method, headers };
  if (body !== undefined) {
    headers["Content-Type"] = "application/json";
    init.body = JSON.stringify(body);
  }
  let response: Response;
  try {
    response = await fetch(`${options.openbaoUrl}${path}`, init);
  } catch {
    throw new HookFailure(
      `OpenBao could not be reached at ${options.openbaoUrl}: check the OpenBao service, its TLS certificate and the network path from the migration's namespace, then rerun the sync.`,
    );
  }
  if (response.status === 503) {
    throw new HookFailure(
      "OpenBao is sealed: unseal it through the static seal (ADR 0168), then rerun the sync.",
    );
  }
  if (response.status === 403) {
    throw new HookFailure(
      `OpenBao refused authentication on ${path}: check that the Kubernetes auth role binds ${options.service}-migrate in this namespace, that the projected token's audience matches the config, and that the policy allows the path.`,
    );
  }
  if (!response.ok) {
    throw new HookFailure(
      `OpenBao answered ${response.status} on ${path}: check the OpenBao service, its TLS certificate and the network path from the migration's namespace, then rerun the sync.`,
    );
  }
  return response.status === 204 ? undefined : response.json();
}

export async function runMigrationHook(
  options: HookOptions,
): Promise<HookOutcome> {
  const held: { token?: string; leaseId?: string } = {};
  try {
    const jwt = await options.readToken();
    const login = (await call(
      options,
      "POST",
      "/v1/auth/kubernetes/login",
      undefined,
      { role: `${options.service}-migrate`, jwt },
    )) as LoginBody;
    held.token = login.auth.client_token;
    const read = (await call(
      options,
      "GET",
      `/v1/database/creds/${options.database}-ddl`,
      held.token,
      undefined,
    )) as CredentialBody;
    held.leaseId = read.lease_id;
    options.log(
      `the credential's lease ends in ${read.lease_duration} seconds`,
    );
    const session = await options.connect(
      read.data.username,
      read.data.password,
    );
    await session.exec("SET ROLE app");
    for (const migration of options.migrations) {
      await session.exec(migration.sql);
      await session.exec(
        `INSERT INTO schema_migrations (id) VALUES ('${migration.id}')`,
      );
    }
    return { exitCode: 0, message: "the migrations applied" };
  } catch (error) {
    const message =
      error instanceof HookFailure
        ? error.message
        : `the migration failed: ${error instanceof Error ? error.message : String(error)}`;
    return { exitCode: 1, message };
  } finally {
    await revoke(options, held);
  }
}

async function revoke(
  options: HookOptions,
  held: { token?: string; leaseId?: string },
): Promise<void> {
  try {
    if (held.leaseId !== undefined) {
      await call(options, "PUT", "/v1/sys/leases/revoke", held.token, {
        lease_id: held.leaseId,
      });
    }
    if (held.token !== undefined) {
      await call(
        options,
        "POST",
        "/v1/auth/token/revoke-self",
        held.token,
        undefined,
      );
    }
  } catch (error) {
    options.log(
      `revoking the credential failed: ${error instanceof Error ? error.message : String(error)}`,
    );
  }
}
