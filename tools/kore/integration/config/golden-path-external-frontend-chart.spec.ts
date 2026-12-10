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
const reason =
  "the frontend is on GitHub Pages, recorded in the service repository";
const annotation = "platform.kore.dev/external-frontend";

const bffOnly = ["--set", "service=auth", "--set", `bff.image=${bff}`];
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

test("a service that declares an external frontend renders no frontend Deployment and keeps its BFF", async () => {
  const rendered = await render(...bffOnly, ...declared);
  expect(deploymentNames(rendered)).toEqual(["auth-bff"]);
});

test("the BFF of a service that declares an external frontend carries the reason as an annotation", async () => {
  const rendered = await render(...bffOnly, ...declared);
  const bffDeployment = documents(rendered).find(
    (doc) =>
      /^kind: Deployment$/m.test(doc) &&
      /^metadata:\n  name: auth-bff$/m.test(doc),
  );
  expect(bffDeployment).toContain(`${annotation}: ${JSON.stringify(reason)}`);
});

test("a declaring service with ingress renders no frontend Service", async () => {
  const rendered = await render(
    ...bffOnly,
    ...declared,
    "--set",
    `ingress.host=${host}`,
    "--set",
    "ingress.gatewayClassName=agentgateway",
    "--set",
    "ingress.issuer=kore-local-ca",
  );
  expect(
    documents(rendered).some(
      (doc) =>
        /^kind: Service$/m.test(doc) &&
        /^metadata:\n  name: auth-frontend$/m.test(doc),
    ),
  ).toBe(false);
});

test("a service that declares no external frontend renders its frontend and no annotation", async () => {
  const rendered = await render(
    ...bffOnly,
    "--set",
    `frontend.image=${frontend}`,
  );
  expect(deploymentNames(rendered)).toEqual(["auth-bff", "auth-frontend"]);
  expect(rendered).not.toContain(annotation);
});

test("a declaration with no reason is refused before anything renders", async () => {
  const message = await refusal(
    ...bffOnly,
    "--set-json",
    "externalFrontend={}",
  );
  expect(message).toContain("externalFrontend.reason");
});

test("a declaration with a blank reason is refused", async () => {
  const message = await refusal(
    ...bffOnly,
    "--set-json",
    'externalFrontend={"reason":"   "}',
  );
  expect(message).toContain("externalFrontend.reason");
});

test("a declaration that still names a frontend image is refused, and says to remove it", async () => {
  const message = await refusal(
    ...bffOnly,
    "--set",
    `frontend.image=${frontend}`,
    ...declared,
  );
  expect(message).toContain("remove frontend");
});
