import { execFile } from "node:child_process";
import {
  cp,
  mkdir,
  mkdtemp,
  readFile,
  rm,
  symlink,
  writeFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import { afterEach, expect, test } from "vitest";
import { parseAllDocuments } from "yaml";
import {
  findRoot,
  loadRepository,
  type Repository,
} from "../../src/config/index.js";
import { platformRender } from "../../src/platform/index.js";
import type { Runner } from "../../src/runtime/index.js";
import { withService } from "./agent-runtime-component-support.js";

const run = promisify(execFile);
const release = "kore-agent-runtime";
const chart = "apps/agent-runtime/charts/workload";
const flagFileName = "infra/environments/nonprod/flags/agent-runtime.json";
const directories: string[] = [];

afterEach(async () => {
  await Promise.all(
    directories.splice(0).map((directory) =>
      rm(directory, { recursive: true, force: true }),
    ),
  );
});

const pinnedDigest = `sha256:${"a".repeat(64)}`;

const helmForTheServiceOnly: Runner = {
  async run(command, args, options) {
    if (!args.some((argument) => argument.endsWith(chart))) {
      return { stdout: "", stderr: "", code: 0 };
    }
    const output = await run(
      command,
      [...args, "--set-string", `image.digest=${pinnedDigest}`],
      { cwd: options?.cwd },
    );
    return { ...output, code: 0 };
  },
};

async function nonprodInRoot(
  flagFile: string | undefined,
): Promise<Repository> {
  const realRoot = await findRoot();
  const root = await mkdtemp(join(tmpdir(), "kore-flags-root-"));
  directories.push(root);
  await symlink(join(realRoot, "apps"), join(root, "apps"));
  await mkdir(join(root, "infra"));
  await symlink(join(realRoot, "infra/catalog"), join(root, "infra/catalog"));
  for (const environment of ["common", "nonprod"]) {
    await cp(
      join(realRoot, `infra/environments/${environment}/values`),
      join(root, `infra/environments/${environment}/values`),
      { recursive: true },
    );
  }
  if (flagFile !== undefined) {
    await mkdir(join(root, "infra/environments/nonprod/flags"), {
      recursive: true,
    });
    await writeFile(join(root, flagFileName), flagFile);
  }
  return { ...withService(await loadRepository("nonprod")), root };
}

async function renderService(repository: Repository): Promise<string> {
  const output = await mkdtemp(join(tmpdir(), "kore-flags-out-"));
  directories.push(output);
  await platformRender(repository, helmForTheServiceOnly, output, {
    offline: true,
  });
  return readFile(join(output, `${release}.yaml`), "utf8");
}

function documentsOf(text: string): Record<string, unknown>[] {
  return parseAllDocuments(text)
    .map((document) => document.toJS() as Record<string, unknown> | null)
    .filter((document): document is Record<string, unknown> => document !== null);
}

function flagsConfigMapOf(text: string): Record<string, string> | undefined {
  const map = documentsOf(text).find(
    (document) =>
      document.kind === "ConfigMap" &&
      (document.metadata as { name: string }).name === "agent-runtime-flags",
  );
  return (map as { data?: Record<string, string> } | undefined)?.data;
}

const fourFalse = {
  flags: {
    "agent-runtime.sandbox-api": false,
    "agent-runtime.substrate": false,
    "agent-runtime.caller-tokens": false,
    "agent-runtime.start-waits": false,
  },
};

test("the flags of the nonprod file reach the service as one ConfigMap, the same as the file", async () => {
  const fileText = await readFile(join(await findRoot(), flagFileName), "utf8");
  const text = await renderService(withService(await loadRepository("nonprod")));

  expect(JSON.parse(flagsConfigMapOf(text)!["flags.json"]!)).toEqual(
    JSON.parse(fileText),
  );
});

test("a flag set to true in the file reaches the service ConfigMap", async () => {
  const onFile = {
    flags: { ...fourFalse.flags, "agent-runtime.substrate": true },
  };
  const text = await renderService(
    await nonprodInRoot(JSON.stringify(onFile)),
  );

  expect(JSON.parse(flagsConfigMapOf(text)!["flags.json"]!)).toEqual(onFile);
});

test("an environment with no flag file renders the service with no flags ConfigMap and no flags file", async () => {
  const text = await renderService(await nonprodInRoot(undefined));

  expect(flagsConfigMapOf(text)).toBeUndefined();
  expect(text).not.toContain("AGENTRUNTIME_FLAGSFILE");
});

test("a flag file of the wrong shape stops the render and names the file and the fix", async () => {
  await expect(
    renderService(await nonprodInRoot('{"flags":"all"}')),
  ).rejects.toThrow(new RegExp(`${flagFileName.replaceAll(".", "\\.")}.*To fix:`));
});
