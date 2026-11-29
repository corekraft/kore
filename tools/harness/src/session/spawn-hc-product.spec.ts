import { beforeEach, describe, expect, it, vi } from "vitest";
import { FakeTerminals } from "../terminal/index.js";
import {
  asRegistry,
  fakeDeps,
  fakeRegistry,
  type FakeDeps,
} from "./deps-support.js";
import { buildBrief, type ProductBrief } from "./brief.js";
import type { Admitted } from "./spawn-hc-admit.js";
import { briefOperand } from "./spawn-hc-brief.js";
import { startSession } from "./spawn-hc-start.js";

// What startSession hands the brief builder: the product an on-demand role's spawn looked up, or none (plan 18
// Step 6, #2352). The rendered text is brief.spec and brief-product.spec's to check; this spec checks the hand-off.
vi.mock("./brief.js");
vi.mock("./spawn-hc-brief.js");
vi.mock("./spawn-record.js");

const PRODUCT: ProductBrief = {
  kind: "documents",
  product: "backup",
  files: ["docs/domains/backup/CHARTER.md"],
};

const BRIEF = "Decide the question.\n\nThe built brief text.";

let deps: FakeDeps;
let terminals: FakeTerminals;
let admitted: Admitted;

beforeEach(async () => {
  vi.clearAllMocks();
  deps = fakeDeps();
  terminals = new FakeTerminals();
  await terminals.run({ argv: ["bash"], cwd: "/w" });
  vi.mocked(buildBrief).mockReturnValue(BRIEF);
  vi.mocked(briefOperand).mockResolvedValue("Read the rules.");
  admitted = {
    requested: {
      values: {
        role: "judge",
        name: "backup-judge",
        brief: "Decide the question.",
        model: "claude-sonnet-5-5",
        effort: "high",
      },
      timeoutMs: 60_000,
      tier: { tierSource: "definition" },
      idea: "#338",
    },
    parent: { parent: "t1", delivery: false },
    terminals,
    reserved: {
      registry: asRegistry(fakeRegistry()),
      cwd: "/repo",
      main: "/main",
    },
  };
});

/** The input startSession gave the brief builder on its one call. */
function briefInput() {
  const call = vi.mocked(buildBrief).mock.calls[0];
  if (call === undefined) {
    throw new Error("buildBrief was not called");
  }
  return call[0];
}

describe("startSession gives the brief builder the spawn's product", () => {
  it("passes the product, with the task, name and role, when the spawn carries one", async () => {
    await startSession(deps, admitted, PRODUCT);
    expect(buildBrief).toHaveBeenCalledExactlyOnceWith({
      task: "Decide the question.",
      name: "backup-judge",
      role: "judge",
      product: PRODUCT,
    });
  });

  it("passes no product when the spawn carries none", async () => {
    await startSession(deps, admitted);
    expect(briefInput()).not.toHaveProperty("product");
  });

  it("passes an unread product through, so the brief can say the labels were not read", async () => {
    await startSession(deps, admitted, { kind: "unread" });
    expect(briefInput()).toHaveProperty("product", { kind: "unread" });
  });

  it("sends the brief the builder returned to the exec wrapper", async () => {
    await startSession(deps, admitted, PRODUCT);
    expect(briefOperand).toHaveBeenCalledWith(
      deps.fs,
      "/main",
      "backup-judge",
      BRIEF,
    );
  });
});
