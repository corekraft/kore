import { describe, expect, it } from "vitest";
import { defaultRefusals } from "./app-declared-defaults.js";
import { add, file } from "./tooling.fixtures.js";

const FLAGS = "apps/grants/flags.yaml";

describe("defaultRefusals refuses a default that can turn its flag on", () => {
  it("refuses a default of true, and names its path, line and value", () => {
    expect(
      defaultRefusals([file(FLAGS, [[add('  "default": true,')]])]),
    ).toEqual([
      `${FLAGS} sets a default to true at line 1. A default of true turns its flag on, so set that default back to false there, then rerun the precheck`,
    ]);
  });

  it("accepts a default of false", () => {
    expect(
      defaultRefusals([file(FLAGS, [[add('  "default": false,')]])]),
    ).toEqual([]);
  });

  it("refuses a default whose value is not shown on the next line", () => {
    expect(defaultRefusals([file(FLAGS, [[add('  "default":')]])])).toEqual([
      `${FLAGS} sets a default at line 1, and the value of that default is not shown false on the next line. Write the default on one line as "default": false, then rerun the precheck`,
    ]);
  });

  it("reads no default from a file that is not an app flags file", () => {
    const other = "apps/grants/src/main/resources/worker.yaml";
    expect(
      defaultRefusals([file(other, [[add('  "default": true,')]])]),
    ).toEqual([]);
  });
});
