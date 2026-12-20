import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { randomBytes } from "node:crypto";
import { copyFile, mkdtemp, readFile, rm, stat } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import { afterAll, test } from "vitest";
import { findRoot, loadRepository } from "../../src/config/index.js";

const run = promisify(execFile);

const JAR = "images/keycloak/session-mapper/build/libs/keycloak-session-mapper.jar";
const DOCKERFILE = "images/keycloak/Dockerfile";
const MAPPER_SERVICE = "META-INF/services/org.keycloak.protocol.ProtocolMapper";
const MAPPER_CLASS = "dev.kore.sessionmapper.SessionClaimMapper";
const PROVIDER_ID = "kore-session-claim";
const JAVA_TO_CLASS_MAJOR_OFFSET = 44;
const enabled = process.env["KORE_CHECK_KEYCLOAK_IMAGE"] === "1";

test.skipIf(enabled)(
  "the Keycloak image proof is opt-in: set KORE_CHECK_KEYCLOAK_IMAGE=1 (needs the built session mapper jar, Gradle, Java and Docker)",
  () => undefined,
);

type Started = {
  image: string;
  url: string;
  container: string;
  context: string;
  password: string;
};

let starting: Promise<Started> | undefined;

async function keycloakImage(): Promise<string> {
  const repository = await loadRepository("local");
  const entry = repository.approved.images.find(
    ({ name }) => name === "keycloak-server",
  );
  assert.ok(
    entry,
    "infra/catalog/approved-images.yaml names no keycloak-server entry. Add the entry that pins quay.io/keycloak/keycloak by tag and digest",
  );
  return entry.image;
}

async function jarFile(): Promise<string> {
  const path = join(await findRoot(), JAR);
  try {
    await stat(path);
  } catch {
    throw new Error(
      `No session mapper jar at ${JAR}. Run \`mise run test-integration-keycloak-image\`, which builds it with Gradle before this spec runs.`,
    );
  }
  return path;
}

async function jarEntry(name: string): Promise<Buffer> {
  const { stdout } = await run("unzip", ["-p", await jarFile(), name], {
    encoding: "buffer",
    maxBuffer: 1 << 24,
  });
  return stdout;
}

async function jarClassNames(): Promise<string[]> {
  const { stdout } = await run("unzip", ["-Z1", await jarFile()]);
  return stdout.split("\n").filter((name) => name.endsWith(".class"));
}

async function jarClassMajor(): Promise<number> {
  let highest = 0;
  for (const name of await jarClassNames()) {
    highest = Math.max(highest, (await jarEntry(name)).readUInt16BE(6));
  }
  return highest;
}

async function imageJavaRelease(image: string): Promise<number> {
  const { stderr } = await run("docker", [
    "run",
    "--rm",
    "--entrypoint",
    "java",
    image,
    "-version",
  ]);
  const release = /version "(\d+)/.exec(stderr)?.[1];
  assert.ok(release, `java -version in ${image} printed no version: ${stderr}`);
  return Number(release);
}

async function serverUrl(container: string): Promise<string> {
  const { stdout } = await run("docker", ["port", container, "8080"]);
  const port = /:(\d+)\s*$/m.exec(stdout)?.[1];
  assert.ok(port, `docker port printed no host port for ${container}: ${stdout}`);
  return `http://127.0.0.1:${port}`;
}

async function waitForRealm(url: string): Promise<void> {
  for (let attempt = 0; attempt < 120; attempt += 1) {
    const ready = await fetch(`${url}/realms/master`).then(
      (response) => response.ok,
      () => false,
    );
    if (ready) {
      return;
    }
    await new Promise((resolve) => setTimeout(resolve, 2000));
  }
  throw new Error(`Keycloak at ${url} did not serve /realms/master in time`);
}

async function adminToken(url: string, password: string): Promise<string> {
  const response = await fetch(`${url}/realms/master/protocol/openid-connect/token`, {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      grant_type: "password",
      client_id: "admin-cli",
      username: "admin",
      password,
    }),
  });
  const body: unknown = await response.json();
  const token = isRecord(body) ? body.access_token : undefined;
  assert.ok(
    typeof token === "string" && token.length > 0,
    "the admin token request returned no access token",
  );
  return token;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

async function providerIds(url: string, password: string): Promise<string[]> {
  const token = await adminToken(url, password);
  const response = await fetch(`${url}/admin/serverinfo`, {
    headers: { authorization: `Bearer ${token}` },
  });
  assert.equal(response.status, 200, "GET /admin/serverinfo returns 200");
  const info: unknown = await response.json();
  const spis = isRecord(info) && isRecord(info.providers) ? info.providers : {};
  const mapperSpi = spis["protocol-mapper"];
  const mappers = isRecord(mapperSpi) ? mapperSpi.providers : undefined;
  return isRecord(mappers) ? Object.keys(mappers) : [];
}

async function startImage(): Promise<Started> {
  const root = await findRoot();
  const image = `kore-keycloak-proof:${randomBytes(6).toString("hex")}`;
  const container = `kore-keycloak-proof-${randomBytes(6).toString("hex")}`;
  const context = await mkdtemp(join(tmpdir(), "kore-keycloak-context-"));
  await copyFile(await jarFile(), join(context, "session-mapper.jar"));
  await run(
    "docker",
    ["build", "-f", join(root, DOCKERFILE), "-t", image, context],
    { maxBuffer: 1 << 26 },
  ).catch((error: { stderr?: string }) => {
    throw new Error(
      `docker build of ${DOCKERFILE} failed. The session mapper jar may not load on the Keycloak image: ${error.stderr ?? ""}`,
    );
  });
  const password = randomBytes(12).toString("hex");
  await run("docker", [
    "run",
    "-d",
    "--name",
    container,
    "-p",
    "127.0.0.1::8080",
    "-e",
    "KC_BOOTSTRAP_ADMIN_USERNAME=admin",
    "-e",
    `KC_BOOTSTRAP_ADMIN_PASSWORD=${password}`,
    image,
    "start-dev",
  ]);
  const url = await serverUrl(container);
  await waitForRealm(url);
  return { image, url, container, context, password };
}

function server(): Promise<Started> {
  starting ??= startImage();
  return starting;
}

afterAll(async () => {
  if (!starting) {
    return;
  }
  const started = await starting.catch(() => undefined);
  if (!started) {
    return;
  }
  await run("docker", ["rm", "-f", started.container]).catch(() => undefined);
  await run("docker", ["rmi", "-f", started.image]).catch(() => undefined);
  await rm(started.context, { recursive: true, force: true });
});

test.runIf(enabled)("the jar holds the service entry that names the session claim mapper", async () => {
  const service = (await jarEntry(MAPPER_SERVICE)).toString("utf8");
  assert.ok(service.split("\n").includes(MAPPER_CLASS));
});

test.runIf(enabled)("the jar needs no newer Java than the Keycloak image runs", async () => {
  const image = await keycloakImage();
  const needed = (await jarClassMajor()) - JAVA_TO_CLASS_MAJOR_OFFSET;
  const runs = await imageJavaRelease(image);
  assert.ok(
    needed <= runs,
    `The jar's classes need Java ${needed} (class file major ${needed + JAVA_TO_CLASS_MAJOR_OFFSET}), but the Keycloak image runs Java ${runs} (class file major up to ${runs + JAVA_TO_CLASS_MAJOR_OFFSET}). The provider does not load on that image. Identity owns the Java release setting in images/keycloak/session-mapper.`,
  );
});

test.runIf(enabled)("a Keycloak started from the built image lists kore-session-claim among its protocol mappers", async () => {
  const started = await server();
  const ids = await providerIds(started.url, started.password);
  assert.ok(
    ids.includes(PROVIDER_ID),
    `the protocol mapper providers of the running server do not include ${PROVIDER_ID}. Found ${ids.length} providers.`,
  );
}, 900_000);

test.runIf(enabled)("the mise task builds the jar with Gradle before it runs this spec", async () => {
  const mise = await readFile(join(await findRoot(), ".mise.toml"), "utf8");
  const block = /^\[tasks\.test-integration-keycloak-image\]\n([\s\S]*?)(?=^\[|$(?![\s\S]))/m.exec(mise)?.[1] ?? "";
  const gradle = block.indexOf("-p images/keycloak/session-mapper jar");
  const spec = block.indexOf("test:keycloak-image");
  assert.notEqual(gradle, -1, "the task runs Gradle's jar task on the session mapper");
  assert.notEqual(spec, -1, "the task runs the test:keycloak-image script, which sets the opt-in variable");
  assert.ok(gradle < spec, "the jar build comes before the spec");
});
