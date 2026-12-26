import { execFile } from "node:child_process";
import { mkdtemp, readdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import { expect, test } from "vitest";
import { loadRepository, type Repository } from "../../src/config/index.js";
import { helmUpgradeArgs, platformRender } from "../../src/platform/index.js";
import type { Runner } from "../../src/runtime/index.js";
import { withAbsoluteChart } from "../../src/testing/index.js";
import {
  component,
  withoutService,
  withService,
} from "./agent-runtime-component-support.js";

const run = promisify(execFile);
const release = "kore-agent-runtime";
const chart = "apps/agent-runtime/charts/workload";
const refusal =
  /Set image\.digest to .* keep the flag agent-runtime-service off/;

const helmForTheServiceOnly: Runner = {
  async run(command, args, options) {
    if (!args.some((argument) => argument.endsWith(chart))) {
      return { stdout: "", stderr: "", code: 0 };
    }
    const output = await run(command, [...args], { cwd: options?.cwd });
    return { ...output, code: 0 };
  },
};

const helmWithoutServiceImage: Runner = {
  run(command, args, options) {
    return helmForTheServiceOnly.run(
      command,
      [...args, "--set-string", "service.image="],
      options,
    );
  },
};

async function renderedFiles(
  repository: Repository,
  runner: Runner = helmForTheServiceOnly,
): Promise<string[]> {
  const output = await mkdtemp(join(tmpdir(), "kore-render-service-"));
  try {
    await platformRender(repository, runner, output, {
      offline: true,
    });
    return await readdir(output);
  } finally {
    await rm(output, { recursive: true, force: true });
  }
}

test.each(["local", "nonprod", "prod", "vps", "managed-example"])(
  "platform render of %s succeeds with the flag of the service off, and writes no file for it",
  async (environment) => {
    const files = await renderedFiles(
      withoutService(await loadRepository(environment)),
    );

    expect(files).not.toContain(`${release}.yaml`);
    expect(files.length).toBeGreaterThan(0);
  },
);

test("platform render refuses the service with the flag on and no image digest", async () => {
  const repository = withService(await loadRepository("nonprod"));

  await expect(
    renderedFiles(repository, helmWithoutServiceImage),
  ).rejects.toThrow(refusal);
});

test("the install of platform up refuses the service with the flag on and no image digest", async () => {
  const repository = withService(await loadRepository("nonprod"));
  const service = component(repository, release);
  const install = helmUpgradeArgs(repository, service);
  const values = install
    .slice(install.indexOf("--timeout") + 2)
    .filter((argument) => argument !== "--rollback-on-failure");

  await expect(
    run(
      "helm",
      withAbsoluteChart(repository, service, [
        "template",
        service.name,
        install[3]!,
        "--namespace",
        service.namespace,
        ...values,
        "--set-string",
        "service.image=",
      ]),
      { cwd: repository.root },
    ),
  ).rejects.toThrow(refusal);
});
