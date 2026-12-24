import { afterEach, describe, expect, it, vi } from "vitest";
import { fakeContext } from "./command-support.js";
import { flagApp, SUBCOMMANDS } from "./flag-app-command.js";

vi.mock("./poll-helpers.js", () => ({
  markerTrustFor: vi.fn(async () => ({ value: undefined })),
}));

const SERVICE = "https://flags.example.test";
const TOKEN = "service-token-secret";
const FLAG_URL = `${SERVICE}/api/v1/apps/checkout/flags/new-cart`;

const CONFIGURED = {
  KORE_FLAG_SERVICE_URL: SERVICE,
  KORE_FLAG_SERVICE_TOKEN: TOKEN,
};

const FLAG = {
  app: "checkout",
  flag: "new-cart",
  kind: "staged",
  source: "service",
  stage: 2,
  revision: 7,
  digest: "sha256:0a1b2c",
  owner: "checkout-owner",
  safety_pattern: "dark-launched",
  expires_on: "2027-01-31",
  clock_starts_at: "2026-12-16T09:00:00Z",
};

type Reply = { status: number; body: unknown };

function stubFlagService(replies: Record<string, Reply>) {
  return vi.fn(async (input: string, init?: RequestInit) => {
    const reply = replies[`${init?.method ?? "GET"} ${input}`] ?? {
      status: 404,
      body: {
        code: "ROUTE_NOT_FOUND",
        message: `No route for ${input}.`,
        retry: false,
        detail: {},
      },
    };
    return new Response(JSON.stringify(reply.body), {
      status: reply.status,
      headers: { "content-type": "application/json" },
    });
  });
}

function statusRun(
  options: Record<string, string | boolean> = {
    app: "checkout",
    flag: "new-cart",
  },
  env: Record<string, string | undefined> = CONFIGURED,
  operand: string | undefined = "status",
  json = false,
) {
  const found = fakeContext({ options, operand, json });
  found.deps.env = env;
  return found;
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("harness flag app status prints one flag from the flag service as JSON", () => {
  it("prints the flag the service returns, with its stage, revision and clock start, and exits 0", async () => {
    const service = stubFlagService({
      [`GET ${FLAG_URL}`]: { status: 200, body: FLAG },
    });
    vi.stubGlobal("fetch", service);
    const found = statusRun();
    expect(await flagApp.run(found.context)).toBe(0);
    expect(JSON.parse(found.out())).toEqual(FLAG);
    expect(found.err()).toBe("");
    expect(service).toHaveBeenCalledWith(
      FLAG_URL,
      expect.objectContaining({
        headers: expect.objectContaining({
          authorization: `Bearer ${TOKEN}`,
        }),
      }),
    );
  });
});

describe("harness flag app status exits 1 and prints the code and a next step when the service refuses", () => {
  it("refuses a flag the service does not hold with its code and a next step, and exits 1", async () => {
    vi.stubGlobal(
      "fetch",
      stubFlagService({
        [`GET ${SERVICE}/api/v1/apps/checkout/flags/missing`]: {
          status: 404,
          body: {
            code: "FLAG_NOT_FOUND",
            message:
              "No flag named missing is declared for app checkout. Declare it with PUT before you read it.",
            retry: false,
            detail: {},
          },
        },
      }),
    );
    const found = statusRun({ app: "checkout", flag: "missing" });
    expect(await flagApp.run(found.context)).toBe(1);
    expect(found.out()).toBe("");
    expect(found.err()).toContain("FLAG_NOT_FOUND");
    expect(found.err()).toContain("Declare it with PUT");
    expect(found.err()).toContain("Next: change the call");
  });

  it("names the token step on a refused token, and never prints the token", async () => {
    vi.stubGlobal(
      "fetch",
      stubFlagService({
        [`GET ${FLAG_URL}`]: {
          status: 401,
          body: {
            code: "TOKEN_REFUSED",
            message: "The token is not one the flag service accepts.",
            retry: false,
            detail: {},
          },
        },
      }),
    );
    const found = statusRun();
    expect(await flagApp.run(found.context)).toBe(1);
    expect(found.err()).toContain("Next: set KORE_FLAG_SERVICE_TOKEN");
    expect(found.err()).not.toContain(TOKEN);
  });
});

describe("harness flag app status prints a refusal as one JSON object under --json, and names an unreachable service", () => {
  it("prints a refusal as one JSON object on stderr under --json", async () => {
    vi.stubGlobal(
      "fetch",
      stubFlagService({
        [`GET ${FLAG_URL}`]: {
          status: 503,
          body: {
            code: "STORE_BUSY",
            message: "The store is busy.",
            retry: true,
            detail: {},
          },
        },
      }),
    );
    const found = statusRun(undefined, CONFIGURED, "status", true);
    expect(await flagApp.run(found.context)).toBe(1);
    expect(JSON.parse(found.err())).toEqual({
      code: "STORE_BUSY",
      message: "The store is busy.",
      next: "Next: wait, then run the same command again.",
    });
  });

  it("names the address and a next step when the service cannot be reached", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => {
        throw new TypeError("fetch failed");
      }),
    );
    const found = statusRun();
    expect(await flagApp.run(found.context)).toBe(1);
    expect(found.err()).toContain(
      `Cannot reach the flag service at ${SERVICE}`,
    );
    expect(found.err()).toContain("Next: check KORE_FLAG_SERVICE_URL");
  });
});

describe("harness flag app status refuses before any request when its call or its configuration is wrong", () => {
  it("refuses before any request when KORE_FLAG_SERVICE_URL is unset, and names the variable", async () => {
    const service = vi.fn();
    vi.stubGlobal("fetch", service);
    const found = statusRun(undefined, { KORE_FLAG_SERVICE_TOKEN: TOKEN });
    expect(await flagApp.run(found.context)).toBe(1);
    expect(service).not.toHaveBeenCalled();
    expect(found.err()).toContain("KORE_FLAG_SERVICE_URL is not set");
  });

  it("refuses before any request when KORE_FLAG_SERVICE_TOKEN is unset, and names the variable", async () => {
    const service = vi.fn();
    vi.stubGlobal("fetch", service);
    const found = statusRun(undefined, { KORE_FLAG_SERVICE_URL: SERVICE });
    expect(await flagApp.run(found.context)).toBe(1);
    expect(service).not.toHaveBeenCalled();
    expect(found.err()).toContain("KORE_FLAG_SERVICE_TOKEN is not set");
  });

  it("refuses a call with no --flag and names the command to run", async () => {
    const service = vi.fn();
    vi.stubGlobal("fetch", service);
    const found = statusRun({ app: "checkout" });
    expect(await flagApp.run(found.context)).toBe(1);
    expect(service).not.toHaveBeenCalled();
    expect(found.err()).toContain(
      "Missing --flag. Run `harness flag app status --app <app> --flag <flag>`.",
    );
  });

  it("refuses an operand that names no flag app command and points to the help", async () => {
    const service = vi.fn();
    vi.stubGlobal("fetch", service);
    const found = statusRun(undefined, CONFIGURED, "promote");
    expect(await flagApp.run(found.context)).toBe(1);
    expect(service).not.toHaveBeenCalled();
    expect(found.err()).toContain('No flag app command named "promote".');
    expect(found.err()).toContain("Run `harness flag app --help`");
  });

  it("names every flag app command when no operand is given", async () => {
    const service = vi.fn();
    vi.stubGlobal("fetch", service);
    const found = fakeContext({ options: {} });
    found.deps.env = CONFIGURED;
    expect(await flagApp.run(found.context)).toBe(1);
    expect(service).not.toHaveBeenCalled();
    for (const name of Object.keys(SUBCOMMANDS)) {
      expect(found.err()).toContain(`\`${name}\``);
    }
  });
});

describe("harness flag app routes declare through the command group, and refuses any other operand", () => {
  it("routes the declare operand to the declare command, which makes its one PUT and exits 0", async () => {
    const service = stubFlagService({
      [`PUT ${FLAG_URL}`]: { status: 200, body: { app: "checkout" } },
    });
    vi.stubGlobal("fetch", service);
    const found = fakeContext({
      operand: "declare",
      options: {
        app: "checkout",
        flag: "new-cart",
        source: "service",
        owner: "checkout-owner",
        "safety-pattern": "dark-launched",
        "expires-on": "2027-01-31",
        digest: "sha256:0a1b2c",
        reason: "declare the cart flag",
      },
    });
    found.deps.env = CONFIGURED;
    expect(await flagApp.run(found.context)).toBe(0);
    expect(service).toHaveBeenCalledTimes(1);
    expect(service).toHaveBeenCalledWith(
      FLAG_URL,
      expect.objectContaining({ method: "PUT" }),
    );
  });

  it("routes the audience operand to the audience command, which makes its one PUT and exits 0", async () => {
    const service = stubFlagService({
      [`PUT ${FLAG_URL}/audience`]: {
        status: 200,
        body: { subject_ref: "sr_7f3a90c2" },
      },
    });
    vi.stubGlobal("fetch", service);
    const found = fakeContext({
      operand: "audience",
      options: {
        app: "checkout",
        flag: "new-cart",
        "ends-at": "2027-01-31T00:00:00Z",
        reason: "test user for the cart check",
        "base-revision": "7",
      },
    });
    found.deps.env = CONFIGURED;
    found.deps.stdin = () => Promise.resolve("raw-sign-in-subject\n");
    expect(await flagApp.run(found.context)).toBe(0);
    expect(service).toHaveBeenCalledTimes(1);
    expect(service).toHaveBeenCalledWith(
      `${FLAG_URL}/audience`,
      expect.objectContaining({ method: "PUT" }),
    );
    expect(JSON.parse(found.out())).toEqual({ subject_ref: "sr_7f3a90c2" });
  });
});

describe("harness flag app notices and follow are wired into the command table with their options", () => {
  it.each([
    ["notices", {}],
    ["follow", { "series-file": "series.json" }],
  ])(
    "routes the %s operand to its function, which makes one GET to the return-notices route and exits 0 in silence",
    async (operand, extra) => {
      const route = `${SERVICE}/api/v1/apps/checkout/return-notices`;
      const reply = { status: 200, body: { app: "checkout", notices: [] } };
      const service = stubFlagService({ [`GET ${route}`]: reply });
      vi.stubGlobal("fetch", service);
      const options = { app: "checkout", "rollout-ticket": "7", ...extra };
      const found = statusRun(options, CONFIGURED, operand);
      Object.assign(found.deps.fs, { readFile: async () => "[]" });
      expect(await flagApp.run(found.context)).toBe(0);
      expect(found.err() + found.out()).toBe("");
      expect(service).toHaveBeenCalledWith(
        route,
        expect.objectContaining({ method: "GET" }),
      );
    },
  );

  it("refuses follow with no --app and prints Missing --app", async () => {
    const found = statusRun({}, CONFIGURED, "follow");
    expect(await flagApp.run(found.context)).toBe(1);
    expect(found.err()).toContain("Missing --app.");
  });

  it("declares the rollout-ticket and series-file options as strings in the command table", () => {
    expect(flagApp.options?.["rollout-ticket"]).toBe("string");
    expect(flagApp.options?.["series-file"]).toBe("string");
  });
});
