import { expect, test, vi } from "vitest";
import { errno, fakeHost } from "./resolver-support.js";
import { hostnameDns } from "./hostname-dns.js";

const server = { address: "127.0.0.1", port: 1053 };

test("a name the platform DNS answers with an address is answering, with the addresses it answered", async () => {
  const host = fakeHost(undefined, ["203.0.113.9"]);

  expect(await hostnameDns(host, server, "shop.kore.internal")).toEqual({
    hostname: "shop.kore.internal",
    state: "answering",
    addresses: ["203.0.113.9"],
  });
  expect(host.probe).toHaveBeenCalledWith("shop.kore.internal", server);
});

test("a name the server reports as not found is absent", async () => {
  const host = fakeHost(undefined, errno("ENOTFOUND"));

  expect(await hostnameDns(host, server, "shop.kore.internal")).toEqual({
    hostname: "shop.kore.internal",
    state: "absent",
  });
});

test("a name with no address record is absent", async () => {
  const host = fakeHost(undefined, errno("ENODATA"));

  expect(await hostnameDns(host, server, "shop.kore.internal")).toEqual({
    hostname: "shop.kore.internal",
    state: "absent",
  });
});

test("an answer that names no address is absent, never answering", async () => {
  const host = fakeHost(undefined, []);

  expect(await hostnameDns(host, server, "shop.kore.internal")).toEqual({
    hostname: "shop.kore.internal",
    state: "absent",
  });
});

test("a server that does not answer is rethrown, never read as an absent record", async () => {
  const host = fakeHost(undefined, errno("ETIMEOUT"));

  await expect(hostnameDns(host, server, "shop.kore.internal")).rejects.toThrow(
    "ETIMEOUT",
  );
});

test("a probe failure with no DNS code is rethrown, never read as absent", async () => {
  const host = {
    read: vi.fn(),
    probe: vi.fn(async () => {
      throw new Error("socket closed");
    }),
  };

  await expect(hostnameDns(host, server, "shop.kore.internal")).rejects.toThrow(
    "socket closed",
  );
});
