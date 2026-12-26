import assert from "node:assert/strict";
import { readFile, readdir } from "node:fs/promises";
import { join } from "node:path";
import { test } from "vitest";
import { findRoot } from "../../src/config/index.js";

const SERVER_IMAGE =
  "quay.io/keycloak/keycloak:26.8.4@sha256:d6fa62cdbf02f731d58ecc23d26dc90d3696a7bd839d6452189ad19b454bb165";
const OPERATOR_IMAGE =
  "quay.io/keycloak/keycloak-operator:26.8.4@sha256:0463b4a4ec9ffe2b153a665e4ed9289cbd7f04dff3388125dbc64f6ec6fbbae7";

const PRE_UPDATE_VERSION = "26.8.2";

async function read(path: string): Promise<string> {
  return readFile(join(await findRoot(), path), "utf8");
}

async function readJson(path: string): Promise<unknown> {
  return JSON.parse(await read(path));
}

function pins(images: { operator: string; server: string }) {
  return {
    operator: { image: images.operator },
    keycloak: { image: images.server },
  };
}

test("the approved list pins the Keycloak server to 26.8.4 by digest", async () => {
  const approved = (await readJson("infra/catalog/approved-images.yaml")) as {
    images: { name: string; image: string }[];
  };
  const server = approved.images.filter(
    (entry) => entry.name === "keycloak-server",
  );
  assert.deepEqual(
    server.map((entry) => entry.image),
    [SERVER_IMAGE],
  );
});

test("the approved list pins the Keycloak operator to 26.8.4 by digest", async () => {
  const approved = (await readJson("infra/catalog/approved-images.yaml")) as {
    images: { name: string; image: string }[];
  };
  const operator = approved.images.filter(
    (entry) => entry.name === "keycloak-operator",
  );
  assert.deepEqual(
    operator.map((entry) => entry.image),
    [OPERATOR_IMAGE],
  );
});

test("the approved list holds no 26.8.2 entry, because the previous digests are written in the pull request body", async () => {
  const text = await read("infra/catalog/approved-images.yaml");
  assert.equal(text.includes(PRE_UPDATE_VERSION), false);
});

test("the catalog pins the keycloak-operator component to 26.8.4", async () => {
  const text = await read("infra/catalog/versions.yaml");
  assert.match(text, /^\s+"keycloak-operator": "26\.8\.4",$/m);
  assert.equal(text.includes(PRE_UPDATE_VERSION), false);
});

test("the Keycloak image is built from the 26.8.4 server digest", async () => {
  const text = await read("images/keycloak/Dockerfile");
  assert.deepEqual(text.match(/^FROM .+$/gm), [`FROM ${SERVER_IMAGE}`]);
});

test("the session mapper builds against Keycloak 26.8.4", async () => {
  const gradle = await read("images/keycloak/session-mapper/build.gradle.kts");
  assert.match(gradle, /^val keycloakVersion = "26\.8\.4"$/m);
});

test("the session mapper lockfile resolves only Keycloak 26.8.4 artifacts", async () => {
  const lock = await read("images/keycloak/session-mapper/gradle.lockfile");
  const keycloak = lock
    .split("\n")
    .filter((line) => line.startsWith("org.keycloak:"));
  assert.ok(keycloak.length > 0, "the lockfile lists Keycloak artifacts");
  for (const line of keycloak) {
    assert.match(line, /:26\.8\.4=/, line);
  }
});

test("the session mapper verification data holds a checksum for each Keycloak 26.8.4 artifact the lockfile resolves", async () => {
  const lock = await read("images/keycloak/session-mapper/gradle.lockfile");
  const xml = await read(
    "images/keycloak/session-mapper/gradle/verification-metadata.xml",
  );
  const artifacts = lock
    .split("\n")
    .filter((line) => /^org\.keycloak:[^:]+:26\.8\.4=/.test(line))
    .map((line) => line.split("=")[0]!.split(":"));
  assert.ok(
    artifacts.length > 0,
    "the lockfile lists Keycloak 26.8.4 artifacts",
  );
  for (const [group, name, version] of artifacts) {
    assert.ok(
      xml.includes(
        `<component group="${group}" name="${name}" version="${version}">`,
      ),
      `${group}:${name}:${version} has no checksum entry`,
    );
  }
});

test("the common overlay pins the operator and the server to 26.8.4 by digest", async () => {
  assert.deepEqual(
    await readJson("infra/environments/common/values/keycloak-operator.yaml"),
    pins({ operator: OPERATOR_IMAGE, server: SERVER_IMAGE }),
  );
});

test.each(["managed-example", "nonprod", "prod", "vps"])(
  "the %s mirror overlay rewrites the operator and the server to their mirror names at 26.8.4",
  async (environment) => {
    assert.deepEqual(
      await readJson(
        `infra/environments/${environment}/values/mirror/keycloak-operator.yaml`,
      ),
      pins({
        operator:
          "ghcr.io/corekraft/kore/mirror/keycloak-operator:26.8.4@sha256:0463b4a4ec9ffe2b153a665e4ed9289cbd7f04dff3388125dbc64f6ec6fbbae7",
        server:
          "ghcr.io/corekraft/kore/mirror/keycloak-server:26.8.4@sha256:d6fa62cdbf02f731d58ecc23d26dc90d3696a7bd839d6452189ad19b454bb165",
      }),
    );
  },
);

test("the operator chart names no 26.8.2 version, and its operator template names only 26.8.4", async () => {
  const chart = join(await findRoot(), "infra/charts/keycloak-operator");
  const files = [
    join(chart, "Chart.yaml"),
    join(chart, "templates/operator.yaml"),
  ];
  for (const file of files) {
    const text = await readFile(file, "utf8");
    assert.equal(text.includes(PRE_UPDATE_VERSION), false, file);
  }
  const operator = await readFile(
    join(chart, "templates/operator.yaml"),
    "utf8",
  );
  assert.deepEqual([...new Set(operator.match(/26\.8\.\d+/g))].sort(), [
    "26.8.4",
  ]);
});

const KEPT_PREVIOUS_CHECKSUMS = [
  "images/keycloak/session-mapper/gradle/verification-metadata.xml",
];

test("no file in the infra or images folder names 26.8.2, except the verification data that keeps the previous checksums", async () => {
  const root = await findRoot();
  const offenders: string[] = [];
  for (const folder of ["infra", "images"]) {
    const files = await readdir(join(root, folder), {
      recursive: true,
    });
    for (const file of files) {
      const path = `${folder}/${file}`;
      if (KEPT_PREVIOUS_CHECKSUMS.includes(path)) {
        continue;
      }
      if (!/\.(yaml|yml|json|kts|xml|lockfile|md|Dockerfile)$/.test(file)) {
        continue;
      }
      const text = await readFile(join(root, folder, file), "utf8").catch(
        () => "",
      );
      if (text.includes(PRE_UPDATE_VERSION)) {
        offenders.push(path);
      }
    }
  }
  assert.deepEqual(offenders, []);
});
