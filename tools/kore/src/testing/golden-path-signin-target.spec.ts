import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  featureEnabled,
  platformPlan,
  registeredServiceOrganization,
  type Environment,
} from "../config/index.js";
import {
  goldenPathSignInOrganization,
  goldenPathSignInTarget,
} from "./golden-path-signin-target.js";

vi.mock("../config/index.js", () => ({
  featureEnabled: vi.fn(() => true),
  platformPlan: vi.fn(() => ({
    domain: "kore.internal",
    organizationId: "platform",
  })),
  recordOrganizationHostFlag: "record-organization-host",
  registeredServiceOrganization: vi.fn(async () => "canary"),
}));

const environment = { name: "local" } as unknown as Environment;

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(featureEnabled).mockReturnValue(true);
});

describe("goldenPathSignInOrganization", () => {
  it("reads the organization from the Service record while the record-organization-host flag is on", async () => {
    expect(
      await goldenPathSignInOrganization(
        "/repo",
        environment,
        "golden-path-example",
      ),
    ).toBe("canary");
    expect(featureEnabled).toHaveBeenCalledWith(
      environment,
      "record-organization-host",
    );
    expect(registeredServiceOrganization).toHaveBeenCalledWith(
      "/repo",
      "local",
      "golden-path-example",
    );
  });

  it("names the platform organization while the flag is off, and reads no record", async () => {
    vi.mocked(featureEnabled).mockReturnValue(false);
    expect(
      await goldenPathSignInOrganization(
        "/repo",
        environment,
        "golden-path-example",
      ),
    ).toBe("platform");
    expect(registeredServiceOrganization).not.toHaveBeenCalled();
  });
});

describe("goldenPathSignInTarget", () => {
  it("targets the Service's host in the organization its record names, in the platform realm, on the golden-path sign-in paths", () => {
    expect(
      goldenPathSignInTarget(environment, "golden-path-example", "canary"),
    ).toEqual({
      host: "golden-path-example.canary.kore.internal",
      realm: "platform",
      paths: {
        startPath: "/oauth2/authorization/golden-path",
        signedInCallPath: "/api/whoami",
        anonymousPath: "/api/whoami",
      },
    });
    expect(platformPlan).toHaveBeenCalledWith(environment);
  });

  it("does not build the host from the platform organization when the record names a suborg", () => {
    expect(
      goldenPathSignInTarget(environment, "golden-path-example", "canary").host,
    ).not.toBe("golden-path-example.platform.kore.internal");
  });

  it.each(["", "Canary", "can.ary", "-canary", "canary-", "can ary"])(
    "refuses the organization %j by name before any host is built from it",
    (organization) => {
      expect(() =>
        goldenPathSignInTarget(
          environment,
          "golden-path-example",
          organization,
        ),
      ).toThrow("spec.organization must be one DNS label");
      expect(platformPlan).not.toHaveBeenCalled();
    },
  );

  it.each([
    "",
    "Golden",
    "golden.path",
    "-golden",
    "golden-",
    "golden path",
    "golden/../x",
    "golden\n",
    "a".repeat(64),
  ])(
    "refuses the Service name %j by name before any host is built from it",
    (service) => {
      expect(() =>
        goldenPathSignInTarget(environment, service, "canary"),
      ).toThrow("KORE_SIGNIN_SERVICE must be one DNS label");
      expect(platformPlan).not.toHaveBeenCalled();
    },
  );

  it("accepts a one-label name of 63 characters, the longest a DNS label may be", () => {
    const name = "a".repeat(63);
    expect(goldenPathSignInTarget(environment, name, "canary").host).toBe(
      `${name}.canary.kore.internal`,
    );
  });
});
