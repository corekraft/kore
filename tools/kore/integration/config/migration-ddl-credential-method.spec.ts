import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { test } from "vitest";
import { findRoot } from "../../src/config/index.js";

const contractPath =
  "docs/domains/secrets/contracts/migration-ddl-credential.md";
const recordPath =
  "docs/domains/secrets/decisions/0218-the-migration-ddl-credential-is-issued-on-demand-by-openbao-s-database-engine-behind-dynamic-ddl-credential.md";

async function document(path: string): Promise<string> {
  return readFile(join(await findRoot(), path), "utf8");
}

test("the contract states what the engine login can do, in one sentence", async () => {
  assert.ok(
    (await document(contractPath)).includes(
      "The login can create and remove short-lived logins that have the rights of the database owner.",
    ),
    "the one sentence on what the login can do",
  );
});

test("the contract states the method for a new database: the bootstrap makes app_ddl a member of the owner role, then the login, then the grant", async () => {
  const text = await document(contractPath);
  let previous = -1;
  for (const step of [
    "It creates the DDL role `app_ddl` and makes it a member of the owner role, `bootstrap.initdb.owner`.",
    "It creates the engine login with `CREATEROLE`, without superuser rights and without a password.",
    "It grants `app_ddl` to the login `WITH ADMIN OPTION`, in the form `GRANT app_ddl TO <login> WITH ADMIN OPTION`.",
  ]) {
    const at = text.indexOf(step);
    assert.ok(at >= 0, `the contract states the step: ${step}`);
    assert.ok(at > previous, `the step comes after the one before it: ${step}`);
    previous = at;
  }
});

test("the contract states the four engine-login statements word for word, and says it fails each other bootstrap statement", async () => {
  const text = await document(contractPath);
  for (const line of [
    "- `CREATE ROLE app_ddl`",
    "- `GRANT <owner> TO app_ddl`",
    "- `CREATE ROLE <login> LOGIN CREATEROLE NOSUPERUSER`",
    "- `GRANT app_ddl TO <login> WITH ADMIN OPTION`",
    "The contract fails each other bootstrap statement.",
  ]) {
    assert.ok(text.includes(line), `the contract states: ${line}`);
  }
});

test("the contract states that an earlier entry creates each role a GRANT names, the owner role excepted, and reads postInitSQL before postInitApplicationSQL", async () => {
  const text = await document(contractPath);
  for (const line of [
    "An earlier entry creates each role that a GRANT names.",
    "The owner role, `bootstrap.initdb.owner`, is the one exception.",
    "The contract reads the entries in this order: all of `postInitSQL`, then all of `postInitApplicationSQL`.",
  ]) {
    assert.ok(text.includes(line), `the contract states: ${line}`);
  }
});

test("the contract states that spec.managed.roles does not name the login, and names app_ddl with inRoles app", async () => {
  const text = await document(contractPath);
  assert.ok(
    text.includes("`spec.managed.roles` does not name the login."),
    "the managed roles leave the login out",
  );
  assert.ok(
    text.includes("It names `app_ddl` with `inRoles: [app]`"),
    "the managed roles name app_ddl in the owner role",
  );
});

test("the contract states the method for a database that stands: one turn-on run with a read-back and a way back that ends each live login first", async () => {
  const text = await document(contractPath);
  for (const line of [
    "The bootstrap SQL does not run on it.",
    "The cluster superuser runs the statements once.",
    "The read-back shows that the login has `CREATEROLE`, has no superuser rights and holds `ADMIN OPTION` on `app_ddl`.",
    "The way back ends each live short-lived login first.",
    "It does not use `CASCADE`.",
  ]) {
    assert.ok(text.includes(line), `the contract states: ${line}`);
  }
});

test("the contract says the short-lived login is a member of app_ddl, and app_ddl of the owner role", async () => {
  assert.ok(
    (await document(contractPath)).includes(
      "The login is a member of the DDL role `app_ddl`, and `app_ddl` is a member of the owner role `app`.",
    ),
    "the short-lived login's membership runs through app_ddl",
  );
});

test("the contract states the turn-on watch: the members of app_ddl are only the engine login and the logins of live leases", async () => {
  assert.ok(
    (await document(contractPath)).includes(
      "The turn-on work holds this watch: the members of `app_ddl` are only the engine login and the logins of live leases.",
    ),
    "the turn-on watch on the members of app_ddl",
  );
});

test("the decision record stays proposed, states the login's sentence, and holds each live proof check once: the three new lines beside the four earlier ones", async () => {
  const record = await document(recordPath);
  assert.match(record, /^status: proposed$/m, "the record stays proposed");
  assert.ok(
    record.includes(
      "The login can create and remove short-lived logins that have the rights of the database owner.",
    ),
    "the record states what the login can do",
  );
  for (const line of [
    "1. The bootstrap succeeds.",
    "2. The grant still stands after the role step of the operator and after a restart.",
    "3. The short-lived login drops at the end of the lease, also when the role step of the operator ran during the lease. The proof checks that the engine roles revoke with an explicit `DROP ROLE` statement, and that an open session of the login does not stop the drop.",
    "4. The DDL lease expires.",
    "5. The DML role cannot change the schema.",
    "6. A sealed OpenBao issues no credential.",
    "7. The `ADMIN OPTION` grant holds on the PostgreSQL major version in use.",
  ]) {
    assert.equal(
      record.split(line).length - 1,
      1,
      `the record states the live proof check once: ${line}`,
    );
  }
  assert.ok(
    !record.includes("GRANT <owner role> TO <login>"),
    "the record names no grant of the owner role to the login",
  );
});
