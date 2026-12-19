import { expectTypeOf, test } from "vitest";
import type { ChartDeliveryValues } from "./chart-delivery-values.js";
import type { ChartDeliveryValues as ReExported } from "./chart-delivery.js";

const minimal: ChartDeliveryValues = {
  charts: {},
  namespaces: {},
  gatewayClassName: "istio",
  platformDomain: "example.test",
  platformHostname: "platform.example.test",
};

test("a delivery without an applied commit still type-checks, so the flag-off render needs no value", () => {
  expectTypeOf(minimal.appliedCommit).toEqualTypeOf<string | undefined>();
});

test("a delivery carries the applied commit as a string, which the chart argument writes to appliedCommit", () => {
  const flagged: ChartDeliveryValues = {
    ...minimal,
    appliedCommit: "0123456789abcdef0123456789abcdef01234567",
  };
  expectTypeOf(flagged.appliedCommit).toEqualTypeOf<string | undefined>();
});

test("a delivery refuses an applied commit that is not a string", () => {
  expectTypeOf<{ appliedCommit: number }>().not.toMatchTypeOf<
    Pick<ChartDeliveryValues, "appliedCommit">
  >();
});

test("the chart-delivery module re-exports the same delivery type, so every importer sees one applied commit field", () => {
  expectTypeOf<ReExported>().toEqualTypeOf<ChartDeliveryValues>();
});
