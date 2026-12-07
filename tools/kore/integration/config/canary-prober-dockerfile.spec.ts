import assert from "node:assert/strict";
import { readFile, stat } from "node:fs/promises";
import { join } from "node:path";
import { test } from "vitest";
import { findRoot } from "../../src/config/index.js";

async function dockerfile(): Promise<string> {
  return readFile(
    join(await findRoot(), "images/canary-prober/Dockerfile"),
    "utf8",
  );
}

async function stages(): Promise<string[]> {
  return (await dockerfile())
    .split(/^(?=FROM )/m)
    .filter((part) => part.startsWith("FROM "));
}

test("the runtime stage is the debug-nonroot variant of the distroless Node image pinned by digest, so /busybox/cat and /busybox/ls are present for the log reader", async () => {
  const final = (await stages()).at(-1) ?? "";
  assert.match(
    final,
    /^FROM gcr\.io\/distroless\/nodejs26-debian13:debug-nonroot@sha256:5cb95b0342806c5026f69d3893f43650fd11443e656cdba135480e620d1f1222$/m,
  );
});

test("the runtime stage runs as the numeric non-root user the distroless base defines", async () => {
  const final = (await stages()).at(-1) ?? "";
  assert.match(final, /^USER 65532:65532$/m);
});

test("every stage is pinned by digest, builder stages included", async () => {
  for (const from of await stages()) {
    assert.match(
      from.split("\n")[0] ?? "",
      /^FROM \S+@sha256:[0-9a-f]{64}( AS \w+)?$/,
    );
  }
});

test("the runtime stage runs nothing at build time, so it installs no package and adds no shell of its own", async () => {
  const final = (await stages()).at(-1) ?? "";
  assert.doesNotMatch(final, /^RUN /m);
  assert.doesNotMatch(final, /\b(apk|apt|apt-get|dnf|yum|microdnf|zypper)\b/);
  assert.doesNotMatch(final, /\b(pip|npm|yarn|pnpm)\s+(install|add|ci)\b/);
});

test("the entrypoint is the distroless node binary running the canary prober's CronJob entry point, so no job arguments are needed", async () => {
  const final = (await stages()).at(-1) ?? "";
  assert.match(
    final,
    /^ENTRYPOINT \["\/nodejs\/bin\/node", "\/app\/dist\/src\/cluster\/canary-prober-main\.js"\]$/m,
  );
  assert.doesNotMatch(final, /^CMD /m);
});

test("the entrypoint names a program that exists in the source tree the image compiles", async () => {
  const root = await findRoot();
  await stat(join(root, "tools/kore/src/cluster/canary-prober-main.ts"));
});

test("the program is compiled in a builder stage and only its output reaches the runtime stage", async () => {
  const text = await dockerfile();
  assert.match(text, /^FROM node:[^@\s]+@sha256:[0-9a-f]{64} AS program$/m);
  assert.match(text, /^RUN npm ci --ignore-scripts \\$/m);
  assert.match(text, /^ {4}&& npm run build$/m);
  const final = (await stages()).at(-1) ?? "";
  assert.match(
    final,
    /^COPY --from=program \/src\/dist\/src \/app\/dist\/src$/m,
  );
});

test("the image carries no pg_dump, no age and no PostgreSQL libraries, since the prober only calls the Service page", async () => {
  const text = await dockerfile();
  assert.doesNotMatch(text, /\bpg_dump\b|\bage\b|postgres/);
  assert.doesNotMatch(text, /AS libraries/);
});

test("the image links its source repository", async () => {
  const final = (await stages()).at(-1) ?? "";
  assert.match(
    final,
    /^LABEL org\.opencontainers\.image\.source="https:\/\/github\.com\/corekraft\/kore"$/m,
  );
});

test("the context ignores everything but the program's build inputs", async () => {
  const ignore = await readFile(
    join(await findRoot(), "images/canary-prober/Dockerfile.dockerignore"),
    "utf8",
  );
  assert.match(ignore, /^\*$/m);
  assert.match(ignore, /^!package\.json$/m);
  assert.match(ignore, /^!package-lock\.json$/m);
  assert.match(ignore, /^!tsconfig\.json$/m);
  assert.match(ignore, /^!src\/\*\*$/m);
  assert.match(ignore, /^!integration\/\*\*$/m);
});

test("the runtime base the Dockerfile pins is recorded in the version catalog at the same digest", async () => {
  const final = (await stages()).at(-1) ?? "";
  const from = /^FROM (\S+)$/m.exec(final)?.[1] ?? "";
  const versions = await readFile(
    join(await findRoot(), "infra/catalog/versions.yaml"),
    "utf8",
  );
  assert.ok(from.length > 0, "the runtime stage has a FROM reference");
  assert.ok(versions.includes(`"canary-prober-runtime": "${from}"`));
});

test("the canary-prober Dockerfile is linted by the hadolint task beside the other Dockerfiles", async () => {
  const mise = await readFile(join(await findRoot(), ".mise.toml"), "utf8");
  assert.match(mise, /hadolint [^"\n]*images\/canary-prober\/Dockerfile/);
});
