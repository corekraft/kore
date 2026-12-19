import { afterEach, describe, expect, it, vi } from "vitest";
import { fakeContext } from "./command-support.js";
import { flagApp } from "./flag-app-command.js";
import { recordStageEvent } from "./flag-app-stage-event.js";

vi.mock("./flag-app-stage-event.js", () => ({
  recordStageEvent: vi.fn(async () => 0),
}));

const SERVICE = "https://flags.example.test";
const TOKEN = ["service", "token", "fixture"].join("-");
const RESTORE_URL = `${SERVICE}/api/v1/apps/checkout/flags/new-cart/restore`;
const REASON = "roll the cart flag back after the hold check failed";

const CONFIGURED = {
  KORE_FLAG_SERVICE_URL: SERVICE,
  KORE_FLAG_SERVICE_TOKEN: TOKEN,
};

const OPTIONS = {
  app: "checkout",
  flag: "new-cart",
  "to-stage": "1",
  "base-revision": "7",
  reason: REASON,
};

const SENT_BODY = {
  reason: REASON,
  base_revision: 7,
  to_stage: 1,
};

const RESTORED = {
  app: "checkout",
  flag: "new-cart",
  stage: 1,
  revision: 8,
  change_id: 12,
};

function answer(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });
}

function restoreRun(
  options: Record<string, string | boolean> = OPTIONS,
  env: Record<string, string | undefined> = CONFIGURED,
) {
  const found = fakeContext({ operand: "restore", options });
  found.deps.env = env;
  return found;
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

describe("harness flag app restore sends one POST with its bearer token, an Idempotency-Key and the restore body", () => {
  it("sends one POST to the restore route with the reason, base revision and target stage, and exits 0", async () => {
    const service = vi.fn(async () => answer(200, RESTORED));
    vi.stubGlobal("fetch", service);
    const found = restoreRun();
    expect(await flagApp.run(found.context)).toBe(0);
    expect(service).toHaveBeenCalledTimes(1);
    expect(service).toHaveBeenCalledWith(
      RESTORE_URL,
      expect.objectContaining({
        method: "POST",
        headers: expect.objectContaining({
          authorization: `Bearer ${TOKEN}`,
          "content-type": "application/json",
          "idempotency-key": expect.any(String),
        }),
        body: JSON.stringify(SENT_BODY),
      }),
    );
    expect(found.err()).toBe("");
  });

  it("sends stage 0 as a whole number when the flag returns to its first stage", async () => {
    const service = vi.fn<
      (input: string, init?: RequestInit) => Promise<Response>
    >(async () => answer(200, RESTORED));
    vi.stubGlobal("fetch", service);
    const found = restoreRun({ ...OPTIONS, "to-stage": "0" });
    expect(await flagApp.run(found.context)).toBe(0);
    const [, init] = service.mock.calls[0] ?? [];
    const sent = typeof init?.body === "string" ? init.body : "";
    expect(JSON.parse(sent)).toEqual({ ...SENT_BODY, to_stage: 0 });
  });
});

describe("harness flag app restore prints the answer and records the stage event once", () => {
  it("prints the flag the service answers, passes that answer once to the stage event helper, and exits 0", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => answer(200, RESTORED)),
    );
    const found = restoreRun();
    expect(await flagApp.run(found.context)).toBe(0);
    expect(JSON.parse(found.out())).toEqual(RESTORED);
    expect(recordStageEvent).toHaveBeenCalledTimes(1);
    expect(recordStageEvent).toHaveBeenCalledWith(found.context, RESTORED);
  });

  it("exits with the code of the stage event helper when the event is not written", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => answer(200, RESTORED)),
    );
    vi.mocked(recordStageEvent).mockResolvedValueOnce(1);
    const found = restoreRun();
    expect(await flagApp.run(found.context)).toBe(1);
    expect(recordStageEvent).toHaveBeenCalledTimes(1);
  });
});

describe("harness flag app restore prints a refusal with its code and a next step, writes no event and exits 1", () => {
  it.each([
    [
      "HOLD_ALL_ABOVE_CEILING",
      "The target stage is above the ceiling that hold all sets. Restore to a stage at or below the ceiling.",
    ],
    [
      "HOLD_ALL_DIGEST",
      "The flag's declaration changed while hold all is on. Read the flag with harness flag app status, then restore it again.",
    ],
    [
      "RESTORE_NO_HOLD",
      "The flag is not held, so there is nothing to restore. Read the flag with harness flag app status first.",
    ],
    [
      "HOLD_UNKNOWN",
      "The flag has no hold that the restore can name. Read the flag with harness flag app status first.",
    ],
  ])(
    "refuses with %s, prints its message and a next step, and records no event",
    async (code, message) => {
      vi.stubGlobal(
        "fetch",
        vi.fn(async () =>
          answer(409, { code, message, retry: false, detail: {} }),
        ),
      );
      const found = restoreRun();
      expect(await flagApp.run(found.context)).toBe(1);
      expect(found.out()).toBe("");
      expect(found.err()).toContain(code);
      expect(found.err()).toContain(message);
      expect(found.err()).toContain("Next: change the call");
      expect(recordStageEvent).not.toHaveBeenCalled();
    },
  );
});

describe("harness flag app restore refuses before any request when an option is missing", () => {
  it.each(["app", "flag", "to-stage", "base-revision", "reason"])(
    "refuses before any request when --%s is missing, and names the restore usage",
    async (name) => {
      const service = vi.fn();
      vi.stubGlobal("fetch", service);
      const options: Record<string, string | boolean> = { ...OPTIONS };
      delete options[name];
      const found = restoreRun(options);
      expect(await flagApp.run(found.context)).toBe(1);
      expect(service).not.toHaveBeenCalled();
      expect(recordStageEvent).not.toHaveBeenCalled();
      expect(found.err()).toContain(
        `Missing --${name}. Run \`harness flag app restore --app <app> --flag <flag> --to-stage <stage> --base-revision <revision> --reason <reason>\`.`,
      );
    },
  );
});

describe("harness flag app restore refuses before any request when --to-stage or --base-revision is not a whole number", () => {
  it.each([
    ["to-stage", "2.5", "2"],
    ["to-stage", "two", "2"],
    ["to-stage", "-1", "2"],
    ["base-revision", "7.0", "7"],
    ["base-revision", "-7", "7"],
    ["base-revision", "1e2", "7"],
  ])(
    "refuses --%s %s before any request, and names a whole number such as %s",
    async (name, value, example) => {
      const service = vi.fn();
      vi.stubGlobal("fetch", service);
      const found = restoreRun({ ...OPTIONS, [name]: value });
      expect(await flagApp.run(found.context)).toBe(1);
      expect(service).not.toHaveBeenCalled();
      expect(recordStageEvent).not.toHaveBeenCalled();
      expect(found.err()).toContain(
        `--${name} must be a whole number, such as ${example}.`,
      );
    },
  );

  it("refuses before any request when the flag service setting is missing", async () => {
    const service = vi.fn();
    vi.stubGlobal("fetch", service);
    const found = restoreRun(OPTIONS, {});
    expect(await flagApp.run(found.context)).toBe(1);
    expect(service).not.toHaveBeenCalled();
    expect(recordStageEvent).not.toHaveBeenCalled();
    expect(found.err()).toContain("KORE_FLAG_SERVICE_URL is not set.");
  });
});
