import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { mkdir, mkdtemp, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import { parse } from "yaml";
import { expect, test } from "vitest";
import { findRoot } from "../../src/config/index.js";

const run = promisify(execFile);
const digest = (character: string) => `sha256:${character.repeat(64)}`;
const undercurrentFrontend = `ghcr.io/corekraft/undercurrent/frontend@${digest("3")}`;
const undercurrentBff = `ghcr.io/corekraft/undercurrent/bff@${digest("4")}`;
const lanesBff = `ghcr.io/corekraft/lanes/bff@${digest("5")}`;

const bffOnlyRecord = {
  metadata: { name: "lanes" },
  spec: { components: { bff: {} } },
};
const noComponentsRecord = { metadata: { name: "delivery-probe" }, spec: {} };
const twoImageRecord = {
  metadata: { name: "undercurrent" },
  spec: { components: { frontend: {}, bff: {} } },
};

const delivery = [
  "--set-string",
  "repoURL=https://github.com/corekraft/kore.git",
  "--set-string",
  `revision=${"c".repeat(40)}`,
  "--set-string",
  "environment=local",
  "--set-json",
  `templateImages=${JSON.stringify({
    "static-frontend": {
      image: "ghcr.io/corekraft/kore/static-frontend-template",
      digest: digest("a"),
      signer: "s",
    },
    "kotlin-bff": {
      image: "ghcr.io/corekraft/kore/kotlin-bff-template",
      digest: digest("b"),
      signer: "s",
    },
  })}`,
  "--set-string",
  "ingress.platformDomain=kore.internal",
  "--set-string",
  "ingress.gatewayClassName=agentgateway",
  "--set-json",
  `appImages=${JSON.stringify({
    undercurrent: { frontend: undercurrentFrontend, bff: undercurrentBff },
    lanes: { bff: lanesBff },
  })}`,
];

type Parameter = { name: string; value: string };

async function renderDelivery(...set: string[]): Promise<string> {
  const root = await findRoot();
  const { stdout } = await run("helm", [
    "template",
    "golden-path-delivery",
    join(root, "infra/charts/golden-path-delivery"),
    ...delivery,
    ...set,
  ]);
  return stdout;
}

function parameterBlock(rendered: string, first: RegExp): string {
  const lines = rendered.split("\n");
  const start = lines.findIndex((line) => first.test(line));
  const bff = lines.findIndex(
    (line, index) => index > start && /^\s+- name: bff\.image$/.test(line),
  );
  if (start < 0 || bff < 0) {
    throw new Error(
      "the ApplicationSet has no frontend entry or no bff.image entry",
    );
  }
  return lines.slice(start, bff + 2).join("\n");
}

async function argoRender(block: string, record: object): Promise<Parameter[]> {
  const { parameters } = parse(`parameters:\n${block}`) as {
    parameters: Parameter[];
  };
  const dir = await mkdtemp(join(tmpdir(), "argo-render-"));
  await mkdir(join(dir, "templates"));
  await writeFile(
    join(dir, "Chart.yaml"),
    "apiVersion: v2\nname: argo-render\nversion: 0.1.0\n",
  );
  await writeFile(
    join(dir, "templates", "strings.yaml"),
    '{{- $out := list }}{{- range .Values.strings }}{{- $out = append $out (tpl . $.Values.record) }}{{- end }}{{ toJson (dict "strings" $out) }}\n',
  );
  const values = join(dir, "values.yaml");
  await writeFile(
    values,
    JSON.stringify({
      strings: parameters.flatMap(({ name, value }) => [name, value]),
      record,
    }),
  );
  const { stdout } = await run("helm", [
    "template",
    "argo-render",
    dir,
    "--values",
    values,
  ]);
  const json = stdout.split("\n").find((line) => line.startsWith("{"));
  if (json === undefined) {
    throw new Error("the template did not render the parameters");
  }
  const { strings } = JSON.parse(json) as { strings: string[] };
  return parameters.map((_, index) => ({
    name: strings[2 * index]!,
    value: strings[2 * index + 1]!,
  }));
}

const valueOf = (parameters: Parameter[], name: string) =>
  parameters.find((parameter) => parameter.name === name)?.value;

test("the frontend entry of a bff-only record renders as hasFrontend false, and its bff entry renders the locked bff image", async () => {
  const declared = await renderDelivery("--set", "componentDeclarations=true");
  const block = parameterBlock(declared, /^\s+- name: '\{\{ if and/);

  const rendered = await argoRender(block, bffOnlyRecord);

  expect(valueOf(rendered, "hasFrontend")).toBe("false");
  expect(rendered.map((parameter) => parameter.name)).not.toContain(
    "frontend.image",
  );
  expect(valueOf(rendered, "bff.image")).toBe(lanesBff);
});

test("the frontend entry of a two-image record renders as frontend.image with its frontend reference, and its bff entry renders its locked bff image", async () => {
  const declared = await renderDelivery("--set", "componentDeclarations=true");
  const block = parameterBlock(declared, /^\s+- name: '\{\{ if and/);

  const rendered = await argoRender(block, twoImageRecord);

  expect(valueOf(rendered, "frontend.image")).toBe(undercurrentFrontend);
  expect(rendered.map((parameter) => parameter.name)).not.toContain(
    "hasFrontend",
  );
  expect(valueOf(rendered, "bff.image")).toBe(undercurrentBff);
});

test("a record with no components block keeps frontend.image and is not named hasFrontend", async () => {
  const declared = await renderDelivery("--set", "componentDeclarations=true");
  const block = parameterBlock(declared, /^\s+- name: '\{\{ if and/);

  const rendered = await argoRender(block, noComponentsRecord);

  expect(rendered.map((parameter) => parameter.name)).toContain(
    "frontend.image",
  );
  expect(rendered.map((parameter) => parameter.name)).not.toContain(
    "hasFrontend",
  );
});

test("the two-image record renders the same parameters as before the declaration existed, byte for byte", async () => {
  const before = await renderDelivery();
  const after = await renderDelivery("--set", "componentDeclarations=true");

  const renderedBefore = await argoRender(
    parameterBlock(before, /^\s+- name: frontend\.image$/),
    twoImageRecord,
  );
  const renderedAfter = await argoRender(
    parameterBlock(after, /^\s+- name: '\{\{ if and/),
    twoImageRecord,
  );

  assert.deepEqual(renderedAfter, renderedBefore);
});
