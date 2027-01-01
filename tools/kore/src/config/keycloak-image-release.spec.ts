import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { test } from "vitest";
import { findRoot } from "./index.js";

const KEYCLOAK_JOB = "release";
const ATTACH_JOB = "attach-keycloak-image-lock";
const JAR_INSTALL = "Install Java and Gradle for the session mapper jar";
const JAR_BUILD = "Build the session mapper jar with pinned Gradle and Java";
const BUILD = "Build the Keycloak image";
const CHECK = "Check that the Keycloak image loads the session mapper";
const IMAGE = "Push, sign and verify the Keycloak image";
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

function step(jobText: string, heading: string): string {
  const start = jobText.indexOf(`- name: ${heading}`);
  assert.ok(
    start >= 0,
    `the job has a step named "${heading}". Add it under steps:`,
  );
  const next = jobText.slice(start + 1).search(/\n {6}- /);
  return next < 0
    ? jobText.slice(start)
    : jobText.slice(start, start + 1 + next);
}

test("the Keycloak image job builds the session mapper jar with pinned Java and Gradle through mise, before it builds the image", async () => {
  const keycloak = job(await workflow(), KEYCLOAK_JOB);
  const install = step(keycloak, JAR_INSTALL);
  assert.ok(
    install.includes("mise install java@temurin-25.0.2+10.0.LTS"),
    "the install step pins Java 25.0.2 through mise",
  );
  const build = step(keycloak, JAR_BUILD);
  assert.ok(
    build.includes(
      "mise exec java@temurin-25.0.2+10.0.LTS gradle@9.9.1 -- gradle --no-daemon -p images/keycloak/session-mapper jar",
    ),
    "the jar step runs Gradle's jar task under the pinned Java and Gradle",
  );
  assert.ok(
    keycloak.indexOf(`- name: ${JAR_BUILD}`) <
      keycloak.indexOf(`- name: ${IMAGE}`),
    "the jar is built before the image step",
  );
});

test("the Keycloak image is built from a context that holds the copied jar, with its own Dockerfile, then pushed and recorded by digest", async () => {
  const keycloak = job(await workflow(), KEYCLOAK_JOB);
  const build = step(keycloak, BUILD);
  assert.match(build, /KEYCLOAK_IMAGE: ghcr\.io\/corekraft\/kore\/keycloak/);
  assert.match(
    build,
    /cp images\/keycloak\/session-mapper\/build\/libs\/keycloak-session-mapper\.jar "\$KEYCLOAK_CONTEXT\/session-mapper\.jar"/,
  );
  assert.match(
    build,
    /docker build --file images\/keycloak\/Dockerfile --tag "\$KEYCLOAK_IMAGE:\$TAG" "\$KEYCLOAK_CONTEXT"/,
  );
  const push = step(keycloak, IMAGE);
  assert.match(push, /docker push "\$KEYCLOAK_IMAGE:\$TAG"/);
  assert.match(
    push,
    /echo "KEYCLOAK_DIGEST=\$KEYCLOAK_DIGEST" >> "\$GITHUB_ENV"/,
  );
});

test("the provider-load check runs on the built image before the Keycloak image is pushed or signed, and a failed check stops the job", async () => {
  const release = job(await workflow(), KEYCLOAK_JOB);
  const build = release.indexOf(`- name: ${BUILD}`);
  const check = release.indexOf(`- name: ${CHECK}`);
  const sign = release.indexOf(`- name: ${IMAGE}`);
  assert.ok(build >= 0 && check > build, "the check comes after the build");
  assert.ok(
    check < sign,
    "the check comes before the push, sign and verify step",
  );
  assert.match(
    step(release, CHECK),
    /run: bash images\/keycloak\/check-provider\.sh "\$KEYCLOAK_IMAGE:\$TAG"/,
  );
  assert.doesNotMatch(step(release, BUILD), /cosign|docker push/);
});

test("the provider-load check finds kore-session-claim among the protocol mappers that GET /admin/serverinfo lists, and exits 1 when it is missing", async () => {
  const script = await readFile(
    join(await findRoot(), "images/keycloak/check-provider.sh"),
    "utf8",
  );
  assert.match(script, /provider="kore-session-claim"/);
  assert.match(script, /\/admin\/serverinfo/);
  assert.match(script, /\.providers\["protocol-mapper"\]\.providers/);
  assert.match(script, /grep -qx "\$provider"/);
  assert.match(script, /exit 1/);
});

test("the Keycloak image is signed and verified by its digest, never by its tag, against the one release identity", async () => {
  const build = step(job(await workflow(), KEYCLOAK_JOB), IMAGE);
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
  const keycloak = job(text, KEYCLOAK_JOB);
  assert.match(
    keycloak,
    /IDENTITY: https:\/\/github\.com\/corekraft\/kore\/\.github\/workflows\/release\.yaml@refs\/tags\/\$\{\{ github\.ref_name \}\}/,
  );
  const signing = [keycloak, job(text, ATTACH_JOB)].join("\n");
  assert.doesNotMatch(signing, /refs\/heads/);
});

test("the Keycloak image steps run in the release job on a release tag only, and the attach job waits for the release job", async () => {
  const text = await workflow();
  const keycloak = job(text, KEYCLOAK_JOB);
  assert.match(keycloak, /\n {4}if: github\.ref_type == 'tag'\n/);
  const attach = job(text, ATTACH_JOB);
  assert.match(attach, /needs: release/);
  assert.match(
    attach,
    /\n {4}if: github\.ref_type == 'tag' && github\.event_name != 'schedule'\n/,
  );
});

test("the Keycloak image steps sit in the release job after the kore-backup image, the one job the permissions hook lets sign", async () => {
  const release = job(await workflow(), "release");
  assert.ok(
    release.indexOf(
      "- name: Build, push, sign and verify the kore-backup image",
    ) < release.indexOf(`- name: ${IMAGE}`),
    "the Keycloak image step comes after the kore-backup image step",
  );
});

test("the Keycloak lock is its own file, names one image by digest and the one release signer, and is verified entry by entry before upload", async () => {
  const keycloak = job(await workflow(), KEYCLOAK_JOB);
  const write = step(keycloak, LOCK);
  assert.match(write, /keycloak-image\.lock\.json/);
  assert.match(write, /authorizedSigners: \[\$signer\]/);
  assert.match(
    write,
    /keycloak: \{image: \$image, digest: \$digest, signer: \$signer\}/,
  );
  assert.doesNotMatch(
    write,
    /backstage|static-frontend|kotlin-bff|kore-backup/,
  );
  const verify = step(keycloak, VERIFY);
  assert.match(verify, /cosign verify/);
  assert.match(verify, /--certificate-oidc-issuer "\$ISSUER"/);
  const upload = keycloak.indexOf("name: keycloak-image.lock.json");
  assert.ok(
    keycloak.indexOf(`- name: ${LOCK}`) <
      keycloak.indexOf(`- name: ${VERIFY}`) &&
      keycloak.indexOf(`- name: ${VERIFY}`) < upload,
    "the lock is written, then verified, then uploaded",
  );
});

test("a separate job attaches the Keycloak lock with only the write-assets scope and never replaces a different one", async () => {
  const attach = job(await workflow(), ATTACH_JOB);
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

test("every image the release job builds has the source label that links its GHCR package to corekraft/kore", async () => {
  const release = job(await workflow(), KEYCLOAK_JOB);
  const root = await findRoot();
  const builds = [...release.matchAll(/docker build (.+)$/gm)].map(
    (match) => match[1]!,
  );
  assert.ok(builds.length > 0, "the release job builds at least one image");
  for (const args of builds) {
    const file = /--file (\S+)/.exec(args)?.[1];
    const context = args.trim().split(/\s+/).at(-1)!;
    const dockerfile = file ?? `${context}/Dockerfile`;
    const text = await readFile(join(root, dockerfile), "utf8");
    assert.match(
      text,
      /^LABEL org\.opencontainers\.image\.source="https:\/\/github\.com\/corekraft\/kore"$/m,
      `${dockerfile} has no LABEL org.opencontainers.image.source="https://github.com/corekraft/kore". Add it after the FROM line, so GHCR links the package to the repository`,
    );
  }
});
