import { beforeEach, describe, expect, it, vi } from "vitest";
import { mainRoot, type HostLoad } from "../runtime/index.js";
import type { Terminals } from "../terminal/index.js";
import { fakeDeps, type FakeDeps } from "./deps-support.js";
import { liveSessionCount } from "./live-sessions.js";
import { platformUp } from "./platform-up.js";
import { recordHostSample } from "./spawn-sample.js";

// The ledger, the repository root, the live count and the platform are spies
// the spec holds, so no file is read or written and no hc process starts.
const ledger = vi.hoisted(() => ({
  construct: vi.fn<(...args: unknown[]) => void>(),
  record: vi.fn<(event: object) => Promise<unknown>>(),
}));

vi.mock("../ledger/index.js", () => ({
  DEFAULT_LEDGER: ".kore/state/ledger.jsonl",
  Ledger: class {
    constructor(...args: unknown[]) {
      ledger.construct(...args);
    }
    record(event: object) {
      return ledger.record(event);
    }
  },
}));
vi.mock("../runtime/index.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../runtime/index.js")>()),
  mainRoot: vi.fn(),
}));
vi.mock("./live-sessions.js");
vi.mock("./platform-up.js");

const SPAWNED = { name: "image-writer", terminal: "t7" };
const LEDGER = "/main/.kore/state/ledger.jsonl";
const sample = vi.fn<HostLoad["sample"]>();
const hostLoad: HostLoad = { oneMinute: () => 0, sample };
const terminals = { list: vi.fn<Terminals["list"]>() };

let deps: FakeDeps;

/** The fake deps with a host reader injected, as the real command has one. */
function withHost(): FakeDeps & { hostLoad: HostLoad } {
  return { ...deps, hostLoad };
}

beforeEach(() => {
  vi.resetAllMocks();
  deps = fakeDeps();
  vi.mocked(mainRoot).mockResolvedValue("/main");
  vi.mocked(liveSessionCount).mockResolvedValue(3);
  vi.mocked(platformUp).mockResolvedValue(true);
  sample.mockResolvedValue({ load: 3.25, memory: 0.4, swap: 2048 });
  ledger.record.mockResolvedValue({ ok: true });
});

describe("recordHostSample appends one host-sample per spawn", () => {
  it("appends exactly one host-sample with the reading, the live count and the platform flag", async () => {
    await recordHostSample(withHost(), terminals, SPAWNED);

    expect(ledger.construct.mock.calls).toEqual([
      [deps.fs, deps.clock, deps.ids, LEDGER],
    ]);
    expect(ledger.record.mock.calls).toEqual([
      [
        {
          source: "terminal",
          kind: "host-sample",
          occurredAt: "2026-01-02T03:04:05.000Z",
          pane: "t7",
          agent: "image-writer",
          load: 3.25,
          memory: 0.4,
          swap: 2048,
          sessions: 3,
          platform: true,
        },
      ],
    ]);
  });

  it("reads the host through the runner, and counts the live sessions on hc", async () => {
    await recordHostSample(withHost(), terminals, SPAWNED);

    expect(sample).toHaveBeenCalledExactlyOnceWith(deps.runner);
    expect(liveSessionCount).toHaveBeenCalledExactlyOnceWith(terminals);
    expect(platformUp).toHaveBeenCalledWith(deps.fs, "/main");
  });

  it("leaves out a load the host could not report, and warns that it cannot be read with a fix", async () => {
    sample.mockResolvedValue({ load: Number.POSITIVE_INFINITY });

    await recordHostSample(withHost(), terminals, SPAWNED);

    expect(ledger.record.mock.calls).toEqual([
      [
        {
          source: "terminal",
          kind: "host-sample",
          occurredAt: "2026-01-02T03:04:05.000Z",
          pane: "t7",
          agent: "image-writer",
          sessions: 3,
          platform: true,
        },
      ],
    ]);
    expect(deps.stderr).toHaveBeenCalledExactlyOnceWith(
      "Warning: the host load average cannot be read, so the host-sample for image-writer records no load. The session has started; check that the host's load reader (/proc/loadavg on Linux, sysctl vm.loadavg on macOS) is readable, then the next spawn records the load.\n",
    );
  });

  it("records no event and warns with hc's cause and a fix when hc cannot count the sessions, never a guessed zero", async () => {
    vi.mocked(liveSessionCount).mockResolvedValue({
      error: "connect ENOENT /run/hc.sock",
    });

    await recordHostSample(withHost(), terminals, SPAWNED);

    expect(ledger.record).not.toHaveBeenCalled();
    expect(deps.stderr).toHaveBeenCalledExactlyOnceWith(
      "Warning: hc cannot count the live sessions (connect ENOENT /run/hc.sock), so no host-sample is recorded for image-writer. The session has started; check that hc is running (hc ls), then the next spawn records one.\n",
    );
  });

  it("stays silent and records nothing when no host reader is injected", async () => {
    await recordHostSample(deps, terminals, SPAWNED);

    expect(ledger.record).not.toHaveBeenCalled();
    expect(deps.stderr).not.toHaveBeenCalled();
  });

  it("records nothing outside a repository", async () => {
    vi.mocked(mainRoot).mockResolvedValue(undefined);

    await recordHostSample(withHost(), terminals, SPAWNED);

    expect(ledger.record).not.toHaveBeenCalled();
  });
});

describe("recordHostSample never fails the spawn", () => {
  it("resolves and warns with the cause when the reading throws", async () => {
    sample.mockRejectedValue(new Error("boom"));

    await expect(
      recordHostSample(withHost(), terminals, SPAWNED),
    ).resolves.toBeUndefined();
    expect(ledger.record).not.toHaveBeenCalled();
    expect(deps.stderr).toHaveBeenCalledExactlyOnceWith(
      "Warning: the host-sample for image-writer could not be recorded: boom. The session has started; a later spawn records its own sample once the cause is fixed.\n",
    );
  });

  it("resolves and warns with the cause when the append throws", async () => {
    ledger.record.mockRejectedValue(new Error("disk full"));

    await expect(
      recordHostSample(withHost(), terminals, SPAWNED),
    ).resolves.toBeUndefined();
    expect(deps.stderr).toHaveBeenCalledExactlyOnceWith(
      "Warning: the host-sample for image-writer could not be recorded: disk full. The session has started; a later spawn records its own sample once the cause is fixed.\n",
    );
  });

  it("resolves and names the field when the ledger rejects the host-sample", async () => {
    ledger.record.mockResolvedValue({
      ok: false,
      field: "swap",
      message: "must be a non-negative number",
    });

    await expect(
      recordHostSample(withHost(), terminals, SPAWNED),
    ).resolves.toBeUndefined();
    expect(deps.stderr).toHaveBeenCalledExactlyOnceWith(
      'Warning: the ledger rejected the host-sample for image-writer at field "swap": must be a non-negative number. The session has started and no host-sample is recorded for this spawn; fix the field in the host sample reader or the ledger schema, then the next spawn records one.\n',
    );
  });
});
