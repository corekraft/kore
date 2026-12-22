import { execFile } from "node:child_process";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import { expect, test } from "vitest";
import { parseAllDocuments, parse } from "yaml";
import {
  chartDeliveryValues,
  findRoot,
  loadRepository,
  validateRepository,
  type Repository,
} from "../../src/config/index.js";
import { render } from "./platform-config-delivery-chart-support.js";

const run = promisify(execFile);
const flag = "agent-sandbox-runtime-classes";
const release = "kore-agent-sandbox-runtime-classes";

interface RuntimeClass {
  apiVersion: string;
  kind: string;
  metadata: { name: string };
  handler: string;
  overhead: { podFixed: { cpu: string; memory: string } };
}

interface AppProject {
  spec: {
    destinations: { namespace: string }[];
    clusterResourceWhitelist: { group: string; kind: string }[];
  };
}

async function runtimeClasses(): Promise<RuntimeClass[]> {
  const root = await findRoot();
  const { stdout } = await run("helm", [
    "template",
    release,
    join(root, "infra/charts/platform-runtime-classes"),
  ]);
  return parseAllDocuments(stdout)
    .map((document) => document.toJS() as RuntimeClass | null)
    .filter((manifest): manifest is RuntimeClass => manifest !== null);
}

function withFlag(repository: Repository, value: boolean): Repository {
  return {
    ...repository,
    environment: {
      ...repository.environment,
      features: { ...repository.environment.features, [flag]: value },
    },
  };
}

function withoutComponent(repository: Repository): Repository {
  return {
    ...repository,
    catalog: {
      ...repository.catalog,
      components: repository.catalog.components.filter(
        (component) => component.name !== release,
      ),
    },
  };
}

function lockOf(names: string[]) {
  return {
    version: 1,
    authorizedSigners: ["s"],
    entries: Object.fromEntries(
      names.map((name, index) => [
        name,
        {
          chart: `reg.example:5000/charts/${name}`,
          version: "0.0.0-0123456789ab",
          digest: `sha256:${(index % 16).toString(16).repeat(64)}`,
          signer: "s",
        },
      ]),
    ),
  };
}

async function packagedCharts(): Promise<string[]> {
  const root = await findRoot();
  const out = await mkdtemp(join(tmpdir(), "platform-charts-"));
  try {
    const { stdout } = await run("bash", [
      join(root, ".github/scripts/package-platform-charts.sh"),
      out,
    ]);
    return stdout
      .trim()
      .split("\n")
      .map((line) => (JSON.parse(line) as { name: string }).name);
  } finally {
    await rm(out, { recursive: true, force: true });
  }
}

async function appProject(repository: Repository, names: string[]) {
  const { charts, namespaces } = chartDeliveryValues(repository, lockOf(names));
  const documents = await render(
    "--set-json",
    `charts=${JSON.stringify(charts)}`,
    "--set-json",
    `namespaces=${JSON.stringify(namespaces)}`,
  );
  const project = documents.find((document) =>
    /^kind: AppProject$/m.test(document),
  )!;
  return { documents, project: parse(project) as AppProject };
}

test("the chart renders two RuntimeClass objects with the handler kata-clh-runtime-rs", async () => {
  expect(
    (await runtimeClasses()).map(({ apiVersion, kind, metadata, handler }) => ({
      apiVersion,
      kind,
      name: metadata.name,
      handler,
    })),
  ).toEqual(
    ["kata-clh-runtime-rs", "kata-clh-runtime-rs-writer-4gi"].map((name) => ({
      apiVersion: "node.k8s.io/v1",
      kind: "RuntimeClass",
      name,
      handler: "kata-clh-runtime-rs",
    })),
  );
});

test("the standard class has 200Mi of overhead and the writer-4gi class has 1224Mi", async () => {
  expect(
    Object.fromEntries(
      (await runtimeClasses()).map(({ metadata, overhead }) => [
        metadata.name,
        overhead.podFixed,
      ]),
    ),
  ).toEqual({
    "kata-clh-runtime-rs": { cpu: "100m", memory: "200Mi" },
    "kata-clh-runtime-rs-writer-4gi": { cpu: "100m", memory: "1224Mi" },
  });
});

test("with the flag off the platform render holds no RuntimeClass and the AppProject does not change", async () => {
  const repository = await loadRepository("nonprod");
  expect(repository.environment.features?.[flag]).toBe(false);
  const names = await packagedCharts();
  const off = await appProject(repository, names);
  const absent = await appProject(withoutComponent(repository), names);
  expect(off.documents).toEqual(absent.documents);
  expect(off.documents.join("\n")).not.toContain("RuntimeClass");
});

test("with the flag on Argo CD owns the component and the AppProject allows the kind RuntimeClass", async () => {
  const repository = withFlag(await loadRepository("nonprod"), true);
  expect(
    repository.catalog.components.find(({ name }) => name === release),
  ).toMatchObject({ owner: "argocd", featureFlag: flag });
  const { project } = await appProject(repository, await packagedCharts());
  expect(project.spec.clusterResourceWhitelist).toContainEqual({
    group: "node.k8s.io",
    kind: "RuntimeClass",
  });
  expect(project.spec.destinations).toContainEqual(
    expect.objectContaining({ namespace: "agent-sandboxes" }),
  );
});

test("a nonprod lock with the flag on holds the release of the component", async () => {
  const repository = withFlag(await loadRepository("nonprod"), true);
  const { charts, namespaces } = chartDeliveryValues(
    repository,
    lockOf(await packagedCharts()),
  );
  expect(charts[release]?.chart).toBe(`reg.example:5000/charts/${release}`);
  expect(namespaces[release]).toBe("agent-sandboxes");
});

test.each(["local", "vps", "managed-example", "prod"])(
  "refuses the flag turned on in %s, because it applies to nonprod only",
  async (environment) => {
    const repository = withFlag(await loadRepository(environment), true);
    await expect(validateRepository(repository)).rejects.toThrow(
      new RegExp(
        `flag ${flag} is on in the ${environment} overlay but .* marks it not applicable`,
      ),
    );
  },
);
