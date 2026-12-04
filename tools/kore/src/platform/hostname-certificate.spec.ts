import { expect, test, vi } from "vitest";
import type { Runner } from "../runtime/index.js";
import { hostnameCertificate } from "./hostname-certificate.js";

const base = ["--context", "kore-vps", "--namespace", "kore-system"];
const readyPath = `jsonpath={.status.conditions[?(@.type=="Ready")].status}{"\\t"}{.spec.issuerRef.name}{"\\t"}{.status.conditions[?(@.type=="Ready")].message}`;
const challengeLines = `jsonpath={range .items[*]}{.spec.dnsName}{"\\t"}{.status.reason}{"\\n"}{end}`;
const noAcmeError =
  "no ACME error is recorded on the Certificate or its challenge";

function replies(...stdouts: string[]) {
  const run = vi.fn<Runner["run"]>();
  for (const stdout of stdouts) {
    run.mockResolvedValueOnce({ stdout, stderr: "", code: 0 });
  }
  return run;
}

test("a Certificate whose Ready condition is True is ready, with the issuer it names", async () => {
  const run = replies("True\tkore-local-ca\t");
  const runner: Runner = { run };

  expect(
    await hostnameCertificate(
      runner,
      base,
      "shop.kore.internal",
      "certificate/shop-tls",
    ),
  ).toEqual({
    hostname: "shop.kore.internal",
    state: "ready",
    issuer: "kore-local-ca",
  });
  expect(run).toHaveBeenCalledTimes(1);
});

test("the Certificate is read with the base context, its own name and the Ready jsonpath", async () => {
  const run = replies("True\tkore-local-ca\t");
  const runner: Runner = { run };

  await hostnameCertificate(
    runner,
    base,
    "shop.kore.internal",
    "certificate/shop-tls",
  );

  expect(run).toHaveBeenCalledWith(
    "kubectl",
    [...base, "get", "certificate/shop-tls", "--output", readyPath],
    { capture: true },
  );
});

test("a Certificate that is not Ready reports the ACME error of its own hostname's challenge, not another's", async () => {
  const run = replies(
    "False\tletsencrypt-staging\tIssuing certificate as Secret does not exist",
    "pay.example.net\tWaiting for HTTP-01 challenge propagation: lookup pay.example.net: no such host\nshop.example.org\tWaiting for HTTP-01 challenge propagation: wrong status code '404', expected '200'\n",
  );
  const runner: Runner = { run };

  expect(
    await hostnameCertificate(
      runner,
      base,
      "shop.example.org",
      "certificate/foreign-shop-example-org",
    ),
  ).toEqual({
    hostname: "shop.example.org",
    state: "not-ready",
    acmeError:
      "Waiting for HTTP-01 challenge propagation: wrong status code '404', expected '200'",
  });
  expect(run).toHaveBeenLastCalledWith(
    "kubectl",
    [
      ...base,
      "get",
      "challenges.acme.cert-manager.io",
      "--output",
      challengeLines,
    ],
    { capture: true },
  );
});

test("a Certificate that is not Ready with no challenge for its hostname reports its own Ready message", async () => {
  const run = replies(
    "False\tkore-local-ca\tCertificate is not ready: the issuer is not ready",
    "other.example.net\tWaiting for HTTP-01 challenge propagation\n",
  );
  const runner: Runner = { run };

  expect(
    await hostnameCertificate(
      runner,
      base,
      "shop.example.org",
      "certificate/shop-tls",
    ),
  ).toEqual({
    hostname: "shop.example.org",
    state: "not-ready",
    acmeError: "Certificate is not ready: the issuer is not ready",
  });
});

test("a Certificate with no Ready condition yet is not ready, and says no ACME error is recorded when none is", async () => {
  const run = replies("\tkore-local-ca\t", "");
  const runner: Runner = { run };

  expect(
    await hostnameCertificate(
      runner,
      base,
      "shop.example.org",
      "certificate/shop-tls",
    ),
  ).toEqual({
    hostname: "shop.example.org",
    state: "not-ready",
    acmeError: noAcmeError,
  });
});

test("a Certificate with a False Ready condition and no text is not ready with the stated absence, never an empty error", async () => {
  const run = replies("False\tkore-local-ca\t", "");
  const runner: Runner = { run };

  const fact = await hostnameCertificate(
    runner,
    base,
    "shop.example.org",
    "certificate/shop-tls",
  );

  expect(fact).toEqual({
    hostname: "shop.example.org",
    state: "not-ready",
    acmeError: noAcmeError,
  });
});

test("the reader only reads: every kubectl call is a get, and none writes", async () => {
  const run = replies(
    "False\tkore-local-ca\tnot ready",
    "shop.example.org\tWaiting for HTTP-01 challenge propagation\n",
  );
  const runner: Runner = { run };

  await hostnameCertificate(
    runner,
    base,
    "shop.example.org",
    "certificate/shop-tls",
  );

  expect(run.mock.calls.map(([, args]) => args[base.length])).toEqual([
    "get",
    "get",
  ]);
  expect(run.mock.calls.map(([command]) => command)).toEqual([
    "kubectl",
    "kubectl",
  ]);
});

test("a failed read is rethrown, so the hostname is never reported Ready or not Ready on a guess", async () => {
  const run = vi.fn<Runner["run"]>().mockRejectedValue(new Error("forbidden"));
  const runner: Runner = { run };

  await expect(
    hostnameCertificate(
      runner,
      base,
      "shop.example.org",
      "certificate/shop-tls",
    ),
  ).rejects.toThrow("forbidden");
});
