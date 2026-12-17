import { afterEach, describe, expect, it, vi } from "vitest";
import { fakeContext } from "./command-support.js";
import { flagApp } from "./flag-app-command.js";

const SERVICE = "https://flags.example.test";
const TOKEN = "service-token-secret";
const FLAG_URL = `${SERVICE}/api/v1/apps/checkout/flags/new-cart`;
const REASON = "declare the cart flag for the checkout release";

const CONFIGURED = {
  KORE_FLAG_SERVICE_URL: SERVICE,
  KORE_FLAG_SERVICE_TOKEN: TOKEN,
};

const OPTIONS = {
  app: "checkout",
  flag: "new-cart",
  source: "service",
  owner: "checkout-owner",
  "safety-pattern": "dark-launched",
  "expires-on": "2027-01-31",
  digest: "sha256:0a1b2c",
  reason: REASON,
};

const SENT_BODY = {
  kind: "staged",
  source: "service",
  owner: "checkout-owner",
  safety_pattern: "dark-launched",
  expires_on: "2027-01-31",
  digest: "sha256:0a1b2c",
  reason: REASON,
};

const DECLARED = { app: "checkout", flag: "new-cart", stage: 0, revision: 1 };

function answer(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });
}

function declareRun(
  options: Record<string, string | boolean> = OPTIONS,
  env: Record<string, string | undefined> = CONFIGURED,
) {
  const found = fakeContext({ operand: "declare", options });
  found.deps.env = env;
  return found;
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("harness flag app declare sends one PUT with its bearer token, an Idempotency-Key and the declared body", () => {
  it("sends one PUT to the flag's route and prints the declared flag the service returns, exiting 0", async () => {
    const service = vi.fn(async () => answer(200, DECLARED));
    vi.stubGlobal("fetch", service);
    const found = declareRun();
    expect(await flagApp.run(found.context)).toBe(0);
    expect(service).toHaveBeenCalledTimes(1);
    expect(service).toHaveBeenCalledWith(
      FLAG_URL,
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
    expect(JSON.parse(found.out())).toEqual(DECLARED);
    expect(found.err()).toBe("");
  });

  it("sends the staged kind, and the source the caller names", async () => {
    const service = vi.fn<
      (input: string, init?: RequestInit) => Promise<Response>
    >(async () => answer(200, DECLARED));
    vi.stubGlobal("fetch", service);
    const found = declareRun({ ...OPTIONS, source: "file" });
    expect(await flagApp.run(found.context)).toBe(0);
    const [, init] = service.mock.calls[0] ?? [];
    const sent = typeof init?.body === "string" ? init.body : "";
    expect(JSON.parse(sent)).toEqual({
      ...SENT_BODY,
      source: "file",
    });
  });
});

describe("harness flag app declare prints a refusal with its code and a next step, and exits 1", () => {
  it("prints the code, the message and a next step, and exits 1 when the service refuses", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () =>
        answer(409, {
          code: "FLAG_EXISTS",
          message:
            "Flag new-cart is already declared for app checkout. Change it with a stage call instead of declare.",
          retry: false,
          detail: {},
        }),
      ),
    );
    const found = declareRun();
    expect(await flagApp.run(found.context)).toBe(1);
    expect(found.out()).toBe("");
    expect(found.err()).toContain("FLAG_EXISTS");
    expect(found.err()).toContain(
      "Change it with a stage call instead of declare.",
    );
    expect(found.err()).toContain("Next: change the call");
  });
});

describe("harness flag app declare refuses before any request when an option or the configuration is missing", () => {
  it.each([
    "app",
    "flag",
    "source",
    "owner",
    "safety-pattern",
    "expires-on",
    "digest",
    "reason",
  ])(
    "refuses before any request when --%s is missing, and names the declare usage",
    async (name) => {
      const service = vi.fn();
      vi.stubGlobal("fetch", service);
      const options: Record<string, string | boolean> = { ...OPTIONS };
      delete options[name];
      const found = declareRun(options);
      expect(await flagApp.run(found.context)).toBe(1);
      expect(service).not.toHaveBeenCalled();
      expect(found.err()).toContain(
        `Missing --${name}. Run \`harness flag app declare --app <app> --flag <flag> --source <file|service> --owner <owner> --safety-pattern <pattern> --expires-on <date> --digest <digest> --reason <reason>\`.`,
      );
    },
  );

  it("refuses a blank --reason before any request, since the service needs a reason on every write", async () => {
    const service = vi.fn();
    vi.stubGlobal("fetch", service);
    const found = declareRun({ ...OPTIONS, reason: "   " });
    expect(await flagApp.run(found.context)).toBe(1);
    expect(service).not.toHaveBeenCalled();
    expect(found.err()).toContain("Missing --reason.");
  });

  it("refuses before any request when KORE_FLAG_SERVICE_URL is unset, and names the variable", async () => {
    const service = vi.fn();
    vi.stubGlobal("fetch", service);
    const found = declareRun(OPTIONS, { KORE_FLAG_SERVICE_TOKEN: TOKEN });
    expect(await flagApp.run(found.context)).toBe(1);
    expect(service).not.toHaveBeenCalled();
    expect(found.err()).toContain("KORE_FLAG_SERVICE_URL is not set");
  });
});
