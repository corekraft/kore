import { beforeEach, describe, expect, it, vi } from "vitest";
import { FakeTerminals } from "../terminal/index.js";
import {
  asRegistry,
  fakeDeps,
  fakeRegistry,
  type FakeDeps,
} from "./deps-support.js";
import type { Admitted } from "./spawn-hc-admit.js";
import { launchArgs } from "./spawn-hc-held.js";
import { startSession } from "./spawn-hc-start.js";
import { reportBaselineOf } from "./spawn-record.js";

vi.mock("./backend.js");
vi.mock("./brief.js");
vi.mock("./spawn-hc-held.js");
vi.mock("./spawn-record.js");

const CREATED_AT = "2026-01-02T03:04:05.000Z";
const RECORD = {
  version: 1,
  backend: "hc",
  name: "image-trust-reader",
  paneId: "",
  model: "claude-sonnet-5-5",
  role: "reader",
  effort: "high",
  createdAt: CREATED_AT,
};

let deps: FakeDeps;
let terminals: FakeTerminals;
let registry: ReturnType<typeof fakeRegistry>;
let admitted: Admitted;

beforeEach(async () => {
  vi.clearAllMocks();
  deps = fakeDeps();
  terminals = new FakeTerminals();
  await terminals.run({ argv: ["bash"], cwd: "/w" });
  registry = fakeRegistry();
  registry.create.mockResolvedValue(undefined);
  registry.write.mockResolvedValue(undefined);
  vi.mocked(launchArgs).mockResolvedValue([]);
  admitted = {
    requested: {
      values: {
        role: "reader",
        name: "image-trust-reader",
        brief: "Read the rules.",
        model: "claude-sonnet-5-5",
        effort: "high",
      },
      timeoutMs: 60_000,
      tier: { tierSource: "definition" },
    },
    parent: { parent: "t1", delivery: false },
    terminals,
    reserved: { registry: asRegistry(registry), cwd: "/repo", main: "/main" },
  };
});

describe("startSession gives a new session the seq of the report its checkout already holds", () => {
  it("starts the record with that seq as its reportBaseline, so its wait settles only on a newer report", async () => {
    vi.mocked(reportBaselineOf).mockResolvedValueOnce(3);

    await startSession(deps, admitted);

    expect(reportBaselineOf).toHaveBeenCalledExactlyOnceWith(
      deps.fs,
      "/repo",
      "image-trust-reader",
    );
    expect(registry.create).toHaveBeenCalledExactlyOnceWith({
      ...RECORD,
      reportBaseline: 3,
      starting: true,
    });
  });

  it("keeps the baseline on the record the started terminal writes", async () => {
    vi.mocked(reportBaselineOf).mockResolvedValueOnce(3);

    const started = await startSession(deps, admitted);

    expect(started).toStrictEqual({ terminal: "t2" });
    expect(registry.write).toHaveBeenCalledExactlyOnceWith({
      ...RECORD,
      reportBaseline: 3,
      paneId: "t2",
      terminal: "t2",
    });
  });

  it("leaves reportBaseline off the record when the checkout holds no report for the name", async () => {
    vi.mocked(reportBaselineOf).mockResolvedValueOnce(undefined);

    await startSession(deps, admitted);

    expect(registry.create.mock.calls[0]?.[0]).not.toHaveProperty(
      "reportBaseline",
    );
    expect(registry.create).toHaveBeenCalledExactlyOnceWith({
      ...RECORD,
      starting: true,
    });
  });
});
