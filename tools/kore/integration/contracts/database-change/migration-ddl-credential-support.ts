export const migrations: { id: string; sql: string }[] = [
  {
    id: "0001_create_orders",
    sql: "CREATE TABLE orders (id bigint PRIMARY KEY)",
  },
];

export class DatabaseRefusal extends Error {}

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
            throw new DatabaseRefusal(`the database refused: ${sql}`);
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

class HookFailure extends Error {}

class DatabaseFailure extends Error {}

async function attempt<T>(action: () => Promise<T>): Promise<T> {
  try {
    return await action();
  } catch (error) {
    if (error instanceof DatabaseRefusal) {
      throw new DatabaseFailure(
        `the migration failed: ${error.message}: check the database role and the migration SQL, then rerun the sync.`,
      );
    }
    throw error;
  }
}

function fieldAt(body: unknown, path: string): unknown {
  let value = body;
  for (const key of path.split(".")) {
    if (typeof value !== "object" || value === null || !(key in value)) {
      throw new HookFailure(
        `OpenBao's answer has no ${path}: check that the path answers with the fields the contract names, and rerun the sync.`,
      );
    }
    value = Reflect.get(value, key);
  }
  return value;
}

function stringAt(body: unknown, path: string): string {
  const value = fieldAt(body, path);
  if (typeof value !== "string") {
    throw new HookFailure(
      `OpenBao's ${path} is not a string: check that the path answers with the fields the contract names, and rerun the sync.`,
    );
  }
  return value;
}

function numberAt(body: unknown, path: string): number {
  const value = fieldAt(body, path);
  if (typeof value !== "number") {
    throw new HookFailure(
      `OpenBao's ${path} is not a number: check that the path answers with the fields the contract names, and rerun the sync.`,
    );
  }
  return value;
}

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
      "OpenBao is sealed: unseal it through the static seal, as the secrets domain's static seal key decision records, then rerun the sync.",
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
  if (response.status === 204) {
    return undefined;
  }
  try {
    return await response.json();
  } catch {
    throw new HookFailure(
      `OpenBao answered ${path} without JSON: check the OpenBao service and the path the hook calls, then rerun the sync.`,
    );
  }
}

export async function runMigrationHook(
  options: HookOptions,
): Promise<HookOutcome> {
  const held: { token?: string; leaseId?: string } = {};
  try {
    const jwt = await options.readToken();
    const login = await call(
      options,
      "POST",
      "/v1/auth/kubernetes/login",
      undefined,
      {
        role: `${options.service}-migrate`,
        jwt,
      },
    );
    held.token = stringAt(login, "auth.client_token");
    const read = await call(
      options,
      "GET",
      `/v1/database/creds/${options.database}-ddl`,
      held.token,
      undefined,
    );
    held.leaseId = stringAt(read, "lease_id");
    const leaseDuration = numberAt(read, "lease_duration");
    const username = stringAt(read, "data.username");
    const password = stringAt(read, "data.password");
    options.log(`the credential's lease ends in ${leaseDuration} seconds`);
    const session = await attempt(() => options.connect(username, password));
    await attempt(() => session.exec("SET ROLE app"));
    for (const migration of options.migrations) {
      await attempt(() => session.exec(migration.sql));
      await attempt(() =>
        session.exec(
          `INSERT INTO schema_migrations (id) VALUES ('${migration.id}')`,
        ),
      );
    }
    return { exitCode: 0, message: "the migrations applied" };
  } catch (error) {
    if (error instanceof HookFailure || error instanceof DatabaseFailure) {
      return { exitCode: 1, message: error.message };
    }
    throw error;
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
    if (!(error instanceof HookFailure)) {
      throw error;
    }
    options.log(`revoking the credential failed: ${error.message}`);
  }
}
