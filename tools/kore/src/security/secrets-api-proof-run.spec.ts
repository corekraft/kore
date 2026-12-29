import { describe, expect, test } from "vitest";
import {
  clusterDouble,
  commandsOf,
  root,
  run,
} from "./secrets-api-proof-run-cluster.js";

describe("the secrets API proof on kore-local", () => {
  test("refuses to start while a namespace of that name without the label of the proof exists, and deletes nothing", async () => {
    const double = clusterDouble({ namespaceExists: true });
    await expect(run(double)).rejects.toThrow(/already exists/);
    expect(
      commandsOf(double).filter((line) => line.includes("delete")),
    ).toEqual([]);
  });

  test("refuses to start while a namespace of that name exists, removes nothing and changes nothing", async () => {
    const double = clusterDouble({
      namespaceExists: true,
      namespaceLabelled: true,
    });
    await expect(run(double)).rejects.toThrow(/ask the lead/i);
    expect(
      commandsOf(double).filter((line) => line.includes("delete")),
    ).toEqual([]);
    expect(double.removedDirs).toEqual([]);
    expect(double.written.size).toBe(0);
    expect(double.namespaceExists()).toBe(true);
  });

  test("builds the server image from the repository root with its Dockerfile", async () => {
    const double = clusterDouble();
    await run(double);
    const build = double.calls.find(
      (call) => call.command === "docker" && call.args[0] === "build",
    );
    expect(build?.cwd).toBe(root);
    expect(build?.args).toContain("apps/secrets-api/Dockerfile");
  });

  test("installs the chart from its folder with the flag on as a value of this run", async () => {
    const double = clusterDouble();
    await run(double);
    const helm = double.calls.find((call) => call.command === "helm");
    expect(helm?.args).toContain(`${root}/apps/secrets-api/charts/workload`);
    const values = [...double.written.entries()].find(([path]) =>
      path.endsWith("values.json"),
    );
    expect(JSON.parse(values?.[1] ?? "{}")).toMatchObject({ flag: "on" });
  });

  test("installs the chart with the made-up chart value on, in the local environment", async () => {
    const double = clusterDouble();
    await run(double);
    const values = [...double.written.entries()].find(([path]) =>
      path.endsWith("values.json"),
    );
    expect(JSON.parse(values?.[1] ?? "{}")).toMatchObject({
      madeUpValues: "on",
      environment: "local",
    });
  });

  test("reports the chart value line and the two reader lines, with no made-up value in them", async () => {
    const double = clusterDouble();
    const lines: string[] = [];
    await run(double, (line) => lines.push(line));
    expect(lines.some((line) => line.includes("not an activation"))).toBe(true);
    expect(lines.filter((line) => line.includes("equal: yes"))).toHaveLength(2);
    expect(lines.join("\n")).not.toMatch(/made-up-(value|second)-[0-9a-f]{16}/);
  });

  test("reports every check and ok when each answer is right", async () => {
    const double = clusterDouble();
    const result = await run(double);
    expect(result.ok).toBe(true);
    expect(result.checks).toHaveLength(18);
  });
});
