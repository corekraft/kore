import { describe, expect, it, vi } from "vitest";
import { LoopProofLedger } from "./tick-loop-ledger.js";

vi.mock("./harness-cli.js", () => ({
  HarnessCliError: class extends Error {},
}));

function ledger(labels: string[], ok = true) {
  const record = vi.fn().mockResolvedValue({ ok, message: "no" });
  const list = vi
    .fn()
    .mockResolvedValue({ events: labels.map((label) => ({ label })) });
  return {
    record,
    proofs: new LoopProofLedger({ list, record }, () => "now"),
  };
}

describe("LoopProofLedger", () => {
  it("gives the latest day each flag was started, ignoring landings", async () => {
    const { proofs } = ledger([
      "started:otlp:20261201",
      "started:otlp:20261203",
      "started:otlp:20261202",
      "landed:openbao:20261204",
    ]);

    expect(await proofs.runs()).toEqual(new Map([["otlp", "20261203"]]));
  });

  it("knows a mark only for the same flag and day", async () => {
    const { proofs } = ledger(["landed:otlp:20261204"]);

    expect(await proofs.marked("landed", "otlp", "20261204")).toBe(true);
    expect(await proofs.marked("landed", "otlp", "20261205")).toBe(false);
    expect(await proofs.marked("started", "otlp", "20261204")).toBe(false);
  });

  it("records a mark as one ledger event", async () => {
    const { proofs, record } = ledger([]);

    await proofs.mark("started", "otlp", "20261204");

    expect(record).toHaveBeenCalledWith({
      source: "claude",
      kind: "tick.live-proof",
      occurredAt: "now",
      idea: "#3277",
      label: "started:otlp:20261204",
    });
  });

  it("refuses to carry on when the ledger rejects the mark", async () => {
    const { proofs } = ledger([], false);

    await expect(proofs.mark("landed", "otlp", "20261204")).rejects.toThrow(
      "rejected",
    );
  });
});
