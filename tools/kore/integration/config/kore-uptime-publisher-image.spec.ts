import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { test } from "vitest";
import { findRoot } from "../../src/config/index.js";

const releaseWorkflow = async (): Promise<string> =>
  readFile(join(await findRoot(), ".github/workflows/release.yaml"), "utf8");

const dockerfile = async (): Promise<string> =>
  readFile(
    join(await findRoot(), "images/uptime-publisher/Dockerfile"),
    "utf8",
  );

test("the release builds the uptime publisher image from the harness build context, pushes it, and signs and verifies it by digest", async () => {
  const workflow = await releaseWorkflow();
  assert.match(
    workflow,
    /KORE_UPTIME_PUBLISHER_IMAGE: ghcr\.io\/corekraft\/kore\/kore-uptime-publisher/,
  );
  assert.match(
    workflow,
    /docker build --file images\/uptime-publisher\/Dockerfile --tag "\$KORE_UPTIME_PUBLISHER_IMAGE:\$TAG" tools\/harness/,
  );
  assert.match(workflow, /docker push "\$KORE_UPTIME_PUBLISHER_IMAGE:\$TAG"/);
  assert.match(
    workflow,
    /mise exec -- cosign sign --yes "\$\{KORE_UPTIME_PUBLISHER_IMAGE\}@\$\{KORE_UPTIME_PUBLISHER_DIGEST\}"/,
  );
  assert.match(
    workflow,
    /mise exec -- cosign verify \\\n\s+--certificate-identity "\$IDENTITY" \\\n\s+--certificate-oidc-issuer "\$ISSUER" \\\n\s+"\$\{KORE_UPTIME_PUBLISHER_IMAGE\}@\$\{KORE_UPTIME_PUBLISHER_DIGEST\}"/,
  );
});

test("the release writes the uptime publisher image lock, verifies each of its entries, and uploads the lock as an artifact", async () => {
  const workflow = await releaseWorkflow();
  assert.match(workflow, /> kore-uptime-publisher-image\.lock\.json/);
  assert.match(
    workflow,
    /"kore-uptime-publisher": \{image: \$image, digest: \$digest, signer: \$signer\}/,
  );
  assert.match(
    workflow,
    /jq -r '\.entries\[\] \| "\\\(\.image\)@\\\(\.digest\)"' kore-uptime-publisher-image\.lock\.json/,
  );
  assert.match(
    workflow,
    /name: kore-uptime-publisher-image\.lock\.json\n\s+path: kore-uptime-publisher-image\.lock\.json/,
  );
});

test("the release attaches the uptime publisher lock to the tag's release, and refuses to replace a different published lock", async () => {
  const workflow = await releaseWorkflow();
  assert.match(workflow, /\n {2}attach-kore-uptime-publisher-lock:\n/);
  assert.match(
    workflow,
    /gh release upload "\$TAG" kore-uptime-publisher-image\.lock\.json/,
  );
  assert.match(
    workflow,
    /release \$TAG already has a different kore-uptime-publisher-image\.lock\.json; refusing to replace it/,
  );
});

test("the uptime publisher image runs the harness cockpit uptime subcommand as its entrypoint, with its arguments appended", async () => {
  const text = await dockerfile();
  assert.match(
    text,
    /^ENTRYPOINT \["\/nodejs\/bin\/node", "\/app\/harness\.mjs", "cockpit", "uptime"\]$/m,
  );
});

test("the uptime publisher image holds no secret: its Dockerfile sets no ARG and no ENV, so a token arrives only at run time", async () => {
  const text = await dockerfile();
  assert.doesNotMatch(text, /^ARG\b/m);
  assert.doesNotMatch(text, /^ENV\b/m);
});

test("the uptime publisher build context excludes every file that is not the harness source", async () => {
  const ignore = await readFile(
    join(await findRoot(), "images/uptime-publisher/Dockerfile.dockerignore"),
    "utf8",
  );
  const lines = ignore.split("\n").map((line) => line.trim());
  assert.equal(lines[0], "*");
  assert.doesNotMatch(ignore, /!\.env|!\.kore|!.*\.pem/);
});

test("the runtime stage is the nonroot distroless Node image that the canary prober uses, runs as the numeric non-root user, and runs nothing at build time", async () => {
  const text = await dockerfile();
  const final = text.slice(text.lastIndexOf("\nFROM ") + 1);
  assert.match(
    final,
    /^FROM gcr\.io\/distroless\/nodejs26-debian13:nonroot@sha256:1999add58ac3e8267655ac284abb7a518edd4bc39c2d41fa77beb50844421661$/m,
  );
  assert.match(final, /^USER 65532:65532$/m);
  assert.doesNotMatch(final, /^RUN /m);
});

test("the build stage is the Node 26.15.1 Trixie image pinned by digest", async () => {
  assert.match(
    await dockerfile(),
    /^FROM node:26\.15\.1-trixie@sha256:92161bd46fb90ae229ff170d73c37f231bb152f52d2264b72b8ac5d00c760f21 AS program$/m,
  );
});

test("the uptime publisher Dockerfile pins each base image by digest", async () => {
  const froms = (await dockerfile())
    .split("\n")
    .filter((line) => line.startsWith("FROM "));
  assert.equal(froms.length, 2);
  for (const from of froms) {
    assert.match(from, /@sha256:[0-9a-f]{64}/);
  }
});
