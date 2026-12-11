import { expect, test, vi } from "vitest";
import { alertEmailErrors, type Repository } from "../config/index.js";
import {
  CommandError,
  CommandTimeoutError,
  type Runner,
} from "../runtime/index.js";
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
const helmMissingError =
  "the helm program is not installed or not on PATH; install helm, then rerun";
const timeoutError =
  "helm get values grafana timed out; check that the cluster answers, then rerun";
const badContextError =
  "the kube context of the environment is not usable; check kubeContext of the environment, then rerun";
const notJsonError =
  "helm returned output that is not JSON; rerun once helm prints JSON";
const unclassifiedError = (name: string) =>
  `helm get values grafana failed with error class ${name}; check that helm runs and the cluster answers, then rerun`;
const features = { "platform-alert-keep": true };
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
    features,
    ...(alertEmail === undefined ? {} : { alertEmail }),
  });
}

function runnerReplying(stdout: string) {
  return fakeRunner(() => stdout);
}

function runnerFailing(message: string) {
  const run = vi.fn<Runner["run"]>(() => Promise.reject(new Error(message)));
  return { runner: { run }, run };
}

test("leaves the repository as it is and reads nothing when the alert keep flag is off", async () => {
  const repository = fakeRepository({ features: {} });
  const { runner, run } = runnerReplying(JSON.stringify(liveValues));

  expect(await liveAlertEmail(repository, runner, {})).toBe(repository);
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

test("throws a text that names the error class, with no message, no cause and no release value, when the read fails unclassified", async () => {
  const unclassified = new RangeError(
    "timed out; token sk-live-secret for ops@example.com",
  );
  const run = vi.fn<Runner["run"]>(() => Promise.reject(unclassified));

  const failure = await rejectionOf(
    liveAlertEmail(repositoryWith(), { run }, {}),
  );

  expect(failure).toHaveProperty("message", unclassifiedError("RangeError"));
  expect(failure).not.toHaveProperty("cause");
  expect(String(failure)).not.toMatch(/sk-live-secret/);
  expect(String(failure)).not.toMatch(/example\.com/);
});

async function rejectionOf(promise: Promise<unknown>): Promise<unknown> {
  return promise.then(
    () => {
      throw new Error("the read resolved instead of rejecting");
    },
    (error: unknown) => error,
  );
}

const helmArgs = [
  "get",
  "values",
  "grafana",
  "--namespace",
  "observability",
  "--kube-context",
  "k3d-kore-local",
  "--output",
  "json",
];

test("throws the helm-missing text, with no cause, when the helm program is not installed", async () => {
  const missing = Object.assign(new Error("spawn helm ENOENT"), {
    code: "ENOENT",
  });
  const run = vi.fn<Runner["run"]>(() => Promise.reject(missing));

  const failure = await rejectionOf(
    liveAlertEmail(repositoryWith(), { run }, {}),
  );

  expect(failure).toHaveProperty("message", helmMissingError);
  expect(failure).not.toHaveProperty("cause");
});

test("throws the timeout text, with no cause and no release value, when the helm read times out", async () => {
  const timeout = new CommandTimeoutError(
    "helm",
    helmArgs,
    { stdout: JSON.stringify(liveValues), stderr: "", code: 124 },
    30000,
    false,
  );
  const run = vi.fn<Runner["run"]>(() => Promise.reject(timeout));

  const failure = await rejectionOf(
    liveAlertEmail(repositoryWith(), { run }, {}),
  );

  expect(failure).toHaveProperty("message", timeoutError);
  expect(failure).not.toHaveProperty("cause");
});

test("throws the bad-context text, with no cause and no release value, when the kube context is not usable", async () => {
  const unusable = new CommandError("helm", helmArgs, {
    stdout: "",
    stderr: 'Error: context "ops@example.com" does not exist',
    code: 1,
  });
  const run = vi.fn<Runner["run"]>(() => Promise.reject(unusable));

  const failure = await rejectionOf(
    liveAlertEmail(repositoryWith(), { run }, {}),
  );

  expect(failure).toHaveProperty("message", badContextError);
  expect(failure).not.toHaveProperty("cause");
});

test("throws the not-JSON text when the release values are not JSON", async () => {
  const { runner } = runnerReplying("not json at all");

  await expect(liveAlertEmail(repositoryWith(), runner, {})).rejects.toThrow(
    new Error(notJsonError),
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
