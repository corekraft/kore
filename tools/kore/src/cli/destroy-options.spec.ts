import { expect, test, vi } from "vitest";
import { flags } from "./commands-infra-support.js";
import { fakeContext } from "./cli-support.js";
import { destroyOptions } from "./destroy-options.js";

vi.mock("./flags.js");

test("destroy reads --yes, --purge-data and --force as booleans, each false unless given", () => {
  flags({ yes: true, force: true });
  expect(destroyOptions(fakeContext())).toEqual({
    yes: true,
    purgeData: false,
    force: true,
  });
});
