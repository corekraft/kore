import { expect, test } from "vitest";
import type { Repository } from "../config/index.js";
import { flagServiceDeliveryValues } from "./golden-path-delivery-flag-service.js";

function repositoryIn(name: string, features: Record<string, boolean>) {
  return {
    root: "/repo",
    environment: { name, features },
  } as unknown as Repository;
}

test("carries flagServiceDelivery when flag-service is on, so the sync delivers the flag service record", async () => {
  const values = await flagServiceDeliveryValues(
    repositoryIn("local", { "flag-service": true }),
  );
  expect(values).toEqual({ flagServiceDelivery: true });
});

test("carries no flagServiceDelivery while flag-service is off, so the sync holds the flag service record back", async () => {
  const values = await flagServiceDeliveryValues(
    repositoryIn("local", { "flag-service": false }),
  );
  expect(values).toEqual({});
});

test("carries no flagServiceDelivery when the environment does not declare flag-service at all", async () => {
  const values = await flagServiceDeliveryValues(repositoryIn("local", {}));
  expect(values).toEqual({});
});
