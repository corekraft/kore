import { beforeEach, expect, test, vi } from "vitest";
import { CommandError } from "../runtime/index.js";
import {
  assertIssuerReady,
  foreignCertificateResources,
  namedForeignFailure,
  suborgListenerCertificates,
} from "./readiness-issuer.js";
import {
  BASE,
  NO_CAPTURE,
  primeReadinessFakes,
  repository,
  tails,
  waitOn,
} from "./readiness-support.js";

vi.mock("./probe.js");
vi.mock("./readiness-custom.js");
vi.mock("./readiness-issuer.js");
vi.mock("./readiness-daemonset.js");
vi.mock("./readiness-webhook.js");
vi.mock("./readiness-poll.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./readiness-poll.js")>()),
  pollUntil: vi.fn(),
  failureAcrossBounds: vi.fn(),
  pause: vi.fn(),
  timeoutMilliseconds: vi.fn(),
  retryBudget: vi.fn(),
}));

beforeEach(primeReadinessFakes);
beforeEach(() => {
  vi.mocked(foreignCertificateResources).mockReturnValue([]);
  vi.mocked(suborgListenerCertificates).mockReturnValue([]);
});

test("a suborg listener Certificate is waited on after the declared checks, so the step is not done before it issues", async () => {
  vi.mocked(suborgListenerCertificates).mockReturnValue([
    "certificate/suborg-listener-canary",
  ]);
  const { run, wait } = waitOn(["certificate/gateway-tls"]);

  await wait();

  expect(tails(run)).toEqual([
    ["--for=condition=Ready", "certificate/gateway-tls", "--timeout=10m"],
    [
      "--for=condition=Ready",
      "certificate/suborg-listener-canary",
      "--timeout=10m",
    ],
  ]);
});

test("a certificate's issuer is checked before its Ready wait, and a failed issuer check means no wait", async () => {
  vi.mocked(assertIssuerReady).mockRejectedValue(
    new Error("ClusterIssuer kore-local-ca is missing"),
  );
  const { runner, run, wait } = waitOn(["certificate/gateway-tls"]);

  await expect(wait()).rejects.toThrow(
    "ClusterIssuer kore-local-ca is missing",
  );

  expect(assertIssuerReady).toHaveBeenCalledWith(
    repository,
    runner,
    BASE,
    "certificate/gateway-tls",
  );
  expect(run).not.toHaveBeenCalled();
});

test("a certificate whose issuer is present is proven Ready", async () => {
  const { run, wait } = waitOn(["certificate/gateway-tls"]);

  await wait();

  expect(tails(run)).toEqual([
    ["--for=condition=Ready", "certificate/gateway-tls", "--timeout=10m"],
  ]);
});

test("a foreign name's Certificate whose capture-off wait fails with no kubectl text fails with the named cause, never a bare timeout", async () => {
  const foreign = "certificate/foreign-pay-example-net-fe743658";
  const named = "foreign name pay.example.net is not proven: the cause";
  vi.mocked(namedForeignFailure).mockRejectedValue(new Error(named));
  const { runner, run, wait } = waitOn([foreign], (args) =>
    args.includes("wait")
      ? new CommandError("kubectl", args, { stdout: "", stderr: "", code: 1 })
      : "",
  );

  await expect(wait()).rejects.toThrow(
    `${foreign} not ready (Ready) after 0.0s (timeout 10m): ${named}`,
  );

  expect(run.mock.calls.map((call) => call[2])).toEqual([NO_CAPTURE]);
  expect(namedForeignFailure).toHaveBeenCalledWith(
    expect.objectContaining({ runner, base: BASE }),
    foreign,
  );
});

test("a Certificate's failed wait that names no foreign cause is reported as the wait's own error", async () => {
  const { wait } = waitOn(["certificate/gateway-tls"], () => new Error("boom"));

  await expect(wait()).rejects.toThrow(
    "certificate/gateway-tls not ready (Ready) after 0.0s (timeout 10m): boom",
  );
});
