import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { mkdtemp, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "vitest";
import {
  enabledComponents,
  loadRepository,
  openbaoSnapshotsFlag,
  platformArgocdDeliveryFlag,
  releaseOwner,
  type ApprovedImageManifest,
  type Component,
  type Repository,
} from "../../src/config/index.js";
import {
  composeChartDelivery,
  helmTemplateArgs,
  helmValuesInput,
  withAbsoluteChart,
} from "../../src/platform/index.js";

const digest = (fill: string) => `sha256:${fill.repeat(64)}`;

const backupDeclaration: NonNullable<Repository["environment"]["backup"]> = {
  schedule: "03:30",
  target: {
    endpoint: "https://s3.example.com",
    bucket: "kore-backup-test",
    region: "local",
    pathStyle: true,
    kind: "interim",
    credentials: { secret: "kore-backup-target-test" },
  },
  retention: { daily: 14 },
};

const throwawayRecipients = [
  "age1aglys0k0t0veac06u7qxwnnss58830kckc6fdn4y049dzvejx4vsl2f0hu",
  "age15rqqd3c7t086rv5twzel6yf6k86qqc4p39gdgsau2d846puf94ese5axdq",
];

function withBackupImage(
  approved: ApprovedImageManifest,
): ApprovedImageManifest {
  return {
    ...approved,
    images: approved.images.map((entry) =>
      entry.name === "kore-backup"
        ? {
            ...entry,
            image: `registry.example/kore-backup@sha256:${"0".repeat(64)}`,
          }
        : entry,
    ),
  };
}

interface Application {
  namespace: string;
  values: Record<string, unknown>;
  parameters: [string, string][];
}

const issuerNotYetDeliveredFlag = "external-gateway-static-listener";

const profiles: Record<string, (flag: string) => boolean> = {
  [`all flags on except ${issuerNotYetDeliveredFlag}, whose issuer the chart delivery path does not carry yet, and openbao-snapshots, which needs an egress list that no overlay declares yet`]:
    (flag) =>
      flag !== issuerNotYetDeliveredFlag && flag !== openbaoSnapshotsFlag,
  "all flags off except platform-argocd-delivery": (flag) =>
    flag === platformArgocdDeliveryFlag,
};

function withFlags(
  repository: Repository,
  on: (flag: string) => boolean,
): Repository {
  const flags = new Set([
    ...Object.keys(repository.environment.features ?? {}),
    ...repository.catalog.components.flatMap((c) =>
      c.featureFlag === undefined ? [] : [c.featureFlag],
    ),
  ]);
  const features = Object.fromEntries(
    [...flags].map((flag) => [flag, on(flag)]),
  );
  const backups = features["database-backups"] === true;
  return {
    ...repository,
    environment: {
      ...repository.environment,
      features,
      ...(backups ? { backup: backupDeclaration } : {}),
    },
    ...(backups
      ? {
          backupFacts: { targetKind: "interim" as const, services: {} },
          sopsRecipients: throwawayRecipients,
          approved: withBackupImage(repository.approved),
        }
      : {}),
  };
}

function lockFor(names: string[]) {
  return {
    version: 1,
    authorizedSigners: ["signer"],
    entries: Object.fromEntries(
      names.map((name) => [
        name,
        {
          chart: `registry.example/charts/${name}`,
          version: "0.0.0-0123456789ab",
          digest: digest("a"),
          signer: "signer",
        },
      ]),
    ),
  };
}

function applicationsOf(rendered: string): Map<string, Application> {
  const applications = new Map<string, Application>();
  for (const doc of rendered.split("\n---\n")) {
    const name = /^ {2}name: (.+)$/m.exec(doc)?.[1];
    if (name === undefined || !/^kind: Application$/m.test(doc)) {
      continue;
    }
    const valuesText = /^ {6}valuesObject: (.+)$/m.exec(doc)?.[1];
    applications.set(name.replace(/"/g, ""), {
      namespace: /^ {4}namespace: "?([^"\n]+)"?$/m.exec(doc)![1]!,
      values: valuesText === undefined ? {} : JSON.parse(valuesText),
      parameters: [
        ...doc.matchAll(/- name: "([^"]+)"\n\s+value: "([^"]*)"/g),
      ].map((match): [string, string] => [match[1] ?? "", match[2] ?? ""]),
    });
  }
  return applications;
}

async function renderedBy(
  repository: Repository,
  component: Component,
  args: string[],
): Promise<string> {
  const input = helmValuesInput(repository, component);
  return await new Promise<string>((resolve, reject) => {
    const child = execFile(
      "helm",
      withAbsoluteChart(repository, component, args),
      { maxBuffer: 256 * 1024 * 1024 },
      (error, stdout, stderr) =>
        error ? reject(new Error(`${error.message}\n${stderr}`)) : resolve(stdout),
    );
    child.stdin?.end(input);
  });
}

for (const [profile, on] of Object.entries(profiles)) {
  const flagged = withFlags(await loadRepository("local"), on);
  const handedOver = enabledComponents(flagged).filter(
    (c) => releaseOwner(flagged.environment, c) === "argocd",
  );
  const localCharts = handedOver.filter((c) => c.kind === "local-chart");

  const directory = await mkdtemp(join(tmpdir(), "argocd-render-"));
  const lockPath = join(directory, "platform-charts.lock.json");
  await writeFile(
    lockPath,
    JSON.stringify(lockFor(handedOver.map((c) => c.name))),
  );
  const repository = await composeChartDelivery(
    { ...flagged, chartDelivery: undefined },
    lockPath,
  );
  const delivery = repository.catalog.components.find(
    (c) => c.name === "kore-config-delivery",
  )!;
  const applications = applicationsOf(
    await renderedBy(
      repository,
      delivery,
      helmTemplateArgs(repository, delivery),
    ),
  );

  for (const component of localCharts) {
    const application = applications.get(component.name);
    if (application === undefined) {
      throw new Error(
        `kore-config-delivery renders no Application for ${component.name}`,
      );
    }

    test(`${component.name} renders from the values its Argo CD Application carries, with ${profile}, so Argo CD does not fail the release on a template error`, async () => {
      const valuesFile = join(directory, `${component.name}.values.json`);
      await writeFile(valuesFile, JSON.stringify(application.values));
      await renderedBy(repository, component, [
        "template",
        component.name,
        component.chart!,
        "--namespace",
        application.namespace,
        "--include-crds",
        "--values",
        valuesFile,
        ...application.parameters.flatMap(([key, value]) => [
          "--set",
          `${key}=${value}`,
        ]),
      ]);
    });

    test(`${component.name} renders under Argo CD exactly as it renders on the Helm path, with ${profile}, so the handover changes nothing it deploys`, async () => {
      const valuesFile = join(directory, `${component.name}.values.json`);
      await writeFile(valuesFile, JSON.stringify(application.values));
      const viaArgocd = await renderedBy(repository, component, [
        "template",
        component.name,
        component.chart!,
        "--namespace",
        application.namespace,
        "--include-crds",
        "--values",
        valuesFile,
        ...application.parameters.flatMap(([key, value]) => [
          "--set",
          `${key}=${value}`,
        ]),
      ]);
      const viaHelm = await renderedBy(
        repository,
        component,
        helmTemplateArgs(repository, component),
      );
      assert.equal(viaArgocd, viaHelm);
    });
  }
}
