import { describe, expect, test } from "vitest";
import { AdapterUnreachable } from "./attach.js";
import { flagAdapter } from "./flag-adapter.js";
import type { AttachmentRequest } from "./request-reader.js";
import type { Transport } from "./pushed.js";

const request: AttachmentRequest = {
  member: "orders",
  memberKind: "service",
  environment: "prod",
  product: "flags",
};

const FLAGS_YAML = "flags:\n  checkout-v2: on\n";

type Reply = { status: number | null; body: unknown };

function stubTransport(reply: Reply) {
  const calls: Array<{ path: string; key: string; body: unknown }> = [];
  const transport: Transport = {
    post: async (path, key, body) => {
      calls.push({ path, key, body });
      return reply;
    },
  };
  return { transport, calls };
}

function stubReader(text: string = FLAGS_YAML) {
  const requested: AttachmentRequest[] = [];
  const readFlagsYaml = async (received: AttachmentRequest) => {
    requested.push(received);
    return text;
  };
  return { readFlagsYaml, requested };
}

describe("attach", () => {
  test("posts to the path it was given", async () => {
    const { transport, calls } = stubTransport({ status: 201, body: {} });
    const { readFlagsYaml } = stubReader();
    await flagAdapter(transport, "/api/flags", readFlagsYaml).attach(request);
    expect(calls.map((call) => call.path)).toEqual(["/api/flags"]);
  });

  test("sends the same key for a repeat of the same attach", async () => {
    const { transport, calls } = stubTransport({ status: 201, body: {} });
    const { readFlagsYaml } = stubReader();
    const adapter = flagAdapter(transport, "/api/flags", readFlagsYaml);
    await adapter.attach(request);
    await adapter.attach(request);
    expect(calls.map((call) => call.key)).toEqual([
      "orders/prod/attach",
      "orders/prod/attach",
    ]);
  });

  test("reads flags.yaml for the request it attaches", async () => {
    const { transport } = stubTransport({ status: 201, body: {} });
    const { readFlagsYaml, requested } = stubReader();
    await flagAdapter(transport, "/api/flags", readFlagsYaml).attach(request);
    expect(requested).toEqual([request]);
  });

  test("puts the app, the environment and the text of flags.yaml in the body", async () => {
    const { transport, calls } = stubTransport({ status: 201, body: {} });
    const { readFlagsYaml } = stubReader();
    await flagAdapter(transport, "/api/flags", readFlagsYaml).attach(request);
    expect(calls[0]?.body).toEqual({
      action: "attach",
      member: "orders",
      memberKind: "service",
      environment: "prod",
      flagsYaml: FLAGS_YAML,
    });
  });

  test("reports accepted for a 2xx reply", async () => {
    const { transport } = stubTransport({ status: 200, body: {} });
    const { readFlagsYaml } = stubReader();
    const answer = await flagAdapter(
      transport,
      "/api/flags",
      readFlagsYaml,
    ).attach(request);
    expect(answer).toEqual({ kind: "accepted" });
  });
});

describe("attach answers", () => {
  test("refuses an invalid flags.yaml with the reason the flag service gives", async () => {
    const { transport } = stubTransport({
      status: 422,
      body: { reason: "flags.yaml line 2 names no flag type." },
    });
    const { readFlagsYaml } = stubReader("flags:\n  checkout-v2\n");
    const answer = await flagAdapter(
      transport,
      "/api/flags",
      readFlagsYaml,
    ).attach(request);
    expect(answer).toEqual({
      kind: "refused",
      reason: "flags.yaml line 2 names no flag type.",
      nextStep: expect.stringContaining("run the attach again"),
    });
  });

  test("reports unreachable for a timeout", async () => {
    const { transport } = stubTransport({ status: null, body: undefined });
    const { readFlagsYaml } = stubReader();
    const answer = await flagAdapter(
      transport,
      "/api/flags",
      readFlagsYaml,
    ).attach(request);
    expect(answer).toEqual({
      kind: "unreachable",
      cause: expect.stringContaining("timeout"),
      nextStep: expect.any(String),
    });
  });

  test("fails without posting when flags.yaml cannot be read", async () => {
    const { transport, calls } = stubTransport({ status: 201, body: {} });
    const readFlagsYaml = async () => {
      throw new Error("The release has no flags.yaml.");
    };
    await expect(
      flagAdapter(transport, "/api/flags", readFlagsYaml).attach(request),
    ).rejects.toThrow(/no flags\.yaml/);
    expect(calls).toEqual([]);
  });
});

describe("withdraw", () => {
  test("sends a different key from the attach of the same member and environment", async () => {
    const { transport, calls } = stubTransport({ status: 200, body: {} });
    const { readFlagsYaml } = stubReader();
    const adapter = flagAdapter(transport, "/api/flags", readFlagsYaml);
    await adapter.attach(request);
    await adapter.withdraw(request);
    expect(calls.map((call) => call.key)).toEqual([
      "orders/prod/attach",
      "orders/prod/withdraw",
    ]);
  });

  test("sends the same key for a repeat of the same withdraw", async () => {
    const { transport, calls } = stubTransport({ status: 200, body: {} });
    const { readFlagsYaml } = stubReader();
    const adapter = flagAdapter(transport, "/api/flags", readFlagsYaml);
    await adapter.withdraw(request);
    await adapter.withdraw(request);
    expect(calls.map((call) => call.key)).toEqual([
      "orders/prod/withdraw",
      "orders/prod/withdraw",
    ]);
  });

  test("sends no flags.yaml text and does not read the file", async () => {
    const { transport, calls } = stubTransport({ status: 200, body: {} });
    const { readFlagsYaml, requested } = stubReader();
    await flagAdapter(transport, "/api/flags", readFlagsYaml).withdraw(request);
    expect(calls[0]?.body).toEqual({
      action: "withdraw",
      member: "orders",
      memberKind: "service",
      environment: "prod",
    });
    expect(requested).toEqual([]);
  });

  test("resolves when the flag service accepts the withdraw", async () => {
    const { transport } = stubTransport({ status: 204, body: undefined });
    const { readFlagsYaml } = stubReader();
    await expect(
      flagAdapter(transport, "/api/flags", readFlagsYaml).withdraw(request),
    ).resolves.toBeUndefined();
  });
});

describe("withdraw answers", () => {
  test("throws AdapterUnreachable for a timeout, so the withdraw is retried", async () => {
    const { transport } = stubTransport({ status: null, body: undefined });
    const { readFlagsYaml } = stubReader();
    await expect(
      flagAdapter(transport, "/api/flags", readFlagsYaml).withdraw(request),
    ).rejects.toBeInstanceOf(AdapterUnreachable);
  });

  test("names the withdraw, and the flag service, when it is unreachable", async () => {
    const { transport } = stubTransport({ status: null, body: undefined });
    const { readFlagsYaml } = stubReader();
    const error = await flagAdapter(transport, "/api/flags", readFlagsYaml)
      .withdraw(request)
      .catch((thrown: unknown) => thrown);
    expect(error).toBeInstanceOf(AdapterUnreachable);
    expect((error as AdapterUnreachable).cause).toMatch(
      /withdraw of orders in prod/,
    );
    expect((error as AdapterUnreachable).nextStep).toMatch(/flag service/);
  });
});

describe("withdraw conflicts and refusals", () => {
  test("resolves a 409 on withdraw when the reason says the attachment is already withdrawn", async () => {
    const { transport } = stubTransport({
      status: 409,
      body: { reason: "The attachment is already withdrawn." },
    });
    const { readFlagsYaml } = stubReader();
    await expect(
      flagAdapter(transport, "/api/flags", readFlagsYaml).withdraw(request),
    ).resolves.toBeUndefined();
  });

  test("refuses a 409 whose reason is another conflict, instead of resolving it", async () => {
    const { transport } = stubTransport({
      status: 409,
      body: { reason: "The app has a pending release." },
    });
    const { readFlagsYaml } = stubReader();
    await expect(
      flagAdapter(transport, "/api/flags", readFlagsYaml).withdraw(request),
    ).rejects.toThrow(/The app has a pending release\./);
  });

  test("throws an error that names the member, the environment and the reason for a 4xx refusal", async () => {
    const { transport } = stubTransport({
      status: 422,
      body: { reason: "The flag service has no owner for orders." },
    });
    const { readFlagsYaml } = stubReader();
    await expect(
      flagAdapter(transport, "/api/flags", readFlagsYaml).withdraw(request),
    ).rejects.toThrow(
      /orders.*prod.*The flag service has no owner for orders\.[\s\S]*withdraw again/,
    );
  });
});
