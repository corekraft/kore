import { expect, test } from "vitest";
import { fakeEnvironment } from "./config-support.js";
import { backstageStartupProbeFlag } from "./features.js";
import { platformHelmArgs } from "./platform-domain.js";

const platform = {
  platform: { domain: "kore.internal", organizationId: "platform" },
  componentsOff: ["kore-platform-dns"],
};
const hosts = [
  "--set-string",
  "backstageHostname=backstage.kore.internal",
  "--set-string",
  "keycloakHostname=keycloak.kore.internal",
];

test("with backstage-startup-probe on the portal is handed startupProbe, so a start that never answers ready is restarted", () => {
  const probeOn = fakeEnvironment({
    ...platform,
    features: { [backstageStartupProbeFlag]: true },
  });
  expect(platformHelmArgs(probeOn, "kore-platform-backstage")).toEqual([
    ...hosts,
    "--set",
    "startupProbe=true",
  ]);
});

test("with backstage-startup-probe on no other chart is handed startupProbe", () => {
  const probeOn = fakeEnvironment({
    ...platform,
    features: { [backstageStartupProbeFlag]: true },
  });
  expect(platformHelmArgs(probeOn, "kore-platform-keycloak")).not.toContain(
    "startupProbe=true",
  );
});

test("with backstage-startup-probe off or omitted the portal is handed exactly the arguments it had before", () => {
  for (const environment of [
    fakeEnvironment({
      ...platform,
      features: { [backstageStartupProbeFlag]: false },
    }),
    fakeEnvironment(platform),
  ]) {
    expect(platformHelmArgs(environment, "kore-platform-backstage")).toEqual(
      hosts,
    );
  }
});
