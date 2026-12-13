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
    "      selector: {matchExpressions: [{key: metadata.name, operator: NotIn, values: [delivery-probe, golden-path-example, undercurrent]}]}",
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
    "      selector: {matchExpressions: [{key: metadata.name, operator: NotIn, values: [delivery-probe, undercurrent]}]}",
  ]);
  expect(selectors(await delivery(...excluded("delivery-probe")))).toEqual([
    "      selector: {matchExpressions: [{key: metadata.name, operator: NotIn, values: [delivery-probe, undercurrent]}]}",
  ]);
});

test("with undercurrentDelivery on, undercurrent leaves the list and the other names stay", async () => {
  const rendered = await delivery(
    "--set",
    "undercurrentDelivery=true",
    ...excluded("delivery-probe"),
  );

  expect(selectors(rendered)).toEqual([
    "      selector: {matchExpressions: [{key: metadata.name, operator: NotIn, values: [delivery-probe]}]}",
  ]);
});

test("with undercurrentDelivery on and no excluded name, the ApplicationSet has no selector", async () => {
  expect(
    selectors(await delivery("--set", "undercurrentDelivery=true")),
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

test("without excludedServices the selector still holds back only undercurrent", async () => {
  expect(selectors(await delivery())).toEqual([
    "      selector: {matchExpressions: [{key: metadata.name, operator: NotIn, values: [undercurrent]}]}",
  ]);
});

test("a name that is not a service name is refused, so the selector cannot carry markup", async () => {
  await expect(delivery(...excluded("Bad Name"))).rejects.toThrow(
    /excludedServices/,
  );
});
