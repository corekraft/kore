import { expect, test, vi } from "vitest";
import { alertEmailErrors, type Repository } from "../config/index.js";
import type { Runner } from "../runtime/index.js";
import { liveAlertEmail } from "./live-alert-email.js";
import { fakeRepository, fakeRunner } from "./platform-support.js";

vi.mock("../config/index.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../config/index.js")>()),
  featureEnabled: vi.fn(
    (environment: { features?: Record<string, boolean> }, flag: string) =>
      environment.features?.[flag] === true,
  ),
  alertEmailErrors: vi.fn(() => []),
}));

const fixedError =
  "the alert delivery settings of the live release are not readable or not complete; set the KORE_ALERT_ variables or environment.alertEmail";
const portal = { "platform-portal": true, "platform-alert-keep": true };
const addresses = ["ops@example.com", "oncall@example.com"];
const smtp = { host: "smtp.example.com", port: 587, from: "kore@example.com" };
const liveValues = {
  alerting: {
    "contactpoints.yaml": {
      contactPoints: [
        {
          name: "kore-platform-email",
          receivers: [
            { settings: { addresses: "ops@example.com;oncall@example.com" } },
          ],
        },
      ],
    },
  },
  "grafana.ini": {
    smtp: { host: "smtp.example.com:587", from_address: "kore@example.com" },
  },
};

function repositoryWith(alertEmail?: Record<string, unknown>): Repository {
  return fakeRepository({
    features: portal,
    ...(alertEmail === undefined ? {} : { alertEmail }),
  });
}

function runnerReplying(stdout: string) {
  return fakeRunner(() => stdout);
}

function runnerFailing(message: string) {
  const run = vi.fn<Runner["run"]>(() => Promise.reject(new Error(message)));
  return { runner: { run } as Runner, run };
}

test("leaves the repository as it is and reads nothing when the alert keep flag or the portal flag is off", async () => {
  const keepOff = fakeRepository({ features: { "platform-portal": true } });
  const portalOff = fakeRepository({
    features: { "platform-alert-keep": true },
  });
  const { runner, run } = runnerReplying(JSON.stringify(liveValues));

  expect(await liveAlertEmail(keepOff, runner, {})).toBe(keepOff);
  expect(await liveAlertEmail(portalOff, runner, {})).toBe(portalOff);
  expect(run).not.toHaveBeenCalled();
});

test("fills every absent field from the live release when no variable or overlay value is set", async () => {
  const { runner } = runnerReplying(JSON.stringify(liveValues));

  const result = await liveAlertEmail(repositoryWith(), runner, {});

  expect(result.environment.alertEmail).toEqual({ addresses, smtp });
});

test("keeps the field that a variable sets and fills only the other fields from the live release", async () => {
  const { runner } = runnerReplying(JSON.stringify(liveValues));

  const result = await liveAlertEmail(repositoryWith(), runner, {
    KORE_ALERT_SMTP_HOST: "smtp.operator.example.com",
  });

  expect(result.environment.alertEmail).toEqual({
    addresses,
    smtp: { port: 587, from: "kore@example.com" },
  });
});

test("reads nothing when the variables and the overlay give every field", async () => {
  const repository = repositoryWith({ addresses, smtp });
  const { runner, run } = runnerReplying(JSON.stringify(liveValues));

  expect(await liveAlertEmail(repository, runner, {})).toBe(repository);
  expect(run).not.toHaveBeenCalled();
});

test("reads the grafana release in the observability namespace with the environment's kube context", async () => {
  const { runner, run } = runnerReplying(JSON.stringify(liveValues));

  await liveAlertEmail(repositoryWith(), runner, {});

  expect(run).toHaveBeenCalledWith(
    "helm",
    [
      "get",
      "values",
      "grafana",
      "--namespace",
      "observability",
      "--kube-context",
      "k3d-kore-local",
      "--output",
      "json",
    ],
    { capture: true },
  );
});

test("leaves the repository as it is when the release is not found", async () => {
  const repository = repositoryWith();
  const { runner } = runnerFailing("failed (1): Error: release: not found");

  expect(await liveAlertEmail(repository, runner, {})).toBe(repository);
});

test("leaves the repository as it is when the release has no kore-platform-email contact point", async () => {
  const repository = repositoryWith();
  const { runner } = runnerReplying(JSON.stringify({ "grafana.ini": {} }));

  expect(await liveAlertEmail(repository, runner, {})).toBe(repository);
});

test("throws the fixed text and no release value when the read fails", async () => {
  const { runner } = runnerFailing("timed out; token sk-live-secret");

  const failure = liveAlertEmail(repositoryWith(), runner, {});

  await expect(failure).rejects.toThrow(new Error(fixedError));
  await expect(failure).rejects.not.toThrow(/sk-live-secret/);
});

test("throws the fixed text when the release values are not JSON", async () => {
  const { runner } = runnerReplying("not json at all");

  await expect(liveAlertEmail(repositoryWith(), runner, {})).rejects.toThrow(
    new Error(fixedError),
  );
});

test("throws the fixed text, without the address, when the filled settings are not complete", async () => {
  const { runner } = runnerReplying(JSON.stringify(liveValues));
  vi.mocked(alertEmailErrors).mockReturnValueOnce([
    "alert SMTP host is required",
  ]);

  const failure = liveAlertEmail(repositoryWith(), runner, {});

  await expect(failure).rejects.toThrow(new Error(fixedError));
  await expect(failure).rejects.not.toThrow(/ops@example\.com/);
});
