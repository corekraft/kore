import { afterEach, describe, expect, it, vi } from "vitest";
import { fakeContext } from "./command-support.js";
import type { FlagAppWrite } from "./flag-app-client.js";
import { connectionOf, FAILED, sendCall } from "./flag-app-support.js";

const SERVICE = "https://flags.example.test";
const TOKEN = ["service", "token", "fixture"].join("-");
const FLAG_URL = `${SERVICE}/api/v1/apps/checkout/flags/new-cart`;

const CONFIGURED = {
  KORE_FLAG_SERVICE_URL: SERVICE,
  KORE_FLAG_SERVICE_TOKEN: TOKEN,
};

const PUT_ROUTE: FlagAppWrite = {
  method: "PUT",
  path: "/apps/checkout/flags/new-cart",
};

const DELETE_ROUTE: FlagAppWrite = {
  method: "DELETE",
  path: "/apps/checkout/flags/new-cart",
};

function answerWith(status: number, body: unknown) {
  return vi.fn(
    async () =>
      new Response(JSON.stringify(body), {
        status,
        headers: { "content-type": "application/json" },
      }),
  );
}

function contextWithEnv(env: Record<string, string | undefined> = CONFIGURED) {
  const found = fakeContext({ options: {} });
  found.deps.env = env;
  return found;
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("sendCall prints the answer of a successful write as one JSON line and returns 0", () => {
  it("prints the answer body on stdout, writes nothing to stderr, and returns 0", async () => {
    const body = { app: "checkout", flag: "new-cart", revision: 8 };
    vi.stubGlobal("fetch", answerWith(200, body));
    const found = contextWithEnv();
    expect(
      await sendCall(found.context, {
        route: PUT_ROUTE,
        body: { reason: "declare the cart flag" },
      }),
    ).toBe(0);
    expect(found.out()).toBe(`${JSON.stringify(body)}\n`);
    expect(found.err()).toBe("");
  });
});

describe("sendCall prints a refusal to stderr and returns 1 when the service refuses", () => {
  it("writes the code, the message and a next step to stderr, and nothing to stdout", async () => {
    vi.stubGlobal(
      "fetch",
      answerWith(409, {
        code: "REVISION_MOVED",
        message: "The flag moved on to revision 8.",
        retry: false,
        detail: {},
      }),
    );
    const found = contextWithEnv();
    expect(await sendCall(found.context, { route: PUT_ROUTE, body: {} })).toBe(
      FAILED,
    );
    expect(found.err()).toBe(
      "REVISION_MOVED: The flag moved on to revision 8.\nNext: change the call to match the message, then run the command again.\n",
    );
    expect(found.out()).toBe("");
  });
});

describe("sendCall passes the answer to onAnswer after a successful write only", () => {
  it("calls onAnswer once with the answer body and returns its number, on a 200", async () => {
    const body = { subject_ref: "sr_7f3a90c2" };
    vi.stubGlobal("fetch", answerWith(200, body));
    const onAnswer = vi.fn(async () => 7);
    const found = contextWithEnv();
    expect(
      await sendCall(found.context, { route: PUT_ROUTE, body: {} }, onAnswer),
    ).toBe(7);
    expect(onAnswer).toHaveBeenCalledTimes(1);
    expect(onAnswer).toHaveBeenCalledWith(found.context, body);
  });

  it("does not call onAnswer, and returns 1, when the service refuses", async () => {
    vi.stubGlobal(
      "fetch",
      answerWith(409, {
        code: "REVISION_MOVED",
        message: "The flag moved on to revision 8.",
        retry: false,
        detail: {},
      }),
    );
    const onAnswer = vi.fn(async () => 7);
    const found = contextWithEnv();
    expect(
      await sendCall(found.context, { route: PUT_ROUTE, body: {} }, onAnswer),
    ).toBe(FAILED);
    expect(onAnswer).not.toHaveBeenCalled();
  });
});

describe("sendCall sends a DELETE write with the bearer token and an Idempotency-Key", () => {
  it("makes one DELETE request to the flag's route with the token and an Idempotency-Key", async () => {
    const service = answerWith(200, {});
    vi.stubGlobal("fetch", service);
    const found = contextWithEnv();
    expect(
      await sendCall(found.context, { route: DELETE_ROUTE, body: {} }),
    ).toBe(0);
    expect(service).toHaveBeenCalledTimes(1);
    expect(service).toHaveBeenCalledWith(
      FLAG_URL,
      expect.objectContaining({
        method: "DELETE",
        headers: expect.objectContaining({
          authorization: `Bearer ${TOKEN}`,
          "idempotency-key": expect.any(String),
        }),
      }),
    );
  });
});

describe("sendCall refuses before any request when a flag service setting is missing", () => {
  it("names KORE_FLAG_SERVICE_URL and makes no request when the address is unset", async () => {
    const service = vi.fn();
    vi.stubGlobal("fetch", service);
    const found = contextWithEnv({ KORE_FLAG_SERVICE_TOKEN: TOKEN });
    expect(await sendCall(found.context, { route: PUT_ROUTE, body: {} })).toBe(
      FAILED,
    );
    expect(service).not.toHaveBeenCalled();
    expect(found.err()).toBe(
      "KORE_FLAG_SERVICE_URL is not set. Set it to the flag service's address, such as https://flags.example.test, then run the command again.\n",
    );
  });

  it("names KORE_FLAG_SERVICE_TOKEN and makes no request when the token is unset", async () => {
    const service = vi.fn();
    vi.stubGlobal("fetch", service);
    const found = contextWithEnv({ KORE_FLAG_SERVICE_URL: SERVICE });
    expect(await sendCall(found.context, { route: PUT_ROUTE, body: {} })).toBe(
      FAILED,
    );
    expect(service).not.toHaveBeenCalled();
    expect(found.err()).toBe(
      "KORE_FLAG_SERVICE_TOKEN is not set. Set it to a bearer token that the flag service accepts, then run the command again.\n",
    );
  });
});

describe("connectionOf removes the spaces and the trailing slashes of both settings", () => {
  it("trims the address and the token and drops the trailing slashes of the address", () => {
    const connection = connectionOf({
      KORE_FLAG_SERVICE_URL: `  ${SERVICE}//  `,
      KORE_FLAG_SERVICE_TOKEN: `  ${TOKEN}  `,
    });
    expect(connection).toMatchObject({ baseUrl: SERVICE, token: TOKEN });
  });
});
