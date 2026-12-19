import { afterEach, describe, expect, it, vi } from "vitest";
import { fakeContext } from "./command-support.js";
import { flagApp } from "./flag-app-command.js";

const SERVICE = "https://flags.example.test";
const TOKEN = ["service", "token", "fixture"].join("-");
const HOLDS_URL = `${SERVICE}/api/v1/holds`;
const HOLD_URL = `${HOLDS_URL}/7`;
const HOLD_REASON = "the signal went red during the cart check";
const RELEASE_REASON = "the signal is green again";
const HOLD_USAGE =
  "Run `harness flag app hold --app <app> --reason <reason> [--flag <flag>] [--lane <lane>]`.";
const RESUME_USAGE =
  "Run `harness flag app resume --hold-id <id> --reason <reason>`.";

const CONFIGURED = {
  KORE_FLAG_SERVICE_URL: SERVICE,
  KORE_FLAG_SERVICE_TOKEN: TOKEN,
};

const HOLD_OPTIONS = { app: "checkout", reason: HOLD_REASON };
const RESUME_OPTIONS = { "hold-id": "7", reason: RELEASE_REASON };

const HELD = {
  change_id: 7,
  app: "checkout",
  flag: "new-cart",
  reason: HOLD_REASON,
};

const RELEASED = {
  hold_id: 7,
  app: "checkout",
  flag: "new-cart",
  released_by: "operator-test",
  role: "operator",
  reason: RELEASE_REASON,
  released_at: "2026-12-19T10:00:00Z",
};

function answer(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });
}

function stubbed(status: number, body: unknown) {
  return vi.fn<(input: string, init?: RequestInit) => Promise<Response>>(
    async () => answer(status, body),
  );
}

function runFor(
  operand: "hold" | "resume",
  options: Record<string, string | boolean>,
  env: Record<string, string | undefined> = CONFIGURED,
) {
  const found = fakeContext({ operand, options });
  found.deps.env = env;
  return found;
}

function bodyOf(init: RequestInit | undefined): unknown {
  return typeof init?.body === "string" ? JSON.parse(init.body) : undefined;
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

describe("harness flag app hold posts the hold with its bearer token and an Idempotency-Key", () => {
  it("sends one POST to the holds route with the app and reason, and exits 0", async () => {
    const service = stubbed(201, HELD);
    vi.stubGlobal("fetch", service);
    const found = runFor("hold", HOLD_OPTIONS);
    expect(await flagApp.run(found.context)).toBe(0);
    expect(service).toHaveBeenCalledTimes(1);
    expect(service).toHaveBeenCalledWith(
      HOLDS_URL,
      expect.objectContaining({
        method: "POST",
        headers: expect.objectContaining({
          authorization: `Bearer ${TOKEN}`,
          "content-type": "application/json",
          "idempotency-key": expect.any(String),
        }),
      }),
    );
    expect(bodyOf(service.mock.calls[0]?.[1])).toEqual({
      app: "checkout",
      reason: HOLD_REASON,
    });
    expect(found.err()).toBe("");
  });

  it("sends the flag and the lane in the body when the hold names them", async () => {
    const service = stubbed(201, HELD);
    vi.stubGlobal("fetch", service);
    const found = runFor("hold", {
      ...HOLD_OPTIONS,
      flag: "new-cart",
      lane: "checkout-lane",
    });
    expect(await flagApp.run(found.context)).toBe(0);
    const init = service.mock.calls[0]?.[1];
    expect(bodyOf(init)).toEqual({
      app: "checkout",
      reason: HOLD_REASON,
      flag: "new-cart",
      lane: "checkout-lane",
    });
  });

  it("sends no flag and no lane when the hold covers the whole app", async () => {
    const service = stubbed(201, HELD);
    vi.stubGlobal("fetch", service);
    const found = runFor("hold", HOLD_OPTIONS);
    expect(await flagApp.run(found.context)).toBe(0);
    const init = service.mock.calls[0]?.[1];
    expect(bodyOf(init)).not.toHaveProperty("flag");
    expect(bodyOf(init)).not.toHaveProperty("lane");
  });
});

describe("harness flag app hold prints the answer, runs no process and writes no file", () => {
  it("prints the hold the service answers as one JSON object and exits 0", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => answer(201, HELD)),
    );
    const found = runFor("hold", HOLD_OPTIONS);
    expect(await flagApp.run(found.context)).toBe(0);
    expect(JSON.parse(found.out())).toEqual(HELD);
    expect(found.err()).toBe("");
  });

  it("runs no process and writes no file, so it writes no ledger event", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => answer(201, HELD)),
    );
    const found = runFor("hold", HOLD_OPTIONS);
    const run = vi.spyOn(found.deps.runner, "run");
    expect(await flagApp.run(found.context)).toBe(0);
    expect(run).not.toHaveBeenCalled();
    expect(found.writeFile).not.toHaveBeenCalled();
  });
});

describe("harness flag app resume deletes the hold with its bearer token and an Idempotency-Key", () => {
  it("sends one DELETE to the route of the hold id with the reason, and exits 0", async () => {
    const service = stubbed(200, RELEASED);
    vi.stubGlobal("fetch", service);
    const found = runFor("resume", RESUME_OPTIONS);
    expect(await flagApp.run(found.context)).toBe(0);
    expect(service).toHaveBeenCalledTimes(1);
    expect(service).toHaveBeenCalledWith(
      HOLD_URL,
      expect.objectContaining({
        method: "DELETE",
        headers: expect.objectContaining({
          authorization: `Bearer ${TOKEN}`,
          "idempotency-key": expect.any(String),
        }),
      }),
    );
    const init = service.mock.calls[0]?.[1];
    expect(bodyOf(init)).toEqual({ reason: RELEASE_REASON });
    expect(found.err()).toBe("");
  });

  it("prints the release the service answers, runs no process and writes no file", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => answer(200, RELEASED)),
    );
    const found = runFor("resume", RESUME_OPTIONS);
    const run = vi.spyOn(found.deps.runner, "run");
    expect(await flagApp.run(found.context)).toBe(0);
    expect(JSON.parse(found.out())).toEqual(RELEASED);
    expect(run).not.toHaveBeenCalled();
    expect(found.writeFile).not.toHaveBeenCalled();
  });
});

describe("harness flag app hold and resume print a refusal with its code and a next step, and exit 1", () => {
  it.each([
    [
      "hold",
      HOLD_OPTIONS,
      "FLAG_NOT_FOUND",
      404,
      "The flag is not declared in the app. Declare it with harness flag app declare, then hold it again.",
    ],
    [
      "hold",
      HOLD_OPTIONS,
      "ROLE_REFUSED",
      403,
      "The role may not place a hold on this app.",
    ],
    [
      "hold",
      HOLD_OPTIONS,
      "REASON_REQUIRED",
      400,
      'The field "reason" is empty. Send a reason, then run the command again.',
    ],
    [
      "resume",
      RESUME_OPTIONS,
      "HOLD_NOT_FOUND",
      404,
      "No hold has the id 7. Check the id, then run the command again.",
    ],
    [
      "resume",
      RESUME_OPTIONS,
      "ROLE_REFUSED",
      403,
      "The role may not release hold 7.",
    ],
  ] as const)(
    "refuses %s with %s, prints its code, its message and a next step, and exits 1",
    async (operand, options, code, status, message) => {
      vi.stubGlobal(
        "fetch",
        vi.fn(async () =>
          answer(status, { code, message, retry: false, detail: {} }),
        ),
      );
      const found = runFor(operand, options);
      expect(await flagApp.run(found.context)).toBe(1);
      expect(found.out()).toBe("");
      expect(found.err()).toContain(code);
      expect(found.err()).toContain(message);
      expect(found.err()).toContain("Next:");
    },
  );
});

describe("harness flag app hold and resume refuse before any request when an option is missing or invalid", () => {
  it.each([
    ["hold", HOLD_OPTIONS, "app", HOLD_USAGE],
    ["hold", HOLD_OPTIONS, "reason", HOLD_USAGE],
    ["resume", RESUME_OPTIONS, "hold-id", RESUME_USAGE],
    ["resume", RESUME_OPTIONS, "reason", RESUME_USAGE],
  ] as const)(
    "refuses %s before any request when --%s is missing, and names its usage",
    async (operand, options, name, usage) => {
      const service = vi.fn();
      vi.stubGlobal("fetch", service);
      const missing: Record<string, string | boolean> = { ...options };
      delete missing[name];
      const found = runFor(operand, missing);
      expect(await flagApp.run(found.context)).toBe(1);
      expect(service).not.toHaveBeenCalled();
      expect(found.err()).toContain(`Missing --${name}. ${usage}`);
    },
  );

  it.each(["7.5", "seven", "-1", "1e2"])(
    "refuses resume before any request when --hold-id is %s, and names a whole number such as 7",
    async (holdId) => {
      const service = vi.fn();
      vi.stubGlobal("fetch", service);
      const found = runFor("resume", { ...RESUME_OPTIONS, "hold-id": holdId });
      expect(await flagApp.run(found.context)).toBe(1);
      expect(service).not.toHaveBeenCalled();
      expect(found.err()).toContain(
        `--hold-id must be a whole number, such as 7. ${RESUME_USAGE}`,
      );
    },
  );

  it("refuses hold before any request when the flag service setting is missing", async () => {
    const service = vi.fn();
    vi.stubGlobal("fetch", service);
    const found = runFor("hold", HOLD_OPTIONS, {});
    expect(await flagApp.run(found.context)).toBe(1);
    expect(service).not.toHaveBeenCalled();
    expect(found.err()).toContain("KORE_FLAG_SERVICE_URL is not set.");
  });
});

describe("harness flag app help names hold and resume as commands that exist", () => {
  it("does not say that no flag app command holds or resumes a flag", () => {
    expect(flagApp.help.whenNot).not.toMatch(/no flag app command does that/);
  });
});
