import { beforeEach, expect, test, vi } from "vitest";
import { platformChartArgs } from "./platform-chart-args.js";
import { fakeComponent, fakeRepository } from "./platform-support.js";
import {
  suborgListenerCertificates,
  suborgListenersValueText,
} from "./suborg-listeners.js";

vi.mock("./platform-chart-args.js");

const repository = { ...fakeRepository(), suborgs: ["canary", "acme"] };
const certificateRelease = fakeComponent({ name: "kore-local-tls" });
const gatewayRelease = fakeComponent({ name: "kore-platform-config" });

beforeEach(() => {
  vi.mocked(platformChartArgs).mockReturnValue([
    "--set-string",
    "suborgListeners.domain=kore.internal",
  ]);
});

const withoutListeners = () =>
  vi
    .mocked(platformChartArgs)
    .mockReturnValue(["--set-string", "gateway.hostname=kore.internal"]);

test("the certificate release is owed one Certificate check for each declared suborg while the Helm path hands it listener values", () => {
  expect(suborgListenerCertificates(repository, certificateRelease)).toEqual([
    "certificate/suborg-listener-canary",
    "certificate/suborg-listener-acme",
  ]);
  expect(platformChartArgs).toHaveBeenCalledWith(
    repository,
    certificateRelease,
  );
});

test("a release that renders no Certificate, or is handed no listener values, is owed no Certificate check", () => {
  expect(suborgListenerCertificates(repository, gatewayRelease)).toEqual([]);
  withoutListeners();
  expect(suborgListenerCertificates(repository, certificateRelease)).toEqual(
    [],
  );
});

test("a release the Helm path hands listener values gets the same suborgs and the platform domain as a values text", () => {
  expect(
    suborgListenersValueText(repository, gatewayRelease, "kore.internal"),
  ).toBe(
    '{"suborgListeners":{"names":["canary","acme"],"domain":"kore.internal"}}',
  );
});

test("a release the Helm path hands no listener values gets no values text", () => {
  withoutListeners();
  expect(
    suborgListenersValueText(repository, gatewayRelease, "kore.internal"),
  ).toBeUndefined();
});
