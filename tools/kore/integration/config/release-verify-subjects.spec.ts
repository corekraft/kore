import { expect, test } from "vitest";
import {
  loadRepository,
  releaseVerifySubjects,
} from "../../src/config/index.js";

test("the real local overlay trusts a key, so verify-release refuses it by name and gives no subject to verify against", async () => {
  const repository = await loadRepository("local");

  expect(() => releaseVerifySubjects(repository)).toThrow(
    "images verify-release needs keyless trust.subjects, and the environment local trusts a key (local-kore-key)",
  );
});
