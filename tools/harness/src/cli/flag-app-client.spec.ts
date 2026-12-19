import { describe, expect, it, vi } from "vitest";
import { flagAppClient, type FlagAppConnection } from "./flag-app-client.js";

const BASE = "https://flags.example.test";
const TOKEN = "service-token-secret";
const KEY = "key-for-this-write";

type Fetch = FlagAppConnection["fetch"];

function connectionWith(fetch: Fetch): FlagAppConnection {
  return { baseUrl: BASE, token: TOKEN, fetch, newKey: () => KEY };
}

function answer(status: number, body: string): Response {
  return new Response(body, {
    status,
    headers: { "content-type": "application/json" },
  });
}

function sentHeader(init: RequestInit | undefined, name: string) {
  return new Headers(init?.headers).get(name);
}

describe("flag app client reads one flag with the bearer token and no Idempotency-Key", () => {
  it("sends a GET to the flag's route with the bearer token", async () => {
    const fetch = vi.fn<Fetch>(async () => answer(200, "{}"));
    await flagAppClient(connectionWith(fetch)).read("checkout", "new-cart");
    expect(fetch).toHaveBeenCalledTimes(1);
    const [url, init] = fetch.mock.calls[0] ?? [];
    expect(url).toBe(`${BASE}/api/v1/apps/checkout/flags/new-cart`);
    expect(init?.method ?? "GET").toBe("GET");
    expect(sentHeader(init, "authorization")).toBe(`Bearer ${TOKEN}`);
    expect(sentHeader(init, "idempotency-key")).toBeNull();
  });

  it("returns the body of a 200 answer as the outcome", async () => {
    const flag = { app: "checkout", flag: "new-cart", stage: 2, revision: 7 };
    const fetch = vi.fn<Fetch>(async () => answer(200, JSON.stringify(flag)));
    expect(
      await flagAppClient(connectionWith(fetch)).read("checkout", "new-cart"),
    ).toEqual({ ok: true, body: flag });
  });
});

describe("flag app client reads the open return notices of an app with the bearer token and no Idempotency-Key", () => {
  it("sends a GET to the app's return notices with the bearer token", async () => {
    const fetch = vi.fn<Fetch>(async () => answer(200, "{}"));
    await flagAppClient(connectionWith(fetch)).notices("checkout");
    expect(fetch).toHaveBeenCalledTimes(1);
    const [url, init] = fetch.mock.calls[0] ?? [];
    expect(url).toBe(`${BASE}/api/v1/apps/checkout/return-notices`);
    expect(init?.method).toBe("GET");
    expect(sentHeader(init, "authorization")).toBe(`Bearer ${TOKEN}`);
    expect(sentHeader(init, "idempotency-key")).toBeNull();
  });

  it("encodes the app name in the route", async () => {
    const fetch = vi.fn<Fetch>(async () => answer(200, "{}"));
    await flagAppClient(connectionWith(fetch)).notices("my app");
    const [url] = fetch.mock.calls[0] ?? [];
    expect(url).toBe(`${BASE}/api/v1/apps/my%20app/return-notices`);
  });

  it("returns the body of a 200 answer that holds two notices", async () => {
    const body = {
      app: "checkout",
      notices: [
        {
          flag: "new-cart",
          stage: 2,
          record_id: 42,
          opened_at: "2026-12-18T21:44:20-07:00",
        },
        {
          flag: "app-delivery",
          stage: 3,
          record_id: 44,
          opened_at: "2026-12-19T08:02:11-07:00",
        },
      ],
    };
    const fetch = vi.fn<Fetch>(async () => answer(200, JSON.stringify(body)));
    expect(
      await flagAppClient(connectionWith(fetch)).notices("checkout"),
    ).toEqual({ ok: true, body });
  });

  it("returns the code and message of a refusal with its status", async () => {
    const fetch = vi.fn<Fetch>(async () =>
      answer(
        403,
        JSON.stringify({
          code: "FORBIDDEN",
          message: "The token cannot read the notices of checkout.",
        }),
      ),
    );
    expect(
      await flagAppClient(connectionWith(fetch)).notices("checkout"),
    ).toEqual({
      ok: false,
      refusal: {
        status: 403,
        code: "FORBIDDEN",
        message: "The token cannot read the notices of checkout.",
        retry: false,
        detail: {},
      },
    });
  });
});

describe("flag app client sends each write with an Idempotency-Key and its body as JSON", () => {
  it("sends the method, the route, the key and the body of a write", async () => {
    const fetch = vi.fn<Fetch>(async () => answer(200, "{}"));
    await flagAppClient(connectionWith(fetch)).write(
      { method: "PUT", path: "/apps/checkout/flags/new-cart" },
      { reason: "declare the cart flag" },
    );
    const [url, init] = fetch.mock.calls[0] ?? [];
    expect(url).toBe(`${BASE}/api/v1/apps/checkout/flags/new-cart`);
    expect(init?.method).toBe("PUT");
    expect(sentHeader(init, "idempotency-key")).toBe(KEY);
    expect(sentHeader(init, "content-type")).toBe("application/json");
    expect(sentHeader(init, "authorization")).toBe(`Bearer ${TOKEN}`);
    expect(init?.body).toBe('{"reason":"declare the cart flag"}');
  });

  it("sends a DELETE write with the method DELETE, the key and the body", async () => {
    const fetch = vi.fn<Fetch>(async () => answer(200, "{}"));
    await flagAppClient(connectionWith(fetch)).write(
      { method: "DELETE", path: "/apps/checkout/flags/new-cart" },
      { reason: "withdraw the cart flag" },
    );
    const [url, init] = fetch.mock.calls[0] ?? [];
    expect(url).toBe(`${BASE}/api/v1/apps/checkout/flags/new-cart`);
    expect(init?.method).toBe("DELETE");
    expect(sentHeader(init, "idempotency-key")).toBe(KEY);
    expect(sentHeader(init, "authorization")).toBe(`Bearer ${TOKEN}`);
    expect(init?.body).toBe('{"reason":"withdraw the cart flag"}');
  });
});

describe("flag app client turns a refusal into its code, message, retry and detail", () => {
  it("returns the code, message, retry and detail of a service refusal, with its status", async () => {
    const fetch = vi.fn<Fetch>(async () =>
      answer(
        422,
        JSON.stringify({
          code: "FLAG_EXPIRED",
          message: "The flag expired on 2027-01-31.",
          retry: false,
          detail: { expires_on: "2027-01-31" },
        }),
      ),
    );
    expect(
      await flagAppClient(connectionWith(fetch)).read("checkout", "new-cart"),
    ).toEqual({
      ok: false,
      refusal: {
        status: 422,
        code: "FLAG_EXPIRED",
        message: "The flag expired on 2027-01-31.",
        retry: false,
        detail: { expires_on: "2027-01-31" },
      },
    });
  });

  it("names the HTTP status and marks a retry when an answer has no refusal body", async () => {
    const fetch = vi.fn<Fetch>(async () => answer(503, "upstream down"));
    expect(
      await flagAppClient(connectionWith(fetch)).read("checkout", "new-cart"),
    ).toEqual({
      ok: false,
      refusal: {
        status: 503,
        code: "HTTP_503",
        message: "The flag service answered status 503 without a refusal body.",
        retry: true,
        detail: {},
      },
    });
  });

  it("names the address and marks a retry when the service cannot be reached", async () => {
    const fetch = vi.fn<Fetch>(async () => {
      throw new TypeError("fetch failed");
    });
    expect(
      await flagAppClient(connectionWith(fetch)).read("checkout", "new-cart"),
    ).toEqual({
      ok: false,
      refusal: {
        code: "UNREACHABLE",
        message: `Cannot reach the flag service at ${BASE}: fetch failed.`,
        retry: true,
        detail: {},
      },
    });
  });
});
