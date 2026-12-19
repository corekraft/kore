import { afterEach, describe, expect, it, vi } from "vitest";
import type { FileSystem } from "../runtime/index.js";
import { fakeContext } from "./command-support.js";
import { flagApp } from "./flag-app-command.js";

const SERVICE = "https://flags.example.test";
const TOKEN = ["stage", "bearer", "fake"].join("-");
const FLAG_URL = `${SERVICE}/api/v1/apps/checkout/flags/new-cart`;
const LEDGER = "/repo/.kore/state/ledger.jsonl";
const REASON = "stage 1 proof recorded in the cart check";

const CONFIGURED = {
  KORE_FLAG_SERVICE_URL: SERVICE,
  KORE_FLAG_SERVICE_TOKEN: TOKEN,
};

const ADVANCE_OPTIONS = {
  app: "checkout",
  flag: "new-cart",
  reason: REASON,
  "base-revision": "7",
};

const RETURN_OPTIONS = { ...ADVANCE_OPTIONS, "to-stage": "1" };

const ANSWERED = { stage: 2, revision: 8, change_id: 42 };

const REFUSAL_CODES = [
  "REVISION_MISMATCH",
  "HOLD_FLAG",
  "HOLD_APP",
  "STAGE_NOT_NEXT",
  "NO_CONFIRMED_RECORD",
  "STAGE_TOO_SHORT",
  "RETURN_NOT_BACK",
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

function stageRun(
  operand: "advance" | "return",
  options: Record<string, string | boolean>,
  ledger = ledgerFileSystem(),
  env: Record<string, string | undefined> = CONFIGURED,
) {
  const found = fakeContext({ operand, options });
  found.deps.env = env;
  found.deps.fs = ledger.fs;
  found.deps.runner = {
    run: () => Promise.resolve({ stdout: "/repo/.git\n", stderr: "", code: 0 }),
  };
  return { ...found, ledger };
}

function sentBody(service: ReturnType<typeof stubFlagService>) {
  return JSON.parse(service.mock.calls[0]?.[1]?.body as string) as unknown;
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("harness flag app advance makes one call and writes one flag.stage-changed event", () => {
  it("posts one advance call, prints the answer as JSON, writes the event for change_id 42, and exits 0", async () => {
    const service = stubFlagService({
      [`POST ${FLAG_URL}/advance`]: { status: 200, body: ANSWERED },
    });
    vi.stubGlobal("fetch", service);
    const found = stageRun("advance", ADVANCE_OPTIONS);
    expect(await flagApp.run(found.context)).toBe(0);
    expect(service).toHaveBeenCalledTimes(1);
    expect(service).toHaveBeenCalledWith(
      `${FLAG_URL}/advance`,
      expect.objectContaining({ method: "POST" }),
    );
    expect(JSON.parse(found.out())).toEqual(ANSWERED);
    expect(found.err()).toBe("");
    expect(stageEventsOf(found.ledger.files)).toEqual([
      expect.objectContaining({ id: "flag.stage-changed:42" }),
    ]);
  });

  it("sends the reason, the base revision and to_stage in the body when --to-stage is given", async () => {
    const service = stubFlagService({
      [`POST ${FLAG_URL}/advance`]: { status: 200, body: ANSWERED },
    });
    vi.stubGlobal("fetch", service);
    const found = stageRun("advance", { ...ADVANCE_OPTIONS, "to-stage": "2" });
    expect(await flagApp.run(found.context)).toBe(0);
    expect(sentBody(service)).toEqual({
      reason: REASON,
      base_revision: 7,
      to_stage: 2,
    });
  });

  it("writes no second event when the service answers the same change_id on a retry", async () => {
    vi.stubGlobal(
      "fetch",
      stubFlagService({
        [`POST ${FLAG_URL}/advance`]: { status: 200, body: ANSWERED },
      }),
    );
    const ledger = ledgerFileSystem();
    const first = stageRun("advance", ADVANCE_OPTIONS, ledger);
    const second = stageRun("advance", ADVANCE_OPTIONS, ledger);
    expect(await flagApp.run(first.context)).toBe(0);
    expect(await flagApp.run(second.context)).toBe(0);
    expect(stageEventsOf(ledger.files)).toHaveLength(1);
  });

  it.each(REFUSAL_CODES)(
    "prints the %s refusal, writes no event, and exits 1",
    async (code) => {
      vi.stubGlobal(
        "fetch",
        stubFlagService({ [`POST ${FLAG_URL}/advance`]: refusedWith(code) }),
      );
      const found = stageRun("advance", ADVANCE_OPTIONS);
      expect(await flagApp.run(found.context)).toBe(1);
      expect(found.out()).toBe("");
      expect(found.err()).toContain(code);
      expect(found.ledger.files.has(LEDGER)).toBe(false);
    },
  );
});

describe("harness flag app stage calls refuse a bad call and write no event", () => {
  it("exits 1 and writes no event when the answer has no whole change_id", async () => {
    vi.stubGlobal(
      "fetch",
      stubFlagService({
        [`POST ${FLAG_URL}/advance`]: {
          status: 200,
          body: { app: "checkout", change_id: "42" },
        },
      }),
    );
    const found = stageRun("advance", ADVANCE_OPTIONS);
    expect(await flagApp.run(found.context)).toBe(1);
    expect(found.err()).toContain("change_id");
    expect(stageEventsOf(found.ledger.files)).toEqual([]);
  });

  it("refuses when --base-revision is missing, and names it", async () => {
    const service = stubFlagService({});
    vi.stubGlobal("fetch", service);
    const found = stageRun("advance", {
      app: "checkout",
      flag: "new-cart",
      reason: REASON,
    });
    expect(await flagApp.run(found.context)).toBe(1);
    expect(service).not.toHaveBeenCalled();
    expect(found.err()).toContain("Missing --base-revision.");
    expect(found.ledger.files.size).toBe(0);
  });

  it("refuses when --to-stage is missing from return, and says it is required", async () => {
    const service = stubFlagService({});
    vi.stubGlobal("fetch", service);
    const found = stageRun("return", ADVANCE_OPTIONS);
    expect(await flagApp.run(found.context)).toBe(1);
    expect(service).not.toHaveBeenCalled();
    expect(found.err()).toContain("Missing --to-stage.");
    expect(found.ledger.files.size).toBe(0);
  });

  it("refuses when KORE_FLAG_SERVICE_URL is unset, and names it", async () => {
    const service = stubFlagService({});
    vi.stubGlobal("fetch", service);
    const found = stageRun("advance", ADVANCE_OPTIONS, undefined, {
      KORE_FLAG_SERVICE_TOKEN: TOKEN,
    });
    expect(await flagApp.run(found.context)).toBe(1);
    expect(service).not.toHaveBeenCalled();
    expect(found.err()).toContain("KORE_FLAG_SERVICE_URL");
  });
});

describe("harness flag app return makes one call and writes one flag.stage-changed event", () => {
  it("posts one return call with the reason, base revision and to_stage, writes the event, and exits 0", async () => {
    const service = stubFlagService({
      [`POST ${FLAG_URL}/return`]: { status: 200, body: ANSWERED },
    });
    vi.stubGlobal("fetch", service);
    const found = stageRun("return", RETURN_OPTIONS);
    expect(await flagApp.run(found.context)).toBe(0);
    expect(service).toHaveBeenCalledTimes(1);
    expect(sentBody(service)).toEqual({
      reason: REASON,
      base_revision: 7,
      to_stage: 1,
    });
    expect(JSON.parse(found.out())).toEqual(ANSWERED);
    expect(stageEventsOf(found.ledger.files)).toEqual([
      expect.objectContaining({ id: "flag.stage-changed:42" }),
    ]);
  });

  it("prints the RETURN_NOT_BACK refusal, writes no event, and exits 1", async () => {
    vi.stubGlobal(
      "fetch",
      stubFlagService({
        [`POST ${FLAG_URL}/return`]: refusedWith("RETURN_NOT_BACK"),
      }),
    );
    const found = stageRun("return", RETURN_OPTIONS);
    expect(await flagApp.run(found.context)).toBe(1);
    expect(found.out()).toBe("");
    expect(found.err()).toContain("RETURN_NOT_BACK");
    expect(found.ledger.files.has(LEDGER)).toBe(false);
  });
});

describe("each flag app stage call sends the bearer token and one Idempotency-Key", () => {
  it.each([
    ["advance", ADVANCE_OPTIONS],
    ["return", RETURN_OPTIONS],
  ] as const)(
    "sends the Authorization and Idempotency-Key headers with the %s call",
    async (operand, options) => {
      const service = stubFlagService({
        [`POST ${FLAG_URL}/${operand}`]: { status: 200, body: ANSWERED },
      });
      vi.stubGlobal("fetch", service);
      expect(await flagApp.run(stageRun(operand, options).context)).toBe(0);
      const headers = service.mock.calls[0]?.[1]?.headers as Record<
        string,
        string
      >;
      expect(headers["authorization"]).toBe(`Bearer ${TOKEN}`);
      expect(headers["idempotency-key"]).toEqual(expect.any(String));
    },
  );
});
