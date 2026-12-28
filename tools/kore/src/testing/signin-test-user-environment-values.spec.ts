import { readFileSync } from "node:fs";
import { parse } from "yaml";
import { describe, expect, it } from "vitest";

const environments = new URL(
  "../../../../infra/environments/",
  import.meta.url,
);

function values(environment: string): Record<string, unknown> {
  return parse(
    readFileSync(
      new URL(`${environment}/values/signin-test-user.yaml`, environments),
      "utf8",
    ),
  ) as Record<string, unknown>;
}

describe("the sign-in test user values of kore-nonprod", () => {
  it("point the check at the one Undercurrent instance of nonprod and at Keycloak, both under the platform domain", () => {
    const nonprod = values("nonprod");
    expect(nonprod.appUrl).toBe(
      "https://undercurrent.platform.nonprod.corekraft.ca/",
    );
    expect(nonprod.keycloakLoginPrefix).toBe(
      "https://keycloak.platform.nonprod.corekraft.ca/realms/platform/login-actions/",
    );
    expect(nonprod.availabilityUrl).toBe(
      "https://undercurrent.platform.nonprod.corekraft.ca/api/cockpit/availability",
    );
    expect(nonprod.whoamiUrl).toBe(
      "https://undercurrent.platform.nonprod.corekraft.ca/api/whoami",
    );
  });

  it("trust the local CA that the platform writes into the chart's namespace", () => {
    expect(values("nonprod").localCa).toEqual({ configMap: "kore-local-ca" });
  });

  it("name the Undercurrent namespace of nonprod as the one the flag is read from", () => {
    expect(values("nonprod").flagsNamespace).toBe("undercurrent--nonprod");
  });
});

describe("the sign-in test user values of kore-local", () => {
  it("name the Undercurrent namespace of local as the one the flag is read from", () => {
    expect(values("local").flagsNamespace).toBe("undercurrent--local");
  });
});

describe("the sign-in test user values shared by every environment", () => {
  it("name the one flags ConfigMap that the Undercurrent workload writes", () => {
    expect(values("common").flagsConfigMap).toBe("undercurrent-flags");
  });
});
