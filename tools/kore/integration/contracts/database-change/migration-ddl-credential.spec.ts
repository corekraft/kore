import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { test } from "vitest";
import { loadRepository } from "../../../src/config/index.js";
import {
  clientToken,
  database as serviceDatabase,
  projectedToken,
  service,
  startStub,
  stubPassword,
  unreadField,
  type Stub,
} from "./migration-ddl-credential-stub-support.js";
import {
  migrations,
  recordingDatabase,
  runMigrationHook,
  type HookOutcome,
  type RecordingDatabase,
} from "./migration-ddl-credential-support.js";

test("dynamic-ddl-credential is false in every overlay, so the migration hook's projected token and its credential stay off until a recorded live outcome", async () => {
  for (const name of ["local", "vps", "managed-example"]) {
    const repository = await loadRepository(name);
    assert.equal(
      repository.environment.features?.["dynamic-ddl-credential"],
      false,
      name,
    );
  }
});

async function migrate(
  stub: Stub,
  options: { database?: RecordingDatabase; logged?: string[] } = {},
): Promise<{
  outcome: HookOutcome;
  database: RecordingDatabase;
  logged: string[];
}> {
  const database = options.database ?? recordingDatabase();
  const logged = options.logged ?? [];
  const outcome = await runMigrationHook({
    openbaoUrl: stub.url,
    service,
    database: serviceDatabase,
    migrations,
    readToken: async () => projectedToken,
    connect: (username, password) => database.connect(username, password),
    log: (line) => logged.push(line),
  });
  return { outcome, database, logged };
}

function calls(stub: Stub): string[] {
  return stub.requests.map((request) => `${request.method} ${request.path}`);
}

test("the hook makes the three OpenBao calls in the contract's order, with the projected token and the read token, and no other call", async () => {
  const stub = await startStub();
  try {
    await migrate(stub);
    assert.deepEqual(calls(stub), [
      "POST /v1/auth/kubernetes/login",
      "GET /v1/database/creds/auth-ddl",
      "PUT /v1/sys/leases/revoke",
      "POST /v1/auth/token/revoke-self",
    ]);
    const [login, read] = stub.requests;
    assert.deepEqual(login?.body, {
      role: "auth-migrate",
      jwt: projectedToken,
    });
    assert.equal(read?.token, clientToken, "the read carries the client token");
  } finally {
    await stub.close();
  }
});

test("the hook reads only the four response fields it relies on, so a field the stub adds reaches neither the connection nor the log", async () => {
  const stub = await startStub();
  const logged: string[] = [];
  try {
    const { database } = await migrate(stub, { logged });
    assert.equal(database.connected.length, 1);
    assert.doesNotMatch(
      JSON.stringify(database.connected),
      new RegExp(unreadField),
    );
    assert.doesNotMatch(logged.join("\n"), new RegExp(unreadField));
    const revoke = stub.requests.find(
      (request) => request.path === "/v1/sys/leases/revoke",
    );
    assert.deepEqual(
      revoke?.body,
      { lease_id: stub.leaseId },
      "the lease_id the read returned is the one revoked",
    );
  } finally {
    await stub.close();
  }
});

test("the password stays in process memory: it reaches the connection and no log line, and the hook imports no file, process or Kubernetes client", async () => {
  const stub = await startStub();
  const logged: string[] = [];
  try {
    const { database } = await migrate(stub, { logged });
    assert.equal(database.connected[0]?.password, stubPassword);
    for (const line of logged) {
      assert.equal(
        line.includes(stubPassword),
        false,
        "no log line carries the password",
      );
    }
  } finally {
    await stub.close();
  }
  const source = await readFile(
    fileURLToPath(
      new URL("./migration-ddl-credential-support.ts", import.meta.url),
    ),
    "utf8",
  );
  for (const module of [
    "node:fs",
    "node:fs/promises",
    "node:child_process",
    "@kubernetes/client-node",
  ]) {
    assert.equal(
      source.includes(`from "${module}"`),
      false,
      `the hook does not import ${module}`,
    );
  }
});

test("a sealed OpenBao (503) at the login exits nonzero before any migration statement, names the cause, and writes no schema_migrations row", async () => {
  const stub = await startStub();
  stub.fail.login = 503;
  try {
    const { outcome, database } = await migrate(stub);
    assert.equal(outcome.exitCode, 1);
    assert.match(outcome.message, /OpenBao is sealed/);
    assert.match(outcome.message, /unseal it through the static seal/);
    assert.deepEqual(database.connected, []);
    assert.deepEqual(
      database.statements,
      [],
      "no statement runs, so schema_migrations is not written",
    );
  } finally {
    await stub.close();
  }
});

test("a sealed OpenBao (503) at the read exits nonzero before any migration statement, and still revokes the client token", async () => {
  const stub = await startStub();
  stub.fail.read = 503;
  try {
    const { outcome, database } = await migrate(stub);
    assert.equal(outcome.exitCode, 1);
    assert.match(outcome.message, /OpenBao is sealed/);
    assert.deepEqual(database.statements, []);
    assert.ok(
      calls(stub).includes("POST /v1/auth/token/revoke-self"),
      "the client token is revoked on failure",
    );
  } finally {
    await stub.close();
  }
});

test("a refused OpenBao (403) at the login exits nonzero, names authentication and the role's binding, and runs no statement", async () => {
  const stub = await startStub();
  stub.fail.login = 403;
  try {
    const { outcome, database } = await migrate(stub);
    assert.equal(outcome.exitCode, 1);
    assert.match(outcome.message, /authentication/);
    assert.match(outcome.message, /auth-migrate/);
    assert.deepEqual(database.statements, []);
  } finally {
    await stub.close();
  }
});

test("a refused OpenBao (403) at the read exits nonzero, names authentication, and runs no statement", async () => {
  const stub = await startStub();
  stub.fail.read = 403;
  try {
    const { outcome, database } = await migrate(stub);
    assert.equal(outcome.exitCode, 1);
    assert.match(outcome.message, /authentication/);
    assert.deepEqual(database.statements, []);
  } finally {
    await stub.close();
  }
});

test("a login answer without the client token exits nonzero, names the missing field, and runs no statement", async () => {
  const stub = await startStub();
  stub.fail.malformedLogin = true;
  try {
    const { outcome, database } = await migrate(stub);
    assert.equal(outcome.exitCode, 1);
    assert.match(outcome.message, /auth\.client_token/);
    assert.deepEqual(database.statements, []);
  } finally {
    await stub.close();
  }
});

test("an unreachable OpenBao exits nonzero, names OpenBao and the fix, and runs no statement", async () => {
  const stub = await startStub();
  const url = stub.url;
  await stub.close();
  const database = recordingDatabase();
  const outcome = await runMigrationHook({
    openbaoUrl: url,
    service,
    database: serviceDatabase,
    migrations,
    readToken: async () => projectedToken,
    connect: (username, password) => database.connect(username, password),
    log: () => undefined,
  });
  assert.equal(outcome.exitCode, 1);
  assert.match(outcome.message, /OpenBao/);
  assert.match(outcome.message, /rerun the sync/);
  assert.deepEqual(database.statements, []);
});

test("the hook runs SET ROLE app before its first DDL statement, then the migration and its schema_migrations row, and exits zero", async () => {
  const stub = await startStub();
  try {
    const { outcome, database } = await migrate(stub);
    assert.equal(outcome.exitCode, 0);
    assert.deepEqual(database.statements, [
      "SET ROLE app",
      migrations[0]?.sql,
      "INSERT INTO schema_migrations (id) VALUES ('0001_create_orders')",
    ]);
  } finally {
    await stub.close();
  }
});

test("a refusal the database driver declares becomes a failure that names the cause and the remedy, exits nonzero, and runs no later statement", async () => {
  const stub = await startStub();
  try {
    const { outcome, database } = await migrate(stub, {
      database: recordingDatabase({ failOn: "CREATE" }),
    });
    assert.equal(outcome.exitCode, 1);
    assert.equal(
      outcome.message,
      "the migration failed: the database refused: CREATE TABLE orders (id bigint PRIMARY KEY): check the database role and the migration SQL, then rerun the sync.",
    );
    assert.deepEqual(database.statements, ["SET ROLE app", migrations[0]?.sql]);
  } finally {
    await stub.close();
  }
});

test("an error the database driver does not declare is rethrown unchanged, and both revokes still run", async () => {
  const stub = await startStub();
  const thrown = new Error("socket hang up");
  try {
    await assert.rejects(
      runMigrationHook({
        openbaoUrl: stub.url,
        service,
        database: serviceDatabase,
        migrations,
        readToken: async () => projectedToken,
        connect: async () => ({
          exec: async () => {
            throw thrown;
          },
        }),
        log: () => undefined,
      }),
      (error: unknown) => error === thrown,
    );
    assert.deepEqual(calls(stub).slice(-2), [
      "PUT /v1/sys/leases/revoke",
      "POST /v1/auth/token/revoke-self",
    ]);
  } finally {
    await stub.close();
  }
});

test("after the credential was read, both revokes run even when the migration fails", async () => {
  const stub = await startStub();
  try {
    const database = recordingDatabase({ failOn: "CREATE" });
    const { outcome } = await migrate(stub, { database });
    assert.equal(outcome.exitCode, 1);
    assert.ok(
      calls(stub).includes("PUT /v1/sys/leases/revoke"),
      "the lease is revoked on failure",
    );
    assert.ok(
      calls(stub).includes("POST /v1/auth/token/revoke-self"),
      "the client token is revoked on failure",
    );
  } finally {
    await stub.close();
  }
});
