import { describe, expect, test } from "vitest";
import { clientInputs } from "./backup-request-inputs.js";

const namespace = "auth--nonprod";
const name = "release-backup";

describe("clientInputs reads its inputs", () => {
  test("reads the namespace and the request name from arguments", () => {
    expect(
      clientInputs(["--namespace", namespace, "--request", name], {}),
    ).toEqual({ namespace, name });
  });

  test("falls back to the environment when an argument is absent", () => {
    expect(
      clientInputs([], {
        KORE_BACKUP_NAMESPACE: namespace,
        KORE_BACKUP_REQUEST: name,
      }),
    ).toEqual({ namespace, name });
  });

  test("lets an argument win over the environment variable", () => {
    expect(
      clientInputs(["--namespace", "billing--nonprod", "--request", name], {
        KORE_BACKUP_NAMESPACE: namespace,
      }),
    ).toMatchObject({ namespace: "billing--nonprod" });
  });
});

describe("clientInputs refuses bad inputs", () => {
  test("refuses to start with no namespace, and names the flag and the variable", () => {
    expect(() => clientInputs(["--request", name], {})).toThrow(
      "No namespace given. Pass --namespace or set KORE_BACKUP_NAMESPACE to the namespace of the release.",
    );
  });

  test("refuses a missing --request, and names the flag and the variable", () => {
    expect(() => clientInputs(["--namespace", namespace], {})).toThrow(
      "No request name given. Pass --request or set KORE_BACKUP_REQUEST",
    );
  });

  test("refuses --clusters, which a request no longer takes, and names the flags it takes", () => {
    expect(() =>
      clientInputs(
        ["--namespace", namespace, "--request", name, "--clusters", "a"],
        {},
      ),
    ).toThrow(
      "The client takes --namespace and --request: pass only those flags",
    );
  });

  test("refuses an unknown flag, and names the flags the client takes", () => {
    expect(() => clientInputs(["--bogus", "x"], {})).toThrow(
      "The client takes --namespace and --request",
    );
  });

  test("refuses a flag with no value, and names the parser's reason", () => {
    expect(() => clientInputs(["--namespace"], {})).toThrow("argument missing");
  });
});

describe("clientInputs refuses a value that is not a DNS-1123 label", () => {
  test.each([
    {
      argv: ["--namespace", "x/../y", "--request", name],
      env: {},
      variable: "--namespace",
    },
    {
      argv: ["--namespace", "Upper", "--request", name],
      env: {},
      variable: "--namespace",
    },
    {
      argv: ["--namespace", namespace, "--request", "name?x=1"],
      env: {},
      variable: "--request",
    },
    {
      argv: ["--namespace", namespace, "--request", "a".repeat(64)],
      env: {},
      variable: "--request",
    },
    {
      argv: [],
      env: { KORE_BACKUP_NAMESPACE: "Upper", KORE_BACKUP_REQUEST: name },
      variable: "KORE_BACKUP_NAMESPACE",
    },
    {
      argv: [],
      env: {
        KORE_BACKUP_NAMESPACE: namespace,
        KORE_BACKUP_REQUEST: "name?x=1",
      },
      variable: "KORE_BACKUP_REQUEST",
    },
  ])(
    "refuses the value given for $variable, which is not a DNS-1123 label",
    ({ argv, env, variable }) => {
      expect(() => clientInputs(argv, env)).toThrow("DNS-1123 label");
      expect(() => clientInputs(argv, env)).toThrow(variable);
    },
  );
});
