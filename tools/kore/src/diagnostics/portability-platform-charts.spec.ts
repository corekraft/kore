import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import { beforeEach, expect, test, vi } from "vitest";
import {
  errno,
  fakeFileTree,
  fakeRepository,
  fakeRunner,
} from "./diagnostics-support.js";
import { validatePortability } from "./portability.js";

vi.mock("node:fs/promises");
vi.mock("node:path");

const hint =
  "move provider names into the environment overlay; Applications use open standards";
const platformFlag = "platform-chart-portability";

function application(name: string): Record<string, string> {
  const chart = `/repo/apps/${name}/charts`;
  return {
    [`${chart}/resources/Chart.yaml`]: "name: resources\n",
    [`${chart}/resources/templates/configmap.yaml`]: "kind: ConfigMap\n",
    [`${chart}/workload/Chart.yaml`]: "name: workload\n",
    [`${chart}/workload/templates/deployment.yaml`]: "kind: Deployment\n",
  };
}

function platformChart(
  name: string,
  template = "kind: ConfigMap\n",
): Record<string, string> {
  return {
    [`/repo/infra/charts/${name}/Chart.yaml`]: `name: ${name}\n`,
    [`/repo/infra/charts/${name}/templates/crd.yaml`]: template,
  };
}

function flaggedRepository(
  environment: Record<string, unknown> = {},
): ReturnType<typeof fakeRepository> {
  return fakeRepository({
    name: "managed-example",
    provider: "managed",
    features: { [platformFlag]: true },
    ...environment,
  });
}

beforeEach(() => {
  vi.mocked(join).mockImplementation((...parts: string[]) => parts.join("/"));
});

test("portability rejects a platform chart that names a vendor, with the file and the fix", async () => {
  fakeFileTree({
    ...application("example"),
    ...platformChart("platform-apis", "image: rancher/k3s:v1\n"),
  });
  const { runner } = fakeRunner();
  await expect(
    validatePortability(flaggedRepository(), runner),
  ).rejects.toThrow(
    `platform-apis: provider-specific reference k3s in /repo/infra/charts/platform-apis/templates/crd.yaml; ${hint}`,
  );
});

test("portability passes a platform chart group that the environment overlay declares as provider-owned", async () => {
  fakeFileTree({
    ...application("example"),
    ...platformChart("keycloak-operator", "group: k3s.cattle.io\n"),
  });
  const { runner } = fakeRunner();
  const environment = flaggedRepository({
    providerOwnedCRDGroups: {
      "k3s.cattle.io": "k3s ships its CRDs; the provider owns them",
    },
  });
  expect((await validatePortability(environment, runner)).applications).toEqual(
    ["example"],
  );
});

test("portability rejects a platform chart group that the environment overlay does not declare", async () => {
  fakeFileTree({
    ...application("example"),
    ...platformChart("keycloak-operator", "group: k3s.cattle.io\n"),
  });
  const { runner } = fakeRunner();
  await expect(
    validatePortability(flaggedRepository(), runner),
  ).rejects.toThrow(
    "keycloak-operator: provider-specific reference k3s in /repo/infra/charts/keycloak-operator/templates/crd.yaml",
  );
});

test("portability ignores platform charts while the platform-chart-portability flag is off", async () => {
  fakeFileTree({
    ...application("example"),
    ...platformChart("platform-apis", "image: rancher/k3s:v1\n"),
  });
  const { runner } = fakeRunner();
  const unflagged = fakeRepository({
    name: "managed-example",
    provider: "managed",
  });
  expect((await validatePortability(unflagged, runner)).applications).toEqual([
    "example",
  ]);
});

test("portability skips an infra directory that holds no Chart.yaml", async () => {
  fakeFileTree({
    ...application("example"),
    "/repo/infra/charts/notes/README.md": "cluster: k3d-kore\n",
  });
  const { runner } = fakeRunner();
  expect(
    (await validatePortability(flaggedRepository(), runner)).applications,
  ).toEqual(["example"]);
});

test("portability names the infra directory when a flagged repository has none", async () => {
  fakeFileTree(application("example"));
  const { runner } = fakeRunner();
  await expect(
    validatePortability(flaggedRepository(), runner),
  ).rejects.toThrow(/^no infra directory at \/repo\/infra; run from/);
});

test("portability reports the real cause when the infra directory cannot be read", async () => {
  fakeFileTree({
    ...application("example"),
    ...platformChart("platform-apis"),
  });
  const listed = vi.mocked(readdir).getMockImplementation();
  vi.mocked(readdir).mockImplementation(async (path, options) =>
    path === "/repo/infra"
      ? Promise.reject(errno("EACCES"))
      : listed!(path, options),
  );
  const { runner } = fakeRunner();
  await expect(
    validatePortability(flaggedRepository(), runner),
  ).rejects.toThrow(/EACCES/);
});

test("portability reads inside apps/ and infra/ only, when platform charts are on", async () => {
  fakeFileTree({
    ...application("example"),
    ...platformChart("platform-apis"),
    "/repo/infra/environments/local/storage.yaml":
      "provisioner: rancher.io/local-path\n",
  });
  const { runner } = fakeRunner();
  await validatePortability(flaggedRepository(), runner);
  const touched = [
    ...vi.mocked(readdir).mock.calls.map(([path]) => path as string),
    ...vi.mocked(readFile).mock.calls.map(([path]) => path as string),
  ];
  const outside = touched.filter(
    (path) =>
      path !== "/repo/infra" &&
      !path.startsWith("/repo/apps") &&
      !path.startsWith("/repo/infra/"),
  );
  expect(outside).toEqual([]);
});
