import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { test } from "vitest";
import {
  loadRepository,
  platformArgocdDeliveryFlag,
  type Component,
  type Repository,
} from "../../src/config/index.js";
import {
  helmTemplateArgs,
  helmValuesInput,
  withAbsoluteChart,
} from "../../src/platform/index.js";
import { composeEnvironmentDelivery } from "./chart-delivery-render-support.js";

const maxBuffer = 256 * 1024 * 1024;

function deliveryComponent(repository: Repository): Component {
  const component = repository.catalog.components.find(
    (candidate) => candidate.name === "kore-config-delivery",
  );
  assert.ok(component, "the catalog has kore-config-delivery");
  return component;
}

function helmTemplate(
  repository: Repository,
  component: Component,
  args: string[],
  input?: string,
): string {
  return execFileSync(
    "helm",
    withAbsoluteChart(repository, component, args),
    {
      cwd: repository.root,
      encoding: "utf8",
      input,
      maxBuffer,
    },
  );
}

function legacyArgs(
  args: string[],
  releaseValues: Record<string, string[]>,
): string[] {
  const at = args.findIndex(
    (argument, position) =>
      argument === "--values" && args[position + 1] === "-",
  );
  assert.ok(at >= 0, "the template takes release values on stdin");
  return [
    ...args.slice(0, at),
    "--set-json",
    `releaseValues=${JSON.stringify(releaseValues)}`,
    ...args.slice(at + 2),
  ];
}

for (const environment of [
  "local",
  "managed-example",
  "nonprod",
  "prod",
  "vps",
]) {
  test(`the kore-config-delivery render before and after the repair is byte-equal with the ${environment} environment overlay`, async () => {
    const base = await loadRepository(environment);
    const flagged: Repository = {
      ...base,
      environment: {
        ...base.environment,
        features: {
          ...base.environment.features,
          [platformArgocdDeliveryFlag]: true,
        },
      },
    };
    const repository = await composeEnvironmentDelivery(flagged);
    const component = deliveryComponent(repository);
    const releaseValues = repository.chartDelivery?.releaseValues;
    assert.ok(
      releaseValues !== undefined &&
        Object.keys(releaseValues).length > 0,
      `${environment} gives kore-config-delivery release values`,
    );
    const args = helmTemplateArgs(repository, component);
    const input = helmValuesInput(repository, component);
    assert.ok(input !== undefined, `${environment} gives helm release values`);
    const before = helmTemplate(
      repository,
      component,
      legacyArgs(args, releaseValues),
    );
    const after = helmTemplate(repository, component, args, input);
    assert.equal(after, before);
  });
}

test("release values larger than 131071 bytes render, so helm starts and renders the Application", async () => {
  const repository = await composeEnvironmentDelivery(
    await loadRepository("local"),
  );
  assert.ok(repository.chartDelivery !== undefined);
  const marker = "a".repeat(140_000);
  const releaseValues = {
    "kore-local-tls": [`gateway:\n  hostname: ${marker}\n`],
  };
  assert.ok(
    Buffer.byteLength(releaseValues["kore-local-tls"][0]!, "utf8") > 131_071,
    "the release values are larger than the 131071 byte argument limit",
  );
  const component = deliveryComponent(repository);
  const composed: Repository = {
    ...repository,
    chartDelivery: { ...repository.chartDelivery, releaseValues },
  };
  const args = helmTemplateArgs(composed, component);
  const input = helmValuesInput(composed, component);
  assert.ok(input !== undefined);
  assert.equal(args.join("\0").includes(marker), false);
  const rendered = helmTemplate(composed, component, args, input);
  assert.match(rendered, /kind: Application/);
  assert.ok(rendered.includes(marker));
});
