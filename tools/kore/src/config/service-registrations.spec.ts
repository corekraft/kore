import { readdir, readFile } from "node:fs/promises";
import { beforeEach, expect, test, vi } from "vitest";
import { loadForeignCertificateNames } from "./foreign-certificates.js";
import {
  acmeDns01Flag,
  externalGatewayFlag,
  featureEnabled,
  serviceListenerSetsFlag,
} from "./features.js";
import { platformPlan } from "./platform-domain.js";
import { fakeEnvironment } from "./config-support.js";
import {
  loadForeignNames,
  loadServiceRegistrations,
  registeredServiceHelmArgs,
} from "./service-registrations.js";

vi.mock("node:fs/promises");
// featureEnabled is a helper of this domain, so it is mocked; the flag constant stays real.
vi.mock("./features.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./features.js")>()),
  featureEnabled: vi.fn(),
}));
// The foreign-name loader and the platform plan are other domains' units, so they are mocked.
vi.mock("./foreign-certificates.js", () => ({
  loadForeignCertificateNames: vi.fn(),
}));
vi.mock("./platform-domain.js", () => ({ platformPlan: vi.fn() }));

/** The text of each registration file, keyed by its path under the repository root. */
let files: Record<string, string> = {};

function registration(name: string, kind = "Service"): string {
  return JSON.stringify({
    apiVersion: "platform.kore.dev/v1alpha1",
    kind,
    metadata: { name },
    spec: { organization: "platform", environments: ["local"] },
  });
}

/** The file names directly inside a directory of the fake repository. */
function entriesOf(directory: string): string[] {
  const prefix = `${directory}/`;
  return Object.keys(files)
    .filter((path) => path.startsWith(prefix))
    .map((path) => path.slice(prefix.length))
    .filter((entry) => !entry.includes("/"));
}

beforeEach(() => {
  files = {};
  vi.mocked(featureEnabled).mockClear();
  vi.mocked(loadForeignCertificateNames).mockClear();
  vi.mocked(platformPlan).mockClear();
  vi.mocked(readdir).mockImplementation(async (path) => {
    const entries = entriesOf(String(path));
    if (entries.length === 0) {
      throw Object.assign(new Error("ENOENT"), { code: "ENOENT" });
    }
    return entries as never;
  });
  vi.mocked(readFile).mockImplementation(async (path) => {
    const text = files[path as string];
    if (text === undefined) {
      throw Object.assign(new Error(`ENOENT ${path as string}`), {
        code: "ENOENT",
      });
    }
    return text;
  });
});

test("the derived names are exactly the registered Service names, sorted, with no name from a file that is not a registration", async () => {
  files = {
    "/repo/infra/services/shop.yaml": registration("shop"),
    "/repo/infra/services/blog.yaml": registration("blog"),
    "/repo/infra/services/notes.txt": "not a registration",
  };
  expect(await loadServiceRegistrations("/repo", "local")).toEqual([
    "blog",
    "shop",
  ]);
});

test.each([
  [
    "under spec",
    {
      apiVersion: "platform.kore.dev/v1alpha1",
      kind: "Service",
      metadata: { name: "shop" },
      spec: { organization: "platform", environments: ["vps"], limits: {} },
    },
  ],
  [
    "at the top level",
    {
      apiVersion: "platform.kore.dev/v1alpha1",
      kind: "Service",
      metadata: { name: "shop" },
      limits: {},
      spec: { organization: "platform", environments: ["vps"] },
    },
  ],
])(
  "a registration that carries a limits field %s is refused, naming the platform-owned rule",
  async (_where, manifest) => {
    files = {
      "/repo/infra/services/shop.yaml": JSON.stringify(manifest),
    };
    await expect(loadServiceRegistrations("/repo", "local")).rejects.toThrow(
      "infra/services/shop.yaml: a limits field is platform-owned: the external Gateway's limits are set by the platform in the environment overlay, so a service record cannot tune, lower or raise them (ADR 0160)",
    );
  },
);

test("with no registrations directory the derived list is empty, so the profile still converges", async () => {
  expect(await loadServiceRegistrations("/repo", "local")).toEqual([]);
});

/** The per-environment spec file of a Service, as the environment overlay holds it (ADR 0166). */
function record(name: string, spec: Record<string, unknown> = {}): string {
  return JSON.stringify({
    apiVersion: "platform.kore.dev/v1alpha1",
    kind: "Service",
    metadata: { name },
    spec: { organization: "platform", components: { frontend: {} }, ...spec },
  });
}

test("the names are the legacy registrations and this environment's spec files, sorted, and the other environments' records are not read", async () => {
  files = {
    "/repo/infra/services/shop.yaml": registration("shop"),
    "/repo/infra/environments/local/services/blog.json": record("blog", {
      environments: ["local"],
    }),
    "/repo/infra/environments/local/services/blog.release.json": "{}",
    "/repo/infra/environments/vps/services/other.json": record("other"),
  };
  expect(await loadServiceRegistrations("/repo", "local")).toEqual([
    "blog",
    "shop",
  ]);
  expect(await loadServiceRegistrations("/repo", "vps")).toEqual([
    "other",
    "shop",
  ]);
});

test("a Service in both the legacy registrations and the environment's records is listed once, not refused here", async () => {
  files = {
    "/repo/infra/services/shop.yaml": registration("shop"),
    "/repo/infra/environments/local/services/shop.json": record("shop"),
  };
  expect(await loadServiceRegistrations("/repo", "local")).toEqual(["shop"]);
});

test("a spec file needs no environments list to be listed, so the derivation does not require one", async () => {
  files = {
    "/repo/infra/environments/local/services/blog.json": record("blog"),
  };
  expect(await loadServiceRegistrations("/repo", "local")).toEqual(["blog"]);
});

test("a spec file whose metadata.name is not its file name fails, naming the file", async () => {
  files = {
    "/repo/infra/environments/local/services/blog.json": record("shop"),
  };
  await expect(loadServiceRegistrations("/repo", "local")).rejects.toThrow(
    "infra/environments/local/services/blog.json: metadata.name shop must equal the file name blog, so the record is named after its file",
  );
});

test("a spec file whose name is not a DNS label fails, naming the file", async () => {
  files = {
    "/repo/infra/environments/local/services/Shop_1.json": record("Shop_1"),
  };
  await expect(loadServiceRegistrations("/repo", "local")).rejects.toThrow(
    "infra/environments/local/services/Shop_1.json: the registered Service name Shop_1 must be a DNS label",
  );
});

test("a spec file carrying a limits field is refused as the legacy registrations are", async () => {
  files = {
    "/repo/infra/environments/local/services/shop.json": record("shop", {
      limits: {},
    }),
  };
  await expect(loadServiceRegistrations("/repo", "local")).rejects.toThrow(
    "infra/environments/local/services/shop.json: a limits field is platform-owned",
  );
});

test("a registration whose name is not a DNS label fails, naming the file", async () => {
  files = { "/repo/infra/services/Shop_1.yaml": registration("Shop_1") };
  await expect(loadServiceRegistrations("/repo", "local")).rejects.toThrow(
    "infra/services/Shop_1.yaml: the registered Service name Shop_1 must be a DNS label of 61 characters or fewer, lowercase letters, digits and single hyphens",
  );
});

test("a registration whose name holds a double hyphen fails, naming the file", async () => {
  files = { "/repo/infra/services/a--b.yaml": registration("a--b") };
  await expect(loadServiceRegistrations("/repo", "local")).rejects.toThrow(
    "infra/services/a--b.yaml: the registered Service name a--b must be a DNS label",
  );
});

test("two registrations with the same name fail, naming both files", async () => {
  files = {
    "/repo/infra/services/shop.yaml": registration("shop"),
    "/repo/infra/services/shop-copy.yaml": registration("shop"),
  };
  await expect(loadServiceRegistrations("/repo", "local")).rejects.toThrow(
    "infra/services/shop.yaml: the registered Service name shop is already registered in infra/services/shop-copy.yaml",
  );
});

test("a registration that is not a Service manifest fails, naming the file", async () => {
  files = { "/repo/infra/services/shop.yaml": registration("shop", "Bucket") };
  await expect(loadServiceRegistrations("/repo", "local")).rejects.toThrow(
    "infra/services/shop.yaml: a registration must be a Service manifest (kind Service)",
  );
});

test("a registration that is not JSON-compatible YAML fails, naming the file", async () => {
  files = { "/repo/infra/services/shop.yaml": "kind: Service" };
  await expect(loadServiceRegistrations("/repo", "local")).rejects.toThrow(
    "infra/services/shop.yaml: registrations must use JSON-compatible YAML",
  );
});

test("with platform-portal on, the observability chart is handed the names, asking the flag of the environment", () => {
  vi.mocked(featureEnabled).mockReturnValue(true);
  const environment = { features: { "platform-portal": true } };
  expect(
    registeredServiceHelmArgs(environment, "kore-service-observability", [
      "blog",
      "shop",
    ]),
  ).toEqual(["--set-json", 'services=["blog","shop"]']);
  expect(
    registeredServiceHelmArgs(environment, "kore-service-observability", []),
  ).toEqual(["--set-json", "services=[]"]);
  expect(vi.mocked(featureEnabled).mock.calls).toEqual([
    [environment, "platform-portal"],
    [environment, "platform-portal"],
  ]);
});

test("with platform-portal off, the observability chart is handed no names", () => {
  vi.mocked(featureEnabled).mockReturnValue(false);
  const environment = { features: { "platform-portal": false } };
  expect(
    registeredServiceHelmArgs(environment, "kore-service-observability", [
      "shop",
    ]),
  ).toEqual([]);
  expect(vi.mocked(featureEnabled).mock.calls).toEqual([
    [environment, "platform-portal"],
  ]);
});

const vps = fakeEnvironment({ name: "vps", kubeContext: "k3d-kore-vps" });

test("with acme-dns01 off, no spec is read and there are no foreign names, so the render is what it was", async () => {
  vi.mocked(featureEnabled).mockReturnValue(false);
  files = {
    "/repo/infra/environments/vps/services/pay.json": record("pay"),
  };
  expect(await loadForeignNames("/repo", vps)).toEqual([]);
  expect(vi.mocked(featureEnabled)).toHaveBeenCalledWith(vps, acmeDns01Flag);
  expect(vi.mocked(loadForeignCertificateNames)).not.toHaveBeenCalled();
});

test("with acme-dns01 on but external-gateway and acme-issuers off, no spec is read and there are no foreign names, so no Certificate waits on a Gateway that does not render", async () => {
  vi.mocked(featureEnabled).mockImplementation(
    (_environment, flag) => flag === acmeDns01Flag,
  );
  files = {
    "/repo/infra/environments/vps/services/pay.json": record("pay"),
  };
  expect(await loadForeignNames("/repo", vps)).toEqual([]);
  expect(vi.mocked(featureEnabled)).toHaveBeenCalledWith(
    vps,
    externalGatewayFlag,
  );
  expect(vi.mocked(loadForeignCertificateNames)).not.toHaveBeenCalled();
});

test("with acme-dns01 and external-gateway on, the foreign names are those of this environment's services, against the platform domain in force", async () => {
  vi.mocked(featureEnabled).mockImplementation(
    (_environment, flag) => flag !== serviceListenerSetsFlag,
  );
  vi.mocked(platformPlan).mockReturnValue({
    domain: "example.com",
    organizationId: "platform",
  });
  vi.mocked(loadForeignCertificateNames).mockResolvedValue(["pay.example.net"]);
  expect(await loadForeignNames("/repo", vps)).toEqual(["pay.example.net"]);
  expect(vi.mocked(loadForeignCertificateNames).mock.calls).toEqual([
    ["/repo", "infra/environments/vps/services", "example.com"],
  ]);
  expect(vi.mocked(platformPlan)).toHaveBeenCalledWith(vps, process.env);
});

test("with service-listener-sets on, no spec is read and there are no foreign names, so the platform chart renders no foreign Certificate and readiness waits on none", async () => {
  vi.mocked(featureEnabled).mockReturnValue(true);
  files = {
    "/repo/infra/environments/vps/services/pay.json": record("pay"),
  };
  expect(await loadForeignNames("/repo", vps)).toEqual([]);
  expect(vi.mocked(featureEnabled)).toHaveBeenCalledWith(
    vps,
    serviceListenerSetsFlag,
  );
  expect(vi.mocked(loadForeignCertificateNames)).not.toHaveBeenCalled();
});

test("any other component gets no names, and the flag is never consulted for it", () => {
  vi.mocked(featureEnabled).mockReturnValue(true);
  expect(
    registeredServiceHelmArgs(
      { features: { "platform-portal": true } },
      "grafana",
      ["shop"],
    ),
  ).toEqual([]);
  expect(vi.mocked(featureEnabled)).not.toHaveBeenCalled();
});
