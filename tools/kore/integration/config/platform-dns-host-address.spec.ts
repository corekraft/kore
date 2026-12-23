import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { join } from "node:path";
import { promisify } from "node:util";
import { test } from "vitest";
import {
  componentValues,
  featureHelmArgs,
  loadRepository,
  platformHelmArgs,
} from "../../src/config/index.js";

const run = promisify(execFile);

const hostAddressFlag = "platform-dns-host-address";

interface RenderOutcome {
  ok: boolean;
  stdout: string;
  stderr: string;
}

interface FlagStates {
  hostAddress: boolean;
}

function outputOf(value: unknown, field: "stdout" | "stderr"): string {
  if (typeof value !== "object" || value === null) {
    return "";
  }
  const text = Reflect.get(value, field);
  return typeof text === "string" ? text : "";
}

async function helmTemplate(args: string[]): Promise<RenderOutcome> {
  try {
    const { stdout, stderr } = await run("helm", ["template", ...args]);
    return { ok: true, stdout, stderr };
  } catch (error) {
    return {
      ok: false,
      stdout: outputOf(error, "stdout"),
      stderr: outputOf(error, "stderr"),
    };
  }
}

async function renderPlatformDns(
  environmentName: string,
  flags: FlagStates,
): Promise<RenderOutcome> {
  const repository = await loadRepository(environmentName);
  const component = repository.catalog.components.find(
    (c) => c.name === "kore-platform-dns",
  );
  assert.ok(component);
  const valueFiles = componentValues(repository, component).flatMap((file) => [
    "--values",
    join(repository.root, file),
  ]);
  const flagArgs = [
    ...featureHelmArgs(repository.environment),
    "--set",
    `features.${hostAddressFlag}=${flags.hostAddress}`,
  ];
  return helmTemplate([
    "kore-platform-dns",
    join(repository.root, "infra/charts/platform-dns"),
    "--namespace",
    component.namespace,
    ...platformHelmArgs(repository.environment, "kore-platform-dns"),
    ...flagArgs,
    ...valueFiles,
  ]);
}

test("on vps with platform-dns and platform-dns-host-address both on and no kore-host-addresses ConfigMap, the render refuses and says no playbook publishes it", async () => {
  const result = await renderPlatformDns("vps", {
    hostAddress: true,
  });
  assert.equal(result.ok, false);
  assert.match(result.stderr, /kore-host-addresses/);
  assert.match(result.stderr, /kore-system/);
  assert.match(result.stderr, /no playbook publishes it/);
  assert.match(result.stderr, /platform-dns-host-address to false/);
  assert.doesNotMatch(result.stderr, /mise run/);
});

test("on vps with both flags on and no ConfigMap, the refusal leaves nothing to apply", async () => {
  const result = await renderPlatformDns("vps", {
    hostAddress: true,
  });
  assert.equal(result.ok, false);
  assert.equal(result.stdout, "");
});

test("on vps with platform-dns on and platform-dns-host-address off, the overlay declares the flag off and rendering does not ask for the host-address ConfigMap", async () => {
  const { environment } = await loadRepository("vps");
  assert.equal(environment.features?.[hostAddressFlag], false);
  const result = await renderPlatformDns("vps", {
    hostAddress: false,
  });
  assert.equal(result.ok, true, result.stderr);
  assert.doesNotMatch(result.stdout, /kore-host-addresses/);
});

test("a render that requires the host-address ConfigMap refuses with no host command to run, since no playbook publishes it", async () => {
  const repository = await loadRepository("local");
  const result = await helmTemplate([
    "kore-platform-dns",
    join(repository.root, "infra/charts/platform-dns"),
    "--set-string",
    "zone=example.test",
    "--set",
    `features.${hostAddressFlag}=true`,
    "--set",
    "hostAddress.required=true",
  ]);
  assert.equal(result.ok, false);
  assert.equal(result.stdout, "");
  assert.match(result.stderr, /no playbook publishes it/);
  assert.doesNotMatch(result.stderr, /mise run/);
});

test("local with both flags on renders without the host-address ConfigMap, because local does not require it", async () => {
  const result = await renderPlatformDns("local", {
    hostAddress: true,
  });
  assert.equal(result.ok, true, result.stderr);
  assert.match(result.stdout, /kind: Deployment/);
});
