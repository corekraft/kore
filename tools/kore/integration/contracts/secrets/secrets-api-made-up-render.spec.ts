import { parseAllDocuments } from "yaml";
import { expect, test } from "vitest";
import { loadRepository } from "../../../src/config/index.js";
import { madeUpChartValues } from "../../../src/security/secrets-made-up-chart-values.js";
import { renderSecretsApi } from "./secrets-api-release-render-support.js";

const madeUpVariable = "SECRETS_API_MADE_UP_VALUES";

async function madeUpEnvValues(
  record: Parameters<typeof madeUpChartValues>[0],
): Promise<string[]> {
  const values = madeUpChartValues(record);
  const rendered = await renderSecretsApi({
    madeUpValues: values.madeUpValues,
    environment: values.environment,
  });
  const deployment = parseAllDocuments(rendered)
    .map((document) => document.toJS() as Record<string, unknown>)
    .find(
      (document) =>
        document?.kind === "Deployment" &&
        (document.metadata as { name?: string } | undefined)?.name ===
          "secrets-api",
    ) as
    | {
        spec: {
          template: {
            spec: {
              containers: { env: { name: string; value?: unknown }[] }[];
            };
          };
        };
      }
    | undefined;
  return (deployment?.spec.template.spec.containers[0]?.env ?? [])
    .filter((entry) => entry.name === madeUpVariable)
    .map((entry) => String(entry.value));
}

test("the chart renders the made-up setting on for a kore-local record with the flag on", async () => {
  const local = {
    name: "local",
    features: { "secrets-api-made-up-values": true },
  } as Parameters<typeof madeUpChartValues>[0];
  expect(await madeUpEnvValues(local)).toEqual(["on"]);
});

test("the chart renders the made-up setting on for a kore-nonprod record with the flag on", async () => {
  const nonprod = {
    name: "nonprod",
    features: { "secrets-api-made-up-values": true },
  } as Parameters<typeof madeUpChartValues>[0];
  expect(await madeUpEnvValues(nonprod)).toEqual(["on"]);
});

test("the prod render holds no on: the made-up setting is off for the prod record of the repository", async () => {
  const repository = await loadRepository("prod");
  const values = await madeUpEnvValues(repository.environment);
  expect(values).toEqual(["off"]);
  expect(values).not.toContain("on");
});
