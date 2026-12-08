import { access } from "node:fs/promises";
import { beforeEach, expect, test, vi } from "vitest";
import { serviceOrganizationError } from "./service-organization.js";

vi.mock("node:fs/promises");
vi.mock("./organization-records.js", () => ({
  organizationsDirectory: (environment: string) =>
    `infra/environments/${environment}/organizations`,
}));

const root = "/repo";
const file = "infra/services/checkout.yaml";

let declared: string[];

beforeEach(() => {
  vi.clearAllMocks();
  declared = [];
  vi.mocked(access).mockImplementation(async (path) => {
    if (!declared.includes(String(path))) {
      throw Object.assign(new Error("missing"), { code: "ENOENT" });
    }
  });
});

const declare = (environment: string, organization: string): void => {
  declared.push(
    `${root}/infra/environments/${environment}/organizations/${organization}.json`,
  );
};

const registration = (spec: unknown): unknown => ({
  kind: "Service",
  metadata: { name: "checkout" },
  spec,
});

const malformedWith = (organization: string): string =>
  `${file}: spec.organization ${JSON.stringify(organization)} is not platform and not a lowercase suborg label: set spec.organization to platform, or to the lowercase name of a suborg declared for every environment in spec.environments`;

const refusedWith = (organization: string): string =>
  `${file}: spec.organization ${JSON.stringify(organization)} is neither platform nor a suborg declared for every environment in spec.environments: set spec.organization to platform, or add infra/environments/<environment>/organizations/<name>.json for every environment in spec.environments`;

test("a registration with no spec.organization is refused, and the error names the file and spec.organization", async () => {
  expect(
    await serviceOrganizationError(
      root,
      file,
      registration({ environments: ["local"] }),
    ),
  ).toBe(
    `${file}: spec.organization is required: name platform, or a suborg declared for every environment in spec.environments`,
  );
});

test("a registration in the platform organization passes, whatever its environments", async () => {
  expect(
    await serviceOrganizationError(
      root,
      file,
      registration({ organization: "platform", environments: ["local"] }),
    ),
  ).toBeUndefined();
  expect(access).not.toHaveBeenCalled();
});

test("a registration in a suborg declared for every one of its environments passes", async () => {
  declare("local", "acme");
  declare("staging", "acme");
  expect(
    await serviceOrganizationError(
      root,
      file,
      registration({
        organization: "acme",
        environments: ["local", "staging"],
      }),
    ),
  ).toBeUndefined();
});

test("a registration in an organization that no environment declares is refused, and the error names spec.organization", async () => {
  expect(
    await serviceOrganizationError(
      root,
      file,
      registration({ organization: "acme", environments: ["local"] }),
    ),
  ).toBe(refusedWith("acme"));
});

test("a registration whose organization is declared in only one of its two environments is refused", async () => {
  declare("local", "acme");
  expect(
    await serviceOrganizationError(
      root,
      file,
      registration({
        organization: "acme",
        environments: ["local", "staging"],
      }),
    ),
  ).toBe(refusedWith("acme"));
});

test("a registration whose organization is a path that leaves the organizations directory is refused, and nothing is read outside it", async () => {
  declare("local", "../platform");
  expect(
    await serviceOrganizationError(
      root,
      file,
      registration({ organization: "../platform", environments: ["local"] }),
    ),
  ).toBe(malformedWith("../platform"));
  expect(access).not.toHaveBeenCalled();
});

test("a registration with no environments is refused, and the error names the empty spec.environments and spec.organization", async () => {
  expect(
    await serviceOrganizationError(
      root,
      file,
      registration({ organization: "acme", environments: [] }),
    ),
  ).toBe(
    `${file}: spec.environments is empty, so spec.organization "acme" has no environment to be declared in: list at least one environment in spec.environments, or set spec.organization to platform`,
  );
});

test("a registration whose organization is not a lowercase label is refused without a directory lookup", async () => {
  expect(
    await serviceOrganizationError(
      root,
      file,
      registration({ organization: "Acme", environments: ["local"] }),
    ),
  ).toBe(malformedWith("Acme"));
  expect(access).not.toHaveBeenCalled();
});

test("an access failure other than a missing suborg record is not read as a refusal, and it fails the check", async () => {
  vi.mocked(access).mockRejectedValueOnce(
    Object.assign(new Error("permission denied"), { code: "EACCES" }),
  );
  await expect(
    serviceOrganizationError(
      root,
      file,
      registration({ organization: "acme", environments: ["local"] }),
    ),
  ).rejects.toThrow("permission denied");
});
