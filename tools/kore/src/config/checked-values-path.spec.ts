import { expect, test } from "vitest";
import { checkedValuesPath } from "./checked-values-path.js";

test("refuses an absolute path, naming the path, the cause and the fix", () => {
  expect(checkedValuesPath("/repo", "/etc/passwd")).toEqual({
    reason:
      "path is absolute: /etc/passwd; use a path relative to the repository root, or remove the entry",
  });
});

test("refuses a path that leaves the repository root, naming the path, the cause and the fix", () => {
  expect(checkedValuesPath("/repo", "../outside.yaml")).toEqual({
    reason:
      "path leaves the repository root: ../outside.yaml; use a path inside the repository, or remove the entry",
  });
});

test("refuses a nested path that steps above the repository root, naming the path, the cause and the fix", () => {
  expect(checkedValuesPath("/repo", "infra/../../x.yaml")).toEqual({
    reason:
      "path leaves the repository root: infra/../../x.yaml; use a path inside the repository, or remove the entry",
  });
});

test("refuses the repository root itself, naming the path, the cause and the fix", () => {
  expect(checkedValuesPath("/repo", ".")).toEqual({
    reason:
      "path is the repository root itself: .; write a path to a file inside the repository, or remove the entry",
  });
});

test("refuses an empty path, naming the cause and the fix", () => {
  expect(checkedValuesPath("/repo", "")).toEqual({
    reason:
      "path is empty; write a path to a file inside the repository, or remove the entry",
  });
});

test("accepts a path that starts with two dots but stays inside the repository", () => {
  expect(checkedValuesPath("/repo", "..cfg/values.yaml")).toBe(
    "/repo/..cfg/values.yaml",
  );
});

test("accepts a path whose steps stay inside the repository", () => {
  expect(checkedValuesPath("/repo", "infra/a/../b.yaml")).toBe(
    "/repo/infra/b.yaml",
  );
});
