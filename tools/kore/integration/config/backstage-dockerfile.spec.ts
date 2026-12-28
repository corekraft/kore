import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { test } from "vitest";
import { findRoot } from "../../src/config/index.js";

async function stages(): Promise<string[]> {
  const text = await readFile(
    join(await findRoot(), "images/backstage/Dockerfile"),
    "utf8",
  );
  return text.split(/^(?=FROM )/m).filter((part) => part.startsWith("FROM "));
}

test("the runtime stage is a distroless image pinned by digest, run as non-root", async () => {
  const final = (await stages()).at(-1) ?? "";
  assert.match(
    final,
    /^FROM gcr\.io\/distroless\/nodejs26-debian13:nonroot@sha256:1999add58ac3e8267655ac284abb7a518edd4bc39c2d41fa77beb50844421661$/m,
  );
  assert.match(final, /^USER 65532:65532$/m);
  assert.match(final, /^CMD \["src\/index\.js"\]$/m);
});

test("the build stage is the Node 26.15.1 Alpine image pinned by digest, and the runtime stage copies from it", async () => {
  const [build, final] = await stages();
  assert.match(
    build ?? "",
    /^FROM node:26\.15\.1-alpine3\.24@sha256:dd6f241b9c59c6b93629e3b597f4581a834bce342b9834a68cd6cb264abe113f AS build$/m,
  );
  assert.match(final ?? "", /^COPY --from=build /m);
});

test("the runtime and build bases are recorded in the version catalog at the same digests", async () => {
  const versions = await readFile(
    join(await findRoot(), "infra/catalog/versions.yaml"),
    "utf8",
  );
  assert.ok(
    versions.includes(
      '"backstage-runtime": "gcr.io/distroless/nodejs26-debian13:nonroot@sha256:1999add58ac3e8267655ac284abb7a518edd4bc39c2d41fa77beb50844421661"',
    ),
  );
  assert.ok(
    versions.includes(
      '"backstage-build": "node:26.15.1-alpine3.24@sha256:dd6f241b9c59c6b93629e3b597f4581a834bce342b9834a68cd6cb264abe113f"',
    ),
  );
});

test("the runtime stage adds no shell and runs nothing", async () => {
  const final = (await stages()).at(-1) ?? "";
  assert.doesNotMatch(final, /^RUN /m);
  assert.doesNotMatch(final, /\b(sh|bash|ash|busybox)\b/);
  assert.doesNotMatch(final, /^(CMD|ENTRYPOINT) \[?"?\/?(bin\/)?(sh|bash)/m);
});
