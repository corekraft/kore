import { expect, test } from "vitest";
import { environmentRecordsValues } from "./golden-path-delivery-derived.js";

const on = { "environment-records-stage": true };
const off = { "environment-records-stage": false };

test("local with the flag on sets the records folder of local, which the chart reads as a second folder", () => {
  expect(
    environmentRecordsValues({ name: "local", provider: "k3d", features: on }),
  ).toEqual({ environmentRecordsPath: "infra/environments/local/records" });
});

test("nonprod with the flag on sets the records folder of nonprod, which the chart reads as a second folder", () => {
  expect(
    environmentRecordsValues({
      name: "nonprod",
      provider: "managed",
      features: on,
    }),
  ).toEqual({ environmentRecordsPath: "infra/environments/nonprod/records" });
});

test("local with the flag off sets no records folder, so the render is unchanged from main", () => {
  expect(
    environmentRecordsValues({ name: "local", provider: "k3d", features: off }),
  ).toEqual({});
});

test("local with no flag in its features sets no records folder, because the flag is off by default", () => {
  expect(
    environmentRecordsValues({ name: "local", provider: "k3d", features: {} }),
  ).toEqual({});
});

test("prod sets no records folder even with the flag on, so its values carry no environmentRecordsPath", () => {
  expect(
    environmentRecordsValues({
      name: "prod",
      provider: "managed",
      features: on,
    }),
  ).toEqual({});
});

test("an environment other than local and nonprod sets no records folder even with the flag on", () => {
  expect(
    environmentRecordsValues({
      name: "vps",
      provider: "managed",
      features: on,
    }),
  ).toEqual({});
});
