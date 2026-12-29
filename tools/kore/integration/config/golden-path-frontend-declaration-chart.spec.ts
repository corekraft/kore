import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { promisify } from "node:util";
import { expect, test } from "vitest";
import { findRoot } from "../../src/config/index.js";
import { withoutSourceHeaders } from "./golden-source-headers-support.js";
import {
  flagOn,
  gateways,
  internalRecord,
  namesArgs,
} from "./service-listener-sets-support.js";

const run = promisify(execFile);
const frontend = `ghcr.io/corekraft/kore/static-frontend-template@sha256:${"a".repeat(64)}`;
const bff = `ghcr.io/corekraft/kore/kotlin-bff-template@sha256:${"b".repeat(64)}`;
const issuer = "https://keycloak.kore.internal/realms/platform";
const host = "auth.acme.kore.internal";
const fixtures = "tools/kore/integration/config/fixtures";

const service = ["--set", "service=auth"];
const bffImage = ["--set", `bff.image=${bff}`];
const bothImages = [...bffImage, "--set", `frontend.image=${frontend}`];
const ingress = [
  "--set",
  `ingress.host=${host}`,
  "--set",
  "ingress.gatewayClassName=agentgateway",
  "--set",
  "ingress.issuer=kore-local-ca",
];
const signin = [
  "--set",
  "signin.enabled=true",
  "--set-string",
  `signin.issuerUri=${issuer}`,
];
const declaresNoFrontend = ["--set", "hasFrontend=false"];
const declaresFrontend = ["--set", "hasFrontend=true"];
const listenerRoutes = [
  "--set",
  "ingress.host=auth.acme.example.com",
  "--set",
  "ingress.gatewayClassName=agentgateway",
  ...gateways,
  ...namesArgs(internalRecord),
  ...flagOn,
];

async function render(chart: string, ...set: string[]): Promise<string> {
  const root = await findRoot();
  const { stdout } = await run("helm", [
    "template",
    chart,
    join(root, "infra/charts", chart),
    ...set,
  ]);
  return stdout;
}

async function failure(...set: string[]): Promise<string> {
  try {
    await render("golden-path-workload", ...set);
  } catch (error) {
    if (error instanceof Error && "stderr" in error) {
      return String(error.stderr);
    }
    throw error;
  }
  throw new Error("the render was expected to fail");
}

async function fixture(name: string): Promise<string> {
  return readFile(join(await findRoot(), fixtures, name), "utf8");
}

test("a service that declares no frontend sends every path to its bff, with no route to a frontend Service", async () => {
  const rendered = await render(
    "golden-path-workload",
    ...service,
    ...bffImage,
    ...ingress,
    ...declaresNoFrontend,
  );

  expect(rendered.match(/name: auth-bff, port: 80/g)).toHaveLength(2);
  expect(rendered).not.toContain("auth-frontend");
});

test("a service that declares no frontend, with sign-in on one ingress, renders the golden fixture", async () => {
  const rendered = await render(
    "golden-path-workload",
    ...service,
    ...bffImage,
    ...ingress,
    ...signin,
    ...declaresNoFrontend,
  );

  assert.equal(
    withoutSourceHeaders(rendered),
    withoutSourceHeaders(
      await fixture("golden-path-workload-bff-only-ingress.golden.yaml"),
    ),
  );
});

test("a service that declares no frontend, with sign-in on the listener sets, renders the golden fixture", async () => {
  const rendered = await render(
    "golden-path-workload",
    ...service,
    ...bffImage,
    ...listenerRoutes,
    ...signin,
    ...declaresNoFrontend,
  );

  assert.equal(
    withoutSourceHeaders(rendered),
    withoutSourceHeaders(
      await fixture("golden-path-workload-bff-only-listener-sets.golden.yaml"),
    ),
  );
});

test("a service that declares a frontend keeps its frontend route on the default path", async () => {
  const rendered = await render(
    "golden-path-workload",
    ...service,
    ...bothImages,
    ...ingress,
    ...declaresFrontend,
  );

  expect(rendered).toContain("name: auth-frontend, port: 80");
});

test("a service that declares no frontend is refused when it has a frontend image, and the message names frontend.image", async () => {
  const message = await failure(
    ...service,
    ...bothImages,
    ...ingress,
    ...declaresNoFrontend,
  );

  expect(message).toMatch(/declares no frontend/);
  expect(message).toMatch(/frontend\.image/);
});

test("a service that declares a frontend is refused without a frontend image, and the message names frontend.image", async () => {
  const message = await failure(
    ...service,
    ...bffImage,
    ...ingress,
    ...declaresFrontend,
  );

  expect(message).toMatch(/frontend\.image is required/);
});

test("a service that declares no frontend is refused with externalFrontend, and the message names both", async () => {
  const message = await failure(
    ...service,
    ...bffImage,
    ...ingress,
    ...declaresNoFrontend,
    "--set-json",
    'externalFrontend={"reason":"hosted on GitHub Pages"}',
  );

  expect(message).toMatch(/declares no frontend/);
  expect(message).toMatch(/externalFrontend/);
});
