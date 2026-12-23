import { access } from "node:fs/promises";
import { beforeEach, expect, test, vi } from "vitest";
import type { Repository } from "../config/index.js";
import { lanesDeliveryValues } from "./golden-path-delivery-lanes.js";

vi.mock("node:fs/promises");

function repositoryIn(name: string, features: Record<string, boolean>) {
  return {
    root: "/repo",
    environment: { name, features },
  } as unknown as Repository;
}

function recordExists(exists: boolean) {
  vi.mocked(access).mockImplementation((async (path: string) => {
    if (path !== "/repo/infra/services/lanes.yaml") {
      throw new Error(`unexpected access of ${path}`);
    }
    if (!exists) {
      throw Object.assign(new Error("missing"), { code: "ENOENT" });
    }
  }) as unknown as typeof access);
}

beforeEach(() => {
  vi.resetAllMocks();
  recordExists(true);
});

test("holds back the lanes record while lanes-delivery is off and the record exists", async () => {
  const values = await lanesDeliveryValues(
    repositoryIn("nonprod", { "lanes-delivery": false }),
  );
  expect(values).toEqual({ heldServices: ["lanes"] });
});

test("holds back the lanes record while lanes-delivery is absent and the record exists", async () => {
  const values = await lanesDeliveryValues(repositoryIn("nonprod", {}));
  expect(values).toEqual({ heldServices: ["lanes"] });
});

test("holds nothing while lanes-delivery is on, so the sync selects the lanes record", async () => {
  const values = await lanesDeliveryValues(
    repositoryIn("nonprod", { "lanes-delivery": true }),
  );
  expect(values).toEqual({});
  expect(access).not.toHaveBeenCalled();
});

test("holds nothing while lanes-delivery is off and no lanes record exists, so the render stays the same as main", async () => {
  recordExists(false);
  const values = await lanesDeliveryValues(
    repositoryIn("nonprod", { "lanes-delivery": false }),
  );
  expect(values).toEqual({});
});

test("refuses to guess when reading the lanes record fails for a reason other than a missing file", async () => {
  vi.mocked(access).mockRejectedValue(
    Object.assign(new Error("permission denied"), { code: "EACCES" }),
  );
  await expect(
    lanesDeliveryValues(repositoryIn("nonprod", { "lanes-delivery": false })),
  ).rejects.toThrow("permission denied");
});
