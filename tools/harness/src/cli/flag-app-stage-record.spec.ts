import { afterEach, describe, expect, it, vi, type Mock } from "vitest";
import { fakeContext } from "./command-support.js";
import { flagApp } from "./flag-app-command.js";
import { recordStageEvent } from "./flag-app-stage-event.js";
import { openLedger } from "./ledger-commands.js";

vi.mock("./flag-app-stage-event.js", () => ({
  recordStageEvent: vi.fn(async () => 0),
}));

vi.mock("./ledger-commands.js", () => ({
  openLedger: vi.fn(),
}));

type Service = (input: string, init?: RequestInit) => Promise<Response>;

const SERVICE = "https://flags.example.test";
const TOKEN = ["service", "token", "fixture"].join("-");
const RECORD_URL = `${SERVICE}/api/v1/apps/checkout/flags/new-cart/stage-records`;
const REASON = "record the cart check verdict from the live run";

const CONFIGURED = {
  KORE_FLAG_SERVICE_URL: SERVICE,
  KORE_FLAG_SERVICE_TOKEN: TOKEN,
};

const OPTIONS: Record<string, string> = {
  app: "checkout",
  flag: "new-cart",
  reason: REASON,
  stage: "2",
  digest: "sha256:0a1b2c",
  verdict: "confirmed",
  "record-source": "live-run",
  reference: "run-4417",
  "treated-users": "7",
  "treated-bad-users": "0",
  "control-users": "7",
  "control-bad-users": "1",
  "evaluation-errors": "none",
};

const SENT_BODY = {
  reason: REASON,
  stage: 2,
  digest: "sha256:0a1b2c",
  verdict: "confirmed",
  source: "live-run",
  reference: "run-4417",
  treated_users: 7,
  treated_bad_users: 0,
  control_users: 7,
  control_bad_users: 1,
  evaluation_errors: [],
};

const STORED = {
  id: 9,
  app: "checkout",
  flag: "new-cart",
  stage: 2,
  digest: "sha256:0a1b2c",
  verdict: "confirmed",
  source: "live-run",
  reference: "run-4417",
  treated_users: 7,
  treated_bad_users: 0,
  control_users: 7,
  control_bad_users: 1,
  recorded_at: "2026-12-19T10:00:00Z",
};

function answer(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });
}

function sentBody(service: Mock<Service>): unknown {
  const init = service.mock.calls[0]?.[1];
  return typeof init?.body === "string" ? JSON.parse(init.body) : undefined;
}

function recordRun(
  options: Record<string, string | boolean> = OPTIONS,
  env: Record<string, string | undefined> = CONFIGURED,
) {
  const found = fakeContext({ operand: "stage-record", options });
  found.deps.env = env;
  return found;
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

describe("harness flag app stage-record sends one POST with its bearer token, an Idempotency-Key and the stage record", () => {
  it("sends one POST to the stage-records route with every field of the record, and exits 0", async () => {
    const service = vi.fn<Service>(async () => answer(201, STORED));
    vi.stubGlobal("fetch", service);
    const found = recordRun();
    expect(await flagApp.run(found.context)).toBe(0);
    expect(service).toHaveBeenCalledTimes(1);
    expect(service).toHaveBeenCalledWith(
      RECORD_URL,
      expect.objectContaining({
        method: "POST",
        headers: expect.objectContaining({
          authorization: `Bearer ${TOKEN}`,
          "content-type": "application/json",
          "idempotency-key": expect.any(String),
        }),
      }),
    );
    expect(sentBody(service)).toEqual(SENT_BODY);
    expect(found.err()).toBe("");
  });

  it("sends stage 0 as the number 0 when the record is for the first stage", async () => {
    const service = vi.fn<Service>(async () => answer(201, STORED));
    vi.stubGlobal("fetch", service);
    const found = recordRun({ ...OPTIONS, stage: "0" });
    expect(await flagApp.run(found.context)).toBe(0);
    expect(sentBody(service)).toEqual({ ...SENT_BODY, stage: 0 });
  });

  it("sends each pair of evaluation errors as one object with its group and kind", async () => {
    const service = vi.fn<Service>(async () => answer(201, STORED));
    vi.stubGlobal("fetch", service);
    const found = recordRun({
      ...OPTIONS,
      "evaluation-errors": "treated:parse_error,control:provider_fatal",
    });
    expect(await flagApp.run(found.context)).toBe(0);
    expect(sentBody(service)).toEqual({
      ...SENT_BODY,
      evaluation_errors: [
        { group: "treated", kind: "parse_error" },
        { group: "control", kind: "provider_fatal" },
      ],
    });
  });
});

describe("harness flag app stage-record prints the stored record and writes no stage event and no ledger", () => {
  it("prints the 201 answer as JSON, exits 0, and calls neither the stage event helper nor the ledger", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => answer(201, STORED)),
    );
    const found = recordRun();
    expect(await flagApp.run(found.context)).toBe(0);
    expect(JSON.parse(found.out())).toEqual(STORED);
    expect(JSON.parse(found.out())).not.toHaveProperty("change_id");
    expect(recordStageEvent).not.toHaveBeenCalled();
    expect(openLedger).not.toHaveBeenCalled();
  });
});

describe("harness flag app stage-record prints a refusal with its code and a next step, prints nothing on stdout and exits 1", () => {
  it.each([
    [
      "STAGE_RECORD_REFUSED",
      422,
      "The verdict confirmed is more favourable than the ceiling of this stage. Send refuted or inconclusive.",
      "Next: change the call to match the message, then run the command again.",
    ],
    [
      "ROLE_REFUSED",
      403,
      "Only the platform-agent role may record a stage.",
      "Next: set KORE_FLAG_SERVICE_TOKEN to a token that the flag service accepts, then run the command again.",
    ],
    [
      "FLAG_NOT_FOUND",
      404,
      "No flag named new-cart is declared for app checkout. Declare it with flag app declare first.",
      "Next: change the call to match the message, then run the command again.",
    ],
  ])(
    "refuses with %s from status %i, prints its message and a next step, and writes no event",
    async (code, status, message, next) => {
      vi.stubGlobal(
        "fetch",
        vi.fn(async () =>
          answer(status, { code, message, retry: false, detail: {} }),
        ),
      );
      const found = recordRun();
      expect(await flagApp.run(found.context)).toBe(1);
      expect(found.out()).toBe("");
      expect(found.err()).toContain(code);
      expect(found.err()).toContain(message);
      expect(found.err()).toContain(next);
      expect(recordStageEvent).not.toHaveBeenCalled();
      expect(openLedger).not.toHaveBeenCalled();
    },
  );
});

describe("harness flag app stage-record refuses before any request when an option is missing", () => {
  it.each([
    "app",
    "flag",
    "reason",
    "stage",
    "digest",
    "verdict",
    "record-source",
    "reference",
    "treated-users",
    "treated-bad-users",
    "control-users",
    "control-bad-users",
    "evaluation-errors",
  ])(
    "refuses before any request when --%s is missing, and names the stage-record usage",
    async (name) => {
      const service = vi.fn();
      vi.stubGlobal("fetch", service);
      const options: Record<string, string | boolean> = { ...OPTIONS };
      delete options[name];
      const found = recordRun(options);
      expect(await flagApp.run(found.context)).toBe(1);
      expect(service).not.toHaveBeenCalled();
      expect(recordStageEvent).not.toHaveBeenCalled();
      expect(found.err()).toContain(
        `Missing --${name}. Run \`harness flag app stage-record`,
      );
    },
  );
});

describe("harness flag app stage-record refuses before any request when --stage or a count is not a whole number", () => {
  it.each([
    ["stage", "2.5"],
    ["stage", "two"],
    ["stage", "-1"],
    ["treated-users", "7.0"],
    ["treated-bad-users", "-1"],
    ["control-users", "1e2"],
    ["control-bad-users", "seven"],
  ])(
    "refuses --%s %s before any request, and names a whole number such as 7",
    async (name, value) => {
      const service = vi.fn();
      vi.stubGlobal("fetch", service);
      const found = recordRun({ ...OPTIONS, [name]: value });
      expect(await flagApp.run(found.context)).toBe(1);
      expect(service).not.toHaveBeenCalled();
      expect(recordStageEvent).not.toHaveBeenCalled();
      expect(found.err()).toContain(
        `--${name} must be a whole number, such as 7.`,
      );
    },
  );
});

describe("harness flag app stage-record refuses before any request when an evaluation error is not group:kind", () => {
  it.each([
    "treated:",
    "other:parse_error",
    "parse_error",
    "none,treated:parse_error",
    "treated:parse_error,",
  ])(
    "refuses the pair %s before any request, and names the group that the pair needs",
    async (value) => {
      const service = vi.fn();
      vi.stubGlobal("fetch", service);
      const found = recordRun({ ...OPTIONS, "evaluation-errors": value });
      expect(await flagApp.run(found.context)).toBe(1);
      expect(service).not.toHaveBeenCalled();
      expect(recordStageEvent).not.toHaveBeenCalled();
      expect(found.err()).toContain("--evaluation-errors has the pair");
      expect(found.err()).toContain("treated or control");
    },
  );
});

describe("harness flag app stage-record refuses before any request when the flag service setting is missing", () => {
  it("refuses before any request when KORE_FLAG_SERVICE_URL is unset, and names the variable", async () => {
    const service = vi.fn();
    vi.stubGlobal("fetch", service);
    const found = recordRun(OPTIONS, { KORE_FLAG_SERVICE_TOKEN: TOKEN });
    expect(await flagApp.run(found.context)).toBe(1);
    expect(service).not.toHaveBeenCalled();
    expect(recordStageEvent).not.toHaveBeenCalled();
    expect(found.err()).toContain("KORE_FLAG_SERVICE_URL is not set.");
  });
});
