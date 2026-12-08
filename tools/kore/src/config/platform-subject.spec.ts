import { expect, test } from "vitest";
import { platformSubjectError } from "./platform-subject.js";

const sha = "0123456789abcdef0123456789abcdef01234567";
const exact = `https://github.com/corekraft/kore/.github/workflows/app-images.yml@${sha}`;

test("an exact platform workflow subject at a 40-character commit SHA passes", () => {
  expect(platformSubjectError(exact)).toBeUndefined();
});

test("a wildcard subject is refused, naming the wildcard and the exact-subject fix", () => {
  const error = platformSubjectError(
    "https://github.com/corekraft/kore/.github/workflows/app-images.yml@*",
  );
  expect(error).toMatch(/wildcard/);
  expect(error).toMatch(/exact 40-character commit SHA/);
});

test("a regular expression subject is refused, naming the expression", () => {
  const error = platformSubjectError(
    "https://github.com/corekraft/kore/.github/workflows/app-images.yml@[0-9a-f]{40}",
  );
  expect(error).toMatch(/regular expression/);
});

test("a branch ref subject is refused, naming the branch and the SHA fix", () => {
  const error = platformSubjectError(
    "https://github.com/corekraft/kore/.github/workflows/app-images.yml@refs/heads/main",
  );
  expect(error).toMatch(/branch ref/);
  expect(error).toMatch(/40-character commit SHA/);
});

test("a short SHA is refused, naming the 40-character length", () => {
  const error = platformSubjectError(
    "https://github.com/corekraft/kore/.github/workflows/app-images.yml@0123456",
  );
  expect(error).toMatch(/40-character/);
  expect(error).toMatch(/7 characters/);
});

test("a subject from another repository is refused, naming corekraft/kore", () => {
  const error = platformSubjectError(
    `https://github.com/example-org/kore/.github/workflows/app-images.yml@${sha}`,
  );
  expect(error).toMatch(/corekraft\/kore/);
});

test("a subject that is not text is refused", () => {
  expect(platformSubjectError(42)).toMatch(/must be text/);
});
