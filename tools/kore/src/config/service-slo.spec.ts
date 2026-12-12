import { expect, test } from "vitest";
import { serviceSloErrors } from "./service-slo.js";

const file = "infra/environments/local/services/leads.json";

const sloRecord = (slo: unknown) => ({
  apiVersion: "platform.kore.dev/v1alpha1",
  kind: "Service",
  metadata: { name: "leads" },
  spec: {
    organization: "platform",
    environments: ["local"],
    components: { frontend: {} },
    ...(slo === undefined ? {} : { slo }),
  },
});

const slo = (objective: unknown) => ({
  objective,
  errorQuery: "error",
  totalQuery: "total",
});

test("an objective of 99.9 is accepted as a percentage", () => {
  expect(serviceSloErrors({ file, manifest: sloRecord(slo(99.9)) })).toEqual(
    [],
  );
});

test("an objective of 100 is refused, since it leaves no error budget", () => {
  expect(serviceSloErrors({ file, manifest: sloRecord(slo(100)) })).toEqual([
    `${file}: spec.slo.objective must be a percentage above 0 and below 100 (such as 99.9); got 100`,
  ]);
});

test("an objective of 0 is refused, since no request may fail", () => {
  expect(serviceSloErrors({ file, manifest: sloRecord(slo(0)) })).toEqual([
    `${file}: spec.slo.objective must be a percentage above 0 and below 100 (such as 99.9); got 0`,
  ]);
});

test("a Service with no SLO has no SLO errors", () => {
  expect(serviceSloErrors({ file, manifest: sloRecord(undefined) })).toEqual(
    [],
  );
});
