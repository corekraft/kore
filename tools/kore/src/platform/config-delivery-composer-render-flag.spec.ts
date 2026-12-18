import { expect, test, vi } from "vitest";
import { type Runner } from "../runtime/index.js";
import { composeConfigDeliveryFeatures } from "./config-delivery-composer.js";

vi.mock("node:fs/promises");

const root = "/repo";
const commit = "9f3c2ab";

test("refuses render-skips-flag-off off with actionable error naming flag and environment, before git", async () => {
  const runMock = vi.fn(async () => ({
    stdout: JSON.stringify({ features: {} }),
    stderr: "",
    exitCode: 0,
  }));
  const runner: Runner = { run: runMock };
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
  expect(runMock).not.toHaveBeenCalled();
});

test("composes when render-skips-flag-off is on", async () => {
  const runMock = vi.fn(async () => ({
    stdout: JSON.stringify({ features: { "config-delivery-composer": true } }),
    stderr: "",
    exitCode: 0,
  }));
  const runner: Runner = { run: runMock };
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
  expect(runMock).toHaveBeenCalled();
});
