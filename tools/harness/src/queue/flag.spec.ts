import { beforeEach, describe, expect, it, vi } from "vitest";
import { environments, readOverlay } from "../flag/index.js";
import type { FileSystem } from "../runtime/index.js";
import {
  CRITICAL_ORDER_FLAG,
  FACTORY_BUDGET_FLAG,
  TICKET_QUEUE_FLAG,
  VERDICT_CARRY_FLAG,
  criticalOrderOn,
  factoryBudgetOn,
  ticketQueueOn,
  verdictCarryOn,
} from "./flag.js";

vi.mock("../flag/index.js", () => ({
  environments: vi.fn(),
  readOverlay: vi.fn(),
}));

const fs = {} as FileSystem;

beforeEach(() => {
  vi.resetAllMocks();
});

describe("ticketQueueOn", () => {
  it("names the tick-ticket-queue flag", () => {
    expect(TICKET_QUEUE_FLAG).toBe("tick-ticket-queue");
  });

  it("is off when there is no local overlay, and reads no overlay", async () => {
    vi.mocked(environments).mockResolvedValue(["vps"]);

    expect(await ticketQueueOn(fs, "/repo")).toBe(false);
    expect(readOverlay).not.toHaveBeenCalled();
  });

  it.each([
    [true, true],
    [false, false],
  ])(
    "is what the local overlay says about tick-ticket-queue when it sets it to %s",
    async (set, expected) => {
      vi.mocked(environments).mockResolvedValue(["local"]);
      vi.mocked(readOverlay).mockResolvedValue({
        name: "local",
        features: { [TICKET_QUEUE_FLAG]: set },
      } as never);

      expect(await ticketQueueOn(fs, "/repo")).toBe(expected);
      expect(readOverlay).toHaveBeenCalledWith(fs, "/repo", "local");
    },
  );

  it("is off when the local overlay does not name the flag at all", async () => {
    vi.mocked(environments).mockResolvedValue(["local"]);
    vi.mocked(readOverlay).mockResolvedValue({
      name: "local",
      features: {},
    } as never);

    expect(await ticketQueueOn(fs, "/repo")).toBe(false);
  });
});

describe("factoryBudgetOn", () => {
  it.each([true, false])(
    "is what the local overlay says about lane-factory-budget when it sets it to %s",
    async (set) => {
      vi.mocked(environments).mockResolvedValue(["local"]);
      vi.mocked(readOverlay).mockResolvedValue({
        name: "local",
        features: { "lane-factory-budget": set },
      } as never);

      expect(FACTORY_BUDGET_FLAG).toBe("lane-factory-budget");
      expect(await factoryBudgetOn(fs, "/repo")).toBe(set);
    },
  );
});

describe("verdictCarryOn", () => {
  it("names the verdict-carry flag", () => {
    expect(VERDICT_CARRY_FLAG).toBe("verdict-carry");
  });

  it.each([true, false])(
    "is what the local overlay says about verdict-carry when it sets it to %s",
    async (set) => {
      vi.mocked(environments).mockResolvedValue(["local"]);
      vi.mocked(readOverlay).mockResolvedValue({
        name: "local",
        features: { [VERDICT_CARRY_FLAG]: set },
      } as never);

      expect(await verdictCarryOn(fs, "/repo")).toBe(set);
      expect(readOverlay).toHaveBeenCalledWith(fs, "/repo", "local");
    },
  );

  it("is off when there is no local overlay, and reads no overlay", async () => {
    vi.mocked(environments).mockResolvedValue(["vps"]);

    expect(await verdictCarryOn(fs, "/repo")).toBe(false);
    expect(readOverlay).not.toHaveBeenCalled();
  });
});

describe("criticalOrderOn", () => {
  it("names the lane-critical-path-order flag", () => {
    expect(CRITICAL_ORDER_FLAG).toBe("lane-critical-path-order");
  });

  it.each([true, false])(
    "is what the local overlay says about lane-critical-path-order when it sets it to %s",
    async (set) => {
      vi.mocked(environments).mockResolvedValue(["local"]);
      vi.mocked(readOverlay).mockResolvedValue({
        name: "local",
        features: { "lane-critical-path-order": set },
      } as never);

      expect(await criticalOrderOn(fs, "/repo")).toBe(set);
    },
  );

  it("is off when the local overlay does not name the flag at all", async () => {
    vi.mocked(environments).mockResolvedValue(["local"]);
    vi.mocked(readOverlay).mockResolvedValue({
      name: "local",
      features: { "lane-factory-budget": true },
    } as never);

    expect(await criticalOrderOn(fs, "/repo")).toBe(false);
  });
});
