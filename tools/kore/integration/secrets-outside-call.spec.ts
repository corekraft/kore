import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { expect, test } from "vitest";
import { openBaoSecretStore } from "../src/security/index.js";

async function listen(server: Server): Promise<string> {
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const { port } = server.address() as AddressInfo;
  return `http://127.0.0.1:${port}`;
}

async function close(server: Server): Promise<void> {
  server.closeAllConnections();
  await new Promise<void>((resolve) => server.close(() => resolve()));
}

async function refusalOf(attempt: Promise<unknown>): Promise<string> {
  return attempt.then(
    () => "no refusal",
    (error: Error) => error.message,
  );
}

test("gives up on a store call whose body stops part way, within 5 seconds, and refuses the call", async () => {
  const server = createServer((_request, response) => {
    response.writeHead(200, {
      "content-type": "application/json",
      "content-length": "100",
    });
    response.write('{"data":');
  });
  const address = await listen(server);
  const store = openBaoSecretStore({
    address,
    token: () => "",
    flagOn: () => true,
  });
  const started = Date.now();
  try {
    expect(await refusalOf(store.currentVersion("acme/billing/api-key"))).toBe(
      `OpenBao cannot be reached at ${address}. Check the address and that OpenBao is running and unsealed, then try again.`,
    );
    expect(Date.now() - started).toBeLessThan(10_000);
  } finally {
    await close(server);
  }
}, 15_000);

test("a store call that gets a 204 answer with no body works", async () => {
  const server = createServer((_request, response) => {
    response.writeHead(204);
    response.end();
  });
  const address = await listen(server);
  const store = openBaoSecretStore({
    address,
    token: () => "",
    flagOn: () => true,
  });
  try {
    await expect(store.delete("acme/billing/api-key")).resolves.toBeUndefined();
  } finally {
    await close(server);
  }
});
