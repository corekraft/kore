import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  denyList,
  parseInventory,
  settingsWithDeny,
} from "../guardrail/index.js";
import { IdeaRepository } from "../idea/index.js";
import { contextWith, fakeLedger } from "./command-support.js";
import {
  promotePorts,
  readScan,
  refuseUnderOwnerStop,
} from "./guardrail-promote-ports.js";
import { ownerStopOf } from "./owner-stop-gate.js";
import { ownerLogin } from "./poll-helpers.js";

vi.mock("../guardrail/index.js", () => ({
  GuardrailError: class extends Error {},
  INVENTORY_PATH: ".claude/guardrails.yaml",
  denyList: vi.fn(),
  parseInventory: vi.fn(),
  settingsWithDeny: vi.fn(),
}));
vi.mock("../idea/index.js", () => ({ IdeaRepository: vi.fn() }));
vi.mock("./owner-stop-gate.js", () => ({ ownerStopOf: vi.fn() }));
vi.mock("./poll-helpers.js", () => ({ ownerLogin: vi.fn() }));

const run = vi.fn();
const readFile = vi.fn();
const writeFile = vi.fn();
const record = vi.fn();
const context = contextWith({
  runner: { run },
  fs: { readFile, writeFile },
  clock: { now: () => new Date("2026-01-02T03:04:05.000Z") },
  root: () => Promise.resolve("/wt"),
  cwd: "/work",
  env: {},
});

const ports = () => {
  const { ledger } = fakeLedger([{ label: "a:audit>enforce" }]);
  ledger.record = record;
  return promotePorts(context, { repo: "o/r", ledger, idea: "224" });
};

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(IdeaRepository).mockImplementation(function () {
    return {
      get: () => Promise.resolve({ number: "0224" }),
    } as unknown as IdeaRepository;
  });
  readFile.mockResolvedValue("TEXT");
  record.mockResolvedValue({ ok: true });
  run.mockResolvedValue({ code: 0, stdout: "{}", stderr: "" });
  vi.mocked(ownerLogin).mockResolvedValue("owner");
  vi.mocked(ownerStopOf).mockResolvedValue({ stopped: false });
});

describe("the owner stop before a promotion", () => {
  it("passes while no hold stands", async () => {
    await refuseUnderOwnerStop(context, "/main", "o/r");

    expect(ownerStopOf).toHaveBeenCalledWith(context, "/main", "o/r", "owner");
  });

  it.each([
    ["a standing hold", { stopped: true as const, reason: "held" }, "held"],
    ["comments it cannot read", { error: "unreadable" }, "unreadable"],
  ])("refuses on %s", async (_name, stop, message) => {
    vi.mocked(ownerStopOf).mockResolvedValue(stop);

    await expect(refuseUnderOwnerStop(context, "/main", "o/r")).rejects.toThrow(
      message,
    );
  });

  it("refuses when the owner cannot be named", async () => {
    vi.mocked(ownerLogin).mockResolvedValue({ error: "no owner" });

    await expect(refuseUnderOwnerStop(context, "/main", "o/r")).rejects.toThrow(
      "no owner",
    );
  });
});

describe("the scan report", () => {
  it("is read from the working directory as JSON", async () => {
    readFile.mockResolvedValue('{"a":1}');

    expect(await readScan(context, "scan.json")).toEqual({ a: 1 });
    expect(readFile).toHaveBeenCalledWith("/work/scan.json");
  });

  it("is refused by name when it does not exist", async () => {
    readFile.mockRejectedValue(
      Object.assign(new Error("gone"), { code: "ENOENT" }),
    );

    await expect(readScan(context, "scan.json")).rejects.toThrow(
      "scan.json does not exist",
    );
  });

  it("is refused when it is not JSON", async () => {
    await expect(readScan(context, "scan.json")).rejects.toThrow("not JSON");
  });
});

describe("the promotion's ports", () => {
  it("writes the inventory and the deny list in the checkout", async () => {
    vi.mocked(parseInventory).mockReturnValue({ guardrails: [] });
    vi.mocked(denyList).mockReturnValue([]);
    vi.mocked(settingsWithDeny).mockReturnValue("SETTINGS");
    const made = await ports();

    await made.writeInventory("NEW");
    await made.syncDeny({ guardrails: [] });

    expect(writeFile.mock.calls).toEqual([
      ["/wt/.claude/guardrails.yaml", "NEW"],
      ["/wt/.claude/settings.json", "SETTINGS"],
    ]);
  });

  it("lists the activations in ledger order, and records a new one", async () => {
    const made = await ports();

    expect(await made.activations()).toEqual(["a:audit>enforce"]);
    expect(await made.recordEvent("b:audit>enforce", "0224")).toEqual({
      ok: true,
    });
    expect(record).toHaveBeenCalledWith(
      expect.objectContaining({ kind: "guardrail.activated", idea: "0224" }),
    );

    record.mockResolvedValue({ ok: false, message: "bad" });
    expect(await made.recordEvent("b:audit>enforce", "0224")).toEqual({
      ok: false,
      message: "bad",
    });
  });

  it("finds its own comment on the issue by the marker", async () => {
    run.mockResolvedValue({
      code: 0,
      stdout: '{"comments":[{"body":"x <!-- m --> y"}]}',
      stderr: "",
    });
    const made = await ports();

    expect(await made.commented("224", "<!-- m -->")).toBe(true);
    expect(await made.commented("224", "<!-- n -->")).toBe(false);
  });

  it("posts the comment", async () => {
    await (await ports()).comment("224", "BODY");

    expect(run).toHaveBeenCalledWith(
      "gh",
      ["issue", "comment", "224", "--repo", "o/r", "--body", "BODY"],
      { cwd: "/wt" },
    );
  });

  it("refuses when gh fails to read or post", async () => {
    run.mockResolvedValue({ code: 1, stdout: "", stderr: "boom" });
    const made = await ports();

    await expect(made.commented("224", "m")).rejects.toThrow("boom");
    await expect(made.comment("224", "BODY")).rejects.toThrow("boom");
  });
});
