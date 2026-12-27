import { access, readFile } from "node:fs/promises";
import { join } from "node:path";
import { beforeEach, expect, test, vi } from "vitest";
import {
  environmentRegistrations,
  registrationPaths,
} from "./service-registrations.js";
import {
  registeredServiceOrganization,
  registrationOrganizationErrors,
  serviceOrganizationError,
} from "./service-organization.js";

vi.mock("node:fs/promises");
vi.mock("./organization-records.js", () => ({
  organizationsDirectory: (environment: string) =>
    `infra/environments/${environment}/organizations`,
}));
vi.mock("./service-registrations.js");

const root = "/repo";
const file = "infra/services/checkout.yaml";

let declared: string[];
let records: Record<string, string>;

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(environmentRegistrations).mockResolvedValue(new Map());
  declared = [];
  records = {};
  vi.mocked(access).mockImplementation(async (path) => {
    if (!declared.includes(String(path))) {
      throw Object.assign(new Error("missing"), { code: "ENOENT" });
    }
  });
  vi.mocked(readFile).mockImplementation(async (path) => {
    const key = typeof path === "string" ? path : "";
    if (!(key in records)) {
      throw Object.assign(new Error("missing"), { code: "ENOENT" });
    }
    return records[key] ?? "";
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

const refusedWith = (organization: string, path = file): string =>
  `${path}: spec.organization ${JSON.stringify(organization)} is neither platform nor a suborg declared for every environment in spec.environments: set spec.organization to platform, or add infra/environments/<environment>/organizations/<name>.json for every environment in spec.environments`;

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
  ).toBe(refusedWith("../platform"));
  expect(access).not.toHaveBeenCalled();
});

test("a registration with no environments is refused, and the error names spec.organization", async () => {
  expect(
    await serviceOrganizationError(
      root,
      file,
      registration({ organization: "acme", environments: [] }),
    ),
  ).toBe(refusedWith("acme"));
});

test("a registration whose organization is not a lowercase label is refused without a directory lookup", async () => {
  expect(
    await serviceOrganizationError(
      root,
      file,
      registration({ organization: "Acme", environments: ["local"] }),
    ),
  ).toBe(refusedWith("Acme"));
  expect(access).not.toHaveBeenCalled();
});

const registeredAt = (registrations: Record<string, unknown>): void => {
  const paths = new Map<string, string>();
  for (const [path, service] of Object.entries(registrations)) {
    const name = path.slice("infra/services/".length, -".yaml".length);
    paths.set(name, path);
    records[join(root, path)] = JSON.stringify(service);
  }
  vi.mocked(registrationPaths).mockResolvedValue(paths);
};

test("the organization errors of several registrations are reported in order, and a registration that passes is not", async () => {
  declare("local", "shop");
  registeredAt({
    "infra/services/checkout.yaml": registration({
      organization: "platform",
      environments: ["local"],
    }),
    "infra/services/orphan.yaml": registration({
      organization: "acme",
      environments: ["local"],
    }),
    "infra/services/shop.yaml": registration({
      organization: "shop",
      environments: ["local"],
    }),
    "infra/services/anonymous.yaml": registration({
      environments: ["local"],
    }),
  });
  expect(await registrationOrganizationErrors(root)).toEqual([
    refusedWith("acme", "infra/services/orphan.yaml"),
    `infra/services/anonymous.yaml: spec.organization is required: name platform, or a suborg declared for every environment in spec.environments`,
  ]);
  expect(registrationPaths).toHaveBeenCalledWith(root);
});

test("registrations that all pass report no organization errors", async () => {
  declare("local", "shop");
  declare("staging", "shop");
  registeredAt({
    "infra/services/checkout.yaml": registration({
      organization: "platform",
      environments: ["local"],
    }),
    "infra/services/shop.yaml": registration({
      organization: "shop",
      environments: ["local", "staging"],
    }),
  });
  expect(await registrationOrganizationErrors(root)).toEqual([]);
});

test("a registration whose file is missing is skipped, and the registrations that exist are still checked", async () => {
  records[join(root, "infra/services/orphan.yaml")] = JSON.stringify(
    registration({ organization: "acme", environments: ["local"] }),
  );
  vi.mocked(registrationPaths).mockResolvedValue(
    new Map([
      ["gone", "infra/services/gone.yaml"],
      ["orphan", "infra/services/orphan.yaml"],
    ]),
  );
  expect(await registrationOrganizationErrors(root)).toEqual([
    refusedWith("acme", "infra/services/orphan.yaml"),
  ]);
  expect(readFile).toHaveBeenCalledWith(
    join(root, "infra/services/gone.yaml"),
    "utf8",
  );
});

test("a registered Service's organization is the one its record names", async () => {
  records[join(root, "infra/services/checkout.yaml")] = JSON.stringify(
    registration({ organization: "canary", environments: ["local"] }),
  );
  vi.mocked(registrationPaths).mockResolvedValue(
    new Map([["checkout", "infra/services/checkout.yaml"]]),
  );
  expect(await registeredServiceOrganization(root, "local", "checkout")).toBe(
    "canary",
  );
});

test("a registration in block style names the same organization as the same registration in JSON", async () => {
  records[join(root, "infra/services/checkout.yaml")] = [
    "apiVersion: platform.kore.dev/v1alpha1",
    "kind: Service",
    "metadata:",
    "  name: checkout",
    "spec:",
    "  organization: canary",
    "  environments:",
    "    - local",
    "",
  ].join("\n");
  vi.mocked(registrationPaths).mockResolvedValue(
    new Map([["checkout", "infra/services/checkout.yaml"]]),
  );
  expect(await registeredServiceOrganization(root, "local", "checkout")).toBe(
    "canary",
  );
});

test("a registration with a YAML syntax fault is refused, and the error names the file and the fault", async () => {
  records[join(root, "infra/services/checkout.yaml")] =
    "kind: Service\n  x: [\n";
  vi.mocked(registrationPaths).mockResolvedValue(
    new Map([["checkout", "infra/services/checkout.yaml"]]),
  );
  await expect(registrationOrganizationErrors(root)).rejects.toThrow(
    /^infra\/services\/checkout\.yaml: a registration must be valid YAML, in block or flow style: .*line \d+/,
  );
});

test("a Service with no registration file is refused, and the error names the Service and the directory to add it to", async () => {
  vi.mocked(registrationPaths).mockResolvedValue(new Map());
  await expect(
    registeredServiceOrganization(root, "local", "checkout"),
  ).rejects.toThrow(
    "No registration file for the Service checkout in local: add infra/environments/local/services/checkout.json, or infra/services/checkout.yaml, with spec.organization",
  );
});

test("a record with no spec.organization string is refused, and the error names the file and spec.organization", async () => {
  records[join(root, file)] = JSON.stringify(
    registration({ environments: ["local"] }),
  );
  vi.mocked(registrationPaths).mockResolvedValue(new Map([["checkout", file]]));
  await expect(
    registeredServiceOrganization(root, "local", "checkout"),
  ).rejects.toThrow(
    `${file}: spec.organization is not a string: name the suborg the Service belongs to`,
  );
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

test("a Service registered in the environment's own services directory is read from there, with the organization its record names", async () => {
  records[join(root, "infra/environments/vps/services/checkout.json")] =
    JSON.stringify(
      registration({ organization: "platform", environments: ["vps"] }),
    );
  vi.mocked(environmentRegistrations).mockResolvedValue(
    new Map([
      [
        "checkout",
        {
          record: { name: "checkout", organization: "platform" },
          relative: "infra/environments/vps/services/checkout.json",
        },
      ],
    ]),
  );
  expect(await registeredServiceOrganization(root, "vps", "checkout")).toBe(
    "platform",
  );
  expect(environmentRegistrations).toHaveBeenCalledWith(root, "vps");
});
