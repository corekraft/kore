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

test("keeps the answer of a call that answers within the limit", async () => {
  vi.useFakeTimers();
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => new Response("ok", { status: 200 })),
  );
  const response = await limitedFetch("https://keycloak.example/certs");
  expect(response.status).toBe(200);
});
