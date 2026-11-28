// Docs: docs/decisions/0075-token-source-has-one-owner-and-rotation-rolls-consumers.md
import { beforeEach, expect, test, vi } from "vitest";
import type { Component, Repository } from "../config/index.js";
import { isLocalProvider } from "../config/index.js";
import type { Runner } from "../runtime/index.js";
import { activeTokenConsumers } from "../security/index.js";
import { externalDnsSecretVersion } from "./external-dns-token.js";

vi.mock("../config/index.js", () => ({
  externalDnsComponent: "external-dns",
  isLocalProvider: vi.fn(),
}));
vi.mock("../security/index.js", () => ({
  activeTokenConsumers: vi.fn(),
  cloudflareTokenChecksumAnnotation: "platform.kore.dev/document-sha256",
  cloudflareTokenSecretName: "cloudflare-token",
}));

type Run = Runner["run"];

const repository = {
  environment: { name: "vps", kubeContext: "kore-vps", provider: "managed" },
} as unknown as Repository;

const externalDns = { name: "external-dns" } as Component;

const externalConsumer = {
  name: "external-dns",
  flag: "external-dns",
  namespace: "kore-external-dns",
  document: "cloudflare-external-dns.enc.yaml",
};

// A documentation digest (64 hex characters), never a real checksum.
const digest = "0123456789abcdef".repeat(4);
const marker = "0123456789abcdef";

// The annotation alone: the read never asks for the Secret's data.
const readChecksum = [
  "--context",
  "kore-vps",
  "--namespace",
  "kore-external-dns",
  "get",
  "secret/cloudflare-token",
  "--output",
  "jsonpath={.metadata.annotations.platform\\.kore\\.dev/document-sha256}",
];

/** A runner that answers the one kubectl read it is given with the reply, or throws it. */
function runnerReplying(reply: string | Error) {
  const run = vi.fn<Run>(async () => {
    if (reply instanceof Error) {
      throw reply;
    }
    return { stdout: reply, stderr: "", code: 0 };
  });
  return { runner: { run } as Runner, run };
}

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(activeTokenConsumers).mockReturnValue([externalConsumer]);
  vi.mocked(isLocalProvider).mockReturnValue(false);
});

test("with the external-dns flag off there is no consumer, so nothing is read from the cluster", async () => {
  vi.mocked(activeTokenConsumers).mockReturnValue([]);
  const { runner, run } = runnerReplying(digest);
  await expect(
    externalDnsSecretVersion(repository, runner, externalDns),
  ).resolves.toBeUndefined();
  expect(run).not.toHaveBeenCalled();
});

test("a component other than external-dns reads nothing, even with the flag on", async () => {
  const { runner, run } = runnerReplying(digest);
  await expect(
    externalDnsSecretVersion(repository, runner, {
      name: "kore-platform-config",
    } as Component),
  ).resolves.toBeUndefined();
  expect(run).not.toHaveBeenCalled();
});

test("a local environment reads nothing, because it applies no token Secret", async () => {
  vi.mocked(isLocalProvider).mockReturnValue(true);
  const { runner, run } = runnerReplying(digest);
  await expect(
    externalDnsSecretVersion(repository, runner, externalDns),
  ).resolves.toBeUndefined();
  expect(run).not.toHaveBeenCalled();
});

test("the marker is the first 16 hex characters of the live Secret's document checksum", async () => {
  const { runner } = runnerReplying(digest);
  await expect(
    externalDnsSecretVersion(repository, runner, externalDns),
  ).resolves.toBe(marker);
});

test("the read asks for the checksum annotation only, so the token value never leaves the cluster", async () => {
  const { runner, run } = runnerReplying(digest);
  await externalDnsSecretVersion(repository, runner, externalDns);
  expect(run).toHaveBeenCalledWith("kubectl", readChecksum, { capture: true });
});

test("a token Secret with no checksum annotation adds no marker", async () => {
  const { runner } = runnerReplying("");
  await expect(
    externalDnsSecretVersion(repository, runner, externalDns),
  ).resolves.toBeUndefined();
});

test("an absent token Secret adds no marker, so the first apply renders the chart as before", async () => {
  const { runner } = runnerReplying(
    new Error(
      'Error from server (NotFound): secrets "cloudflare-token" not found',
    ),
  );
  await expect(
    externalDnsSecretVersion(repository, runner, externalDns),
  ).resolves.toBeUndefined();
});

test("any other read failure, an unreachable cluster included, is rethrown", async () => {
  const { runner } = runnerReplying(
    new Error("Unable to connect to the server"),
  );
  await expect(
    externalDnsSecretVersion(repository, runner, externalDns),
  ).rejects.toThrow("Unable to connect to the server");
});

test("a checksum that is not a sha256 digest is refused, naming the annotation and the fix, so no marker is made from it", async () => {
  const { runner } = runnerReplying("not-a-digest");
  await expect(
    externalDnsSecretVersion(repository, runner, externalDns),
  ).rejects.toThrow(
    /platform\.kore\.dev\/document-sha256 on kore-external-dns\/cloudflare-token is not a sha256 digest.*rerun kore secrets tokens --environment vps/,
  );
});
