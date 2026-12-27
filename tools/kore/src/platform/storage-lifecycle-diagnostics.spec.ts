import { describe, expect, test } from "vitest";
import { timeoutDiagnostics } from "./storage-lifecycle-diagnostics.js";

const NAMESPACE = "kore-storage-it";
const NAME = "storage-it-retained";

function fakeKubectl(answer: (query: string) => string | Error) {
  const queries: string[] = [];
  const kubectl = async (args: string[]): Promise<string> => {
    const query = args.join(" ");
    queries.push(query);
    const found = answer(query);
    if (found instanceof Error) {
      throw found;
    }
    return found;
  };
  return { kubectl, queries };
}

const answers = (query: string): string | Error => {
  if (
    query.includes("postgresqlinstances.platform.kore.dev/") &&
    query.includes("{.status.phase}")
  ) {
    return "Provisioning";
  }
  if (
    query.includes("postgresqlinstances.platform.kore.dev/") &&
    query.includes("{.status.conditions}")
  ) {
    return '[{"type":"Ready","status":"False","reason":"Creating"}]';
  }
  if (
    query.includes("clusters.postgresql.cnpg.io/") &&
    query.includes("{.status.phase}")
  ) {
    return "Setting up primary";
  }
  if (
    query.includes("clusters.postgresql.cnpg.io/") &&
    query.includes("{.status.conditions}")
  ) {
    return '[{"type":"Ready","status":"False","reason":"Initializing"}]';
  }
  if (query.includes("get events")) {
    return "3m  Warning  FailedScheduling  pod/storage-it-retained-1  0/1 nodes are available";
  }
  if (query.includes("--selector=cnpg.io/cluster=")) {
    return 'storage-it-retained-1 Pending [{"type":"Resizing","status":"False"}]';
  }
  return new Error(`unexpected query: ${query}`);
};

describe("timeoutDiagnostics", () => {
  test("prints the conditions and the phase of the claim", async () => {
    const { kubectl } = fakeKubectl(answers);
    const lines = await timeoutDiagnostics(NAME, NAMESPACE, kubectl);

    expect(lines.join("\n")).toContain(
      "claim storage-it-retained: phase Provisioning",
    );
    expect(lines.join("\n")).toContain('"reason":"Creating"');
  });

  test("prints the conditions and the phase of the database cluster", async () => {
    const { kubectl } = fakeKubectl(answers);
    const lines = await timeoutDiagnostics(NAME, NAMESPACE, kubectl);

    expect(lines.join("\n")).toContain(
      "database cluster storage-it-retained: phase Setting up primary",
    );
    expect(lines.join("\n")).toContain('"reason":"Initializing"');
  });

  test("prints the events of the test namespace", async () => {
    const { kubectl } = fakeKubectl(answers);
    const lines = await timeoutDiagnostics(NAME, NAMESPACE, kubectl);

    expect(lines.join("\n")).toContain("FailedScheduling");
  });

  test("prints the volume claim of the database", async () => {
    const { kubectl } = fakeKubectl(answers);
    const lines = await timeoutDiagnostics(NAME, NAMESPACE, kubectl);

    expect(lines.join("\n")).toContain("storage-it-retained-1 Pending");
  });

  test("reads no Secret and no endpoint, host or connection field", async () => {
    const { kubectl, queries } = fakeKubectl(answers);
    await timeoutDiagnostics(NAME, NAMESPACE, kubectl);

    for (const query of queries) {
      expect(query.toLowerCase()).not.toContain("secret");
      expect(query.toLowerCase()).not.toContain("endpoint");
      expect(query.toLowerCase()).not.toContain("host");
      expect(query.toLowerCase()).not.toContain("connection");
    }
  });

  test("names a query that fails, instead of printing an empty field", async () => {
    const { kubectl } = fakeKubectl((query) =>
      query.includes("clusters.postgresql.cnpg.io/")
        ? new Error(
            'clusters.postgresql.cnpg.io "storage-it-retained" not found',
          )
        : answers(query),
    );
    const lines = await timeoutDiagnostics(NAME, NAMESPACE, kubectl);

    expect(lines.join("\n")).toContain(
      'database cluster storage-it-retained: phase could not be read: clusters.postgresql.cnpg.io "storage-it-retained" not found',
    );
  });
});
