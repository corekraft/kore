import { expect, test } from "vitest";
import { madeUpChartValues } from "./secrets-made-up-chart-values.js";

const record = (name: string, flagOn?: boolean) => ({
  name,
  features:
    flagOn === undefined ? {} : { "secrets-api-made-up-values": flagOn },
});

test("gives madeUpValues on in kore-local when the made-up flag is on", () => {
  expect(madeUpChartValues(record("local", true)).madeUpValues).toBe("on");
});

test("gives madeUpValues on in kore-nonprod when the made-up flag is on", () => {
  expect(madeUpChartValues(record("nonprod", true)).madeUpValues).toBe("on");
});

test("gives madeUpValues off in kore-prod even when the made-up flag is on", () => {
  expect(madeUpChartValues(record("prod", true)).madeUpValues).toBe("off");
});

test("gives madeUpValues off in every other environment, even when the made-up flag is on", () => {
  expect(madeUpChartValues(record("vps", true)).madeUpValues).toBe("off");
  expect(madeUpChartValues(record("managed-example", true)).madeUpValues).toBe(
    "off",
  );
});

test("gives madeUpValues off in kore-local when the made-up flag is off or absent", () => {
  expect(madeUpChartValues(record("local", false)).madeUpValues).toBe("off");
  expect(madeUpChartValues(record("local")).madeUpValues).toBe("off");
});

test("names the environment in the environment value, whatever the flag", () => {
  expect(madeUpChartValues(record("prod", true)).environment).toBe("prod");
  expect(madeUpChartValues(record("nonprod")).environment).toBe("nonprod");
});

test("refuses an environment name that is not one of the known environments, and names them", () => {
  expect(() => madeUpChartValues(record("stagin", true))).toThrow(
    "No environment named `stagin`. Use one of local, nonprod, prod, vps, managed-example, then render again.",
  );
});
