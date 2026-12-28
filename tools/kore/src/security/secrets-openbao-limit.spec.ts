import { afterEach, expect, test, vi } from "vitest";
import { kubernetesLoginFor } from "./secrets-openbao-login.js";
import { openBaoSecretStore } from "./secrets-openbao-store.js";

const address = "https://openbao.kore-system.svc:8200";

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

test("the store gives up on an OpenBao that does not answer within the limit, and the read is refused", async () => {
  vi.useFakeTimers();
  vi.stubGlobal("fetch", hangingFetch());
  const store = openBaoSecretStore({
    address,
    token: () => "made-up-client-token",
    flagOn: () => true,
  });
  const outcome = store.currentVersion("acme/billing/api-key").then(
    () => "answered",
    () => "gave up",
  );
  await vi.advanceTimersByTimeAsync(5_000);
  expect(await outcome).toBe("gave up");
});

test("the Kubernetes login gives up on an OpenBao that does not answer within the limit, and the login is refused", async () => {
  vi.useFakeTimers();
  vi.stubGlobal("fetch", hangingFetch());
  const login = kubernetesLoginFor({
    address,
    readServiceAccountToken: async () => "made-up-service-account-token",
  });
  const outcome = login("acme").then(
    () => "answered",
    () => "gave up",
  );
  await vi.advanceTimersByTimeAsync(5_000);
  expect(await outcome).toBe("gave up");
});
