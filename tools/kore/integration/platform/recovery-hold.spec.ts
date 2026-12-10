import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { expect, test } from "vitest";
import {
  loadRepository,
  platformArgocdDeliveryFlag,
  platformSyncWindowFlag,
  type Repository,
} from "../../src/config/index.js";
import {
  helmTemplateArgs,
  recoveryHoldUp,
  withAbsoluteChart,
} from "../../src/platform/index.js";
import type { Runner } from "../../src/runtime/index.js";

const handedOver = [
  "opa-authorizer",
  "kore-postgresql-api",
  "kore-policy-templates",
  "kore-policy-constraints",
  "kore-local-tls",
  "kore-platform-config",
];
const digest = `sha256:${"a".repeat(64)}`;
const chartDelivery = {
  charts: Object.fromEntries(
    handedOver.map((name) => [
      name,
      { chart: `registry.example/charts/${name}`, digest },
    ]),
  ),
  namespaces: Object.fromEntries(handedOver.map((name) => [name, name])),
  gatewayClassName: "istio",
  platformDomain: "corekraft.ca",
  platformHostname: "*.platform.corekraft.ca",
  syncWindow: true as const,
};
const delivering = {
  [platformArgocdDeliveryFlag]: true,
  [platformSyncWindowFlag]: true,
};
const calls: string[] = [];
const scriptedRunner = {
  run: async (command: string) => {
    calls.push(command);
    throw new Error(`the recovery hold reaches no cluster, but ${command} ran`);
  },
} as unknown as Runner;

async function withFlags(): Promise<Repository> {
  const repository = await loadRepository("local");
  return {
    ...repository,
    environment: {
      ...repository.environment,
      features: { ...repository.environment.features, ...delivering },
    },
    chartDelivery,
  };
}

async function appProjectOf(repository: Repository): Promise<string> {
  const component = repository.catalog.components.find(
    (c) => c.name === "kore-config-delivery",
  )!;
  const { stdout } = await promisify(execFile)(
    "helm",
    withAbsoluteChart(
      repository,
      component,
      helmTemplateArgs(repository, component),
    ),
  );
  return stdout
    .split("\n---\n")
    .find((doc) => /^kind: AppProject$/m.test(doc))!;
}

test("a recover creates the hold: the configuration AppProject renders a deny window over every application, and no cluster is reached", async () => {
  const { repository } = await recoveryHoldUp(
    await withFlags(),
    scriptedRunner,
    true,
  );

  expect(calls).toEqual([]);
  expect(await appProjectOf(repository)).toMatch(
    /syncWindows:\n\s+- kind: deny\n[\s\S]*applications:\n\s+- "\*"/,
  );
});

test("an ordinary platform up renders no window, since it creates no hold", async () => {
  const { repository, hold } = await recoveryHoldUp(
    await withFlags(),
    scriptedRunner,
    undefined,
  );

  expect(calls).toEqual([]);
  expect(hold).toBeUndefined();
  expect(await appProjectOf(repository)).not.toContain("syncWindows");
});
