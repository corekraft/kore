import { execFile, spawn, type ChildProcess } from "node:child_process";
import { generateKeyPairSync, sign, type KeyObject } from "node:crypto";
import { existsSync } from "node:fs";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { createServer as createHttpServer, type IncomingMessage, type Server } from "node:http";
import { createServer as createNetServer, type AddressInfo } from "node:net";
import { once } from "node:events";
import { tmpdir } from "node:os";
import { delimiter, join } from "node:path";
import { promisify } from "node:util";
import { afterAll, beforeAll, describe, expect, test } from "vitest";
import { findRoot } from "../../../src/config/index.js";

const run = promisify(execFile);

const enabled = process.env["KORE_CHECK_SIGNIN_TEST_WRITE_REFUSAL"] === "1";
const postgresImage =
  "ghcr.io/cloudnative-pg/postgresql:17.4@sha256:3c0ba08ea353c9705a755c113e4ae395be76553e0ed68076e5410cb09b9d17d9";
const databasePassword = "test-only-database-password";
const clientId = "golden-path";
const clientSecret = "test-only-secret-value";
const writeHeader = "X-Undercurrent-Write";
const stageDirectory = "apps/undercurrent/bff/build/image/app";
const startSeconds = 120;
const tile = { x: 3, y: 4, color: "#336699" };

type Code = { nonce: string; preferredUsername?: string };
type Key = { privateKey: KeyObject; jwk: Record<string, unknown> };
type Issuer = { uri: string; server: Server };
type Database = { id: string; port: number; jdbcUrl: string };
type Application = { base: string; child: ChildProcess };

let stage = "";
let flagDirectory: string | undefined;
let issuer: Issuer | undefined;
let database: Database | undefined;
let app: Application | undefined;

const delay = (milliseconds: number) => new Promise<void>((resolve) => setTimeout(resolve, milliseconds));

async function command(file: string, args: string[], env: Record<string, string> = {}) {
  const { stdout } = await run(file, args, { env: { ...process.env, ...env }, maxBuffer: 16 * 1024 * 1024 });
  return stdout;
}

async function readText(request: IncomingMessage): Promise<string> {
  const chunks: Buffer[] = [];
  for await (const chunk of request) {
    chunks.push(Buffer.from(chunk));
  }
  return Buffer.concat(chunks).toString("utf8");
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

function tokenFor(key: Key, uri: string, form: URLSearchParams) {
  const code = JSON.parse(Buffer.from(form.get("code") ?? "", "base64url").toString("utf8")) as Code;
  const now = Math.floor(Date.now() / 1000);
  const claims = {
    iss: uri,
    sub: "signin-test-subject",
    aud: clientId,
    iat: now,
    exp: now + 300,
    auth_time: now,
    nonce: code.nonce,
    ...(code.preferredUsername === undefined ? {} : { preferred_username: code.preferredUsername }),
  };
  return {
    access_token: "test-only-access-token",
    token_type: "Bearer",
    expires_in: 300,
    id_token: signJwt(key, claims),
  };
}

function answerIssuer(key: Key, uri: string, method: string | undefined, path: string, body: string) {
  if (method === "GET" && path === "/.well-known/openid-configuration") {
    return {
      status: 200,
      body: {
        issuer: uri,
        authorization_endpoint: `${uri}/authorize`,
        token_endpoint: `${uri}/token`,
        jwks_uri: `${uri}/jwks`,
        response_types_supported: ["code"],
        subject_types_supported: ["public"],
        id_token_signing_alg_values_supported: ["RS256"],
      },
    };
  }
  if (method === "GET" && path === "/jwks") {
    return { status: 200, body: { keys: [key.jwk] } };
  }
  if (method === "POST" && path === "/token") {
    return { status: 200, body: tokenFor(key, uri, new URLSearchParams(body)) };
  }
  return { status: 404, body: { error: "not_found" } };
}

async function startIssuer(): Promise<Issuer> {
  const { privateKey, publicKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
  const key: Key = {
    privateKey,
    jwk: { ...publicKey.export({ format: "jwk" }), kid: "signin-test", alg: "RS256", use: "sig" },
  };
  const server = createHttpServer((request, response) => {
    void (async () => {
      try {
        const uri = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
        const path = new URL(request.url ?? "/", uri).pathname;
        const reply = answerIssuer(key, uri, request.method, path, await readText(request));
        response.writeHead(reply.status, { "content-type": "application/json" });
        response.end(JSON.stringify(reply.body));
      } catch (failure) {
        response.writeHead(500).end(String(failure));
      }
    })();
  });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  return { uri: `http://127.0.0.1:${(server.address() as AddressInfo).port}`, server };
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
    throw new Error(`docker port named no host port for ${id}: "${mapping}". Check that Docker publishes port 5432 for the PostgreSQL image, then run this spec again.`);
  }
  for (let attempt = 0; attempt < 60; attempt += 1) {
    const ready = await command("docker", ["exec", id, "pg_isready", "-h", "127.0.0.1", "-U", "postgres"]).then(() => true, () => false);
    if (ready) {
      return { id, port, jdbcUrl: `jdbc:postgresql://127.0.0.1:${port}/postgres` };
    }
    await delay(1000);
  }
  throw new Error(`The PostgreSQL container ${id} did not accept connections within 60 seconds. Check that Docker can pull and start the PostgreSQL image, then run this spec again.`);
}

function classPath(): string {
  return `${join(stage, "app.jar")}${delimiter}${join(stage, "libs", "*")}`;
}

async function startApplication(issuerUri: string, postgres: Database, flagFile: string): Promise<Application> {
  const port = await freePort();
  const args = ["-cp", classPath(), "dev.kore.bff.ApplicationKt", `--server.port=${port}`, `--undercurrent.flags.state-file=${flagFile}`];
  const child = spawn("java", args, {
    env: {
      PATH: process.env["PATH"] ?? "",
      JAVA_HOME: process.env["JAVA_HOME"] ?? "",
      GOLDEN_PATH_SIGNIN: "true",
      GOLDEN_PATH_BFF_SHARED_SESSION: "true",
      OIDC_ISSUER_URI: issuerUri,
      OIDC_CLIENT_ID: clientId,
      OIDC_CLIENT_SECRET: clientSecret,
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
      throw new Error(`The BFF stopped with exit code ${child.exitCode} before it answered. Its last output:\n${output}\nFix the cause in that output, rebuild the staged BFF with stageApp, then run this spec again.`);
    }
    const status = await fetch(`${base}/actuator/health`).then((response) => response.status, () => 0);
    if (status === 200) {
      return { base, child };
    }
    await delay(1000);
  }
  child.kill("SIGTERM");
  throw new Error(`The BFF did not answer ${base}/actuator/health within ${startSeconds} seconds. Its last output:\n${output}\nCheck that Java 25 runs the staged BFF, then run this spec again.`);
}

function running(): Application {
  if (app === undefined) {
    throw new Error("The BFF is not running: the suite did not start it in beforeAll.");
  }
  return app;
}

function sessionOf(response: Response): string | undefined {
  const line = response.headers.getSetCookie().find((cookie) => cookie.startsWith("SESSION="));
  return line?.slice("SESSION=".length).split(";")[0];
}

function redirectTarget(response: Response): string {
  const location = response.headers.get("location");
  if (response.status !== 302 || location === null) {
    throw new Error(`Expected a 302 with a Location, got ${response.status}. Check that the BFF runs with GOLDEN_PATH_SIGNIN=true.`);
  }
  return location;
}

async function signIn(preferredUsername?: string): Promise<string> {
  const base = running().base;
  const start = await fetch(`${base}/oauth2/authorization/golden-path`, { redirect: "manual" });
  const authorization = new URL(redirectTarget(start));
  const code: Code = {
    nonce: authorization.searchParams.get("nonce") ?? "",
    ...(preferredUsername === undefined ? {} : { preferredUsername }),
  };
  const callback = new URL(`${base}/login/oauth2/code/golden-path`);
  callback.searchParams.set("code", Buffer.from(JSON.stringify(code)).toString("base64url"));
  callback.searchParams.set("state", authorization.searchParams.get("state") ?? "");
  const cookie = sessionOf(start) ?? "";
  const back = await fetch(callback, { redirect: "manual", headers: { cookie: `SESSION=${cookie}` } });
  redirectTarget(back);
  return sessionOf(back) ?? cookie;
}

async function readBoard(cookie: string): Promise<string> {
  const response = await fetch(`${running().base}/api/tiles`, { redirect: "manual", headers: { cookie: `SESSION=${cookie}` } });
  return `${response.status} ${await response.text()}`;
}

function writeTile(cookie: string): Promise<Response> {
  return fetch(`${running().base}/api/tiles`, {
    method: "POST",
    redirect: "manual",
    headers: { cookie: `SESSION=${cookie}`, "content-type": "application/json", [writeHeader]: "1" },
    body: JSON.stringify(tile),
  });
}

test.skipIf(enabled)(
  "The write refusal of the temporary sign-in user is opt-in. Set KORE_CHECK_SIGNIN_TEST_WRITE_REFUSAL=1 to run it. The run needs the staged BFF, Docker and Java 25. The BFF must read its flag file from the start property undercurrent.flags.state-file.",
  () => undefined,
);

describe.skipIf(!enabled)(
  "[Undercurrent refuses each write of the temporary sign-in user of the page check](https://github.com/corekraft/kore/issues/9230)",
  () => {
    beforeAll(async () => {
      stage = join(await findRoot(), stageDirectory);
      if (!existsSync(join(stage, "app.jar"))) {
        throw new Error(
          `No staged BFF at ${stage}. Run \`mise exec java@temurin-25.0.2+10.0.LTS -- ./gradlew --no-daemon stageApp\` in apps/undercurrent/bff, then run this spec again.`,
        );
      }
      issuer = await startIssuer();
      database = await startDatabase();
      const pg = { PGHOST: "127.0.0.1", PGPORT: String(database.port), PGDATABASE: "postgres", PGUSER: "postgres", PGPASSWORD: databasePassword, PGSSLMODE: "disable" };
      await command("java", ["-cp", classPath(), "dev.kore.bff.migration.MigrateKt"], pg);
      flagDirectory = await mkdtemp(join(tmpdir(), "signin-test-flags-"));
      await writeFile(join(flagDirectory, "flags.json"), JSON.stringify({ "undercurrent.signin-test-read-only": true }));
      app = await startApplication(issuer.uri, database, join(flagDirectory, "flags.json"));
    }, 600_000);

    afterAll(async () => {
      if (app !== undefined && app.child.exitCode === null && app.child.signalCode === null) {
        app.child.kill("SIGTERM");
        await once(app.child, "exit");
      }
      issuer?.server.close();
      if (database !== undefined) {
        await command("docker", ["stop", database.id]);
      }
      if (flagDirectory !== undefined) {
        await rm(flagDirectory, { recursive: true, force: true });
      }
    }, 120_000);

    test.each([
      { description: "whose user name starts with kore-signin-test-", userName: "kore-signin-test-probe" },
      { description: "with no user name" },
      { description: "with an empty user name", userName: "" },
      { description: "whose user name changes the case of kore-signin-test-", userName: "Kore-Signin-Test-probe" },
    ])("refuses a write from a session $description and stores no tile", async ({ userName }) => {
      const cookie = await signIn(userName);
      const before = await readBoard(cookie);
      expect((await writeTile(cookie)).status).toBe(403);
      expect(await readBoard(cookie)).toBe(before);
    });

    test("writes from a session with another user name as before", async () => {
      const response = await writeTile(await signIn("probe-alice"));
      expect(response.status).toBe(201);
      const body = (await response.json()) as { seq?: unknown };
      expect(typeof body.seq).toBe("number");
    });

    test("writes from a session whose user name holds kore-signin-test- but does not start with it, as before", async () => {
      const response = await writeTile(await signIn("probe-kore-signin-test-bob"));
      expect(response.status).toBe(201);
    });

    test("lets a refused session read the board as before", async () => {
      const cookie = await signIn("kore-signin-test-probe");
      const response = await fetch(`${running().base}/api/tiles`, {
        redirect: "manual",
        headers: { cookie: `SESSION=${cookie}` },
      });
      expect(response.status).toBe(200);
    });
  },
);
