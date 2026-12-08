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

test("a short SHA is refused, naming the exact 40 lowercase hex characters and the ref it got", () => {
  const error = platformSubjectError(
    "https://github.com/corekraft/kore/.github/workflows/app-images.yml@0123456",
  );
  expect(error).toMatch(
    /must be exactly 40 lowercase hex characters; got 0123456/,
  );
  expect(error).not.toMatch(/not enough/);
});

test("an uppercase SHA is refused as not lowercase hex, not as a short SHA", () => {
  const upper = "0123456789ABCDEF0123456789ABCDEF01234567";
  const error = platformSubjectError(
    `https://github.com/corekraft/kore/.github/workflows/app-images.yml@${upper}`,
  );
  expect(error).toMatch(
    new RegExp(`must be exactly 40 lowercase hex characters; got ${upper}`),
  );
  expect(error).not.toMatch(/not enough/);
});

test("a ref longer than 40 characters is refused as not an exact SHA, not as too short", () => {
  const longer = `${sha}0`;
  const error = platformSubjectError(
    `https://github.com/corekraft/kore/.github/workflows/app-images.yml@${longer}`,
  );
  expect(error).toMatch(
    new RegExp(`must be exactly 40 lowercase hex characters; got ${longer}`),
  );
  expect(error).not.toMatch(/not enough/);
});

test("a tag ref is named a git ref (branch or tag), not a branch", () => {
  const error = platformSubjectError(
    "https://github.com/corekraft/kore/.github/workflows/app-images.yml@refs/tags/v1.2.3",
  );
  expect(error).toMatch(/is a git ref \(branch or tag\)/);
  expect(error).not.toMatch(/branch ref/);
  expect(error).toMatch(/40-character commit SHA/);
});

test("a subject from another repository is refused, naming corekraft/kore", () => {
  const error = platformSubjectError(
    `https://github.com/example-org/kore/.github/workflows/app-images.yml@${sha}`,
  );
  expect(error).toMatch(/corekraft\/kore/);
});

test("another workflow of this repository is refused, naming the app images workflow and not another repository", () => {
  const error = platformSubjectError(
    "https://github.com/corekraft/kore/.github/workflows/release.yaml@refs/tags/v1.2.3",
  );
  expect(error).toMatch(/app-images\.yml@<40-character commit SHA>/);
  expect(error).not.toMatch(/another repository/);
});

test("a subject that is not text is refused", () => {
  expect(platformSubjectError(42)).toMatch(/must be text/);
});
