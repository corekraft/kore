import { readFileSync } from "node:fs";
import { expect, test } from "vitest";
import { fakeEnvironment } from "./config-support.js";
import { platformHelmArgs } from "./platform-domain.js";

const secretsApiTestClientFlag = "secrets-api-test-client";

const platform = {
  platform: { domain: "kore.internal", organizationId: "platform" },
  componentsOff: ["kore-platform-dns"],
};
const keycloakHost = [
  "--set-string",
  "keycloakHostname=keycloak.kore.internal",
];
const testClientOn = ["--set", "secretsApiTestClient.enabled=true"];
const testClientOverlays = ["local", "nonprod"];
const noTestClientOverlays = ["managed-example", "prod", "vps"];

test("with secrets-api-test-client on the platform-keycloak chart is handed secretsApiTestClient.enabled=true, which renders the test clients once a secretStore is set", () => {
  const on = fakeEnvironment({
    ...platform,
    features: { [secretsApiTestClientFlag]: true },
  });
  expect(platformHelmArgs(on, "kore-platform-keycloak")).toEqual([
    ...keycloakHost,
    ...testClientOn,
  ]);
});

test("with secrets-api-test-client on no other chart is handed secretsApiTestClient.enabled", () => {
  const on = fakeEnvironment({
    ...platform,
    features: { [secretsApiTestClientFlag]: true },
  });
  expect(platformHelmArgs(on, "kore-platform-backstage")).not.toContain(
    "secretsApiTestClient.enabled=true",
  );
});

test("with secrets-api-test-client off or omitted the platform-keycloak chart is handed exactly the arguments it had before", () => {
  for (const environment of [
    fakeEnvironment({
      ...platform,
      features: { [secretsApiTestClientFlag]: false },
    }),
    fakeEnvironment(platform),
  ]) {
    expect(platformHelmArgs(environment, "kore-platform-keycloak")).toEqual(
      keycloakHost,
    );
  }
});

function overlayText(name: string): string {
  return readFileSync(
    new URL(
      `../../../../infra/environments/${name}/environment.yaml`,
      import.meta.url,
    ),
    "utf8",
  );
}

test("local and nonprod keep secrets-api-test-client false, so their test clients stay off until a change turns the flag on", () => {
  for (const name of testClientOverlays) {
    expect(
      overlayText(name),
      `environment ${name} must keep "secrets-api-test-client": false`,
    ).toMatch(/"secrets-api-test-client":\s*false/);
  }
});

test("managed-example, prod and vps do not list secrets-api-test-client, so no test client can render there", () => {
  for (const name of noTestClientOverlays) {
    expect(
      overlayText(name),
      `environment ${name} must not list "secrets-api-test-client"`,
    ).not.toMatch(/"secrets-api-test-client"/);
  }
});
