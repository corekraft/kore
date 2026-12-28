import assert from "node:assert/strict";
import { readFile, stat } from "node:fs/promises";
import { join } from "node:path";
import { test } from "vitest";
import { findRoot } from "../../src/config/index.js";

async function dockerfile(): Promise<string> {
  return readFile(join(await findRoot(), "apps/secrets-api/Dockerfile"), "utf8");
}

async function stages(): Promise<string[]> {
  return (await dockerfile())
    .split(/^(?=FROM )/m)
    .filter((part) => part.startsWith("FROM "));
}

async function finalFromLine(file: string): Promise<string> {
  const text = await readFile(join(await findRoot(), file), "utf8");
  const final =
    text
      .split(/^(?=FROM )/m)
      .filter((part) => part.startsWith("FROM "))
      .at(-1) ?? "";
  return final.split("\n")[0] ?? "";
}

test("the runtime stage is the nonroot distroless Node image pinned by digest, the same base the canary prober image pins", async () => {
  const final = (await stages()).at(-1) ?? "";
  const canary = await finalFromLine("images/canary-prober/Dockerfile");
  assert.equal(final.split("\n")[0], canary);
  assert.match(
    canary,
    /^FROM gcr\.io\/distroless\/nodejs26-debian13:nonroot@sha256:[0-9a-f]{64}$/,
  );
});

test("the runtime stage runs as the numeric non-root user the distroless base defines", async () => {
  const final = (await stages()).at(-1) ?? "";
  assert.match(final, /^USER 65532:65532$/m);
});

test("the runtime stage carries no shell and runs nothing at build time", async () => {
  const final = (await stages()).at(-1) ?? "";
  assert.doesNotMatch(final, /\b(sh|bash|ash|busybox|dash)\b/);
  assert.doesNotMatch(final, /^RUN /m);
  assert.doesNotMatch(final, /\b(apk|apt|apt-get|dnf|yum|microdnf|zypper)\b/);
});

test("every stage is pinned by digest, builder stages included", async () => {
  for (const from of await stages()) {
    assert.match(
      from.split("\n")[0] ?? "",
      /^FROM \S+@sha256:[0-9a-f]{64}( AS \w+)?$/,
    );
  }
});

test("the entrypoint is the distroless node binary running the secrets API server, so no job arguments are needed", async () => {
  const final = (await stages()).at(-1) ?? "";
  assert.match(
    final,
    /^ENTRYPOINT \["\/nodejs\/bin\/node", "\/app\/dist\/secrets-server-main\.js"\]$/m,
  );
  assert.doesNotMatch(final, /^CMD /m);
});

test("the entrypoint names a program that exists in the source tree the image compiles", async () => {
  const root = await findRoot();
  await stat(join(root, "tools/kore/src/security/secrets-server-main.ts"));
});

test("the image links its source repository", async () => {
  const final = (await stages()).at(-1) ?? "";
  assert.match(
    final,
    /^LABEL org\.opencontainers\.image\.source="https:\/\/github\.com\/corekraft\/kore"$/m,
  );
});

test("the context ignores everything but the server's build inputs, which the root build context reaches through the Dockerfile's own ignore file", async () => {
  const ignore = await readFile(
    join(await findRoot(), "apps/secrets-api/Dockerfile.dockerignore"),
    "utf8",
  );
  assert.deepEqual(ignore.trimEnd().split("\n").sort(), [
    "!apps/secrets-api/package.json",
    "!apps/secrets-api/tsconfig.json",
    "!tools/kore/package-lock.json",
    "!tools/kore/package.json",
    "!tools/kore/src/security/**",
    "**",
  ]);
});

test("the secrets API Dockerfile is linted by the hadolint task beside the other Dockerfiles", async () => {
  const mise = await readFile(join(await findRoot(), ".mise.toml"), "utf8");
  assert.match(mise, /hadolint [^"\n]*apps\/secrets-api\/Dockerfile/);
});
