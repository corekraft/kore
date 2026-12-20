import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { test } from "vitest";
import { findRoot } from "../../src/config/index.js";

const JAR_INSTALL = "Install Java for the session mapper jar";
const JAR_BUILD = "Build the session mapper jar with pinned Gradle and Java";
const IMAGE = "Build, push, sign and verify the Keycloak image";
const LOCK = "Write the Keycloak image lock";
const VERIFY = "Verify every Keycloak lock entry";

async function workflow(): Promise<string> {
  return readFile(
    join(await findRoot(), ".github/workflows/release.yaml"),
    "utf8",
  );
}

function job(text: string, name: string): string {
  const start = text.indexOf(`\n  ${name}:\n`);
  assert.ok(start >= 0, `release.yaml has a job named ${name}`);
  const rest = text.slice(start + 1);
  const next = /\n  [a-z-]+:\n/.exec(rest.slice(1));
  return next ? rest.slice(0, next.index + 1) : rest;
}

function step(release: string, heading: string): string {
  const start = release.indexOf(`- name: ${heading}`);
  assert.ok(
    start >= 0,
    `the release job has a step named "${heading}". Add it under steps:`,
  );
  const next = release.slice(start + 1).search(/\n {6}- /);
  return next < 0
    ? release.slice(start)
    : release.slice(start, start + 1 + next);
}

test("the release job builds the session mapper jar with pinned Java and Gradle through mise, before it builds the Keycloak image", async () => {
  const release = job(await workflow(), "release");
  const install = step(release, JAR_INSTALL);
  assert.ok(install.includes("mise install java@temurin-25.0.2+10.0.LTS"));
  const build = step(release, JAR_BUILD);
  assert.ok(
    build.includes(
      "mise exec java@temurin-25.0.2+10.0.LTS gradle@9.9.1 -- gradle --no-daemon -p images/keycloak/session-mapper jar",
    ),
    "the jar step runs Gradle's jar task under the pinned Java and Gradle",
  );
  assert.ok(
    release.indexOf(`- name: ${JAR_BUILD}`) <
      release.indexOf(`- name: ${IMAGE}`),
    "the jar is built before the image step",
  );
});

test("the Keycloak image is built from a context that holds the copied jar, with its own Dockerfile, pushed and recorded by digest", async () => {
  const release = job(await workflow(), "release");
  const build = step(release, IMAGE);
  assert.match(build, /KEYCLOAK_IMAGE: ghcr\.io\/corekraft\/kore\/keycloak/);
  assert.match(
    build,
    /cp images\/keycloak\/session-mapper\/build\/libs\/keycloak-session-mapper\.jar "\$KEYCLOAK_CONTEXT\/session-mapper\.jar"/,
  );
  assert.match(
    build,
    /docker build --file images\/keycloak\/Dockerfile --tag "\$KEYCLOAK_IMAGE:\$TAG" "\$KEYCLOAK_CONTEXT"/,
  );
  assert.match(build, /docker push "\$KEYCLOAK_IMAGE:\$TAG"/);
  assert.match(
    build,
    /echo "KEYCLOAK_DIGEST=\$KEYCLOAK_DIGEST" >> "\$GITHUB_ENV"/,
  );
});

test("the Keycloak image is signed and verified by its digest, never by its tag, against the one release identity", async () => {
  const release = job(await workflow(), "release");
  const build = step(release, IMAGE);
  assert.match(
    build,
    /cosign sign --yes "\$\{KEYCLOAK_IMAGE\}@\$\{KEYCLOAK_DIGEST\}"/,
  );
  assert.match(
    build,
    /cosign verify \\\n\s+--certificate-identity "\$IDENTITY" \\\n\s+--certificate-oidc-issuer "\$ISSUER" \\\n\s+"\$\{KEYCLOAK_IMAGE\}@\$\{KEYCLOAK_DIGEST\}"/,
  );
  assert.doesNotMatch(build, /cosign (sign|verify)[^\n]*:\$TAG/);
});

test("the release identity is the release workflow at the tag, and no step that signs the Keycloak image names a branch", async () => {
  const text = await workflow();
  const release = job(text, "release");
  assert.match(
    release,
    /IDENTITY: https:\/\/github\.com\/corekraft\/kore\/\.github\/workflows\/release\.yaml@refs\/tags\/\$\{\{ github\.ref_name \}\}/,
  );
  const signing = [
    step(release, IMAGE),
    step(release, LOCK),
    step(release, VERIFY),
    job(text, "attach-keycloak-image-lock"),
  ].join("\n");
  assert.doesNotMatch(signing, /refs\/heads/);
});

test("the Keycloak image job runs on a release tag only, and so does its attach job", async () => {
  const text = await workflow();
  const release = job(text, "release");
  assert.match(release, /\n {4}if: github\.ref_type == 'tag'\n/);
  const attach = job(text, "attach-keycloak-image-lock");
  assert.match(attach, /needs: release/);
  assert.match(attach, /\n {4}if: github\.ref_type == 'tag'\n/);
});

test("the Keycloak lock is its own file, names one image by digest and the one release signer, and is verified entry by entry before upload", async () => {
  const release = job(await workflow(), "release");
  const write = step(release, LOCK);
  assert.match(write, /keycloak-image\.lock\.json/);
  assert.match(write, /authorizedSigners: \[\$signer\]/);
  assert.match(
    write,
    /keycloak: \{image: \$image, digest: \$digest, signer: \$signer\}/,
  );
  assert.doesNotMatch(write, /backstage|static-frontend|kotlin-bff|kore-backup/);
  const verify = step(release, VERIFY);
  assert.match(verify, /cosign verify/);
  assert.match(verify, /--certificate-oidc-issuer "\$ISSUER"/);
  const upload = release.indexOf("name: keycloak-image.lock.json");
  assert.ok(
    release.indexOf(`- name: ${LOCK}`) < release.indexOf(`- name: ${VERIFY}`) &&
      release.indexOf(`- name: ${VERIFY}`) < upload,
    "the lock is written, then verified, then uploaded",
  );
});

test("a separate job attaches the Keycloak lock with only the write-assets scope and never replaces a different one", async () => {
  const attach = job(await workflow(), "attach-keycloak-image-lock");
  assert.match(attach, /permissions:\n\s+contents: write\n\s+env:/);
  assert.doesNotMatch(attach, /id-token|packages:/);
  assert.match(attach, /name: keycloak-image\.lock\.json/);
  assert.match(attach, /gh release upload "\$TAG" keycloak-image\.lock\.json/);
  assert.match(attach, /cmp published\/keycloak-image\.lock\.json/);
  assert.match(attach, /refusing to replace it/);
});

test("every action the release workflow uses is pinned by a full commit digest, not by a tag", async () => {
  const uses = [...(await workflow()).matchAll(/uses: (\S+)/g)].map(
    (match) => match[1],
  );
  assert.ok(uses.length > 0, "the release workflow uses at least one action");
  for (const reference of uses) {
    assert.match(
      reference!,
      /@[0-9a-f]{40}$/,
      `${reference} is pinned by a full digest. Replace its tag with the commit digest`,
    );
  }
});
