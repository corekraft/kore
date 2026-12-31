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

test("the runtime stage is the nonroot distroless Node image pinned by digest, the same base the kore-backup image pins", async () => {
  const final = (await stages()).at(-1) ?? "";
  assert.match(
    final,
    /^FROM gcr\.io\/distroless\/nodejs26-debian13:nonroot@sha256:1999add58ac3e8267655ac284abb7a518edd4bc39c2d41fa77beb50844421661$/m,
  );
});

test("the program builder is the Node 26.15.1 Trixie image pinned by digest", async () => {
  const text = await dockerfile();
  assert.match(
    text,
    /^FROM node:26\.15\.1-trixie@sha256:92161bd46fb90ae229ff170d73c37f231bb152f52d2264b72b8ac5d00c760f21 AS program$/m,
  );
});

test("the runtime stage runs as the numeric non-root user the distroless base defines", async () => {
  const final = (await stages()).at(-1) ?? "";
  assert.match(final, /^USER 65532:65532$/m);
});

test("the runtime stage carries no shell: the debug variant is not used and no shell path is named", async () => {
  const text = await dockerfile();
  assert.doesNotMatch(text, /debug/);
  const final = (await stages()).at(-1) ?? "";
  assert.doesNotMatch(final, /\b(sh|bash|ash|busybox|dash)\b/);
  assert.doesNotMatch(final, /^(CMD|ENTRYPOINT) \[?"?\/?(bin\/)?(sh|bash)/m);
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

test("the log reader's cat and ls are copied from the trixie builder into the stage, and no other program is", async () => {
  const text = await dockerfile();
  assert.match(text, /install -m 0755 \/usr\/bin\/cat \/stage\/usr\/bin\/cat/);
  assert.match(text, /install -m 0755 \/usr\/bin\/ls \/stage\/usr\/bin\/ls/);
  assert.doesNotMatch(text, /install -m 0755 \/usr\/bin\/(?!cat |ls )/);
});

test("the builder sets pipefail before the RUN that pipes ldd into the library copy, so a failed ldd fails the build", async () => {
  const text = await dockerfile();
  assert.match(
    text,
    /^SHELL \["\/bin\/bash", "-o", "pipefail", "-c"\]\nRUN set -eux; \\$/m,
  );
});

test("cat and ls take their shared libraries from the builder, and the stage never copies glibc, which the distroless base already carries", async () => {
  const text = await dockerfile();
  assert.match(text, /ldd \/usr\/bin\/cat \/usr\/bin\/ls/);
  assert.ok(
    text.includes("libc\\|libm\\|libpthread\\|libdl\\|libresolv\\|libgcc_s"),
    "the copy filter names the glibc libraries it leaves out",
  );
  assert.match(text, /xargs -I\{\} cp -L \{\} \/stage\/usr\/lib\/x86_64-linux-gnu\//);
});

test("the runtime stage takes the stage's cat, ls and libraries, and puts /usr/bin on its PATH", async () => {
  const final = (await stages()).at(-1) ?? "";
  assert.match(final, /^COPY --from=program \/stage\/ \/$/m);
  assert.match(final, /^ENV PATH=\/usr\/bin:\/bin$/m);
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

test("the image context leaves out spec files after the includes", async () => {
  const root = await findRoot();
  const ignore = await readFile(
    join(root, "images/canary-prober/Dockerfile.dockerignore"),
    "utf8",
  );
  const lines = ignore.split("\n");
  const exclusion = lines.indexOf("**/*.spec.ts");
  assert.ok(exclusion >= 0, "the context names the spec pattern");
  assert.ok(
    exclusion > lines.lastIndexOf("!src/**") &&
      exclusion > lines.lastIndexOf("!integration/**"),
    "the spec exclusion comes after the includes",
  );
});

test("the lane specs stay in the source tree", async () => {
  const root = await findRoot();
  await stat(
    join(root, "tools/kore/src/testing/signin-test-user-lane-check.spec.ts"),
  );
  await stat(
    join(root, "tools/kore/src/testing/signin-test-user-lane-contract.spec.ts"),
  );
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
