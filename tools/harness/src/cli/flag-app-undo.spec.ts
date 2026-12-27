import { afterEach, describe, expect, it, vi } from "vitest";
import type { FileSystem } from "../runtime/index.js";
import { fakeContext } from "./command-support.js";
import { flagApp } from "./flag-app-command.js";

const SERVICE = "https://flags.example.test";
const TOKEN = ["undo", "bearer", "fake"].join("-");
const UNDO_URL = `${SERVICE}/api/v1/apps/checkout/flags/new-cart/undo`;
const LEDGER = "/repo/.kore/state/ledger.jsonl";
const REASON = "the advance broke the cart check";

const CONFIGURED = {
  KORE_FLAG_SERVICE_URL: SERVICE,
  KORE_FLAG_SERVICE_TOKEN: TOKEN,
};

const OPTIONS = {
  app: "checkout",
  flag: "new-cart",
  reason: REASON,
  "base-revision": "8",
  "change-id": "42",
};

const SENT_BODY = { reason: REASON, base_revision: 8, change_id: 42 };

const UNDONE = { stage: 1, revision: 9, change_id: 43 };

const REFUSAL_CODES = [
  "UNDO_NOT_LATEST",
  "UNDO_OF_UNDO",
  "UNDO_RAISES_EXPOSURE",
  "UNDO_KIND_REFUSED",
  "UNDO_REFUTED",
  "REVISION_MISMATCH",
  "ROLE_REFUSED",
];

interface Reply {
  status: number;
  body: unknown;
}

function stubFlagService(replies: Record<string, Reply>) {
  return vi.fn(async (input: string, init?: RequestInit) => {
    const reply = replies[`${init?.method ?? "GET"} ${input}`] ?? {
      status: 404,
      body: { code: "ROUTE_NOT_FOUND", message: input, retry: false },
    };
    return new Response(JSON.stringify(reply.body), {
      status: reply.status,
      headers: { "content-type": "application/json" },
    });
  });
}

const refusedWith = (code: string): Reply => ({
  status: 409,
  body: { code, message: code, retry: false },
});

function ledgerFileSystem() {
  const files = new Map<string, string>();
  const missing = (path: string) =>
    Object.assign(new Error(`ENOENT: ${path}`), { code: "ENOENT" });
  const fs = {
    async readFile(path: string): Promise<string> {
      const text = files.get(path);
      if (text === undefined) {
        throw missing(path);
      }
      return text;
    },
    async *readLines(path: string): AsyncIterable<string> {
      const text = files.get(path);
      if (text === undefined) {
        throw missing(path);
      }
      yield* text.split("\n").filter((line) => line !== "");
    },
    async createFile(path: string, content: string): Promise<void> {
      if (files.has(path)) {
        throw Object.assign(new Error(`EEXIST: ${path}`), { code: "EEXIST" });
      }
      files.set(path, content);
    },
    async appendFile(path: string, content: string): Promise<void> {
      files.set(path, `${files.get(path) ?? ""}${content}`);
    },
    async exists(path: string): Promise<boolean> {
      return files.has(path);
    },
    async remove(path: string): Promise<void> {
      files.delete(path);
    },
  };
  return { files, fs: fs as unknown as FileSystem };
}

function stageEventsOf(files: Map<string, string>): Record<string, unknown>[] {
  return (files.get(LEDGER) ?? "")
    .split("\n")
    .filter((line) => line !== "")
    .map((line) => JSON.parse(line) as Record<string, unknown>)
    .filter((event) => event["kind"] === "flag.stage-changed");
}

function undoRun(
  options: Record<string, string | boolean> = OPTIONS,
  ledger = ledgerFileSystem(),
  env: Record<string, string | undefined> = CONFIGURED,
) {
  const found = fakeContext({ operand: "undo", options });
  found.deps.env = env;
  found.deps.fs = ledger.fs;
  found.deps.runner = {
    run: () => Promise.resolve({ stdout: "/repo/.git\n", stderr: "", code: 0 }),
  };
  return { ...found, ledger };
}

function without(key: string): Record<string, string> {
  return Object.fromEntries(
    Object.entries(OPTIONS).filter(([name]) => name !== key),
  );
}

function sentBody(service: ReturnType<typeof stubFlagService>) {
  return JSON.parse(service.mock.calls[0]?.[1]?.body as string) as unknown;
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("harness flag app undo makes one call and writes one flag.stage-changed event", () => {
  it("posts one undo call with the reason, base revision and change_id, prints the answer as JSON, writes the event for the answer's change_id, and exits 0", async () => {
    const service = stubFlagService({
      [`POST ${UNDO_URL}`]: { status: 200, body: UNDONE },
    });
    vi.stubGlobal("fetch", service);
    const found = undoRun();
    expect(await flagApp.run(found.context)).toBe(0);
    expect(service).toHaveBeenCalledTimes(1);
    expect(service).toHaveBeenCalledWith(
      UNDO_URL,
      expect.objectContaining({ method: "POST" }),
    );
    expect(sentBody(service)).toEqual(SENT_BODY);
    expect(JSON.parse(found.out())).toEqual(UNDONE);
    expect(found.err()).toBe("");
    expect(stageEventsOf(found.ledger.files)).toEqual([
      expect.objectContaining({ id: "flag.stage-changed:43" }),
    ]);
  });

  it("writes no second event when the service answers the same change_id on a retry", async () => {
    vi.stubGlobal(
      "fetch",
      stubFlagService({
        [`POST ${UNDO_URL}`]: { status: 200, body: UNDONE },
      }),
    );
    const ledger = ledgerFileSystem();
    const first = undoRun(OPTIONS, ledger);
    const second = undoRun(OPTIONS, ledger);
    expect(await flagApp.run(first.context)).toBe(0);
    expect(await flagApp.run(second.context)).toBe(0);
    expect(stageEventsOf(ledger.files)).toHaveLength(1);
  });
});

describe("harness flag app undo prints a refusal with its code, writes no event and exits 1", () => {
  it.each(REFUSAL_CODES)(
    "prints the %s refusal, writes no event, and exits 1",
    async (code) => {
      vi.stubGlobal(
        "fetch",
        stubFlagService({ [`POST ${UNDO_URL}`]: refusedWith(code) }),
      );
      const found = undoRun();
      expect(await flagApp.run(found.context)).toBe(1);
      expect(found.out()).toBe("");
      expect(found.err()).toContain(code);
      expect(found.ledger.files.has(LEDGER)).toBe(false);
    },
  );
});

describe("harness flag app undo refuses a bad call before any request", () => {
  it("refuses when --base-revision is missing, names it, and writes no event", async () => {
    const service = stubFlagService({});
    vi.stubGlobal("fetch", service);
    const found = undoRun(without("base-revision"));
    expect(await flagApp.run(found.context)).toBe(1);
    expect(service).not.toHaveBeenCalled();
    expect(found.err()).toContain("Missing --base-revision.");
    expect(found.ledger.files.size).toBe(0);
  });

  it("refuses when --change-id is missing, names it, and writes no event", async () => {
    const service = stubFlagService({});
    vi.stubGlobal("fetch", service);
    const found = undoRun(without("change-id"));
    expect(await flagApp.run(found.context)).toBe(1);
    expect(service).not.toHaveBeenCalled();
    expect(found.err()).toContain("Missing --change-id.");
    expect(found.ledger.files.size).toBe(0);
  });

  it.each(["4.2", "forty-two", "-3"])(
    "refuses --change-id %s, which is not a whole number, names it, and writes no event",
    async (value) => {
      const service = stubFlagService({});
      vi.stubGlobal("fetch", service);
      const found = undoRun({ ...OPTIONS, "change-id": value });
      expect(await flagApp.run(found.context)).toBe(1);
      expect(service).not.toHaveBeenCalled();
      expect(found.err()).toContain("--change-id must be a whole number");
      expect(found.ledger.files.size).toBe(0);
    },
  );
});
