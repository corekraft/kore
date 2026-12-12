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

const range = (objective: number) =>
  `${file}: spec.slo.objective must be a percentage above 0 and below 100 (such as 99.9); got ${objective}`;

test("an objective of 99.9 is accepted as a percentage while service-slo-field is on", () => {
  expect(
    serviceSloErrors({
      file,
      manifest: sloRecord(slo(99.9)),
      sloFieldOn: true,
    }),
  ).toEqual([]);
});

test("an objective of 100 is refused while service-slo-field is on, since it leaves no error budget", () => {
  expect(
    serviceSloErrors({ file, manifest: sloRecord(slo(100)), sloFieldOn: true }),
  ).toEqual([range(100)]);
});

test("an objective of 0 is refused while service-slo-field is on, since no request may fail", () => {
  expect(
    serviceSloErrors({ file, manifest: sloRecord(slo(0)), sloFieldOn: true }),
  ).toEqual([range(0)]);
});

test("the range is not checked while service-slo-field is off, because the schema refuses the slo", () => {
  expect(
    serviceSloErrors({
      file,
      manifest: sloRecord(slo(100)),
      sloFieldOn: false,
    }),
  ).toEqual([]);
});

test("a Service with no slo has no SLO errors", () => {
  expect(
    serviceSloErrors({
      file,
      manifest: sloRecord(undefined),
      sloFieldOn: true,
    }),
  ).toEqual([]);
});
