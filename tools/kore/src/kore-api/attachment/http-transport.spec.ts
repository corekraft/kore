import { afterEach, expect, test, vi } from "vitest";
import { httpTransport } from "./http-transport.js";

const baseUrl = "https://kore.test";

function fakeToken(label: string): string {
  return ["kore", label, "fake"].join("-");
}

function recordingSend(answer: () => Response): {
  send: typeof fetch;
  calls: Array<{ url: string; init: RequestInit }>;
} {
  const calls: Array<{ url: string; init: RequestInit }> = [];
  const send: typeof fetch = async (input, init) => {
    if (typeof input !== "string") {
      throw new Error("The transport must pass the url to send as a string.");
    }
    calls.push({ url: input, init: init ?? {} });
    return answer();
  };
  return { send, calls };
}

function onlyCall(calls: Array<{ url: string; init: RequestInit }>): {
  url: string;
  init: RequestInit;
} {
  const [call] = calls;
  if (!call) {
    throw new Error("The transport never called send. Check that post sends.");
  }
  return call;
}

function jsonBodyOf(init: RequestInit): string {
  if (typeof init.body !== "string") {
    throw new Error("The transport must send the body as a JSON string.");
  }
  return init.body;
}

afterEach(() => {
  vi.restoreAllMocks();
});

test("posts the JSON body to the path with the idempotency key and the bearer token", async () => {
  const token = fakeToken("bearer");
  const { send, calls } = recordingSend(
    () => new Response("{}", { status: 200 }),
  );
  const transport = httpTransport(baseUrl, () => token, send);

  await transport.post("/v1/attachments", "orders/prod", { member: "orders" });

  expect(calls).toHaveLength(1);
  const { url, init } = onlyCall(calls);
  expect(url).toBe("https://kore.test/v1/attachments");
  expect(init.method).toBe("POST");
  expect(init.headers).toEqual({
    "Content-Type": "application/json",
    "Idempotency-Key": "orders/prod",
    Authorization: `Bearer ${token}`,
  });
  expect(JSON.parse(jsonBodyOf(init))).toEqual({ member: "orders" });
});

test("reads the token at each call, so a rotated token is used on the next post", async () => {
  const first = fakeToken("first");
  const second = fakeToken("second");
  const tokens = [first, second];
  const { send, calls } = recordingSend(
    () => new Response("{}", { status: 200 }),
  );
  const transport = httpTransport(baseUrl, () => tokens.shift() ?? "", send);

  await transport.post("/v1/attachments", "orders/prod", {});
  await transport.post("/v1/attachments", "orders/prod", {});

  expect(
    calls.map(({ init }) => new Headers(init.headers).get("Authorization")),
  ).toEqual([`Bearer ${first}`, `Bearer ${second}`]);
});

test("gives the status and the parsed body of a 409 reply", async () => {
  const reason = "The product already holds this attachment.";
  const { send } = recordingSend(
    () => new Response(JSON.stringify({ reason }), { status: 409 }),
  );
  const transport = httpTransport(baseUrl, () => fakeToken("bearer"), send);

  const reply = await transport.post("/v1/attachments", "orders/prod", {});

  expect(reply).toEqual({ status: 409, body: { reason } });
});

test("keeps the bearer token out of the reply when the call fails with the token in its message", async () => {
  const token = fakeToken("secret-bearer");
  const leaking: typeof fetch = async () => {
    throw new TypeError(`fetch failed for Bearer ${token}`);
  };
  const transport = httpTransport(baseUrl, () => token, leaking);

  const reply = await transport.post("/v1/attachments", "orders/prod", {});

  expect(reply).toEqual({ status: null, body: null });
  expect(JSON.stringify(reply)).not.toContain(token);
});

test("gives the status and a null body when the reply is not JSON", async () => {
  const { send } = recordingSend(
    () => new Response("<html>Bad Gateway</html>", { status: 502 }),
  );
  const transport = httpTransport(baseUrl, () => fakeToken("bearer"), send);

  const reply = await transport.post("/v1/attachments", "orders/prod", {});

  expect(reply).toEqual({ status: 502, body: null });
});

test("asks for a ten second timeout and passes its signal to send", async () => {
  const signal = new AbortController().signal;
  const timeout = vi.spyOn(AbortSignal, "timeout").mockReturnValue(signal);
  const { send, calls } = recordingSend(
    () => new Response("{}", { status: 200 }),
  );
  const transport = httpTransport(baseUrl, () => fakeToken("bearer"), send);

  await transport.post("/v1/attachments", "orders/prod", {});

  expect(timeout).toHaveBeenCalledWith(10000);
  expect(onlyCall(calls).init.signal).toBe(signal);
});

test("gives a null status when the product does not answer before the timeout", async () => {
  vi.spyOn(AbortSignal, "timeout").mockReturnValue(AbortSignal.abort());
  const neverAnswers: typeof fetch = (_input, init) =>
    new Promise((_resolve, reject) => {
      const signal = init?.signal;
      const fail = () => reject(new Error("The operation was aborted."));
      if (signal?.aborted) {
        fail();
      } else {
        signal?.addEventListener("abort", fail);
      }
    });
  const transport = httpTransport(
    baseUrl,
    () => fakeToken("bearer"),
    neverAnswers,
  );

  const reply = await transport.post("/v1/attachments", "orders/prod", {});

  expect(reply.status).toBeNull();
});

test("gives a null status when the call fails on the network", async () => {
  const unreachable: typeof fetch = async () => {
    throw new TypeError("fetch failed");
  };
  const transport = httpTransport(
    baseUrl,
    () => fakeToken("bearer"),
    unreachable,
  );

  const reply = await transport.post("/v1/attachments", "orders/prod", {});

  expect(reply.status).toBeNull();
});

test("rejects a body that cannot be serialised, without calling send or reporting the product unreachable", async () => {
  const { send, calls } = recordingSend(
    () => new Response("{}", { status: 200 }),
  );
  const transport = httpTransport(baseUrl, () => fakeToken("bearer"), send);
  const circular: Record<string, unknown> = {};
  circular.self = circular;

  await expect(
    transport.post("/v1/attachments", "orders/prod", circular),
  ).rejects.toThrow(TypeError);
  expect(calls).toHaveLength(0);
});

test("lets a token that cannot be read reject the post instead of reporting the product unreachable", async () => {
  const { send, calls } = recordingSend(
    () => new Response("{}", { status: 200 }),
  );
  const transport = httpTransport(
    baseUrl,
    () => {
      throw new Error("The token source gave no token.");
    },
    send,
  );

  await expect(
    transport.post("/v1/attachments", "orders/prod", {}),
  ).rejects.toThrow("The token source gave no token.");
  expect(calls).toHaveLength(0);
});
