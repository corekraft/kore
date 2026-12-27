import assert from "node:assert/strict";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "vitest";
import { loadRepository } from "../../src/config/index.js";
import type { Runner } from "../../src/runtime/index.js";
import { platformRender } from "../../src/testing/index.js";

const rendered =
  "apiVersion: v1\nkind: Secret\nmetadata:\n  name: db\nstringData:\n  password: hunter2-plain\n";

test("platform render never writes Secret values to the output directory", async () => {
  const base = await loadRepository("local");
  const root = await mkdtemp(join(tmpdir(), "kore-render-redaction-"));
  const component = base.catalog.components.find(
    ({ kind }) => kind === "helm",
  )!;
  const repository = {
    ...base,
    root,
    catalog: {
      ...base.catalog,
      components: [{ ...component, dependencies: [] }],
    },
  };
  const runner: Runner = {
    async run(command) {
      return {
        stdout: command === "helm" ? rendered : "",
        stderr: "",
        code: 0,
      };
    },
  };
  try {
    await platformRender(repository, runner, "rendered");
    const written = await readFile(
      join(root, "rendered", `${component.name}.yaml`),
      "utf8",
    );
    assert.ok(!written.includes("hunter2-plain"));
    assert.match(written, /password: <redacted>/);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test("an offline render with a throwaway admin password writes neither its raw value nor its base64 form to the output directory", async () => {
  const password = "throwaway-value-123";
  const encoded = Buffer.from(password).toString("base64");
  const base = await loadRepository("local");
  const root = await mkdtemp(join(tmpdir(), "kore-render-throwaway-"));
  const grafana = base.catalog.components.find(
    ({ kind, name }) => kind === "helm" && name === "grafana",
  )!;
  const repository = {
    ...base,
    root,
    catalog: {
      ...base.catalog,
      components: [{ ...grafana, dependencies: [] }],
    },
  };
  const helmInputs: string[] = [];
  const runner: Runner = {
    async run(command, _args, options) {
      if (command !== "helm") {
        return { stdout: "", stderr: "", code: 0 };
      }
      helmInputs.push(options?.input ?? "");
      return {
        stdout: [
          "apiVersion: v1",
          "kind: Secret",
          "metadata:",
          "  name: grafana",
          "data:",
          "  admin-user: YWRtaW4=",
          `  admin-password: ${encoded}`,
          "",
        ].join("\n"),
        stderr: "",
        code: 0,
      };
    },
  };
  try {
    await platformRender(repository, runner, "rendered", {
      offline: true,
      throwawayAdminPassword: password,
    });
    assert.deepEqual(
      helmInputs[0],
      "admin:\n  existingSecret: grafana\n  userKey: admin-user\n  passwordKey: admin-password\n",
    );
    const allHelmInputs = helmInputs.join("");
    assert.ok(!allHelmInputs.includes(password));
    assert.ok(!allHelmInputs.includes(encoded));
    assert.ok(!allHelmInputs.includes("adminPassword"));
    const written = await readFile(
      join(root, "rendered", `${grafana.name}.yaml`),
      "utf8",
    );
    assert.ok(!written.includes(password));
    assert.ok(!written.includes(encoded));
    assert.match(written, /admin-password: <redacted>/);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test("platform render validates a manifest component with a client dry-run and never renders it through Helm", async () => {
  const base = await loadRepository("local");
  const manifest = base.catalog.components.find(
    ({ kind }) => kind === "manifest",
  )!;
  const repository = {
    ...base,
    catalog: {
      ...base.catalog,
      components: [{ ...manifest, dependencies: [] }],
    },
  };
  const calls: string[][] = [];
  const runner: Runner = {
    async run(command, args) {
      calls.push([command, ...args]);
      return { stdout: "", stderr: "", code: 0 };
    },
  };
  await platformRender(repository, runner);
  assert.deepEqual(
    calls.map(([command]) => command),
    ["kubectl"],
  );
  assert.ok(calls[0]!.includes("--dry-run=client"));
  assert.ok(calls[0]!.includes("--recursive"));
});
