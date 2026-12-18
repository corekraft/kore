import { expect, test, vi } from "vitest";
import { type Runner } from "../runtime/index.js";
import { composeConfigDeliveryFeatures } from "./config-delivery-composer.js";

vi.mock("node:fs/promises");

const root = "/repo";
const commit = "9f3c2ab";

function runnerShowing(text: string): Runner {
  return {
    run: vi.fn(async () => ({ stdout: text, stderr: "", exitCode: 0 })),
  } as unknown as Runner;
}

test("refuses render-skips-flag-off off with actionable error naming flag and environment, before git", async () => {
  const runner = runnerShowing(JSON.stringify({ features: {} }));
  await expect(
    composeConfigDeliveryFeatures(
      {
        root,
        environment: {
          name: "nonprod",
          features: {
            "config-delivery-composer": true,
            "render-skips-flag-off": false,
          },
        },
        commit,
      },
      runner,
    ),
  ).rejects.toThrow(
    "render-skips-flag-off is off in nonprod; turn it on before running this composer",
  );
  expect(runner.run).not.toHaveBeenCalled();
});

test("composes when render-skips-flag-off is on", async () => {
  const runner = runnerShowing(
    JSON.stringify({ features: { "config-delivery-composer": true } }),
  );
  const composed = await composeConfigDeliveryFeatures(
    {
      root,
      environment: {
        name: "nonprod",
        features: {
          "config-delivery-composer": true,
          "render-skips-flag-off": true,
        },
      },
      commit,
    },
    runner,
  );
  expect(composed?.relativePath).toBe("kore-config-delivery/features.json");
  expect(runner.run).toHaveBeenCalled();
});
