import { execFile } from "node:child_process";
import { join } from "node:path";
import { promisify } from "node:util";
import { expect, test } from "vitest";
import { findRoot } from "../../src/config/index.js";

const run = promisify(execFile);
const frontend = `ghcr.io/corekraft/kore/static-frontend-template@sha256:${"a".repeat(64)}`;
const bff = `ghcr.io/corekraft/kore/kotlin-bff-template@sha256:${"b".repeat(64)}`;
const host = "auth.acme.kore.internal";
const chart = "infra/charts/golden-path-workload";
const flag = "golden-path-external-frontend";
const reason =
  "the frontend is on GitHub Pages, recorded in the service repository";
const annotation = "platform.kore.dev/external-frontend";

const bffOnly = ["--set", "service=auth", "--set", `bff.image=${bff}`];
const flagOn = ["--set", `features.${flag}=true`];
const declared = [
  "--set-json",
  `externalFrontend=${JSON.stringify({ reason })}`,
];

async function render(...set: string[]): Promise<string> {
  const root = await findRoot();
  const { stdout } = await run("helm", [
    "template",
    "golden-path-workload",
    join(root, chart),
    ...set,
  ]);
  return stdout;
}

async function refusal(...set: string[]): Promise<string> {
  try {
    await render(...set);
  } catch (error) {
    return error instanceof Error && "stderr" in error
      ? String(error.stderr)
      : String(error);
  }
  throw new Error("the render succeeded, but it should have been refused");
}

const documents = (stdout: string) =>
  stdout.split("\n---\n").filter((doc) => /^kind:/m.test(doc));

const deploymentNames = (stdout: string) =>
  documents(stdout)
    .filter((doc) => /^kind: Deployment$/m.test(doc))
    .map((doc) => /^metadata:\n  name: (.+)$/m.exec(doc)?.[1]);

test("with the flag on, a service that declares an external frontend renders no frontend Deployment and keeps its BFF", async () => {
  const rendered = await render(...flagOn, ...bffOnly, ...declared);
  expect(deploymentNames(rendered)).toEqual(["auth-bff"]);
});

test("with the flag on, the BFF of a service that declares an external frontend carries the reason as an annotation", async () => {
  const rendered = await render(...flagOn, ...bffOnly, ...declared);
  const bffDeployment = documents(rendered).find(
    (doc) =>
      /^kind: Deployment$/m.test(doc) &&
      /^metadata:\n  name: auth-bff$/m.test(doc),
  );
  expect(bffDeployment).toContain(`${annotation}: ${JSON.stringify(reason)}`);
});

test("with the flag on, a declaring service with ingress is refused, and the fix names externalFrontend, which a delivered service can remove", async () => {
  const message = await refusal(
    ...flagOn,
    ...bffOnly,
    ...declared,
    "--set",
    `ingress.host=${host}`,
    "--set",
    "ingress.gatewayClassName=agentgateway",
    "--set",
    "ingress.issuer=kore-local-ca",
  );
  expect(message).toContain(
    "externalFrontend is set and ingress is set: the route for a service whose frontend is hosted outside the cluster is not built yet, so it would send / to a frontend Service that does not render; remove externalFrontend to serve the frontend in the cluster",
  );
  expect(message).not.toContain("remove ingress");
});

test("with the flag on, a service that declares no external frontend renders its frontend and no annotation", async () => {
  const rendered = await render(
    ...flagOn,
    ...bffOnly,
    "--set",
    `frontend.image=${frontend}`,
  );
  expect(deploymentNames(rendered)).toEqual(["auth-bff", "auth-frontend"]);
  expect(rendered).not.toContain(annotation);
});

test("with the flag on, a declaration with no reason is refused before anything renders", async () => {
  const message = await refusal(
    ...flagOn,
    ...bffOnly,
    "--set-json",
    "externalFrontend={}",
  );
  expect(message).toContain("externalFrontend.reason");
});

test("with the flag on, a declaration with a blank reason is refused", async () => {
  const message = await refusal(
    ...flagOn,
    ...bffOnly,
    "--set-json",
    'externalFrontend={"reason":"   "}',
  );
  expect(message).toContain("externalFrontend.reason");
});

test("with the flag on, a declaring service whose delivery sets frontend.image renders no frontend workload, and no error", async () => {
  const rendered = await render(
    ...flagOn,
    ...bffOnly,
    "--set",
    `frontend.image=${frontend}`,
    ...declared,
  );
  expect(deploymentNames(rendered)).toEqual(["auth-bff"]);
  expect(rendered).not.toContain("auth-frontend");
});

test("with the flag off, a declaration renders the same manifests as no declaration, and no annotation", async () => {
  const declaring = await render(...bffOnly, ...declared);
  expect(declaring).toEqual(await render(...bffOnly));
  expect(declaring).not.toContain(annotation);
});

test("with the flag off, a declaration that still names a frontend image renders both Deployments, as before", async () => {
  const rendered = await render(
    ...bffOnly,
    "--set",
    `frontend.image=${frontend}`,
    ...declared,
  );
  expect(deploymentNames(rendered)).toEqual(["auth-bff", "auth-frontend"]);
});

test("with the flag off, a declaration with no reason is not refused", async () => {
  const rendered = await render(
    ...bffOnly,
    "--set-json",
    "externalFrontend={}",
  );
  expect(deploymentNames(rendered)).toEqual(["auth-bff"]);
});

test("with the flag off, a declaration with a blank reason is not refused", async () => {
  const rendered = await render(
    ...bffOnly,
    "--set-json",
    'externalFrontend={"reason":"   "}',
  );
  expect(deploymentNames(rendered)).toEqual(["auth-bff"]);
});
