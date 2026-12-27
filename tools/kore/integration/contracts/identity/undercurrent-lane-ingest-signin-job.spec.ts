import { execFile, spawn, type ChildProcess } from "node:child_process";
import { generateKeyPairSync, sign, type KeyObject } from "node:crypto";
import { existsSync } from "node:fs";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { createServer as createHttpServer, type Server } from "node:http";
import { createServer as createNetServer, type AddressInfo } from "node:net";
import { once } from "node:events";
import { tmpdir } from "node:os";
import { delimiter, join } from "node:path";
import { promisify } from "node:util";
import { afterAll, beforeAll, describe, expect, test } from "vitest";
import { findRoot } from "../../../src/config/index.js";

const run = promisify(execFile);

const enabled = process.env["KORE_CHECK_SIGNIN_LANE_INGEST"] === "1";
const issueLink = "[the lane ingest accepts the ServiceAccount token of the page check Job, for one row of its own](https://github.com/corekraft/kore/issues/9488)";
const postgresImage =
  "ghcr.io/cloudnative-pg/postgresql:17.4@sha256:3c0ba08ea353c9705a755c113e4ae395be76553e0ed68076e5410cb09b9d17d9";
const databasePassword = "test-only-database-password";
const stageDirectory = "apps/undercurrent/bff/build/image/app";
const workflowFile = ".github/workflows/cockpit-lane-post.yml";
const startSeconds = 120;

const issuerSetting = "UNDERCURRENT_SIGNIN_CHECK_ISSUER";
const keySetSetting = "UNDERCURRENT_SIGNIN_CHECK_JWKS";
const subjectsSetting = "UNDERCURRENT_SIGNIN_CHECK_SUBJECTS";
const senderSubject = "system:serviceaccount:kore-signin-test:signin-test-job";
const otherServiceAccountSubject = "system:serviceaccount:kore-signin-test:signin-test-sweeper";
const otherNamespaceSubject = "system:serviceaccount:kore-other:signin-test-job";
const ingestAudience = "undercurrent-signin-check";
const registrationAudience = "undercurrent-registration";
const githubAudience = "undercurrent-cockpit";
const ownRow = "signin-check";
const laneRow = "identity";

const lanesPath = "/api/cockpit/lanes";
const laneFlag = "undercurrent.cockpit-lanes";
const recordsFlag = "undercurrent.cockpit-records";
const acceptedStatus = "202";
const acceptedStatusCode = 202;
const refusedTokenStatus = 401;
const refusedRowStatus = 403;

type Key = { privateKey: KeyObject; jwk: Record<string, unknown> };
type KeySet = { uri: string; server: Server; key: Key };
type Database = { id: string; port: number; jdbcUrl: string };
type Application = { base: string; child: ChildProcess };

let stage = "";
let flagDirectory: string | undefined;
let keySet: KeySet | undefined;
let database: Database | undefined;
let app: Application | undefined;

const delay = (milliseconds: number) => new Promise<void>((resolve) => setTimeout(resolve, milliseconds));

async function command(file: string, args: string[], env: Record<string, string> = {}) {
  const { stdout } = await run(file, args, { env: { ...process.env, ...env }, maxBuffer: 16 * 1024 * 1024 });
  return stdout;
}

async function freePort(): Promise<number> {
  const server = createNetServer();
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const { port } = server.address() as AddressInfo;
  server.close();
  await once(server, "close");
  return port;
}

function signJwt(key: Key, claims: object): string {
  const encode = (value: object) => Buffer.from(JSON.stringify(value)).toString("base64url");
  const input = `${encode({ alg: "RS256", typ: "JWT", kid: key.jwk["kid"] })}.${encode(claims)}`;
  return `${input}.${sign("sha256", Buffer.from(input), key.privateKey).toString("base64url")}`;
}

function serviceAccountToken(subject: string, audiences: string[]): string {
  const issued = Math.floor(Date.now() / 1000);
  const claims = { iss: started().issuer, sub: subject, aud: audiences, iat: issued, exp: issued + 600 };
  return signJwt(started().key, claims);
}

async function startKeySet(): Promise<KeySet> {
  const { privateKey, publicKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
  const key: Key = {
    privateKey,
    jwk: { ...publicKey.export({ format: "jwk" }), kid: "signin-check-lane", alg: "RS256", use: "sig" },
  };
  const server = createHttpServer((request, response) => {
    if (request.method === "GET" && request.url === "/jwks") {
      response.writeHead(200, { "content-type": "application/json" }).end(JSON.stringify({ keys: [key.jwk] }));
    } else {
      response.writeHead(404).end();
    }
  });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const { port } = server.address() as AddressInfo;
  return { uri: `http://127.0.0.1:${port}`, server, key };
}

async function startDatabase(): Promise<Database> {
  const id = (
    await command("docker", [
      "run", "--detach", "--rm", "--publish", "127.0.0.1::5432",
      "--env", `POSTGRES_PASSWORD=${databasePassword}`, postgresImage,
    ])
  ).trim();
  const mapping = (await command("docker", ["port", id, "5432/tcp"])).split("\n")[0] ?? "";
  const port = Number(mapping.split(":").at(-1));
  if (!Number.isInteger(port)) {
    throw new Error(`docker port named no host port for ${id}: "${mapping}"`);
  }
  for (let attempt = 0; attempt < 60; attempt += 1) {
    const ready = await command("docker", ["exec", id, "pg_isready", "-h", "127.0.0.1", "-U", "postgres"]).then(() => true, () => false);
    if (ready) {
      return { id, port, jdbcUrl: `jdbc:postgresql://127.0.0.1:${port}/postgres` };
    }
    await delay(1000);
  }
  throw new Error(`The PostgreSQL container ${id} did not accept connections within 60 seconds.`);
}

function classPath(): string {
  return `${join(stage, "app.jar")}${delimiter}${join(stage, "libs", "*")}`;
}

async function startApplication(keys: KeySet, postgres: Database, flagFile: string): Promise<Application> {
  const port = await freePort();
  const args = ["-cp", classPath(), "dev.kore.bff.ApplicationKt", `--server.port=${port}`, `--undercurrent.flags.state-file=${flagFile}`];
  const child = spawn("java", args, {
    env: {
      PATH: process.env["PATH"] ?? "",
      JAVA_HOME: process.env["JAVA_HOME"] ?? "",
      [issuerSetting]: keys.uri,
      [keySetSetting]: `${keys.uri}/jwks`,
      [subjectsSetting]: senderSubject,
      SPRING_DATASOURCE_URL: postgres.jdbcUrl,
      SPRING_DATASOURCE_USERNAME: "postgres",
      SPRING_DATASOURCE_PASSWORD: databasePassword,
    },
    stdio: ["ignore", "pipe", "pipe"],
  });
  let output = "";
  const keep = (chunk: Buffer) => {
    output = (output + chunk.toString("utf8")).slice(-8000);
  };
  child.stdout?.on("data", keep);
  child.stderr?.on("data", keep);
  const base = `http://127.0.0.1:${port}`;
  const deadline = Date.now() + startSeconds * 1000;
  while (Date.now() < deadline) {
    if (child.exitCode !== null) {
      throw new Error(`The BFF stopped with exit code ${child.exitCode} before it answered. Its last output:\n${output}`);
    }
    const status = await fetch(`${base}/actuator/health`).then((response) => response.status, () => 0);
    if (status === 200) {
      return { base, child };
    }
    await delay(1000);
  }
  child.kill("SIGTERM");
  throw new Error(`The BFF did not answer ${base}/actuator/health within ${startSeconds} seconds. Its last output:\n${output}`);
}

function started(): { base: string; issuer: string; key: Key; database: Database } {
  if (app === undefined || keySet === undefined || database === undefined) {
    throw new Error("The BFF is not running: the suite did not start it in beforeAll.");
  }
  return { base: app.base, issuer: keySet.uri, key: keySet.key, database };
}

function laneRecord(fields: { name: string; goal: string; observedAt?: string }) {
  const observedAt = fields.observedAt ?? "2026-12-27T10:00:00Z";
  return {
    schemaVersion: 1,
    observedAt,
    name: fields.name,
    goal: fields.goal,
    now: "Waiting for the next run.",
    lastActivityAt: observedAt,
    blockers: [],
    asks: [],
    pulls: [],
    writers: [],
    bench: [],
  };
}

function postLane(token: string, record: object): Promise<Response> {
  return fetch(`${started().base}${lanesPath}`, {
    method: "POST",
    redirect: "manual",
    headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
    body: JSON.stringify(record),
  });
}

async function recordCount(subjectKey: string): Promise<number> {
  const output = await command("docker", [
    "exec", started().database.id, "psql", "-U", "postgres", "-d", "postgres",
    "-v", "ON_ERROR_STOP=1", "-tA", "-c", `SELECT count(*) FROM record WHERE subjectKey = '${subjectKey}'`,
  ]);
  return Number(output.trim());
}

async function expectOwnTokenAccepted(): Promise<void> {
  const response = await postLane(
    serviceAccountToken(senderSubject, [ingestAudience]),
    laneRecord({ name: ownRow, goal: "Check the sign-in path." }),
  );
  expect(response.status).toBe(acceptedStatusCode);
}

function postingOf(workflow: string) {
  return {
    audiences: [...workflow.matchAll(/audience=([a-z0-9-]+)/g)].map((match) => match[1] ?? ""),
    route: /COCKPIT_LANES_URL: "https:\/\/[^/"]+([^"]*)"/.exec(workflow)?.[1],
    accepted: /if \[ "\$status" != "([0-9]+)" \]/.exec(workflow)?.[1],
  };
}

test.skipIf(enabled)(
  `${issueLink} is opt-in. Set KORE_CHECK_SIGNIN_LANE_INGEST=1 to run it. The run needs the staged BFF, Docker and Java 25. The BFF must read its key set and subject settings from the names this spec names, and the staged build must hold the lane ingest that accepts a ServiceAccount token.`,
  () => undefined,
);

describe.skipIf(!enabled)(`The GitHub workflow of ${issueLink} keeps its post as before`, () => {
  test("the GitHub workflow still posts the lane record with the audience undercurrent-cockpit and expects 202", async () => {
    const workflow = await readFile(join(await findRoot(), workflowFile), "utf8");
    expect(postingOf(workflow)).toEqual({
      audiences: [githubAudience],
      route: lanesPath,
      accepted: acceptedStatus,
    });
  });
});

async function startSuite(): Promise<void> {
  stage = join(await findRoot(), stageDirectory);
  if (!existsSync(join(stage, "app.jar"))) {
    throw new Error(
      `No staged BFF at ${stage}. Run \`mise exec java@temurin-25.0.2+10.0.LTS -- ./gradlew --no-daemon stageApp\` in apps/undercurrent/bff, then run this spec again.`,
    );
  }
  keySet = await startKeySet();
  database = await startDatabase();
  const pg = { PGHOST: "127.0.0.1", PGPORT: String(database.port), PGDATABASE: "postgres", PGUSER: "postgres", PGPASSWORD: databasePassword, PGSSLMODE: "disable" };
  await command("java", ["-cp", classPath(), "dev.kore.bff.migration.MigrateKt"], pg);
  flagDirectory = await mkdtemp(join(tmpdir(), "signin-check-lane-flags-"));
  await writeFile(join(flagDirectory, "flags.json"), JSON.stringify({ [laneFlag]: true, [recordsFlag]: true }));
  app = await startApplication(keySet, database, join(flagDirectory, "flags.json"));
}

async function stopSuite(): Promise<void> {
  if (app !== undefined && app.child.exitCode === null && app.child.signalCode === null) {
    app.child.kill("SIGTERM");
    await once(app.child, "exit");
  }
  keySet?.server.close();
  if (database !== undefined) {
    await command("docker", ["stop", database.id]);
  }
  if (flagDirectory !== undefined) {
    await rm(flagDirectory, { recursive: true, force: true });
  }
}

describe.skipIf(!enabled)(issueLink, () => {
  beforeAll(startSuite, 600_000);

  afterAll(stopSuite, 120_000);

  test("accepts a post from the ServiceAccount token of the sign-in check Job, with its own audience", async () => {
    const response = await postLane(
      serviceAccountToken(senderSubject, [ingestAudience]),
      laneRecord({ name: ownRow, goal: "Check the sign-in path." }),
    );
    expect(response.status).toBe(acceptedStatusCode);
  });

  test("writes one row of its own for each post the Job makes", async () => {
    const before = await recordCount(`lane:${ownRow}`);
    const response = await postLane(
      serviceAccountToken(senderSubject, [ingestAudience]),
      laneRecord({ name: ownRow, goal: "Check the sign-in path again.", observedAt: "2026-12-27T10:05:00Z" }),
    );
    expect(response.status).toBe(acceptedStatusCode);
    expect(await recordCount(`lane:${ownRow}`)).toBe(before + 1);
  });

  test("refuses a post that names the row of a lane, so it writes and changes no lane row", async () => {
    await expectOwnTokenAccepted();
    const before = await recordCount(`lane:${laneRow}`);
    const response = await postLane(
      serviceAccountToken(senderSubject, [ingestAudience]),
      laneRecord({ name: laneRow, goal: "Take over the identity lane." }),
    );
    expect(response.status).toBe(refusedRowStatus);
    expect(await recordCount(`lane:${laneRow}`)).toBe(before);
  });

  test.each([
    ["refuses a token of another ServiceAccount of kore-signin-test", otherServiceAccountSubject, [ingestAudience]],
    ["refuses a token of the same ServiceAccount name in another namespace", otherNamespaceSubject, [ingestAudience]],
    ["refuses the Job's token with the audience of service registration", senderSubject, [registrationAudience]],
    ["refuses the Job's token with the audience of the GitHub workflow", senderSubject, [githubAudience]],
  ])("%s", async (_name, subject, audiences) => {
    await expectOwnTokenAccepted();
    const response = await postLane(
      serviceAccountToken(subject, audiences),
      laneRecord({ name: ownRow, goal: "Check the sign-in path." }),
    );
    expect(response.status).toBe(refusedTokenStatus);
  });
});
