import { afterEach, describe, expect, it, vi } from "vitest";
import { fakeContext } from "./command-support.js";
import { flagApp } from "./flag-app-command.js";

const SERVICE = "https://flags.example.test";
const TOKEN = "service-token-secret";
const AUDIENCE_URL = `${SERVICE}/api/v1/apps/checkout/flags/new-cart/audience`;
const SUBJECT = "raw-sign-in-subject-7c9e41";
const SUBJECT_REF = "sr_7f3a90c2";
const ENDS_AT = "2027-01-31T00:00:00Z";
const REASON = "give the cart flag to one tester for the checkout check";

const CONFIGURED = {
  KORE_FLAG_SERVICE_URL: SERVICE,
  KORE_FLAG_SERVICE_TOKEN: TOKEN,
};

const OPTIONS = {
  app: "checkout",
  flag: "new-cart",
  "ends-at": ENDS_AT,
  reason: REASON,
  "base-revision": "7",
};

const SENT_BODY = {
  user: SUBJECT,
  ends_at: ENDS_AT,
  reason: REASON,
  base_revision: 7,
};

const ANSWERED = { subject_ref: SUBJECT_REF, change_id: 42 };

type Fetch = (input: string, init?: RequestInit) => Promise<Response>;

function answer(status: number, body: unknown): Response {
  const text = JSON.stringify(body);
  return {
    ok: status >= 200 && status < 300,
    status,
    text: () => Promise.resolve(text),
  } as unknown as Response;
}

function audienceRun(
  options: Record<string, string | boolean> = OPTIONS,
  stdin: string = `${SUBJECT}\n`,
  env: Record<string, string | undefined> = CONFIGURED,
) {
  const found = fakeContext({ operand: "audience", options });
  found.deps.env = env;
  const read = vi.fn(() => Promise.resolve(stdin));
  found.deps.stdin = read;
  return { ...found, read };
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("harness flag app audience sends one PUT with its bearer token, an Idempotency-Key and the body", () => {
  it("sends one PUT to the audience route and exits 0", async () => {
    const service = vi.fn<Fetch>(async () => answer(200, ANSWERED));
    vi.stubGlobal("fetch", service);
    const found = audienceRun();
    expect(await flagApp.run(found.context)).toBe(0);
    expect(service).toHaveBeenCalledTimes(1);
    expect(service).toHaveBeenCalledWith(
      AUDIENCE_URL,
      expect.objectContaining({
        method: "PUT",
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

  it("prints only the subject_ref the service answers, and never the raw subject", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => answer(200, { ...ANSWERED, user: SUBJECT })),
    );
    const found = audienceRun();
    expect(await flagApp.run(found.context)).toBe(0);
    expect(JSON.parse(found.out())).toEqual({ subject_ref: SUBJECT_REF });
    expect(found.out()).not.toContain(SUBJECT);
    expect(found.out()).not.toContain("change_id");
  });
});

describe("harness flag app audience reads the raw subject from stdin and never from an argument", () => {
  it("reads the subject from stdin and sends it as the body's user", async () => {
    const service = vi.fn<Fetch>(async () => answer(200, ANSWERED));
    vi.stubGlobal("fetch", service);
    const found = audienceRun();
    expect(await flagApp.run(found.context)).toBe(0);
    expect(found.read).toHaveBeenCalledTimes(1);
    const [, init] = service.mock.calls[0] ?? [];
    expect(JSON.parse(typeof init?.body === "string" ? init.body : "")).toEqual(
      SENT_BODY,
    );
  });

  it("ignores a subject passed as an argument, and sends only the stdin subject", async () => {
    const service = vi.fn<Fetch>(async () => answer(200, ANSWERED));
    vi.stubGlobal("fetch", service);
    const found = audienceRun({ ...OPTIONS, user: "argv-subject-leak" });
    expect(await flagApp.run(found.context)).toBe(0);
    const [, init] = service.mock.calls[0] ?? [];
    const sent = typeof init?.body === "string" ? init.body : "";
    expect(sent).toContain(SUBJECT);
    expect(sent).not.toContain("argv-subject-leak");
  });

  it("trims the newline that ends the piped subject", async () => {
    const service = vi.fn<Fetch>(async () => answer(200, ANSWERED));
    vi.stubGlobal("fetch", service);
    const found = audienceRun(OPTIONS, `  ${SUBJECT}  \n`);
    expect(await flagApp.run(found.context)).toBe(0);
    const [, init] = service.mock.calls[0] ?? [];
    expect(JSON.parse(typeof init?.body === "string" ? init.body : "")).toEqual(
      SENT_BODY,
    );
  });
});

describe("harness flag app audience prints a refusal with its code and a next step, and exits 1", () => {
  it("prints the code, the message and a next step, and exits 1 when the service refuses", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () =>
        answer(409, {
          code: "REVISION_MISMATCH",
          message:
            "Flag new-cart is at revision 8, not 7. Read the flag with flag app status, then send its revision.",
          retry: false,
          detail: {},
        }),
      ),
    );
    const found = audienceRun();
    expect(await flagApp.run(found.context)).toBe(1);
    expect(found.out()).toBe("");
    expect(found.err()).toContain("REVISION_MISMATCH");
    expect(found.err()).toContain("Read the flag with flag app status");
    expect(found.err()).toContain("Next: change the call");
  });

  it("prints a refusal of the subject and never echoes the raw subject", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () =>
        answer(422, {
          code: "SUBJECT_INVALID",
          message: "The flag service does not accept this sign-in subject.",
          retry: false,
          detail: {},
        }),
      ),
    );
    const found = audienceRun();
    expect(await flagApp.run(found.context)).toBe(1);
    expect(found.err()).toContain("SUBJECT_INVALID");
    expect(found.err()).not.toContain(SUBJECT);
  });

  it("exits 1 and names the missing subject_ref when the service answers without one", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => answer(200, { change_id: 42 })),
    );
    const found = audienceRun();
    expect(await flagApp.run(found.context)).toBe(1);
    expect(found.out()).toBe("");
    expect(found.err()).toContain("without a subject_ref");
  });
});

describe("harness flag app audience refuses before any request when the subject, an option or the configuration is missing", () => {
  it.each(["ends-at", "reason", "base-revision"])(
    "refuses before any request when --%s is missing, and names the audience usage",
    async (name) => {
      const service = vi.fn();
      vi.stubGlobal("fetch", service);
      const options: Record<string, string | boolean> = { ...OPTIONS };
      delete options[name];
      const found = audienceRun(options);
      expect(await flagApp.run(found.context)).toBe(1);
      expect(service).not.toHaveBeenCalled();
      expect(found.err()).toContain(`Missing --${name}.`);
      expect(found.err()).toContain(
        "Run `harness flag app audience --app <app> --flag <flag> --ends-at <time> --reason <reason> --base-revision <revision>`",
      );
    },
  );

  it("refuses a blank --reason before any request, since the service needs a reason on every write", async () => {
    const service = vi.fn();
    vi.stubGlobal("fetch", service);
    const found = audienceRun({ ...OPTIONS, reason: "   " });
    expect(await flagApp.run(found.context)).toBe(1);
    expect(service).not.toHaveBeenCalled();
    expect(found.err()).toContain("Missing --reason.");
  });

  it.each(["seven", "1.5", "-1"])(
    "refuses --base-revision %s before any request, because a revision is a whole number",
    async (revision) => {
      const service = vi.fn();
      vi.stubGlobal("fetch", service);
      const found = audienceRun({ ...OPTIONS, "base-revision": revision });
      expect(await flagApp.run(found.context)).toBe(1);
      expect(service).not.toHaveBeenCalled();
      expect(found.err()).toContain(
        "--base-revision must be a whole number, such as 7.",
      );
    },
  );

  it.each(["", "   \n"])(
    "refuses an empty stdin %j before any request, and says to pipe the subject",
    async (stdin) => {
      const service = vi.fn();
      vi.stubGlobal("fetch", service);
      const found = audienceRun(OPTIONS, stdin);
      expect(await flagApp.run(found.context)).toBe(1);
      expect(service).not.toHaveBeenCalled();
      expect(found.err()).toContain("No sign-in subject on stdin.");
      expect(found.err()).toContain("Pipe the raw sign-in subject");
    },
  );

  it("refuses before any request when KORE_FLAG_SERVICE_URL is unset, and names the variable", async () => {
    const service = vi.fn();
    vi.stubGlobal("fetch", service);
    const found = audienceRun(OPTIONS, `${SUBJECT}\n`, {
      KORE_FLAG_SERVICE_TOKEN: TOKEN,
    });
    expect(await flagApp.run(found.context)).toBe(1);
    expect(service).not.toHaveBeenCalled();
    expect(found.err()).toContain("KORE_FLAG_SERVICE_URL is not set");
  });
});
