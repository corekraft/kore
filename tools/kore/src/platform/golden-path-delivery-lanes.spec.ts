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

beforeEach(() => {
  vi.resetAllMocks();
});

test("holds back the lanes record while lanes-delivery is off", async () => {
  const values = await lanesDeliveryValues(
    repositoryIn("nonprod", { "lanes-delivery": false }),
  );
  expect(values).toEqual({ heldServices: ["lanes"] });
});

test("holds back the lanes record while lanes-delivery is absent", async () => {
  const values = await lanesDeliveryValues(repositoryIn("nonprod", {}));
  expect(values).toEqual({ heldServices: ["lanes"] });
});

test("holds back the lanes record in suborg tenancy environments too, whatever the record file says", async () => {
  const values = await lanesDeliveryValues(
    repositoryIn("prod", { "lanes-delivery": false, "suborg-tenancy": true }),
  );
  expect(values).toEqual({ heldServices: ["lanes"] });
});

test("holds nothing while lanes-delivery is on, so the sync selects the lanes record", async () => {
  const values = await lanesDeliveryValues(
    repositoryIn("nonprod", { "lanes-delivery": true }),
  );
  expect(values).toEqual({});
});

test("reads no record file, so a record that merges after a converge is held by the next converge's render", async () => {
  await lanesDeliveryValues(
    repositoryIn("nonprod", { "lanes-delivery": false }),
  );
  expect(access).not.toHaveBeenCalled();
});
