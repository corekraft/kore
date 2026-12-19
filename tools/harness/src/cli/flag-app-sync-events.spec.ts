import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Ledger, recordStageChanged } from "../ledger/index.js";
import type { FileSystem } from "../runtime/index.js";
import { fakeContext } from "./command-support.js";
import { runSyncEvents } from "./flag-app-sync-events.js";
import { openLedger } from "./ledger-commands.js";

vi.mock("./ledger-commands.js", () => ({ openLedger: vi.fn() }));
vi.mock("../ledger/append-lock.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../ledger/append-lock.js")>()),
  withAppendLock: async (
    _fs: unknown,
    _clock: unknown,
    _path: unknown,
    body: () => Promise<unknown>,
  ) => body(),
}));
vi.mock("../ledger/archive-store.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../ledger/archive-store.js")>()),
  stableRead: async (
    _fs: unknown,
    _clock: unknown,
    _path: string,
    read: () => Promise<unknown>,
  ) => read(),
}));
vi.mock("../ledger/ledger-stage-changed.js", async (importOriginal) => {
  const actual =
    await importOriginal<typeof import("../ledger/ledger-stage-changed.js")>();
  return { ...actual, recordStageChanged: vi.fn(actual.recordStageChanged) };
});

const PATH = "/repo/.kore/state/ledger.jsonl";
const HISTORY =
  "https://flags.example.test/api/v1/apps/checkout/flags/new-cart/history";
const ENV = {
  KORE_FLAG_SERVICE_URL: "https://flags.example.test",
  KORE_FLAG_SERVICE_TOKEN: "test-bearer",
};
const NOW = "2026-01-02T03:04:05.000Z";
const OPTIONS = { app: "checkout", flag: "new-cart" };
const NOT_FOUND = {
  code: "FLAG_NOT_FOUND",
  message: "The app has no flag with this name.",
  retry: false,
  detail: {},
};

let fetchMock: ReturnType<typeof vi.fn>;

beforeEach(() => {
  fetchMock = vi.fn();
  vi.stubGlobal("fetch", fetchMock);
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

function change(kind: string, changeId: unknown) {
  return {
    change_id: changeId,
    kind,
    at: NOW,
    actor: "platform-agent-test",
    role: "platform-agent",
    reason: "move the cart flag",
    proof: null,
    from_stage: 0,
    to_stage: 1,
  };
}

function memoryFileSystem() {
  const files = new Map<string, string>();
  const missing = (path: string) =>
    Object.assign(new Error(`ENOENT: ${path}`), { code: "ENOENT" });
  return {
    files,
    exists: async (path: string) => files.has(path),
    readFile: async (path: string) => {
      const text = files.get(path);
      if (text === undefined) {
        throw missing(path);
      }
      return text;
    },
    readLines: async function* (path: string) {
      const text = files.get(path);
      if (text === undefined) {
        throw missing(path);
      }
      yield* text.split("\n").filter((line) => line !== "");
    },
    appendFile: async (path: string, text: string) => {
      files.set(path, (files.get(path) ?? "") + text);
    },
    readdir: async () => [],
  };
}

type FakeFs = ReturnType<typeof memoryFileSystem>;

function labelsWritten(fs: FakeFs): string[] {
  return (fs.files.get(PATH) ?? "")
    .split("\n")
    .filter((line) => line !== "")
    .map((line) => (JSON.parse(line) as { label: string }).label);
}

function seedStageEvent(fs: FakeFs, label: string): void {
  const event = {
    schema: 1,
    id: `flag.stage-changed:${label}`,
    source: "claude",
    kind: "flag.stage-changed",
    occurredAt: NOW,
    recordedAt: NOW,
    label,
  };
  fs.files.set(PATH, `${JSON.stringify(event)}\n`);
}

function answers(body: unknown, status = 200): void {
  fetchMock.mockResolvedValue(
    new Response(JSON.stringify(body), {
      status,
      headers: { "content-type": "application/json" },
    }),
  );
}

function setup(withSetting = true) {
  const found = fakeContext({ options: OPTIONS });
  if (withSetting) {
    Object.assign(found.deps.env, ENV);
  }
  const fs = memoryFileSystem();
  const ledger = new Ledger(
    fs as unknown as FileSystem,
    { now: () => new Date(NOW), sleep: async () => {} },
    { next: () => "id-1" },
    PATH,
  );
  vi.mocked(openLedger).mockResolvedValue({ ledger } as never);
  return { ...found, fs };
}

describe("harness flag app sync-events writes the stage-changed event that a stage change missed", () => {
  it("writes one event for an advance row with no event, prints written 1 and present 0", async () => {
    const found = setup();
    answers([change("advance", 7)]);
    expect(await runSyncEvents(found.context)).toBe(0);
    expect(found.out()).toBe('{"written":1,"present":0}\n');
    expect(found.err()).toBe("");
    expect(labelsWritten(found.fs)).toEqual(["7"]);
  });

  it("sends one GET to the history call with no Idempotency-Key", async () => {
    const found = setup();
    answers([change("advance", 7)]);
    await runSyncEvents(found.context);
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe(HISTORY);
    expect(init.method).toBe("GET");
    expect((init.headers as Record<string, string>)["idempotency-key"]).toBe(
      undefined,
    );
  });

  it("writes no event on a second run and prints written 0 and present 1", async () => {
    const found = setup();
    answers([change("advance", 7)]);
    await runSyncEvents(found.context);
    const again = setup();
    again.fs.files.set(PATH, found.fs.files.get(PATH) ?? "");
    answers([change("advance", 7)]);
    expect(await runSyncEvents(again.context)).toBe(0);
    expect(again.out()).toBe('{"written":0,"present":1}\n');
    expect(labelsWritten(again.fs)).toEqual(["7"]);
  });

  it("writes only the rows with no event and counts the others as present", async () => {
    const found = setup();
    seedStageEvent(found.fs, "7");
    answers([change("advance", 7), change("return", 8)]);
    expect(await runSyncEvents(found.context)).toBe(0);
    expect(found.out()).toBe('{"written":1,"present":1}\n');
    expect(labelsWritten(found.fs)).toEqual(["7", "8"]);
  });

  it.each(["advance", "return", "retry", "restore", "undo"])(
    "writes an event for a row of kind %s",
    async (kind) => {
      const found = setup();
      answers([change(kind, 9)]);
      expect(await runSyncEvents(found.context)).toBe(0);
      expect(labelsWritten(found.fs)).toEqual(["9"]);
    },
  );
});

describe("harness flag app sync-events writes no event for a row that is not a stage change", () => {
  it.each(["declare", "audience", "hold", "stage-record"])(
    "writes no event for a row of kind %s",
    async (kind) => {
      const found = setup();
      answers([change(kind, 3)]);
      expect(await runSyncEvents(found.context)).toBe(0);
      expect(found.out()).toBe('{"written":0,"present":0}\n');
      expect(found.fs.files.has(PATH)).toBe(false);
    },
  );
});

describe("harness flag app sync-events refuses a call that the service or the settings cannot finish", () => {
  it("refuses a service refusal, writes no event and exits 1 with the refusal", async () => {
    const found = setup();
    answers(NOT_FOUND, 404);
    expect(await runSyncEvents(found.context)).toBe(1);
    expect(found.out()).toBe("");
    expect(found.err()).toContain("FLAG_NOT_FOUND");
    expect(found.fs.files.has(PATH)).toBe(false);
  });

  it("names the missing setting, sends no request and exits 1 when the flag service URL is not set", async () => {
    const found = setup(false);
    expect(await runSyncEvents(found.context)).toBe(1);
    expect(fetchMock).not.toHaveBeenCalled();
    expect(found.err()).toContain("KORE_FLAG_SERVICE_URL is not set");
  });

  it("names --app and sends no request when --app is missing", async () => {
    const found = fakeContext({ options: { flag: "new-cart" } });
    Object.assign(found.deps.env, ENV);
    expect(await runSyncEvents(found.context)).toBe(1);
    expect(fetchMock).not.toHaveBeenCalled();
    expect(found.err()).toContain("Missing --app.");
  });

  it("refuses an answer that is not a list of changes and writes no event", async () => {
    const found = setup();
    answers({ app: "checkout" });
    expect(await runSyncEvents(found.context)).toBe(1);
    expect(found.err()).toContain("without a list of changes");
    expect(found.fs.files.has(PATH)).toBe(false);
  });
});

describe("harness flag app sync-events refuses a write that it cannot finish", () => {
  it("refuses a stage-change row with no positive whole change_id and writes no event", async () => {
    const found = setup();
    answers([change("advance", 0)]);
    expect(await runSyncEvents(found.context)).toBe(1);
    expect(found.err()).toContain("change_id");
    expect(found.fs.files.has(PATH)).toBe(false);
  });

  it("names the cause and writes no event when no ledger opens", async () => {
    const found = setup();
    vi.mocked(openLedger).mockResolvedValue({
      error: "Cannot find the main checkout root for the shared ledger.",
    } as never);
    answers([change("advance", 7)]);
    expect(await runSyncEvents(found.context)).toBe(1);
    expect(found.err()).toContain(
      "Cannot find the main checkout root for the shared ledger.",
    );
    expect(found.out()).toBe("");
  });

  it("stops at a refused write, exits 1 and prints no count", async () => {
    const found = setup();
    vi.mocked(recordStageChanged).mockResolvedValueOnce({
      ok: false,
      field: "label",
      message: "The ledger is full.",
    } as never);
    answers([change("advance", 7), change("return", 8)]);
    expect(await runSyncEvents(found.context)).toBe(1);
    expect(found.out()).toBe("");
    expect(found.err()).toContain("change_id 7");
    expect(found.err()).toContain("The ledger is full.");
    expect(recordStageChanged).toHaveBeenCalledTimes(1);
  });
});
