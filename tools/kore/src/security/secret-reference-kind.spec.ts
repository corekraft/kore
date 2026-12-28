import { describe, expect, test } from "vitest";
import {
  namespaceOfService,
  secretReferenceKind,
  type SecretReferenceRequest,
} from "./secret-reference-kind.js";

const secretValue = ["sample", "payload", "4c7e"].join("-");

function requestOf(
  overrides: Partial<SecretReferenceRequest> = {},
): SecretReferenceRequest {
  return {
    service: "undercurrent",
    environment: "nonprod",
    namespace: "undercurrent-platform-nonprod",
    secretNames: ["billing-api-key"],
    ...overrides,
  };
}

describe("secretReferenceKind", () => {
  test("accepts a secret reference in the namespace of its service, and the accepted reference names that namespace and the secret names", () => {
    const decision = secretReferenceKind(requestOf());

    expect(decision).toEqual({
      accepted: true,
      reference: {
        namespace: "undercurrent-platform-nonprod",
        secretNames: ["billing-api-key"],
      },
    });
  });

  test("refuses a secret reference that carries a secret value, and the refusal holds no value", () => {
    const decision = secretReferenceKind(requestOf({ value: secretValue }));

    expect(decision.accepted).toBe(false);
    if (decision.accepted) {
      return;
    }
    expect(decision.message).toMatch(/holds the secret name only/);
    expect(decision.message).not.toContain(secretValue);
  });

  test("refuses a secret reference sent to the namespace of another service, and the refusal names the namespace of its own service", () => {
    const decision = secretReferenceKind(
      requestOf({ namespace: "flags-platform-nonprod" }),
    );

    expect(decision.accepted).toBe(false);
    if (decision.accepted) {
      return;
    }
    expect(decision.message).toContain("undercurrent-platform-nonprod");
  });

  test("refuses a prod reference sent to the nonprod namespace of the same service, and the refusal names the prod namespace", () => {
    const decision = secretReferenceKind(
      requestOf({
        environment: "prod",
        namespace: "undercurrent-platform-nonprod",
      }),
    );

    expect(decision.accepted).toBe(false);
    if (decision.accepted) {
      return;
    }
    expect(decision.message).toContain("undercurrent-platform-prod");
  });

  test("accepts a prod reference in the prod namespace of its service", () => {
    const decision = secretReferenceKind(
      requestOf({
        environment: "prod",
        namespace: "undercurrent-platform-prod",
      }),
    );

    expect(decision.accepted).toBe(true);
  });
});

describe("secretReferenceKind in a suborg other than platform", () => {
  test("accepts a secret reference in the namespace of its service and suborg when the suborg is not platform", () => {
    const decision = secretReferenceKind(
      requestOf({
        suborg: "data",
        namespace: "undercurrent-data-nonprod",
      }),
    );

    expect(decision).toEqual({
      accepted: true,
      reference: {
        namespace: "undercurrent-data-nonprod",
        secretNames: ["billing-api-key"],
      },
    });
  });

  test("refuses a secret reference sent to the platform namespace of a service in another suborg, and the refusal names the namespace of that suborg", () => {
    const decision = secretReferenceKind(
      requestOf({
        suborg: "data",
        namespace: "undercurrent-platform-nonprod",
      }),
    );

    expect(decision.accepted).toBe(false);
    if (decision.accepted) {
      return;
    }
    expect(decision.message).toContain("undercurrent-data-nonprod");
  });
});

describe("namespaceOfService", () => {
  test("names the namespace of a service by its service and environment", () => {
    expect(namespaceOfService("flags", "prod")).toBe("flags-platform-prod");
  });

  test("names the namespace of a service in a suborg other than platform by its service, suborg and environment", () => {
    expect(namespaceOfService("flags", "prod", "data")).toBe("flags-data-prod");
  });
});
