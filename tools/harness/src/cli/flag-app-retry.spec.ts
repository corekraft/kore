import { afterEach, describe, expect, it, vi } from "vitest";
import type { FileSystem } from "../runtime/index.js";
import { fakeContext } from "./command-support.js";
import { flagApp } from "./flag-app-command.js";
import { retryCallOf } from "./flag-app-retry.js";

const SERVICE = "https://flags.example.test";
const TOKEN = ["retry", "bearer", "fake"].join("-");
const FLAG_ROUTE = "/apps/checkout/flags/new-cart";
const RETRY_URL = `${SERVICE}/api/v1${FLAG_ROUTE}/retry`;
const LEDGER = "/repo/.kore/state/ledger.jsonl";
const REASON = "retry the cart flag after the refuted check";
const USAGE =
  "Run `harness flag app retry --app <app> --flag <flag> --reason <reason> --base-revision <revision>`.";

const CONFIGURED = {
  KORE_FLAG_SERVICE_URL: SERVICE,
  KORE_FLAG_SERVICE_TOKEN: TOKEN,
};

const OPTIONS: Record<string, string> = {
  app: "checkout",
  flag: "new-cart",
  reason: REASON,
  "base-revision": "7",
};

const ANSWERED = {
  app: "checkout",
  flag: "new-cart",
  stage: 2,
  revision: 8,
  change_id: 42,
};

const REFUSAL_CODES = [
  "RETRY_NOT_REFUTED",
  "REVISION_MISMATCH",
  "HOLD_FLAG",
  "HOLD_APP",
  "SOURCE_IS_FILE",
  "NO_CONFIRMED_RECORD",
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

function retryRun(
  options: Record<string, string | boolean> = OPTIONS,
  env: Record<string, string | undefined> = CONFIGURED,
  ledger = ledgerFileSystem(),
) {
  const found = fakeContext({ operand: "retry", options });
  found.deps.env = env;
  found.deps.fs = ledger.fs;
  found.deps.runner = {
    run: () => Promise.resolve({ stdout: "/repo/.git\n", stderr: "", code: 0 }),
  };
  return { ...found, ledger };
}

function readOf(values: Record<string, string>) {
  return (key: string) => values[key];
}

function without(values: Record<string, string>, key: string) {
  const copy = { ...values };
  delete copy[key];
  return copy;
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("retryCallOf builds one POST to the retry route with its body", () => {
  it("posts the reason and base revision to the retry route", () => {
    expect(retryCallOf(readOf(OPTIONS))).toEqual({
      route: { method: "POST", path: `${FLAG_ROUTE}/retry` },
      body: { reason: REASON, base_revision: 7 },
    });
  });

  it.each(["app", "flag", "reason", "base-revision"])(
    "names --%s and the retry usage when it is missing, and builds no call",
    (key) => {
      expect(retryCallOf(readOf(without(OPTIONS, key)))).toEqual({
        problem: `Missing --${key}. ${USAGE}`,
      });
    },
  );

  it.each(["7.5", "seven", "-1"])(
    "refuses --base-revision %j, which is not a whole number, and names an example",
    (value) => {
      expect(
        retryCallOf(readOf({ ...OPTIONS, "base-revision": value })),
      ).toEqual({
        problem: `--base-revision must be a whole number, such as 7. ${USAGE}`,
      });
    },
  );
});

describe("harness flag app retry makes one call and writes one flag.stage-changed event", () => {
  it("posts one retry call with the bearer token and an Idempotency-Key, prints the answer as JSON, writes the event for change_id 42, and exits 0", async () => {
    const service = stubFlagService({
      [`POST ${RETRY_URL}`]: { status: 200, body: ANSWERED },
    });
    vi.stubGlobal("fetch", service);
    const found = retryRun();
    expect(await flagApp.run(found.context)).toBe(0);
    expect(service).toHaveBeenCalledTimes(1);
    expect(service).toHaveBeenCalledWith(
      RETRY_URL,
      expect.objectContaining({
        method: "POST",
        headers: expect.objectContaining({
          authorization: `Bearer ${TOKEN}`,
          "idempotency-key": expect.any(String),
        }),
        body: JSON.stringify({ reason: REASON, base_revision: 7 }),
      }),
    );
    expect(JSON.parse(found.out())).toEqual(ANSWERED);
    expect(found.err()).toBe("");
    expect(stageEventsOf(found.ledger.files)).toEqual([
      expect.objectContaining({ id: "flag.stage-changed:42" }),
    ]);
  });

  it("writes no second event when the service answers the same change_id on a retry", async () => {
    vi.stubGlobal(
      "fetch",
      stubFlagService({
        [`POST ${RETRY_URL}`]: { status: 200, body: ANSWERED },
      }),
    );
    const ledger = ledgerFileSystem();
    const first = retryRun(OPTIONS, CONFIGURED, ledger);
    const second = retryRun(OPTIONS, CONFIGURED, ledger);
    expect(await flagApp.run(first.context)).toBe(0);
    expect(await flagApp.run(second.context)).toBe(0);
    expect(stageEventsOf(ledger.files)).toHaveLength(1);
  });
});

describe("harness flag app retry prints a refusal, writes no event and exits 1", () => {
  it.each(REFUSAL_CODES)(
    "prints the %s refusal with a next step, writes no event, and exits 1",
    async (code) => {
      vi.stubGlobal(
        "fetch",
        stubFlagService({ [`POST ${RETRY_URL}`]: refusedWith(code) }),
      );
      const found = retryRun();
      expect(await flagApp.run(found.context)).toBe(1);
      expect(found.out()).toBe("");
      expect(found.err()).toContain(code);
      expect(found.err()).toContain("Next: change the call");
      expect(found.ledger.files.has(LEDGER)).toBe(false);
    },
  );
});

describe("harness flag app retry refuses before any request when an option is missing", () => {
  it.each(["app", "flag", "reason", "base-revision"])(
    "refuses before any request when --%s is missing, and names the retry usage",
    async (name) => {
      const service = vi.fn();
      vi.stubGlobal("fetch", service);
      const found = retryRun(without(OPTIONS, name));
      expect(await flagApp.run(found.context)).toBe(1);
      expect(service).not.toHaveBeenCalled();
      expect(found.ledger.files.has(LEDGER)).toBe(false);
      expect(found.err()).toContain(`Missing --${name}. ${USAGE}`);
    },
  );
});

describe("harness flag app retry refuses before any request when --base-revision is not a whole number", () => {
  it.each(["7.5", "seven", "-1"])(
    "refuses --base-revision %j before any request, and names a whole number such as 7",
    async (value) => {
      const service = vi.fn();
      vi.stubGlobal("fetch", service);
      const found = retryRun({ ...OPTIONS, "base-revision": value });
      expect(await flagApp.run(found.context)).toBe(1);
      expect(service).not.toHaveBeenCalled();
      expect(found.err()).toContain(
        "--base-revision must be a whole number, such as 7.",
      );
    },
  );

  it("refuses before any request when the flag service setting is missing", async () => {
    const service = vi.fn();
    vi.stubGlobal("fetch", service);
    const found = retryRun(OPTIONS, {});
    expect(await flagApp.run(found.context)).toBe(1);
    expect(service).not.toHaveBeenCalled();
    expect(found.err()).toContain("KORE_FLAG_SERVICE_URL is not set.");
  });
});
