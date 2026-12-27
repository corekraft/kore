import { beforeEach, describe, expect, test, vi } from "vitest";
import {
  adapterForEndpoints,
  unwiredAdapter,
  type ProductEndpoints,
} from "./adapter-for.js";
import { AdapterUnreachable, type ProductAdapter } from "./attach.js";
import { flagAdapter, type ReadFlagsYaml } from "./flag-adapter.js";
import { httpTransport } from "./http-transport.js";
import type { Transport } from "./pushed.js";
import type { AttachmentRequest } from "./request-reader.js";
import { undercurrentAdapter } from "./undercurrent-adapter.js";

vi.mock("./flag-adapter.js");
vi.mock("./http-transport.js");
vi.mock("./undercurrent-adapter.js");

const baseUrl = "https://kore.test";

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

function stubSend(): typeof fetch {
  return vi.fn() as unknown as typeof fetch;
}

function stubReadFlagsYaml(): ReadFlagsYaml {
  return vi.fn(async () => "flags:\n  checkout-v2: on\n");
}

function stubTransport(): Transport {
  return { post: vi.fn() };
}

function stubAdapter(): ProductAdapter {
  return { attach: vi.fn(), withdraw: vi.fn() };
}

function tokenReader(): () => string {
  return () => ["kore", "bearer", "fake"].join("-");
}

function endpointsWith(token: () => string): ProductEndpoints {
  return {
    undercurrent: { baseUrl, path: "/v1/attachments", token },
    flags: { baseUrl, path: "/api/flags/attachments", token },
  };
}

beforeEach(() => {
  vi.clearAllMocks();
});

describe("a product with no endpoint", () => {
  test("gets the unwired adapter and builds no transport for it", () => {
    const adapterFor = adapterForEndpoints({}, stubSend(), stubReadFlagsYaml());

    expect(adapterFor("undercurrent")).toBe(unwiredAdapter);
    expect(httpTransport).not.toHaveBeenCalled();
    expect(undercurrentAdapter).not.toHaveBeenCalled();
    expect(flagAdapter).not.toHaveBeenCalled();
  });

  test("gets the unwired adapter for a product that has an endpoint but no adapter of its own", () => {
    const adapterFor = adapterForEndpoints(
      { other: { baseUrl, path: "/x", token: tokenReader() } },
      stubSend(),
      stubReadFlagsYaml(),
    );

    expect(adapterFor("other")).toBe(unwiredAdapter);
    expect(undercurrentAdapter).not.toHaveBeenCalled();
    expect(flagAdapter).not.toHaveBeenCalled();
  });
});

describe("the unwired adapter", () => {
  test("answers unreachable with the product's name in the cause and the next step", async () => {
    const answer = await unwiredAdapter.attach(flagsRequest);

    expect(answer).toEqual({
      kind: "unreachable",
      cause: expect.stringContaining("flags"),
      nextStep: expect.stringContaining("flags"),
    });
  });

  test("refuses a withdraw as unreachable, because no transport exists", async () => {
    await expect(unwiredAdapter.withdraw(flagsRequest)).rejects.toBeInstanceOf(
      AdapterUnreachable,
    );
  });
});

describe("the undercurrent product", () => {
  test("builds the HTTP transport on the endpoint's base url, the token reader and send", () => {
    const token = tokenReader();
    const send = stubSend();

    adapterForEndpoints(
      endpointsWith(token),
      send,
      stubReadFlagsYaml(),
    )("undercurrent");

    expect(httpTransport).toHaveBeenCalledWith(baseUrl, token, send);
  });

  test("builds the undercurrent adapter on that transport, at the endpoint's path", () => {
    const transport = stubTransport();
    vi.mocked(httpTransport).mockReturnValue(transport);

    adapterForEndpoints(
      endpointsWith(tokenReader()),
      stubSend(),
      stubReadFlagsYaml(),
    )("undercurrent");

    expect(undercurrentAdapter).toHaveBeenCalledWith(
      transport,
      "/v1/attachments",
    );
  });

  test("gives the adapter that the undercurrent adapter builds", () => {
    const built = stubAdapter();
    vi.mocked(undercurrentAdapter).mockReturnValue(built);

    const adapter = adapterForEndpoints(
      endpointsWith(tokenReader()),
      stubSend(),
      stubReadFlagsYaml(),
    )("undercurrent");

    expect(adapter).toBe(built);
  });
});

describe("the flag product", () => {
  test("builds the flag adapter on the transport, at the endpoint's path, with the flags.yaml reader", () => {
    const transport = stubTransport();
    const readFlagsYaml = stubReadFlagsYaml();
    vi.mocked(httpTransport).mockReturnValue(transport);

    adapterForEndpoints(
      endpointsWith(tokenReader()),
      stubSend(),
      readFlagsYaml,
    )("flags");

    expect(flagAdapter).toHaveBeenCalledWith(
      transport,
      "/api/flags/attachments",
      readFlagsYaml,
    );
  });

  test("gives the adapter that the flag adapter builds", () => {
    const built = stubAdapter();
    vi.mocked(flagAdapter).mockReturnValue(built);

    const adapter = adapterForEndpoints(
      endpointsWith(tokenReader()),
      stubSend(),
      stubReadFlagsYaml(),
    )("flags");

    expect(adapter).toBe(built);
  });

  test("does not build the undercurrent adapter for the flag product", () => {
    adapterForEndpoints(
      endpointsWith(tokenReader()),
      stubSend(),
      stubReadFlagsYaml(),
    )("flags");

    expect(undercurrentAdapter).not.toHaveBeenCalled();
  });
});
