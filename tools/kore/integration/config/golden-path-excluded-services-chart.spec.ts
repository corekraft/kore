import { expect, test } from "vitest";
import { delivery } from "./golden-path-app-migrations-chart-support.js";

const selectors = (rendered: string) =>
  rendered.match(/^ {6}selector: .*$/gm) ?? [];
const excluded = (...names: string[]) => [
  "--set-json",
  `excludedServices=${JSON.stringify(names)}`,
];

test("excludedServices puts each name in the NotIn list of the selector, so no Application is made for it", async () => {
  const rendered = await delivery(
    ...excluded("delivery-probe", "golden-path-example"),
  );

  expect(selectors(rendered)).toEqual([
    "      selector: {matchExpressions: [{key: metadata.name, operator: NotIn, values: [delivery-probe, golden-path-example, undercurrent, flag-service]}]}",
  ]);
});

test("excludedServices adds the same list to the selector of each generator", async () => {
  const flags = [
    "--set",
    "suborgTenancy=true",
    "--set",
    "serviceRecords=true",
    ...excluded("delivery-probe"),
  ];

  expect(selectors(await delivery(...flags))).toEqual([
    "      selector: {matchExpressions: [{key: metadata.name, operator: NotIn, values: [delivery-probe, undercurrent, flag-service]}]}",
  ]);
  expect(selectors(await delivery(...excluded("delivery-probe")))).toEqual([
    "      selector: {matchExpressions: [{key: metadata.name, operator: NotIn, values: [delivery-probe, undercurrent, flag-service]}]}",
  ]);
});

test("with undercurrentDelivery on, undercurrent leaves the list and the other names stay", async () => {
  const rendered = await delivery(
    "--set",
    "undercurrentDelivery=true",
    ...excluded("delivery-probe"),
  );

  expect(selectors(rendered)).toEqual([
    "      selector: {matchExpressions: [{key: metadata.name, operator: NotIn, values: [delivery-probe, flag-service]}]}",
  ]);
});

test("with undercurrentDelivery and flagServiceDelivery on and no excluded name, the ApplicationSet has no selector", async () => {
  expect(
    selectors(
      await delivery(
        "--set",
        "undercurrentDelivery=true",
        "--set",
        "flagServiceDelivery=true",
      ),
    ),
  ).toEqual([]);
});

test("with excludedServices absent or empty, every render stays identical, whichever flags are on", async () => {
  const flagSets = [
    [],
    ["--set", "undercurrentDelivery=true"],
    ["--set", "suborgTenancy=true", "--set", "serviceRecords=true"],
  ];
  for (const flags of flagSets) {
    expect(await delivery(...flags, ...excluded())).toBe(
      await delivery(...flags),
    );
  }
});
