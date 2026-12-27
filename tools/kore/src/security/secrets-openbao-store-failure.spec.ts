import { expect, test } from "vitest";
import { openBaoSecretStore, type Transport } from "./secrets-openbao-store.js";
import { SecretsServerFailure } from "./secrets-server-failure.js";

const address = "https://openbao.test:8200";
const value = "value-under-test-f07d";
const path = "acme/billing/api-key";

function storeWith(
  transport: Transport,
  token: () => string | Promise<string> = () => "token-issued-for-acme",
) {
  return openBaoSecretStore({ address, token, transport, flagOn: () => true });
}

test("a refused write raises a server failure, so its text can reach the log", async () => {
  const transport: Transport = async () =>
    new Response("denied", { status: 403 });
  await expect(storeWith(transport).write(path, value)).rejects.toBeInstanceOf(
    SecretsServerFailure,
  );
});

test("an OpenBao that cannot be reached raises a server failure", async () => {
  const transport: Transport = async () => {
    throw new TypeError("socket closed");
  };
  await expect(storeWith(transport).write(path, value)).rejects.toBeInstanceOf(
    SecretsServerFailure,
  );
});

test("an OpenBao answer that is not JSON raises a server failure that holds no part of the answer", async () => {
  const transport: Transport = async () =>
    new Response(`<html>${value}</html>`, { status: 200 });
  const failure = storeWith(transport).write(path, value);
  await expect(failure).rejects.toBeInstanceOf(SecretsServerFailure);
  await expect(failure).rejects.not.toThrow(value);
});

test("a token source that gives no token raises a server failure", async () => {
  const transport = async () => new Response("{}", { status: 200 });
  const store = storeWith(transport, async () => {
    throw new Error("session expired");
  });
  await expect(store.write(path, value)).rejects.toBeInstanceOf(
    SecretsServerFailure,
  );
});
