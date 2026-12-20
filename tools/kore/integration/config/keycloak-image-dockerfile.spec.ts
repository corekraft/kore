import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { test } from "vitest";
import { findRoot, loadRepository } from "../../src/config/index.js";

async function dockerfile(): Promise<string> {
  return readFile(join(await findRoot(), "images/keycloak/Dockerfile"), "utf8");
}

async function keycloakServerImage(): Promise<string> {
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

test("the base is the keycloak-server entry of the approved images, tag and digest alike", async () => {
  const image = await keycloakServerImage();
  const text = await dockerfile();
  assert.deepEqual(
    text.match(/^FROM .+$/gm),
    [`FROM ${image}`],
    "the Dockerfile has one FROM line, and it equals the keycloak-server entry",
  );
});

test("the jar is copied from the build context into the providers folder of Keycloak", async () => {
  const text = await dockerfile();
  assert.match(text, /^COPY session-mapper\.jar \/opt\/keycloak\/providers\/$/m);
});

test("the build step runs kc.sh build after the copy, so Keycloak reads the provider at build time", async () => {
  const text = await dockerfile();
  const copy = text.search(/^COPY session-mapper\.jar /m);
  const build = text.search(/^RUN \/opt\/keycloak\/bin\/kc\.sh build$/m);
  assert.notEqual(copy, -1, "the Dockerfile copies the jar");
  assert.notEqual(build, -1, "the Dockerfile runs /opt/keycloak/bin/kc.sh build");
  assert.ok(build > copy, "the build step comes after the copy");
});

test("the image keeps a shell, since kc.sh is a bash script: no distroless base is named", async () => {
  const text = await dockerfile();
  assert.doesNotMatch(text, /distroless/);
});

test("the build context admits only the session mapper jar", async () => {
  const ignore = await readFile(
    join(await findRoot(), "images/keycloak/Dockerfile.dockerignore"),
    "utf8",
  );
  assert.match(ignore, /^\*$/m);
  assert.match(ignore, /^!session-mapper\.jar$/m);
});

test("the keycloakVersion of the session mapper build equals the tag of the keycloak-server entry", async () => {
  const image = await keycloakServerImage();
  const tag = image.split("@")[0]!.split(":").at(-1);
  const gradle = await readFile(
    join(await findRoot(), "images/keycloak/session-mapper/build.gradle.kts"),
    "utf8",
  );
  const version = /^val keycloakVersion = "([^"]+)"$/m.exec(gradle)?.[1];
  assert.ok(
    version,
    "images/keycloak/session-mapper/build.gradle.kts names no keycloakVersion value",
  );
  assert.equal(
    version,
    tag,
    "keycloakVersion and the tag of the keycloak-server entry move together in one change",
  );
});

test("the Dockerfile labels the image with the repository URL right after the FROM line, so GHCR links the package to corekraft/kore", async () => {
  const text = await dockerfile();
  const label = text.search(
    /^LABEL org\.opencontainers\.image\.source="https:\/\/github\.com\/corekraft\/kore"$/m,
  );
  const from = text.search(/^FROM .+$/m);
  assert.notEqual(
    label,
    -1,
    'images/keycloak/Dockerfile has no LABEL org.opencontainers.image.source="https://github.com/corekraft/kore". Add it after the FROM line, as images/kore-backup/Dockerfile does',
  );
  assert.ok(label > from, "the LABEL line comes after the FROM line");
});

test("the Keycloak Dockerfile is linted by the hadolint task beside the other Dockerfiles", async () => {
  const mise = await readFile(join(await findRoot(), ".mise.toml"), "utf8");
  assert.match(mise, /hadolint [^"\n]*images\/keycloak\/Dockerfile/);
});
