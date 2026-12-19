import { describe, expect, test } from "vitest";
import { AdapterUnreachable } from "./attach.js";
import type { AttachmentRequest } from "./request-reader.js";
import type { Transport } from "./pushed.js";
import { undercurrentAdapter } from "./undercurrent-adapter.js";

const request: AttachmentRequest = {
  member: "orders",
  memberKind: "service",
  environment: "prod",
  product: "undercurrent",
};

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

describe("attach", () => {
  test("posts to the path it was given", async () => {
    const { transport, calls } = stubTransport({ status: 201, body: {} });
    await undercurrentAdapter(transport, "/api/cards").attach(request);
    expect(calls.map((call) => call.path)).toEqual(["/api/cards"]);
  });

  test("sends the same key for a repeat of the same attach", async () => {
    const { transport, calls } = stubTransport({ status: 201, body: {} });
    const adapter = undercurrentAdapter(transport, "/api/cards");
    await adapter.attach(request);
    await adapter.attach(request);
    expect(calls.map((call) => call.key)).toEqual([
      "orders/prod/attach",
      "orders/prod/attach",
    ]);
  });

  test("reports accepted for a 2xx reply", async () => {
    const { transport } = stubTransport({ status: 200, body: {} });
    const answer = await undercurrentAdapter(transport, "/api/cards").attach(
      request,
    );
    expect(answer).toEqual({ kind: "accepted" });
  });

  test("refuses a 4xx reply with the reason the body gives", async () => {
    const { transport } = stubTransport({
      status: 422,
      body: { reason: "Undercurrent has no owner for orders." },
    });
    const answer = await undercurrentAdapter(transport, "/api/cards").attach(
      request,
    );
    expect(answer).toEqual({
      kind: "refused",
      reason: "Undercurrent has no owner for orders.",
      nextStep: expect.stringContaining("run the attach again"),
    });
  });

  test("reports unreachable for a timeout", async () => {
    const { transport } = stubTransport({ status: null, body: undefined });
    const answer = await undercurrentAdapter(transport, "/api/cards").attach(
      request,
    );
    expect(answer).toEqual({
      kind: "unreachable",
      cause: expect.stringContaining("timeout"),
      nextStep: expect.any(String),
    });
  });
});

describe("withdraw", () => {
  test("sends a different key from the attach of the same member and environment", async () => {
    const { transport, calls } = stubTransport({ status: 200, body: {} });
    const adapter = undercurrentAdapter(transport, "/api/cards");
    await adapter.attach(request);
    await adapter.withdraw(request);
    expect(calls.map((call) => call.key)).toEqual([
      "orders/prod/attach",
      "orders/prod/withdraw",
    ]);
  });

  test("sends the same key for a repeat of the same withdraw", async () => {
    const { transport, calls } = stubTransport({ status: 200, body: {} });
    const adapter = undercurrentAdapter(transport, "/api/cards");
    await adapter.withdraw(request);
    await adapter.withdraw(request);
    expect(calls.map((call) => call.key)).toEqual([
      "orders/prod/withdraw",
      "orders/prod/withdraw",
    ]);
  });

  test("resolves when the product accepts the withdraw", async () => {
    const { transport } = stubTransport({ status: 204, body: undefined });
    await expect(
      undercurrentAdapter(transport, "/api/cards").withdraw(request),
    ).resolves.toBeUndefined();
  });

  test("throws AdapterUnreachable for a timeout, so the withdraw is retried", async () => {
    const { transport } = stubTransport({ status: null, body: undefined });
    await expect(
      undercurrentAdapter(transport, "/api/cards").withdraw(request),
    ).rejects.toBeInstanceOf(AdapterUnreachable);
  });

  test("names the withdraw, not the attach, when the product is unreachable", async () => {
    const { transport } = stubTransport({ status: null, body: undefined });
    await expect(
      undercurrentAdapter(transport, "/api/cards").withdraw(request),
    ).rejects.toThrow(/withdraw/);
  });

  test("resolves a 409 on withdraw, because the card is already withdrawn and a retry does no harm", async () => {
    const { transport } = stubTransport({
      status: 409,
      body: { reason: "The card is already withdrawn." },
    });
    await expect(
      undercurrentAdapter(transport, "/api/cards").withdraw(request),
    ).resolves.toBeUndefined();
  });

  test("refuses a 409 whose reason is another conflict, instead of resolving it", async () => {
    const { transport } = stubTransport({
      status: 409,
      body: { reason: "The card has a pending deploy." },
    });
    await expect(
      undercurrentAdapter(transport, "/api/cards").withdraw(request),
    ).rejects.toThrow(/The card has a pending deploy\./);
  });

  test("throws an error that names the member, the environment and the reason for a 4xx refusal", async () => {
    const { transport } = stubTransport({
      status: 422,
      body: { reason: "Undercurrent has no owner for orders." },
    });
    await expect(
      undercurrentAdapter(transport, "/api/cards").withdraw(request),
    ).rejects.toThrow(
      /orders.*prod.*Undercurrent has no owner for orders\.[\s\S]*withdraw again/,
    );
  });
});
