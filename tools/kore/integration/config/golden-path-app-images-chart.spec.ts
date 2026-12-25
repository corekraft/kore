import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { promisify } from "node:util";
import { test } from "vitest";
import { findRoot } from "../../src/config/index.js";

const run = promisify(execFile);
const frontendTemplate = `ghcr.io/corekraft/kore/static-frontend-template@sha256:${"a".repeat(64)}`;
const bffTemplate = `ghcr.io/corekraft/kore/kotlin-bff-template@sha256:${"b".repeat(64)}`;
const frontendApp = `ghcr.io/corekraft/undercurrent/frontend@sha256:${"c".repeat(64)}`;
const bffApp = `ghcr.io/corekraft/undercurrent/bff@sha256:${"d".repeat(64)}`;
const authFrontend = `ghcr.io/corekraft/auth/frontend@sha256:${"e".repeat(64)}`;
const authBff = `ghcr.io/corekraft/auth/bff@sha256:${"f".repeat(64)}`;
const revision = "c".repeat(40);
const lockEntries = JSON.stringify({
  "static-frontend": {
    image: "ghcr.io/corekraft/kore/static-frontend-template",
    digest: `sha256:${"a".repeat(64)}`,
    signer: "s",
  },
  "kotlin-bff": {
    image: "ghcr.io/corekraft/kore/kotlin-bff-template",
    digest: `sha256:${"b".repeat(64)}`,
    signer: "s",
  },
});

async function delivery(...extra: string[]): Promise<string> {
  const root = await findRoot();
  const { stdout } = await run("helm", [
    "template",
    "golden-path-delivery",
    join(root, "infra/charts/golden-path-delivery"),
    "--set-string",
    "repoURL=https://github.com/corekraft/kore.git",
    "--set-string",
    `revision=${revision}`,
    "--set-string",
    "environment=local",
    "--set-json",
    `templateImages=${lockEntries}`,
    "--set-string",
    "ingress.platformDomain=kore.internal",
    "--set-string",
    "ingress.gatewayClassName=agentgateway",
    ...extra,
  ]);
  return stdout;
}

async function failure(promise: Promise<unknown>): Promise<string> {
  try {
    await promise;
  } catch (error) {
    if (error instanceof Error && "stderr" in error) {
      return String(error.stderr);
    }
    throw error;
  }
  return assert.fail("expected the render to fail");
}

async function applicationSet(...extra: string[]): Promise<string> {
  const docs = (await delivery(...extra)).split("\n---\n");
  return docs.find((doc) => /^kind: ApplicationSet$/m.test(doc))!;
}

const withAppImages = (value: unknown) => [
  "--set-json",
  `appImages=${JSON.stringify(value)}`,
];

const undercurrent = {
  undercurrent: { frontend: frontendApp, bff: bffApp },
};

const imageValue = (name: "frontend" | "bff", set: string): string =>
  new RegExp(`- name: ${name}\\.image\\n\\s+value: (.*)`).exec(set)![1]!;

test("with no appImages the delivery renders byte-identical to its golden render, so the chart changes nothing until a caller passes the value", async () => {
  const rendered = await delivery("--set-json", 'heldServices=["lanes"]');
  const golden = await readFile(
    join(
      await findRoot(),
      "tools/kore/integration/config/fixtures/golden-path-delivery-default.golden.yaml",
    ),
    "utf8",
  );
  assert.equal(rendered.trimEnd(), golden.trimEnd());
});

test("a Service in appImages gets its own frontend and bff references, chosen by a Go template condition on its name", async () => {
  const set = await applicationSet(...withAppImages(undercurrent));
  assert.equal(
    imageValue("frontend", set),
    `"{{ if eq .metadata.name \\"undercurrent\\" }}${frontendApp}{{ else }}${frontendTemplate}{{ end }}"`,
  );
  assert.equal(
    imageValue("bff", set),
    `"{{ if eq .metadata.name \\"undercurrent\\" }}${bffApp}{{ else }}${bffTemplate}{{ end }}"`,
  );
});

test("a Service not in appImages keeps both template references, so only the listed Service changes", async () => {
  const set = await applicationSet(...withAppImages(undercurrent));
  assert.ok(set.includes(`{{ else }}${frontendTemplate}{{ end }}"`));
  assert.ok(set.includes(`{{ else }}${bffTemplate}{{ end }}"`));
});

test("two Services in appImages each get their own references, and any other Service keeps the templates", async () => {
  const set = await applicationSet(
    ...withAppImages({
      ...undercurrent,
      auth: { frontend: authFrontend, bff: authBff },
    }),
  );
  assert.equal(
    imageValue("frontend", set),
    `"{{ if eq .metadata.name \\"undercurrent\\" }}${frontendApp}{{ else }}{{ if eq .metadata.name \\"auth\\" }}${authFrontend}{{ else }}${frontendTemplate}{{ end }}{{ end }}"`,
  );
  assert.equal(
    imageValue("bff", set),
    `"{{ if eq .metadata.name \\"undercurrent\\" }}${bffApp}{{ else }}{{ if eq .metadata.name \\"auth\\" }}${authBff}{{ else }}${bffTemplate}{{ end }}{{ end }}"`,
  );
});

test("the schema refuses a tag in a Service's image reference, so a tag never reaches the cluster", async () => {
  const message = await failure(
    delivery(
      ...withAppImages({
        undercurrent: {
          frontend: "ghcr.io/corekraft/undercurrent/frontend:1.0.0",
          bff: bffApp,
        },
      }),
    ),
  );
  assert.match(
    message,
    /\/appImages\/undercurrent\/frontend.*does not match pattern/,
  );
});

test("the schema refuses an appImages entry with one component only, so no Service is half-released", async () => {
  const message = await failure(
    delivery(...withAppImages({ undercurrent: { frontend: frontendApp } })),
  );
  assert.match(message, /\/appImages\/undercurrent.*missing property 'bff'/);
});

test("with appImages set, no rendered field changes except the two image values of the listed Service", async () => {
  const strip = (set: string) =>
    set.replace(
      /(- name: (?:frontend|bff)\.image\n\s+value: ).*\n/g,
      "$1<image>\n",
    );
  const without = await delivery();
  const withImages = await delivery(...withAppImages(undercurrent));
  assert.notEqual(withImages, without);
  assert.equal(strip(withImages), strip(without));
});
