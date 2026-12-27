import { expect, test, vi } from "vitest";
import type { Repository } from "../config/index.js";
import { flagServiceDeliveryValues } from "./golden-path-delivery-flag-service.js";
import { heldBackServiceValues } from "./golden-path-delivery-hold-backs.js";
import { undercurrentDeliveryValues } from "./golden-path-delivery-undercurrent.js";

vi.mock("./golden-path-delivery-undercurrent.js", () => ({
  undercurrentDeliveryValues: vi.fn(),
}));
vi.mock("./golden-path-delivery-flag-service.js", () => ({
  flagServiceDeliveryValues: vi.fn(),
}));

const repository = { root: "/repo" } as unknown as Repository;

test("carries undercurrentDelivery and flagServiceDelivery together when both services are on", async () => {
  vi.mocked(undercurrentDeliveryValues).mockResolvedValue({
    undercurrentDelivery: true,
  });
  vi.mocked(flagServiceDeliveryValues).mockResolvedValue({
    flagServiceDelivery: true,
  });

  expect(await heldBackServiceValues(repository)).toEqual({
    undercurrentDelivery: true,
    flagServiceDelivery: true,
  });
});

test("carries neither value while both services are off, so the sync holds both records back", async () => {
  vi.mocked(undercurrentDeliveryValues).mockResolvedValue({});
  vi.mocked(flagServiceDeliveryValues).mockResolvedValue({});

  expect(await heldBackServiceValues(repository)).toEqual({});
});

test("carries only flagServiceDelivery while undercurrent is off and the flag service is on", async () => {
  vi.mocked(undercurrentDeliveryValues).mockResolvedValue({});
  vi.mocked(flagServiceDeliveryValues).mockResolvedValue({
    flagServiceDelivery: true,
  });

  expect(await heldBackServiceValues(repository)).toEqual({
    flagServiceDelivery: true,
  });
});

test("passes the repository to each service's values, so each reads its own flag", async () => {
  vi.mocked(undercurrentDeliveryValues).mockResolvedValue({});
  vi.mocked(flagServiceDeliveryValues).mockResolvedValue({});

  await heldBackServiceValues(repository);

  expect(undercurrentDeliveryValues).toHaveBeenCalledWith(repository);
  expect(flagServiceDeliveryValues).toHaveBeenCalledWith(repository);
});
