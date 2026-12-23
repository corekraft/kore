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
    code: 0,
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
    new Error(
      'render-skips-flag-off is off in nonprod; turn it on by running "harness flag activate render-skips-flag-off --environment nonprod" after a live-run or owner-waiver outcome is recorded for it (see "harness outcome record --help"). Activate sets features."render-skips-flag-off" in infra/environments/nonprod/environment.yaml. Then rerun.',
    ),
  );
  expect(runMock).not.toHaveBeenCalled();
});

test("composes when render-skips-flag-off is on", async () => {
  const runMock = vi.fn(async () => ({
    stdout: JSON.stringify({ features: { "config-delivery-composer": true } }),
    stderr: "",
    code: 0,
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
