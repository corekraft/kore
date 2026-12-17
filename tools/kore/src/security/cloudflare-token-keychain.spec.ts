import { readFile } from "node:fs/promises";
import { beforeEach, expect, test, vi } from "vitest";
import type { Runner, RunResult } from "../runtime/index.js";
import { applyCloudflareTokens } from "./cloudflare-token.js";
import type { Run } from "./security-support.js";
import { fakeRepository } from "./security-support.js";

vi.mock("node:fs/promises");
vi.mock("../images/index.js", () => ({
  withSecretsRedacted: vi.fn(async (_secrets, operation) => await operation()),
}));

const externalDocument =
  "/repo/infra/environments/vps/secrets/cloudflare-external-dns.enc.yaml";
const identity = "AGE-SECRET-KEY-1VPSEXAMPLE";

const decrypted = JSON.stringify({
  apiVersion: "v1",
  kind: "Secret",
  metadata: { name: "cloudflare-token", namespace: "kore-external-dns" },
  type: "Opaque",
  stringData: { "api-token": "test-token-external-dns" },
});

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(readFile).mockResolvedValue(Buffer.from("ciphertext-external"));
});

test("with keychain-secret-read on, the external-dns document is decrypted with the vps age identity from its keychain item, in SOPS_AGE_KEY", async () => {
  const run = vi.fn<Run>(async (command): Promise<RunResult> => {
    if (command === "security") {
      return { stdout: `${identity}\n`, stderr: "", code: 0 };
    }
    if (command === "sops") {
      return { stdout: decrypted, stderr: "", code: 0 };
    }
    return { stdout: "", stderr: "", code: 0 };
  });
  const runner = { run } as Runner;
  const vps = fakeRepository({
    name: "vps",
    provider: "managed",
    kubeContext: "kore-vps",
    features: { "external-dns": true, "keychain-secret-read": true },
  });

  await applyCloudflareTokens(vps, runner);

  expect(run).toHaveBeenCalledWith(
    "security",
    ["find-generic-password", "-s", "kore.sops-age.vps", "-a", "kore", "-w"],
    { capture: true },
  );
  const sops = run.mock.calls.find(([command]) => command === "sops");
  expect(sops?.[1]).toEqual([
    "--decrypt",
    "--output-type",
    "json",
    externalDocument,
  ]);
  expect(sops?.[2]?.env?.["SOPS_AGE_KEY"]).toBe(identity);
});
