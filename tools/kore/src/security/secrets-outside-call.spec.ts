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

test("gives up on a body that never finishes, within the limit, and the call is refused", async () => {
  vi.useFakeTimers();
  vi.stubGlobal(
    "fetch",
    vi.fn((_input: string, init: RequestInit) =>
      Promise.resolve({
        status: 200,
        statusText: "OK",
        headers: new Headers({ "content-length": "100" }),
        arrayBuffer: () =>
          new Promise<ArrayBuffer>((_resolve, reject) => {
            init.signal?.addEventListener("abort", () =>
              reject(new Error("the body read was aborted")),
            );
          }),
      }),
    ),
  );
  const outcome = limitedFetch("https://keycloak.example/certs", {}, 300).then(
    () => "answered",
    () => "gave up",
  );
  await vi.advanceTimersByTimeAsync(300);
  expect(await outcome).toBe("gave up");
});

test("gives a null body for a status with no body, when the answer has none", async () => {
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => new Response(null, { status: 204 })),
  );
  const response = await limitedFetch("https://keycloak.example/certs");
  expect(response.status).toBe(204);
  expect(response.body).toBeNull();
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
