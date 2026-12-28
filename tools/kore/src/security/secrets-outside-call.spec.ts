import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { afterEach, expect, test, vi } from "vitest";
import { limitedFetch } from "./secrets-outside-call.js";

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

function hangingFetch() {
  return vi.fn(
    (_input: string, init: RequestInit) =>
      new Promise<Response>((_resolve, reject) => {
        init.signal?.addEventListener("abort", () =>
          reject(new Error("the call was aborted")),
        );
      }),
  );
}

test("gives up on a call that does not answer within the limit, and the call is refused", async () => {
  vi.useFakeTimers();
  vi.stubGlobal("fetch", hangingFetch());
  const outcome = limitedFetch(
    "https://keycloak.example/certs",
    {},
    5_000,
  ).then(
    () => "answered",
    () => "gave up",
  );
  await vi.advanceTimersByTimeAsync(5_000);
  expect(await outcome).toBe("gave up");
});

test("gives up on a body that stops part way, within the limit, and the call is refused", async () => {
  const server = createServer((_request, response) => {
    response.writeHead(200, {
      "content-type": "text/plain",
      "content-length": "100",
    });
    response.write("part");
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const { port } = server.address() as AddressInfo;
  const started = Date.now();
  try {
    await expect(
      limitedFetch(`http://127.0.0.1:${port}/`, {}, 300),
    ).rejects.toThrow();
    expect(Date.now() - started).toBeLessThan(3_000);
  } finally {
    server.closeAllConnections();
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});

test("gives a status with no body, such as 204, a null body", async () => {
  const server = createServer((_request, response) => {
    response.writeHead(204);
    response.end();
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const { port } = server.address() as AddressInfo;
  try {
    const response = await limitedFetch(`http://127.0.0.1:${port}/`, {}, 300);
    expect(response.status).toBe(204);
    expect(response.body).toBeNull();
  } finally {
    server.closeAllConnections();
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});

test("keeps the answer of a call that answers within the limit", async () => {
  vi.useFakeTimers();
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => new Response("ok", { status: 200 })),
  );
  const response = await limitedFetch("https://keycloak.example/certs");
  expect(response.status).toBe(200);
});
