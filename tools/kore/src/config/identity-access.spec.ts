import { expect, test } from "vitest";
import {
  accessErrors,
  accessFromGateway,
  parseAccess,
  reachOf,
  serviceAccessFieldOn,
} from "./identity-access.js";

test("no access gives internal-user", () => {
  expect(parseAccess(undefined)).toEqual({
    entries: [{ reach: "internal", caller: "user" }],
    errors: [],
  });
});

test("a string gives one entry", () => {
  expect(parseAccess("public-agent")).toEqual({
    entries: [{ reach: "public", caller: "agent" }],
    errors: [],
  });
});

test("a list gives many entries", () => {
  expect(parseAccess(["internal-user", "public-system"])).toEqual({
    entries: [
      { reach: "internal", caller: "user" },
      { reach: "public", caller: "system" },
    ],
    errors: [],
  });
});

test("the code refuses an unknown reach and the message names internal and public", () => {
  const { errors } = parseAccess("private-user");
  expect(errors).toHaveLength(1);
  expect(errors[0]).toContain("unknown reach");
  expect(errors[0]).toContain("internal");
  expect(errors[0]).toContain("public");
});

test("the code refuses an unknown caller and the message names the four callers", () => {
  const { errors } = parseAccess("public-robot");
  expect(errors).toHaveLength(1);
  expect(errors[0]).toContain("unknown caller");
  for (const caller of ["user", "system", "agent", "none"]) {
    expect(errors[0]).toContain(caller);
  }
});

test("the code refuses none with another entry of the same reach", () => {
  const { errors } = parseAccess(["public-none", "public-user"]);
  expect(errors).toHaveLength(1);
});

test("public-none alone passes", () => {
  expect(parseAccess("public-none")).toEqual({
    entries: [{ reach: "public", caller: "none" }],
    errors: [],
  });
});

test("the code refuses an empty list", () => {
  const { errors } = parseAccess([]);
  expect(errors).toHaveLength(1);
});

test("the code refuses a value that is not a string and not a list", () => {
  const { errors } = parseAccess(42);
  expect(errors).toHaveLength(1);
});

test("the code refuses an entry that is not written reach-caller", () => {
  const { errors } = parseAccess("publicuser");
  expect(errors).toHaveLength(1);
});

test("the code refuses a repeated entry", () => {
  const { errors } = parseAccess(["internal-user", "internal-user"]);
  expect(errors).toHaveLength(1);
});

test("gateway internal gives internal-user and gateway external gives public-user", () => {
  expect(accessFromGateway("internal")).toEqual({
    reach: "internal",
    caller: "user",
  });
  expect(accessFromGateway("external")).toEqual({
    reach: "public",
    caller: "user",
  });
});

test("accessErrors names the file and the component", () => {
  const errors = accessErrors({
    file: "infra/apps/kore.yaml",
    manifest: {
      spec: { components: { "kore-ui": { access: "private-user" } } },
    },
  });
  expect(errors).toHaveLength(1);
  expect(errors[0]).toMatch(
    /^infra\/apps\/kore\.yaml: spec\.components\.kore-ui\.access/,
  );
});

test("reachOf gives public when one entry is public", () => {
  expect(
    reachOf([
      { reach: "internal", caller: "user" },
      { reach: "public", caller: "agent" },
    ]),
  ).toBe("public");
});

test("serviceAccessFieldOn is false when the flag is missing and true when it is true", () => {
  expect(serviceAccessFieldOn({})).toBe(false);
  expect(serviceAccessFieldOn({ "service-access-field": true })).toBe(true);
});
