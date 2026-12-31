import { beforeEach, expect, test, vi } from "vitest";
import type { Repository } from "../config/index.js";
import { flagServiceDeliveryValues } from "./golden-path-delivery-flag-service.js";
import { lanesDeliveryValues } from "./golden-path-delivery-lanes.js";
import { serviceRecordGateValues } from "./golden-path-delivery-records.js";
import { undercurrentDeliveryValues } from "./golden-path-delivery-undercurrent.js";

vi.mock("./golden-path-delivery-flag-service.js", () => ({
  flagServiceDeliveryValues: vi.fn(),
}));
vi.mock("./golden-path-delivery-lanes.js", () => ({
  lanesDeliveryValues: vi.fn(),
}));
vi.mock("./golden-path-delivery-undercurrent.js", () => ({
  undercurrentDeliveryValues: vi.fn(),
}));

const repository = { root: "/repo" } as unknown as Repository;

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(flagServiceDeliveryValues).mockResolvedValue({});
});

test("passes flagServiceDelivery when the flag-service gate lets its record through", async () => {
  vi.mocked(undercurrentDeliveryValues).mockResolvedValue({});
  vi.mocked(lanesDeliveryValues).mockResolvedValue({});
  vi.mocked(flagServiceDeliveryValues).mockResolvedValue({
    flagServiceDelivery: true,
  });

  const values = await serviceRecordGateValues(repository);

  expect(values).toEqual({ flagServiceDelivery: true });
});

test("passes the undercurrent gate and the Lanes gate into one set of values", async () => {
  vi.mocked(undercurrentDeliveryValues).mockResolvedValue({
    undercurrentDelivery: true,
  });
  vi.mocked(lanesDeliveryValues).mockResolvedValue({
    heldServices: ["lanes"],
  });

  const values = await serviceRecordGateValues(repository);

  expect(values).toEqual({
    undercurrentDelivery: true,
    heldServices: ["lanes"],
  });
});

test("passes nothing when both gates let every record through", async () => {
  vi.mocked(undercurrentDeliveryValues).mockResolvedValue({});
  vi.mocked(lanesDeliveryValues).mockResolvedValue({});

  const values = await serviceRecordGateValues(repository);

  expect(values).toEqual({});
});

test("asks every gate about the repository it was given", async () => {
  vi.mocked(undercurrentDeliveryValues).mockResolvedValue({});
  vi.mocked(lanesDeliveryValues).mockResolvedValue({});

  await serviceRecordGateValues(repository);

  expect(undercurrentDeliveryValues).toHaveBeenCalledWith(repository);
  expect(lanesDeliveryValues).toHaveBeenCalledWith(repository);
  expect(flagServiceDeliveryValues).toHaveBeenCalledWith(repository);
});

test("a refusal from the undercurrent gate reaches the caller, so the render stops", async () => {
  vi.mocked(undercurrentDeliveryValues).mockRejectedValue(
    new Error(
      "undercurrent-delivery is on in nonprod but suborg-tenancy is off",
    ),
  );
  vi.mocked(lanesDeliveryValues).mockResolvedValue({ heldServices: ["lanes"] });

  await expect(serviceRecordGateValues(repository)).rejects.toThrow(
    "undercurrent-delivery is on in nonprod but suborg-tenancy is off",
  );
});
