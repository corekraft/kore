import { execFile } from "node:child_process";
import { join } from "node:path";
import { promisify } from "node:util";
import { expect, test } from "vitest";
import { findRoot } from "../../src/config/index.js";

const run = promisify(execFile);
const frontendImage = `ghcr.io/corekraft/kore/static-frontend-template@sha256:${"a".repeat(64)}`;
const bff = `ghcr.io/corekraft/kore/kotlin-bff-template@sha256:${"b".repeat(64)}`;

async function render(...set: string[]): Promise<string[]> {
  const root = await findRoot();
  const { stdout } = await run("helm", [
    "template",
    "golden-path-workload",
    join(root, "infra/charts/golden-path-workload"),
    ...set,
  ]);
  return stdout.split("\n---\n").filter((doc) => /^kind:/m.test(doc));
}

const workload = [
  "--set",
  "service=auth",
  "--set",
  `frontend.image=${frontendImage}`,
  "--set",
  `bff.image=${bff}`,
  "--set",
  "ingress.host=auth.acme.kore.internal",
  "--set",
  "ingress.gatewayClassName=agentgateway",
  "--set",
  "ingress.issuer=kore-local-ca",
];
const signinOn = [
  "--set",
  "signin.enabled=true",
  "--set-string",
  "signin.issuerUri=https://keycloak.kore.internal/realms/platform",
];
const noTokensOn = ["--set", "bffNoTokens=true"];

const ofKind = (docs: string[], kind: string) =>
  docs.filter((doc) => new RegExp(`^kind: ${kind}$`, "m").test(doc));
const named = (docs: string[], kind: string, name: string) =>
  ofKind(docs, kind).find((doc) => doc.includes(`\n  name: ${name}\n`));

test("with signin on and bffNoTokens=true the BFF gets GOLDEN_PATH_BFF_NO_TOKENS=true, and the frontend does not", async () => {
  const docs = await render(...workload, ...signinOn, ...noTokensOn);
  expect(named(docs, "Deployment", "auth-bff")).toContain(
    `            - name: GOLDEN_PATH_BFF_NO_TOKENS\n              value: "true"\n`,
  );
  expect(named(docs, "Deployment", "auth-frontend")).not.toMatch(
    /GOLDEN_PATH_BFF_NO_TOKENS/,
  );
});

test("with signin on and bffNoTokens unset the workload renders no GOLDEN_PATH_BFF_NO_TOKENS, so the render is unchanged", async () => {
  const docs = await render(...workload, ...signinOn);
  expect(docs.join("\n---\n")).not.toMatch(/GOLDEN_PATH_BFF_NO_TOKENS/);
});

test("with signin off and bffNoTokens=true the workload renders no GOLDEN_PATH_BFF_NO_TOKENS, since only a signed-in BFF is given it", async () => {
  const docs = await render(...workload, ...noTokensOn);
  expect(docs.join("\n---\n")).not.toMatch(/GOLDEN_PATH_BFF_NO_TOKENS/);
});

test("the ApplicationSet passes bffNoTokens to each workload only while golden-path-bff-no-tokens is on", async () => {
  const root = await findRoot();
  const delivery = async (...set: string[]) =>
    (
      await run("helm", [
        "template",
        "golden-path-delivery",
        join(root, "infra/charts/golden-path-delivery"),
        "--set",
        "repoURL=https://github.com/corekraft/kore.git",
        "--set",
        `revision=${"c".repeat(40)}`,
        "--set",
        "environment=local",
        "--set-json",
        `templateImages=${JSON.stringify({
          "static-frontend": {
            image: "ghcr.io/o/fe",
            digest: `sha256:${"1".repeat(64)}`,
          },
          "kotlin-bff": {
            image: "ghcr.io/o/bff",
            digest: `sha256:${"2".repeat(64)}`,
          },
        })}`,
        ...set,
      ])
    ).stdout;
  expect(await delivery("--set", "bffNoTokens=true")).toMatch(
    /name: bffNoTokens\s+value: "true"/,
  );
  expect(await delivery()).not.toContain("bffNoTokens");
});
