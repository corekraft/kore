import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, test } from "vitest";
import { run } from "./agent-substrate-store-support.js";
import {
  logged,
  postStart,
  query,
  removeDatabase,
  startDatabase,
  type Database,
} from "./agent-substrate-database-support.js";

const owner = "substrate_owner_user";
const writer = "substrate_readwrite_user";

function itsCallers(on: () => Database) {
  test("admits each user of ate-api-server with its own certificate", async () => {
    expect([
      await query(on(), owner, "SELECT current_user"),
      await query(on(), writer, "SELECT current_user"),
    ]).toEqual([owner, writer]);
  });

  test("refuses a caller with no certificate, the certificate of another user or of another authority", async () => {
    const answers = [
      await query(on(), writer, "SELECT 1", null),
      await query(on(), owner, "SELECT 1", writer),
      await query(on(), writer, "SELECT 1", "stranger"),
    ];
    expect(answers.filter((answer) => answer === "1")).toEqual([]);
  });

  test("refuses the superuser over the network, also with a certificate of its name", async () => {
    expect(await query(on(), "postgres", "SELECT 1")).toContain(
      "pg_hba.conf rejects connection",
    );
  });
}

function itsRights(on: () => Database) {
  test("lets the owner make a table that the other user can only read and write", async () => {
    const made = await query(
      on(),
      owner,
      "SET ROLE substrate_owner; CREATE TABLE substrate.actor (id int)",
    );
    const used = await query(
      on(),
      writer,
      "SET ROLE substrate_readwrite; INSERT INTO substrate.actor VALUES (7); SELECT id FROM substrate.actor",
    );
    const dropped = await query(
      on(),
      writer,
      "SET ROLE substrate_readwrite; DROP TABLE substrate.actor",
    );
    expect([made, used, dropped]).toEqual([
      "",
      "7",
      "must be owner of table actor",
    ]);
  });

  test("keeps the data and the rights when the start runs again", async () => {
    await postStart(on().id, on().server);
    const used = await query(
      on(),
      writer,
      "SET ROLE substrate_readwrite; INSERT INTO substrate.actor VALUES (8); SELECT id FROM substrate.actor ORDER BY id",
    );
    const dropped = await query(
      on(),
      writer,
      "SET ROLE substrate_readwrite; DROP TABLE substrate.actor",
    );
    expect([used, dropped]).toEqual(["7\n8", "must be owner of table actor"]);
  });
}

describe.runIf(process.env["KORE_CHECK_SUBSTRATE_DATABASE"] === "1")(
  "the database of Agent Substrate as rendered, with its own rights only",
  () => {
    const id = `substrate-database-${process.pid}`;
    let database: Database;
    let dir: string;

    beforeAll(async () => {
      dir = await mkdtemp(join(tmpdir(), "substrate-database-"));
      await run("chmod", ["755", dir]);
      database = await startDatabase(id, dir);
    }, 300_000);

    afterAll(async () => {
      await removeDatabase(id);
      await rm(dir, { recursive: true, force: true });
    });

    test("sets up only the server that stays, also when the first start is slow", () => {
      expect(database.setUpTheServerThatStays).toBe(true);
    });

    itsCallers(() => database);
    itsRights(() => database);

    test("passes its readiness and liveness commands", async () => {
      for (const probe of [
        database.server.readinessProbe!,
        database.server.livenessProbe!,
      ]) {
        await run("docker", ["exec", `${id}-postgres`, ...probe.exec.command]);
      }
    });

    test("makes its first reload inside the memory limit of the sidecar", async () => {
      expect(await logged(`${id}-reloader`, "reloaded TLS configuration")).toBe(
        true,
      );
      const { stdout } = await run("docker", [
        "inspect",
        "-f",
        "{{.State.Running}} {{.State.OOMKilled}}",
        `${id}-reloader`,
      ]);
      expect(stdout.trim()).toBe("true false");
    }, 60_000);
  },
);
