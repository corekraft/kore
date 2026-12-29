import { beforeEach, expect, test, vi } from "vitest";
import { featureEnabled } from "../config/index.js";
import { madeUpChartValues } from "./secrets-made-up-chart-values.js";

vi.mock("../config/index.js", () => ({
  featureEnabled: vi.fn(),
}));

const madeUpFlag = "secrets-api-made-up-values";

const record = (name: string, flagOn?: boolean) => ({
  name,
  features: flagOn === undefined ? {} : { [madeUpFlag]: flagOn },
});

function answerFlag(on: boolean) {
  vi.mocked(featureEnabled).mockReturnValue(on);
}

beforeEach(() => {
  vi.resetAllMocks();
});

test("gives madeUpValues on in kore-local when the made-up flag is on", () => {
  answerFlag(true);
  const local = record("local", true);
  expect(madeUpChartValues(local).madeUpValues).toBe("on");
  expect(featureEnabled).toHaveBeenCalledWith(local, madeUpFlag);
});

test("gives madeUpValues on in kore-nonprod when the made-up flag is on", () => {
  answerFlag(true);
  const nonprod = record("nonprod", true);
  expect(madeUpChartValues(nonprod).madeUpValues).toBe("on");
  expect(featureEnabled).toHaveBeenCalledWith(nonprod, madeUpFlag);
});

test("gives madeUpValues off in kore-prod even when the made-up flag is on", () => {
  answerFlag(true);
  const prod = record("prod", true);
  expect(madeUpChartValues(prod).madeUpValues).toBe("off");
  expect(featureEnabled).toHaveBeenCalledWith(prod, madeUpFlag);
});

test("gives madeUpValues off for an environment outside local and nonprod", () => {
  answerFlag(true);
  const vps = record("vps", true);
  const managedExample = record("managed-example", true);
  expect(madeUpChartValues(vps).madeUpValues).toBe("off");
  expect(madeUpChartValues(managedExample).madeUpValues).toBe("off");
  expect(featureEnabled).toHaveBeenCalledWith(vps, madeUpFlag);
  expect(featureEnabled).toHaveBeenCalledWith(managedExample, madeUpFlag);
});

test("gives madeUpValues off in kore-local when the made-up flag is off or absent", () => {
  const localOff = record("local", false);
  answerFlag(false);
  expect(madeUpChartValues(localOff).madeUpValues).toBe("off");
  expect(featureEnabled).toHaveBeenCalledWith(localOff, madeUpFlag);

  const localAbsent = record("local");
  answerFlag(false);
  expect(madeUpChartValues(localAbsent).madeUpValues).toBe("off");
  expect(featureEnabled).toHaveBeenCalledWith(localAbsent, madeUpFlag);
});

test("names the environment in the environment value, whatever the flag", () => {
  const prod = record("prod", true);
  answerFlag(true);
  expect(madeUpChartValues(prod).environment).toBe("prod");
  expect(featureEnabled).toHaveBeenCalledWith(prod, madeUpFlag);

  const nonprod = record("nonprod");
  answerFlag(false);
  expect(madeUpChartValues(nonprod).environment).toBe("nonprod");
  expect(featureEnabled).toHaveBeenCalledWith(nonprod, madeUpFlag);
});

test("refuses an environment name that is not one of the known environments, and names them", () => {
  answerFlag(true);
  expect(() => madeUpChartValues(record("stagin", true))).toThrow(
    "No environment named `stagin`. Use one of local, nonprod, prod, vps, managed-example, then render again.",
  );
});
