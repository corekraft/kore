import { beforeEach, describe, expect, it, vi } from "vitest";
import type { CommandContext } from "../runtime/index.js";
import { admitAndRecord } from "./spawn-hc-admit-record.js";
import { recordFactoryTicket } from "./spawn-factory.js";
import { admit } from "./spawn-hc-admit.js";

vi.mock("./spawn-factory.js", () => ({ recordFactoryTicket: vi.fn() }));
vi.mock("./spawn-hc-admit.js", () => ({ admit: vi.fn() }));

const deps = { stderr: vi.fn() };
const context = { deps } as unknown as CommandContext;

const ADMITTED = {
  requested: { values: { role: "writer" }, idea: "#4" },
  reserved: { main: "/main" },
};

beforeEach(() => {
  vi.resetAllMocks();
});

const shareOf = vi.fn();

describe("admitAndRecord records the launched ticket only after every admission check passed", () => {
  it("records the writer's ticket for an admitted launch, and hands back the admission", async () => {
    vi.mocked(admit).mockResolvedValue(ADMITTED as never);

    expect(await admitAndRecord(context, shareOf)).toBe(ADMITTED);
    expect(recordFactoryTicket).toHaveBeenCalledWith(
      deps,
      "/main",
      "writer",
      "#4",
      shareOf,
    );
  });

  it("records nothing when admission refuses the launch, and hands back the refusal", async () => {
    const refusal = { error: "a writer needs --worktree", code: 2 };
    vi.mocked(admit).mockResolvedValue(refusal);

    expect(await admitAndRecord(context, shareOf)).toBe(refusal);
    expect(recordFactoryTicket).not.toHaveBeenCalled();
  });
});
