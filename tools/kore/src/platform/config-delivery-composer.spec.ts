import { beforeEach, expect, test, vi } from "vitest";
import type { Runner } from "../runtime/index.js";
import {
  composeConfigDeliveryFeatures,
  writeComposedFile,
} from "./config-delivery-composer.js";

vi.mock("node:fs/promises", () => ({
  mkdir: vi.fn(async () => undefined),
  writeFile: vi.fn(async () => undefined),
}));

const root = "/repo";
const commit = "9f3c2ab";
const overlay = "infra/environments/nonprod/environment.yaml";

function runnerShowing(
  text: string,
): Runner & { run: ReturnType<typeof vi.fn> } {
  const run = vi.fn(async () => ({ stdout: text, stderr: "", exitCode: 0 }));
  return { run } as unknown as Runner & { run: ReturnType<typeof vi.fn> };
}

function overlayWith(features: Record<string, boolean>): string {
  return JSON.stringify({ production: false, features });
}

beforeEach(() => {
  vi.clearAllMocks();
});

test("composes nothing and runs no git while config-delivery-composer is off", async () => {
  const runner = runnerShowing(overlayWith({}));
  const composed = await composeConfigDeliveryFeatures(
    { root, environment: "nonprod", commit, featureOn: false },
    runner,
  );
  expect(composed).toBeUndefined();
  expect(runner.run).not.toHaveBeenCalled();
});

test("reads the overlay at the named commit through git, not from the working tree", async () => {
  const runner = runnerShowing(overlayWith({}));
  await composeConfigDeliveryFeatures(
    { root, environment: "nonprod", commit, featureOn: true },
    runner,
  );
  expect(vi.mocked(runner.run).mock.calls[0]).toEqual([
    "git",
    ["-C", root, "show", `${commit}:${overlay}`],
  ]);
});

test("composes the overlay features into kore-config-delivery/features.json, sorted by name", async () => {
  const runner = runnerShowing(
    overlayWith({ "external-dns": false, "config-delivery-composer": true }),
  );
  const composed = await composeConfigDeliveryFeatures(
    { root, environment: "nonprod", commit, featureOn: true },
    runner,
  );
  expect(composed).toEqual({
    relativePath: "kore-config-delivery/features.json",
    text: '{\n  "features": {\n    "config-delivery-composer": true,\n    "external-dns": false\n  }\n}\n',
  });
});

test("a changed feature value at the commit changes the composed text", async () => {
  const before = await composeConfigDeliveryFeatures(
    { root, environment: "nonprod", commit, featureOn: true },
    runnerShowing(overlayWith({ "external-dns": false })),
  );
  const after = await composeConfigDeliveryFeatures(
    { root, environment: "nonprod", commit, featureOn: true },
    runnerShowing(overlayWith({ "external-dns": true })),
  );
  expect(after?.text).not.toEqual(before?.text);
  expect(after?.text).toContain('"external-dns": true');
});

test("an overlay that lists its features in another order composes the same bytes", async () => {
  const first = await composeConfigDeliveryFeatures(
    { root, environment: "nonprod", commit, featureOn: true },
    runnerShowing(overlayWith({ a: true, b: false })),
  );
  const second = await composeConfigDeliveryFeatures(
    { root, environment: "nonprod", commit, featureOn: true },
    runnerShowing(overlayWith({ b: false, a: true })),
  );
  expect(second?.text).toEqual(first?.text);
});

test("refuses an overlay at the commit that is not JSON-compatible, naming the file and the commit", async () => {
  const runner = runnerShowing("features:\n  a: true\n");
  await expect(
    composeConfigDeliveryFeatures(
      { root, environment: "nonprod", commit, featureOn: true },
      runner,
    ),
  ).rejects.toThrow(
    `${overlay} at ${commit} is not JSON-compatible; write it in JSON syntax and commit it, then rerun`,
  );
});

test("refuses a commit that git cannot show, naming the commit and the overlay", async () => {
  const runner = {
    run: vi.fn(async () => {
      throw new Error("fatal: invalid object name");
    }),
  } as unknown as Runner;
  await expect(
    composeConfigDeliveryFeatures(
      { root, environment: "nonprod", commit, featureOn: true },
      runner,
    ),
  ).rejects.toThrow(
    `cannot read ${overlay} at commit ${commit}; fetch the commit into this checkout, then rerun`,
  );
});

test("writes the composed file under the output directory, creating its folder first", async () => {
  const { mkdir, writeFile } = await import("node:fs/promises");
  const target = await writeComposedFile("/out", {
    relativePath: "kore-config-delivery/features.json",
    text: "{}\n",
  });
  expect(target).toEqual("/out/kore-config-delivery/features.json");
  expect(mkdir).toHaveBeenCalledWith("/out/kore-config-delivery", {
    recursive: true,
  });
  expect(writeFile).toHaveBeenCalledWith(
    "/out/kore-config-delivery/features.json",
    "{}\n",
  );
});
