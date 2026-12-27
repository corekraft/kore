import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { test } from "vitest";
import { findRoot } from "../../src/config/index.js";
import {
  database as serviceDatabase,
  projectedToken,
  service,
  startStub,
} from "../contracts/database-change/migration-ddl-credential-stub-support.js";
import {
  migrations,
  recordingDatabase,
  runMigrationHook,
} from "../contracts/database-change/migration-ddl-credential-support.js";

const contractPath =
  "docs/domains/secrets/contracts/migration-ddl-credential.md";

async function contract(): Promise<string> {
  return readFile(join(await findRoot(), contractPath), "utf8");
}

test("the contract names the three calls the migration hook makes, in order: the Kubernetes login, the read of the DDL credential, and the revoke on exit", async () => {
  const text = await contract();
  let previous = -1;
  for (const call of [
    "`POST /v1/auth/kubernetes/login`",
    "`GET /v1/database/creds/<database>-ddl` with the header `X-Vault-Token: <client_token>`",
    "`PUT /v1/sys/leases/revoke`",
    "`POST /v1/auth/token/revoke-self`",
  ]) {
    const at = text.indexOf(call);
    assert.ok(at >= 0, `the contract names ${call}`);
    assert.ok(
      at > previous,
      `the contract names ${call} after the call the hook makes before it`,
    );
    previous = at;
  }
});

test("the contract names the hook's identity as its own ServiceAccount, and says the hook must mount a projected token to present it", async () => {
  const text = await contract();
  assert.ok(
    text.includes(
      "The hook's identity is its ServiceAccount, `<service>-migrate`",
    ),
    "the identity is the hook's own ServiceAccount",
  );
  assert.ok(
    text.includes("`automountServiceAccountToken: false`"),
    "the current mount setting that blocks the login",
  );
  assert.ok(
    text.includes("the hook must mount a projected ServiceAccount token"),
    "the projected token the login needs",
  );
});

test("the contract says the migration template mounts the projected token only behind dynamic-ddl-credential, at the path the hook reads, with no audience set", async () => {
  const text = await contract();
  assert.ok(
    text.includes("only when `dynamic-ddl-credential` is on"),
    "the projected token is mounted only behind the flag",
  );
  assert.ok(
    text.includes("`/var/run/secrets/kore/openbao/token`"),
    "the path the hook reads the projected token from",
  );
  assert.ok(
    text.includes("The template sets no audience"),
    "the audience is the API server's default, not a value the template sets",
  );
});

test("the contract names each decision and issue by its title, never by a bare number", async () => {
  const text = await contract();
  assert.doesNotMatch(text, /ADR \d{4}|#\d+/);
});

test("the contract names the response fields the consumer relies on, and says the password stays in process memory only", async () => {
  const text = await contract();
  assert.ok(
    text.includes(
      "`lease_id` (string), `lease_duration` (integer seconds), `data.username` and `data.password`",
    ),
    "the four response fields the consumer relies on",
  );
  assert.ok(
    text.includes("It keeps the password in process memory only"),
    "the password stays in memory",
  );
});

test("the contract fixes the lease at 900 seconds with no renewal, and states the migration deadline of 900 seconds", async () => {
  const text = await contract();
  assert.ok(
    text.includes(
      "The DDL role's lease is 900 seconds (15 minutes), both its default and its maximum, with no renewal.",
    ),
    "the lease lifetime and that it is never renewed",
  );
  assert.ok(
    text.includes("`activeDeadlineSeconds` is 900"),
    "the migration deadline the lease covers",
  );
});

test("the contract states that a lease does not end a session already connected, and names the deadline as the bound on a session", async () => {
  const text = await contract();
  assert.ok(
    text.includes("it does not end a session already connected"),
    "the lease does not stop a running session",
  );
  assert.ok(
    text.includes("The bound on how long a session runs is the deadline"),
    "the deadline bounds the session",
  );
});

test("the contract states that a sealed OpenBao answers 503 and the hook exits before any migration statement", async () => {
  const text = await contract();
  assert.ok(
    text.includes(
      "answers `503` to the login and to the read, and issues no credential",
    ),
    "the sealed status and that no credential is issued",
  );
  assert.ok(
    text.includes("The hook exits nonzero before any migration statement"),
    "the hook exits before running a statement",
  );
  assert.ok(
    text.includes("so the hook writes no `schema_migrations` row"),
    "nothing is recorded as run",
  );
});

test("the contract states that a refused login or read answers 403 with the fix named, and fails closed", async () => {
  const text = await contract();
  assert.ok(
    text.includes("A `403` (permission denied) on the login or the read"),
    "the refused status",
  );
  assert.ok(
    text.includes(
      "check that the Kubernetes auth role binds `<service>-migrate`",
    ),
    "the refused message names the fix",
  );
  assert.ok(text.includes("It fails closed."), "the refused path fails closed");
});

test("the contract states that an unreachable or unexpected OpenBao fails closed, with the fix named", async () => {
  const text = await contract();
  assert.ok(
    text.includes(
      "A network error, a timeout, or any other status fails closed",
    ),
    "an unreachable or unexpected OpenBao fails closed",
  );
  assert.ok(
    text.includes(
      "check the OpenBao service, its TLS certificate and the network path",
    ),
    "the unreachable message names the fix",
  );
});

test("the contract states that the hook runs SET ROLE app before its first DDL statement", async () => {
  const text = await contract();
  assert.ok(
    text.includes(
      "before its first DDL statement the hook runs `SET ROLE app`",
    ),
    "the owner role the DDL runs under, set before the first statement",
  );
});

test("the contract states the credential never goes to a Kubernetes Secret, a file, a log or argv", async () => {
  const text = await contract();
  assert.ok(
    text.includes(
      "The credential never goes to a Kubernetes Secret, a file, a log or argv.",
    ),
    "the credential is never written out",
  );
});

test("the contract quotes, word for word, the message the hook throws when OpenBao is sealed", async () => {
  const stub = await startStub();
  stub.fail.login = 503;
  try {
    const outcome = await runMigrationHook({
      openbaoUrl: stub.url,
      service,
      database: serviceDatabase,
      migrations,
      readToken: async () => projectedToken,
      connect: (username, password) =>
        recordingDatabase().connect(username, password),
      log: () => {},
    });
    assert.equal(outcome.exitCode, 1);
    assert.ok(
      (await contract()).includes(`\`${outcome.message}\``),
      `the contract quotes the sealed message \`${outcome.message}\``,
    );
  } finally {
    await stub.close();
  }
});

test("the contract states the form of the engine login's ADMIN OPTION grant, in one sentence", async () => {
  assert.ok(
    (await contract()).includes(
      "A statement in `spec.bootstrap.initdb.postInitSQL` or `spec.bootstrap.initdb.postInitApplicationSQL` of the Cluster grants a role to the login `WITH ADMIN OPTION`, in the form `GRANT <owner role> TO <login> WITH ADMIN OPTION`.",
    ),
    "the grant form the engine login's ADMIN OPTION rule reads",
  );
});

test("the contract says each apply that configures the engine uses the short-lived operator token, and links the record that sets it", async () => {
  const text = await contract();
  assert.ok(
    text.includes(
      "Each apply that configures the engine is an OpenTofu apply, and it uses the short-lived operator token.",
    ),
    "each apply is an OpenTofu apply that uses the operator token",
  );
  assert.ok(
    text.includes(
      "](../decisions/0207-the-pinned-opentofu-vault-config-owns-openbao-s-secret-kv-v2-mount-and-kubernetes-auth-method-beside-the-kore-suborgs-role-and-templated-policy.md) sets the token.",
    ),
    "the operator token's record is linked and sets the token",
  );
  assert.ok(
    text.includes(
      "`generate-root` makes it from the recovery shares. Stream it through stdin to the apply, never write it to disk, and revoke it after the run.",
    ),
    "the operator token is made, passed, kept off disk and revoked as the record sets",
  );
});

test("the contract's table links the credential decision and the rotation decision, and names no closed brief as open", async () => {
  const text = await contract();
  assert.ok(
    text.includes(
      "https://github.com/corekraft/kore/issues/3454#issuecomment-7452809834",
    ),
    "the credential decision is linked",
  );
  assert.ok(
    text.includes(
      "https://github.com/corekraft/kore/issues/2725#issuecomment-8083618722",
    ),
    "the rotation decision is linked",
  );
  assert.ok(
    !text.includes("https://github.com/corekraft/kore/issues/3352"),
    "the closed brief is no longer named as the owner's open choices",
  );
});

test("the contract names the unattended identity as option P of the credential decision, still open and not named", async () => {
  const text = await contract();
  assert.ok(
    text.includes(
      "option P of the [credential decision](https://github.com/corekraft/kore/issues/3454#issuecomment-7452809834) would need an unattended identity, with its own policy, lifetime and holder. No record names one.",
    ),
    "option P's unattended identity is named as open",
  );
  assert.ok(
    !text.includes(
      "the identity that an apply needs to configure the engine is not named",
    ),
    "the apply's identity is no longer called unnamed",
  );
});

test("the decision record says each apply uses the operator token and opens only option P's unattended identity", async () => {
  const record = await readFile(
    join(
      await findRoot(),
      "docs/domains/secrets/decisions/0218-the-migration-ddl-credential-is-issued-on-demand-by-openbao-s-database-engine-behind-dynamic-ddl-credential.md",
    ),
    "utf8",
  );
  assert.ok(
    record.includes(
      "Each apply that configures the engine is an OpenTofu apply, and it uses the short-lived operator token.",
    ),
    "the record names the identity each apply uses",
  );
  assert.ok(
    record.includes(
      "](0207-the-pinned-opentofu-vault-config-owns-openbao-s-secret-kv-v2-mount-and-kubernetes-auth-method-beside-the-kore-suborgs-role-and-templated-policy.md) sets the token.",
    ),
    "the record links the operator token's decision, which sets the token",
  );
  assert.ok(
    record.includes(
      "Option P of the [credential decision](https://github.com/corekraft/kore/issues/3454#issuecomment-7452809834) would need an unattended identity",
    ),
    "the record opens option P's unattended identity",
  );
  assert.ok(
    !record.includes(
      "The identity that an apply needs to configure the engine is not named",
    ),
    "the record no longer calls the apply's identity unnamed",
  );
});
