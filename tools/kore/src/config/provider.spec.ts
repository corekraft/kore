import { expect, test } from "vitest";
import { committedEnvironment, isLocalProvider } from "./provider.js";
import { fakeEnvironment } from "./config-support.js";

test("only a k3d environment is a local development cluster that Kore creates and trusts", () => {
  expect(isLocalProvider(fakeEnvironment({ provider: "k3d" }))).toBe(true);
});

test("a managed environment is provisioned elsewhere, so it needs no local trust", () => {
  expect(isLocalProvider(fakeEnvironment({ provider: "managed" }))).toBe(false);
});

test("a k3d environment stands for the committed local environment whatever its name, so the nightly scratch copy reads local's records", () => {
  expect(committedEnvironment(fakeEnvironment({ name: "nightly" }))).toBe(
    "local",
  );
  expect(committedEnvironment(fakeEnvironment({ name: "local" }))).toBe(
    "local",
  );
});

test("a managed environment stands for the committed environment of its own name", () => {
  expect(
    committedEnvironment(fakeEnvironment({ name: "vps", provider: "managed" })),
  ).toBe("vps");
});
