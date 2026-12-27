import { describe, expect, test } from "vitest";
import { clientInputs } from "./backup-request-inputs.js";

const namespace = "auth--nonprod";
const name = "release-backup";

describe("clientInputs reads its inputs", () => {
  test("reads the namespace, the request name and the clusters from arguments", () => {
    expect(
      clientInputs(
        [
          "--namespace",
          namespace,
          "--request",
          name,
          "--clusters",
          "auth-cluster,billing-cluster",
        ],
        {},
      ),
    ).toEqual({
      namespace,
      name,
      clusters: ["auth-cluster", "billing-cluster"],
    });
  });

  test("falls back to the environment when an argument is absent", () => {
    expect(
      clientInputs([], {
        KORE_BACKUP_NAMESPACE: namespace,
        KORE_BACKUP_REQUEST: name,
        KORE_BACKUP_CLUSTERS: "auth-cluster",
      }),
    ).toEqual({ namespace, name, clusters: ["auth-cluster"] });
  });

  test("lets an argument win over the environment variable", () => {
    expect(
      clientInputs(
        [
          "--namespace",
          "billing--nonprod",
          "--request",
          name,
          "--clusters",
          "auth-cluster",
        ],
        { KORE_BACKUP_NAMESPACE: namespace },
      ),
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
    expect(() =>
      clientInputs(
        ["--namespace", namespace, "--clusters", "auth-cluster"],
        {},
      ),
    ).toThrow(
      "No request name given. Pass --request or set KORE_BACKUP_REQUEST",
    );
  });

  test("refuses a missing --clusters, and names the flag and the variable", () => {
    expect(() =>
      clientInputs(["--namespace", namespace, "--request", name], {}),
    ).toThrow("No clusters given. Pass --clusters or set KORE_BACKUP_CLUSTERS");
  });

  test("refuses a cluster list with no cluster name in it", () => {
    expect(() =>
      clientInputs(
        ["--namespace", namespace, "--request", name, "--clusters", " , "],
        {},
      ),
    ).toThrow("No clusters given. Pass --clusters or set KORE_BACKUP_CLUSTERS");
  });

  test("refuses an unknown flag, and names the flags the client takes", () => {
    expect(() => clientInputs(["--bogus", "x"], {})).toThrow(
      "The client takes --namespace, --request and --clusters",
    );
  });

  test("refuses a flag with no value, and names the parser's reason", () => {
    expect(() => clientInputs(["--namespace"], {})).toThrow("argument missing");
  });
});

describe("clientInputs refuses a value that is not a DNS-1123 label", () => {
  test.each([
    {
      argv: ["--namespace", "x/../y", "--request", name, "--clusters", "a"],
      env: {},
      variable: "--namespace",
    },
    {
      argv: ["--namespace", "Upper", "--request", name, "--clusters", "a"],
      env: {},
      variable: "--namespace",
    },
    {
      argv: [
        "--namespace",
        namespace,
        "--request",
        "name?x=1",
        "--clusters",
        "a",
      ],
      env: {},
      variable: "--request",
    },
    {
      argv: [
        "--namespace",
        namespace,
        "--request",
        "a".repeat(64),
        "--clusters",
        "a",
      ],
      env: {},
      variable: "--request",
    },
    {
      argv: [],
      env: {
        KORE_BACKUP_NAMESPACE: "Upper",
        KORE_BACKUP_REQUEST: name,
        KORE_BACKUP_CLUSTERS: "a",
      },
      variable: "KORE_BACKUP_NAMESPACE",
    },
    {
      argv: [],
      env: {
        KORE_BACKUP_NAMESPACE: namespace,
        KORE_BACKUP_REQUEST: "name?x=1",
        KORE_BACKUP_CLUSTERS: "a",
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
