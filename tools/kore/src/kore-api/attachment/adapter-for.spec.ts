import { describe, expect, test, vi } from "vitest";
import {
  adapterForEndpoints,
  unwiredAdapter,
  type ProductEndpoints,
} from "./adapter-for.js";
import type { AttachmentRequest } from "./request-reader.js";

const baseUrl = "https://kore.test";

function fakeToken(label: string): string {
  return ["kore", label, "fake"].join("-");
}

const undercurrentRequest: AttachmentRequest = {
  member: "orders",
  memberKind: "service",
  environment: "prod",
  product: "undercurrent",
};

const flagsRequest: AttachmentRequest = {
  ...undercurrentRequest,
  product: "flags",
};

const FLAGS_YAML = "flags:\n  checkout-v2: on\n";

function recordingSend(answer: () => Response | Promise<Response>): {
  send: typeof fetch;
  calls: Array<{ url: string; init: RequestInit }>;
} {
  const calls: Array<{ url: string; init: RequestInit }> = [];
  const send: typeof fetch = async (input, init) => {
    if (typeof input !== "string") {
      throw new Error("The adapter must pass the url to send as a string.");
    }
    calls.push({ url: input, init: init ?? {} });
    return answer();
  };
  return { send, calls };
}

function readFlagsYamlStub() {
  return vi.fn(async () => FLAGS_YAML);
}

function endpointsFor(token: string): ProductEndpoints {
  return {
    undercurrent: {
      baseUrl,
      path: "/v1/attachments",
      token: () => token,
    },
    flags: {
      baseUrl,
      path: "/api/flags/attachments",
      token: () => token,
    },
  };
}

describe("a product with no endpoint", () => {
  test("gets the unwired adapter, which answers unreachable without calling send", async () => {
    const { send, calls } = recordingSend(
      () => new Response("{}", { status: 200 }),
    );
    const adapterFor = adapterForEndpoints({}, send, readFlagsYamlStub());

    const answer = await adapterFor("undercurrent").attach(undercurrentRequest);

    expect(adapterFor("undercurrent")).toBe(unwiredAdapter);
    expect(answer).toEqual({
      kind: "unreachable",
      cause: expect.stringContaining("undercurrent"),
      nextStep: expect.stringContaining("undercurrent"),
    });
    expect(calls).toHaveLength(0);
  });

  test("gets the unwired adapter for a product that has an endpoint but no adapter of its own", () => {
    const { send } = recordingSend(() => new Response("{}", { status: 200 }));
    const adapterFor = adapterForEndpoints(
      { other: { baseUrl, path: "/x", token: () => "t" } },
      send,
      readFlagsYamlStub(),
    );

    expect(adapterFor("other")).toBe(unwiredAdapter);
  });
});

describe("the undercurrent adapter", () => {
  test("posts the attach to the endpoint's base url and path, with the idempotency key and the bearer token", async () => {
    const token = fakeToken("bearer");
    const { send, calls } = recordingSend(
      () => new Response("{}", { status: 200 }),
    );
    const adapterFor = adapterForEndpoints(
      endpointsFor(token),
      send,
      readFlagsYamlStub(),
    );

    await adapterFor("undercurrent").attach(undercurrentRequest);

    expect(calls).toHaveLength(1);
    const [call] = calls;
    expect(call?.url).toBe("https://kore.test/v1/attachments");
    expect(call?.init.method).toBe("POST");
    expect(new Headers(call?.init.headers).get("Idempotency-Key")).toBe(
      "orders/prod/attach",
    );
    expect(new Headers(call?.init.headers).get("Authorization")).toBe(
      `Bearer ${token}`,
    );
  });

  test("gives accepted when the product answers 200", async () => {
    const { send } = recordingSend(() => new Response("{}", { status: 200 }));
    const adapterFor = adapterForEndpoints(
      endpointsFor(fakeToken("bearer")),
      send,
      readFlagsYamlStub(),
    );

    const answer = await adapterFor("undercurrent").attach(undercurrentRequest);

    expect(answer).toEqual({ kind: "accepted" });
  });

  test("gives refused with the reason when the product answers 400", async () => {
    const reason = "Undercurrent has no caller row for orders.";
    const { send } = recordingSend(
      () => new Response(JSON.stringify({ reason }), { status: 400 }),
    );
    const adapterFor = adapterForEndpoints(
      endpointsFor(fakeToken("bearer")),
      send,
      readFlagsYamlStub(),
    );

    const answer = await adapterFor("undercurrent").attach(undercurrentRequest);

    expect(answer).toEqual({
      kind: "refused",
      reason,
      nextStep: expect.any(String),
    });
  });

  test("gives unreachable when the call fails on the network", async () => {
    const { send } = recordingSend(() => {
      throw new TypeError("fetch failed");
    });
    const adapterFor = adapterForEndpoints(
      endpointsFor(fakeToken("bearer")),
      send,
      readFlagsYamlStub(),
    );

    const answer = await adapterFor("undercurrent").attach(undercurrentRequest);

    expect(answer).toMatchObject({ kind: "unreachable" });
  });
});

describe("the flag adapter", () => {
  test("posts the attach to the endpoint's base url and path, and sends the flags.yaml it reads", async () => {
    const token = fakeToken("bearer");
    const { send, calls } = recordingSend(
      () => new Response("{}", { status: 201 }),
    );
    const readFlagsYaml = readFlagsYamlStub();
    const adapterFor = adapterForEndpoints(
      endpointsFor(token),
      send,
      readFlagsYaml,
    );

    await adapterFor("flags").attach(flagsRequest);

    expect(readFlagsYaml).toHaveBeenCalledWith(flagsRequest);
    const [call] = calls;
    expect(call?.url).toBe("https://kore.test/api/flags/attachments");
    expect(new Headers(call?.init.headers).get("Authorization")).toBe(
      `Bearer ${token}`,
    );
    expect(JSON.parse(String(call?.init.body))).toMatchObject({
      flagsYaml: FLAGS_YAML,
    });
  });

  test("gives accepted when the flag service answers 200", async () => {
    const { send } = recordingSend(() => new Response("{}", { status: 200 }));
    const adapterFor = adapterForEndpoints(
      endpointsFor(fakeToken("bearer")),
      send,
      readFlagsYamlStub(),
    );

    const answer = await adapterFor("flags").attach(flagsRequest);

    expect(answer).toEqual({ kind: "accepted" });
  });

  test("gives refused with the reason when the flag service answers 400", async () => {
    const reason = "The flag service has no caller row for orders.";
    const { send } = recordingSend(
      () => new Response(JSON.stringify({ reason }), { status: 400 }),
    );
    const adapterFor = adapterForEndpoints(
      endpointsFor(fakeToken("bearer")),
      send,
      readFlagsYamlStub(),
    );

    const answer = await adapterFor("flags").attach(flagsRequest);

    expect(answer).toEqual({
      kind: "refused",
      reason,
      nextStep: expect.any(String),
    });
  });
});

test("never puts the token in an error the adapter gives", async () => {
  const token = fakeToken("secret-bearer");
  const { send } = recordingSend(() => {
    throw new TypeError(`fetch failed for Bearer ${token}`);
  });
  const adapterFor = adapterForEndpoints(
    endpointsFor(token),
    send,
    readFlagsYamlStub(),
  );

  const answer = await adapterFor("undercurrent").attach(undercurrentRequest);

  expect(JSON.stringify(answer)).not.toContain(token);
  expect(answer.kind).toBe("unreachable");
});
