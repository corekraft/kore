import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import { beforeEach, expect, test, vi } from "vitest";
import {
  fakeFileTree,
  fakeRepository,
  fakeRunner,
} from "./diagnostics-support.js";
import { validatePortability } from "./portability.js";

vi.mock("node:fs/promises");
vi.mock("node:path");

const hint =
  "move provider names into the environment overlay; Applications use open standards";
const workload = "/repo/apps/example/charts/workload/templates/deployment.yaml";
const platformFlag = "platform-chart-portability";

function application(
  name: string,
  template = "kind: Deployment\n",
): Record<string, string> {
  const chart = `/repo/apps/${name}/charts`;
  return {
    [`${chart}/resources/Chart.yaml`]: "name: resources\n",
    [`${chart}/resources/templates/configmap.yaml`]: "kind: ConfigMap\n",
    [`${chart}/workload/Chart.yaml`]: "name: workload\n",
    [`${chart}/workload/templates/deployment.yaml`]: template,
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

const repository = fakeRepository({
  name: "managed-example",
  provider: "managed",
});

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

test("portability accepts an application whose charts carry no provider names", async () => {
  fakeFileTree(application("example"));
  const { runner } = fakeRunner();
  expect(await validatePortability(repository, runner)).toEqual({
    environment: "managed-example",
    applications: ["example"],
  });
});

test("portability validates only directories named like applications, in sorted order", async () => {
  fakeFileTree({
    ...application("example"),
    ...application("alpha"),
    "/repo/apps/README.md": "# apps\n",
    "/repo/apps/Bad_Name/Chart.yaml": "name: unlisted\n",
  });
  const { runner } = fakeRunner();
  expect((await validatePortability(repository, runner)).applications).toEqual([
    "alpha",
    "example",
  ]);
});

test("portability names the apps directory when the repository has none", async () => {
  fakeFileTree({});
  const { runner } = fakeRunner();
  await expect(validatePortability(repository, runner)).rejects.toThrow(
    /^portability validation requires an apps directory$/,
  );
});

test("portability rejects a repository whose apps directory holds no application", async () => {
  fakeFileTree({ "/repo/apps/README.md": "" });
  const { runner } = fakeRunner();
  await expect(validatePortability(repository, runner)).rejects.toThrow(
    /^portability validation found no applications$/,
  );
});

test("portability reports an application chart that has no Chart.yaml", async () => {
  const files = application("example");
  delete files["/repo/apps/example/charts/resources/Chart.yaml"];
  fakeFileTree(files);
  const { runner } = fakeRunner();
  await expect(validatePortability(repository, runner)).rejects.toThrow(
    /^example: missing resources chart$/,
  );
});

test.each([
  ["kind: DaemonSet\n# minikube-only\n", "minikube"],
  ["provisioner: rancher.io/local-path\n", "rancher.io/local-path"],
  ["storageClassName: local-path\n", "storageClassName: local-path"],
  ["image: rancher/k3s:v1\n", "k3s"],
  ["cluster: k3d-kore\n", "k3d"],
  ["token: ${k3s_token}\n", "k3s"],
  ["path: local_path\n", "local_path"],
])(
  "portability rejects an application template that names %j",
  async (template, token) => {
    fakeFileTree(application("example", template));
    const { runner } = fakeRunner();
    await expect(validatePortability(repository, runner)).rejects.toThrow(
      `example: provider-specific reference ${token} in ${workload}; ${hint}`,
    );
  },
);

test.each([
  "cache-local-path: enabled\n",
  "mountPath: /data/local-path/cache\n",
])("portability accepts the neutral template line %j", async (template) => {
  fakeFileTree(application("example", template));
  const { runner } = fakeRunner();
  expect((await validatePortability(repository, runner)).applications).toEqual([
    "example",
  ]);
});

test("portability rejects an application chart that imports an environment overlay", async () => {
  fakeFileTree(
    application(
      "example",
      "values: infra/environments/local/values/platform-config.yaml\n",
    ),
  );
  const { runner } = fakeRunner();
  await expect(validatePortability(repository, runner)).rejects.toThrow(
    `example: environment overlay reference infra/environments/ in ${workload}`,
  );
});

test("portability renders each application chart with common values only", async () => {
  fakeFileTree(application("example"));
  const { runner, run } = fakeRunner();
  await validatePortability(repository, runner);
  expect(run.mock.calls).toEqual([
    [
      "helm",
      ["template", "example-resources", "/repo/apps/example/charts/resources"],
      { capture: true },
    ],
    [
      "helm",
      ["template", "example-workload", "/repo/apps/example/charts/workload"],
      { capture: true },
    ],
  ]);
});

test.each([
  ["minikube", "kind: StorageClass\nprovisioner: k8s.io/minikube-hostpath\n"],
  ["k3d", "kind: PersistentVolumeClaim\nstorageClassName: k3d\n"],
  [
    "storageClassName: local-path",
    "kind: PersistentVolumeClaim\nstorageClassName: local-path\n",
  ],
])(
  "portability rejects rendered output that names %s",
  async (token, output) => {
    fakeFileTree(application("example"));
    const { runner } = fakeRunner(() => output);
    await expect(validatePortability(repository, runner)).rejects.toThrow(
      `example: rendered resources chart has provider-specific output ${token}`,
    );
  },
);

test("portability reports a chart that does not render with its common values", async () => {
  fakeFileTree(application("example"));
  const { runner } = fakeRunner(() => {
    throw new Error("helm template failed (1): bad template");
  });
  await expect(validatePortability(repository, runner)).rejects.toThrow(
    "example: resources chart does not render with common values: helm template failed (1): bad template",
  );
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
  expect((await validatePortability(repository, runner)).applications).toEqual([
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
  ).rejects.toThrow(/^portability validation requires an infra directory$/);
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

test("portability reads and lists only inside apps/, never the rest of the repository", async () => {
  fakeFileTree({
    ...application("example"),
    "/repo/infra/environments/local/storage.yaml":
      "provisioner: rancher.io/local-path\n",
  });
  const { runner } = fakeRunner();
  await validatePortability(repository, runner);
  const touched = [
    ...vi.mocked(readdir).mock.calls.map(([path]) => path as string),
    ...vi.mocked(readFile).mock.calls.map(([path]) => path as string),
  ];
  expect(touched.length).toBeGreaterThan(0);
  const outside = touched.filter(
    (path) => path !== "/repo/apps" && !path.startsWith("/repo/apps/"),
  );
  expect(outside).toEqual([]);
});
