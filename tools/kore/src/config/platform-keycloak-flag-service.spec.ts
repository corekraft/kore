import { readFileSync } from "node:fs";
import { expect, test } from "vitest";
import { fakeEnvironment } from "./config-support.js";
import { flagServiceFlag } from "./features.js";
import { platformHelmArgs } from "./platform-domain.js";

const platform = {
  platform: { domain: "kore.internal", organizationId: "platform" },
  componentsOff: ["kore-platform-dns"],
};
const keycloakHost = [
  "--set-string",
  "keycloakHostname=keycloak.kore.internal",
];
const clientsOn = ["--set", "flagServiceClients.enabled=true"];
const overlays = ["local", "managed-example", "nonprod", "prod", "vps"];

test("with flag-service on the platform-keycloak chart is handed flagServiceClients.enabled=true, so the Keycloak clients of the flag service are rendered", () => {
  const on = fakeEnvironment({
    ...platform,
    features: { [flagServiceFlag]: true },
  });
  expect(platformHelmArgs(on, "kore-platform-keycloak")).toEqual([
    ...keycloakHost,
    ...clientsOn,
  ]);
});

test("with flag-service on no other chart is handed flagServiceClients.enabled", () => {
  const on = fakeEnvironment({
    ...platform,
    features: { [flagServiceFlag]: true },
  });
  expect(platformHelmArgs(on, "kore-platform-backstage")).not.toContain(
    "flagServiceClients.enabled=true",
  );
});

test("with flag-service off or omitted the platform-keycloak chart is handed exactly the arguments it had before", () => {
  for (const environment of [
    fakeEnvironment({ ...platform, features: { [flagServiceFlag]: false } }),
    fakeEnvironment(platform),
  ]) {
    expect(platformHelmArgs(environment, "kore-platform-keycloak")).toEqual(
      keycloakHost,
    );
  }
});

test("each of the five environment overlays keeps flag-service false, so the Keycloak clients stay off until a change turns the flag on", () => {
  for (const name of overlays) {
    const text = readFileSync(
      new URL(
        `../../../../infra/environments/${name}/environment.yaml`,
        import.meta.url,
      ),
      "utf8",
    );
    expect(text, `environment ${name} must keep "flag-service": false`).toMatch(
      /"flag-service":\s*false/,
    );
  }
});
