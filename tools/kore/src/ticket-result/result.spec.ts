import { expect, test } from "vitest";
import { commitResult } from "./commit.js";
import * as result from "./result.js";
import { readNamed } from "./result-body.js";
import { unpackResult } from "./unpack.js";

test("exposes the commit, unpack and named-file actions of the result", () => {
  expect(result.commitResult).toBe(commitResult);
  expect(result.unpackResult).toBe(unpackResult);
  expect(result.readNamed).toBe(readNamed);
});
