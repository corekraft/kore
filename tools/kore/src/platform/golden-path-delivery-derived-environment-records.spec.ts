import { expect, test } from "vitest";
import { environmentRecordsValues } from "./golden-path-delivery-derived.js";

test("local sets the records folder of local, which the chart reads as a second folder", () => {
  expect(environmentRecordsValues({ name: "local", provider: "k3d" })).toEqual({
    environmentRecordsPath: "infra/environments/local/records",
  });
});

test("nonprod sets the records folder of nonprod, which the chart reads as a second folder", () => {
  expect(
    environmentRecordsValues({ name: "nonprod", provider: "managed" }),
  ).toEqual({ environmentRecordsPath: "infra/environments/nonprod/records" });
});

test("prod sets no records folder, so its values carry no environmentRecordsPath and its render is unchanged", () => {
  expect(
    environmentRecordsValues({ name: "prod", provider: "managed" }),
  ).toEqual({});
});

test("an environment other than local and nonprod sets no records folder", () => {
  expect(
    environmentRecordsValues({ name: "vps", provider: "managed" }),
  ).toEqual({});
});
