import { expect, test } from "vitest";
import { fakeEnvironment } from "./config-support.js";
import { flagServiceFlag, keycloakWaitFlag } from "./features.js";
import { platformFlagArgs } from "./platform-flag-args.js";
import { flagServiceClientsArgs } from "./platform-keycloak-flag-service.js";
import { keycloakWaitArgs } from "./platform-keycloak-wait.js";

const components = ["kore-platform-keycloak", "kore-platform-backstage"];
const states = [true, false];

for (const component of components) {
  for (const flagService of states) {
    for (const keycloakWait of states) {
      const flags = `${component} with flag-service ${flagService ? "on" : "off"} and platform-keycloak-wait ${keycloakWait ? "on" : "off"}`;

      test(`returns the keycloak wait arguments, then the flag-service client arguments, for ${flags}`, () => {
        const environment = fakeEnvironment({
          features: {
            [flagServiceFlag]: flagService,
            [keycloakWaitFlag]: keycloakWait,
          },
        });
        expect(platformFlagArgs(environment, component)).toEqual([
          ...keycloakWaitArgs(environment, component),
          ...flagServiceClientsArgs(environment, component),
        ]);
      });
    }
  }
}

test("hands the platform-keycloak chart its client flag and the backstage chart its wait flag when both flags are on", () => {
  const environment = fakeEnvironment({
    features: { [flagServiceFlag]: true, [keycloakWaitFlag]: true },
  });
  expect(platformFlagArgs(environment, "kore-platform-keycloak")).toEqual([
    "--set",
    "flagServiceClients.enabled=true",
  ]);
  expect(platformFlagArgs(environment, "kore-platform-backstage")).toEqual([
    "--set",
    "keycloakWait=true",
  ]);
});
