import { expect, test } from "vitest";
import type { ServiceRecord } from "../config/index.js";
import { sloValueHelmArgs } from "./slo-values.js";

const observability = "kore-service-observability";
const on = { features: { "service-slo-field": true } };
const off = { features: { "service-slo-field": false } };

const slo = {
  objective: 99.9,
  errorQuery: 'sum(rate(errors{namespace="leads--local"}[5m]))',
  totalQuery: 'sum(rate(total{namespace="leads--local"}[5m]))',
};

const leads: ServiceRecord = { name: "leads", organization: "platform", slo };
const quotes: ServiceRecord = { name: "quotes", organization: "platform" };

test("the SLO values reach the observability chart while service-slo-field is on, for the Services that declare one", () => {
  expect(sloValueHelmArgs(on, observability, [leads, quotes])).toEqual([
    "--set-json",
    `slos=${JSON.stringify({ leads: slo })}`,
  ]);
});

test("a Service with no SLO adds no value, so the chart renders as it does without the flag", () => {
  expect(sloValueHelmArgs(on, observability, [quotes])).toEqual([]);
});

test("the SLO values are not passed while service-slo-field is off", () => {
  expect(sloValueHelmArgs(off, observability, [leads])).toEqual([]);
});

test("the SLO values reach no chart but the observability chart", () => {
  expect(sloValueHelmArgs(on, "kore-service-probes", [leads])).toEqual([]);
});
