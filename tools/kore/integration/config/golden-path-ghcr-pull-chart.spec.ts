import { execFile } from "node:child_process";
import { join } from "node:path";
import { promisify } from "node:util";
import { expect, test } from "vitest";
import { findRoot } from "../../src/config/index.js";

const run = promisify(execFile);
const lockEntries = JSON.stringify({
  "static-frontend": {
    image: "ghcr.io/corekraft/kore/static-frontend-template",
    digest: `sha256:${"a".repeat(64)}`,
  },
  "kotlin-bff": {
    image: "ghcr.io/corekraft/kore/kotlin-bff-template",
    digest: `sha256:${"b".repeat(64)}`,
  },
});
const appImages = JSON.stringify({
  auth: {
    frontend: `registry.local:5000/auth/frontend@sha256:${"1".repeat(64)}`,
    bff: `registry.local:5000/auth/bff@sha256:${"2".repeat(64)}`,
  },
});
const fixtures = "tools/kore/integration/config/fixtures";
const release = `${fixtures}/service-release-frontend-and-bff.json`;
const frontendDigest = `sha256:${"0123456789abcdef".repeat(4)}`;
const bffDigest = `sha256:${"fedcba9876543210".repeat(4)}`;

async function helm(chart: string, extra: string[], ...set: string[]) {
  const root = await findRoot();
  const { stdout } = await run("helm", [
    "template",
    chart,
    join(root, "infra/charts", chart),
    ...extra,
    ...set,
  ]);
  return stdout.split("\n---\n").filter((doc) => /^kind:/m.test(doc));
}

const delivery = (...set: string[]) =>
  helm(
    "golden-path-delivery",
    [],
    "--set",
    "repoURL=https://github.com/corekraft/kore.git",
    "--set",
    `revision=${"c".repeat(40)}`,
    "--set",
    "environment=nonprod",
    "--set-string",
    "registryAddress=registry.kore.internal:5000",
    "--set-json",
    `templateImages=${lockEntries}`,
    "--set",
    "appDelivery=true",
    ...set,
  );

async function workload(withRelease: boolean, ...set: string[]) {
  const root = await findRoot();
  return helm(
    "golden-path-workload",
    withRelease ? ["-f", join(root, release)] : [],
    "--set",
    "service=auth",
    "--set",
    "frontend.image=ghcr.io/corekraft/kore/static-frontend-template@sha256:" +
      "a".repeat(64),
    "--set",
    "bff.image=ghcr.io/corekraft/kore/kotlin-bff-template@sha256:" +
      "b".repeat(64),
    ...set,
  );
}

test("with app-image-ghcr-pull on the ApplicationSet passes each Application the ghcr.io repository of its service, so the pod image is ghcr.io/corekraft/<service>/<component>@<digest>", async () => {
  const [applicationSet] = await delivery("--set", "appImageGhcrPull=true");
  expect(applicationSet).toContain(
    "- name: releaseRepository\n              value: 'ghcr.io/corekraft/{{ .metadata.name }}'",
  );
  expect(applicationSet).toContain(
    '- name: appImageGhcrPull\n              value: "true"',
  );
  expect(applicationSet).not.toContain("registry.kore.internal:5000/corekraft");
});

test("with app-image-ghcr-pull on the ApplicationSet sets no pull secret, even when the environment has app images", async () => {
  const [applicationSet] = await delivery(
    "--set",
    "appImageGhcrPull=true",
    "--set",
    "appImagePullSecret=kore-registry",
    "--set-json",
    `appImages=${appImages}`,
  );
  expect(applicationSet).not.toContain("imagePullSecret");
});

test("with app-image-ghcr-pull off the ApplicationSet passes the registry repository and no ghcr parameter", async () => {
  const [applicationSet] = await delivery();
  expect(applicationSet).toContain(
    "value: 'registry.kore.internal:5000/corekraft/{{ .metadata.name }}'",
  );
  expect(applicationSet).not.toContain("appImageGhcrPull");
  expect(applicationSet).not.toContain("ghcr.io/corekraft/{{");
});

test("app-image-ghcr-pull on without app-delivery fails the render and names appDelivery", async () => {
  await expect(
    helm(
      "golden-path-delivery",
      [],
      "--set",
      "repoURL=https://github.com/corekraft/kore.git",
      "--set",
      `revision=${"c".repeat(40)}`,
      "--set-json",
      `templateImages=${lockEntries}`,
      "--set",
      "appImageGhcrPull=true",
    ),
  ).rejects.toThrow(/appImageGhcrPull needs appDelivery/);
});

test("the workload deploys the ghcr.io digest of each component and names no pull secret while app-image-ghcr-pull is on", async () => {
  const docs = (
    await workload(
      true,
      "--set",
      "appImageGhcrPull=true",
      "--set",
      "releaseRepository=ghcr.io/corekraft/auth",
    )
  ).join("\n");
  expect(docs).toContain(
    `image: "ghcr.io/corekraft/auth/frontend@${frontendDigest}"`,
  );
  expect(docs).toContain(`image: "ghcr.io/corekraft/auth/bff@${bffDigest}"`);
  expect(docs).not.toContain("imagePullSecrets");
});

test("the workload fails the render when app-image-ghcr-pull is on and the service has no release file, so the template image is never the fallback", async () => {
  await expect(
    workload(
      false,
      "--set",
      "appImageGhcrPull=true",
      "--set",
      "releaseRepository=ghcr.io/corekraft/auth",
    ),
  ).rejects.toThrow(/appImageGhcrPull needs a release file/);
});

test("the workload with app-image-ghcr-pull off renders the template image when there is no release, as before", async () => {
  const docs = (await workload(false)).join("\n");
  expect(docs).toContain("static-frontend-template@sha256:");
});
