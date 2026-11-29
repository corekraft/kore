import { beforeEach, describe, expect, it, vi } from "vitest";
import { FakeTerminals } from "../terminal/index.js";
import {
  asRegistry,
  fakeDeps,
  fakeRegistry,
  type FakeDeps,
} from "./deps-support.js";
import type { Admitted } from "./spawn-hc-admit.js";
import { briefOperand } from "./spawn-hc-brief.js";
import { startSession } from "./spawn-hc-start.js";
import type { ProductBrief } from "./brief.js";

// What reaches an on-demand role's brief: the product documents spawn looked up, or the reason none can be named
// (plan 18 Step 6, #2352). The lookup itself is in spawn-product.spec.ts; this spec checks the brief it sends.
vi.mock("./spawn-hc-brief.js");
vi.mock("./spawn-record.js");

const PRODUCT: ProductBrief = {
  kind: "documents",
  product: "backup",
  files: ["docs/domains/backup/CHARTER.md"],
};

let deps: FakeDeps;
let terminals: FakeTerminals;
let admitted: Admitted;

beforeEach(async () => {
  vi.clearAllMocks();
  deps = fakeDeps();
  terminals = new FakeTerminals();
  await terminals.run({ argv: ["bash"], cwd: "/w" });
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
  } as unknown as Admitted;
});

/** The brief startSession handed the exec wrapper: the operand that briefOperand was given. */
function briefSent(): string {
  const call = vi.mocked(briefOperand).mock.calls[0];
  if (call === undefined) {
    throw new Error("briefOperand was not called");
  }
  return call[3];
}

describe("startSession names the product documents in an on-demand role's brief", () => {
  it("names the product and its domain documents, when the spawn carries a product", async () => {
    await startSession(deps, admitted, PRODUCT);
    expect(briefSent()).toContain(
      "Product: backup. Read its domain documents before you start:\n- docs/domains/backup/CHARTER.md",
    );
  });

  it("names no product when the spawn carries none", async () => {
    await startSession(deps, admitted);
    expect(briefSent()).not.toContain("Product");
  });

  it("says the labels could not be read, when the spawn's product is unread", async () => {
    await startSession(deps, admitted, { kind: "unread" });
    expect(briefSent()).toContain(
      "GitHub could not say which product this item belongs to",
    );
  });
});
