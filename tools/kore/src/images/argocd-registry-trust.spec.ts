import { beforeEach, expect, test, vi } from "vitest";
import { fakeRepository, fakeRunner } from "./images-support.js";
import { koreManagesRegistryAuth } from "./registry-auth.js";
import { ensureArgocdRegistryTrust } from "./argocd-registry-trust.js";

vi.mock("./registry-auth.js");

const pem = "-----BEGIN CERTIFICATE-----\nQUJD\n-----END CERTIFICATE-----\n";
const otherPem =
  "-----BEGIN CERTIFICATE-----\nWFla\n-----END CERTIFICATE-----\n";
const encoded = (value: string) => Buffer.from(value).toString("base64");
const missing =
  "the internal registry's CA is missing (Secret kore-registry/oci-registry-tls, key ca.crt); Argo CD's repository server cannot verify the registry without it, so run `kore platform up --env nonprod` once cert-manager has issued it";

function nonprod(address = "10.43.0.50:5000") {
  return fakeRepository({
    name: "nonprod",
    provider: "managed",
    kubeContext: "kore-nonprod",
    registry: { address },
  });
}

beforeEach(() => {
  vi.mocked(koreManagesRegistryAuth).mockReturnValue(true);
});

test("the registry CA is read from the ca.crt field alone, never the whole Secret", async () => {
  const { runner, run } = fakeRunner(() => encoded(pem));

  await ensureArgocdRegistryTrust(nonprod(), runner);

  const [read] = run.mock.calls;
  expect(read?.[1]).toEqual([
    "--context",
    "kore-nonprod",
    "--namespace",
    "kore-registry",
    "get",
    "secret",
    "oci-registry-tls",
    "--ignore-not-found",
    "--output=jsonpath={.data.ca\\.crt}",
  ]);
  expect(read?.[1]).not.toContain("--output=json");
  expect(JSON.stringify(run.mock.calls)).not.toMatch(/tls\.key|PRIVATE KEY/);
});

test("a CA value that carries a private key next to the certificate is refused", async () => {
  const withKey = `${pem}-----BEGIN PRIVATE KEY-----\nQUJD\n-----END PRIVATE KEY-----\n`;
  const { runner, run } = fakeRunner(() => encoded(withKey));

  await expect(ensureArgocdRegistryTrust(nonprod(), runner)).rejects.toThrow(
    "the internal registry's CA is not exactly one PEM certificate (Secret kore-registry/oci-registry-tls, key ca.crt)",
  );
  expect(run).toHaveBeenCalledTimes(1);
});

test("a CA value that is not a PEM certificate is refused before anything is applied", async () => {
  const { runner, run } = fakeRunner(() => encoded("garbage"));

  await expect(ensureArgocdRegistryTrust(nonprod(), runner)).rejects.toThrow(
    "the internal registry's CA is not exactly one PEM certificate",
  );
  expect(run).toHaveBeenCalledTimes(1);
});

test("a missing CA fails with the command that issues it, and applies nothing", async () => {
  const { runner, run } = fakeRunner(() => "");

  await expect(ensureArgocdRegistryTrust(nonprod(), runner)).rejects.toThrow(
    missing,
  );
  expect(run).toHaveBeenCalledTimes(1);
});

test("the trust is one ConfigMap entry under the registry host without its port, applied with its own field manager", async () => {
  const { runner, run } = fakeRunner(() => encoded(pem));

  await ensureArgocdRegistryTrust(nonprod(), runner);

  const apply = run.mock.calls.find(([, args]) => args.includes("apply"));
  expect(apply?.[1]).toEqual([
    "--context",
    "kore-nonprod",
    "apply",
    "--server-side",
    "--field-manager=kore-argocd-registry-trust",
    "--force-conflicts",
    "--filename=-",
  ]);
  const applied = JSON.parse(apply?.[2]?.input ?? "{}") as {
    items: unknown[];
  };
  expect(applied.items).toEqual([
    {
      apiVersion: "v1",
      kind: "ConfigMap",
      metadata: { name: "argocd-tls-certs-cm", namespace: "argocd" },
      data: { "10.43.0.50": pem },
    },
  ]);
});

test("an address with a hostname keys the entry by the hostname alone", async () => {
  const { runner, run } = fakeRunner(() => encoded(pem));

  await ensureArgocdRegistryTrust(
    nonprod("registry.kore.example:5000"),
    runner,
  );

  const apply = run.mock.calls.find(([, args]) => args.includes("apply"));
  const applied = JSON.parse(apply?.[2]?.input ?? "{}") as {
    items: { data: Record<string, string> }[];
  };
  expect(Object.keys(applied.items[0]?.data ?? {})).toEqual([
    "registry.kore.example",
  ]);
});

test("the apply never prunes, replaces or deletes, so the other entries of the ConfigMap stay", async () => {
  const { runner, run } = fakeRunner(() => encoded(pem));

  await ensureArgocdRegistryTrust(nonprod(), runner);

  expect(JSON.stringify(run.mock.calls)).not.toMatch(
    /prune|replace|delete|--force(?!-conflicts)/,
  );
});

test("a changed CA replaces the value of the same entry on the next run", async () => {
  let current = pem;
  const { runner, run } = fakeRunner(() => encoded(current));

  await ensureArgocdRegistryTrust(nonprod(), runner);
  current = otherPem;
  await ensureArgocdRegistryTrust(nonprod(), runner);

  const applies = run.mock.calls
    .filter(([, args]) => args.includes("apply"))
    .map(
      ([, , options]) =>
        (
          JSON.parse(options?.input ?? "{}") as {
            items: { data: Record<string, string> }[];
          }
        ).items[0]?.data,
    );
  expect(applies).toEqual([{ "10.43.0.50": pem }, { "10.43.0.50": otherPem }]);
});

test("a registry that kore does not manage is neither read nor applied", async () => {
  vi.mocked(koreManagesRegistryAuth).mockReturnValue(false);
  const { runner, run } = fakeRunner(() => encoded(pem));

  await ensureArgocdRegistryTrust(nonprod(), runner);

  expect(run).not.toHaveBeenCalled();
});
