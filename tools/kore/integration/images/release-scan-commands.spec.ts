import { spawnSync } from "node:child_process";
import {
  chmodSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, expect, test } from "vitest";
import { parse } from "yaml";

interface Step {
  name?: string;
  run?: string;
  env?: Record<string, string>;
}

const repository = resolve(
  fileURLToPath(new URL("../../../../", import.meta.url)),
);
const workflow = parse(
  readFileSync(join(repository, ".github/workflows/release.yaml"), "utf8"),
) as { jobs: Record<string, { steps?: Step[] }> };

const scanCommands = (workflow.jobs.release?.steps ?? []).flatMap((step) =>
  (step.run ?? "")
    .split("\n")
    .filter((line) => line.includes("image-scan-run.ts"))
    .map((line) => ({
      step: step.name ?? "(unnamed step)",
      line,
      env: step.env ?? {},
    })),
);

const placeholders: Record<string, string> = {
  TAG: "v1.2.3",
  IMAGE: "ghcr.io/corekraft/kore/reference",
  TEMPLATE_IMAGE: "ghcr.io/corekraft/kore/templates/static-frontend",
  BFF_TEMPLATE_IMAGE: "ghcr.io/corekraft/kore/templates/kotlin-bff",
  BACKSTAGE_IMAGE: "ghcr.io/corekraft/kore/backstage",
  KORE_BACKUP_IMAGE: "ghcr.io/corekraft/kore/kore-backup",
  KEYCLOAK_IMAGE: "ghcr.io/corekraft/kore/keycloak",
  CANARY_PROBER_IMAGE: "ghcr.io/corekraft/kore/canary-prober",
  KORE_UPTIME_PUBLISHER_IMAGE: "ghcr.io/corekraft/kore/kore-uptime-publisher",
};

function cleanGitEnv(
  env: Readonly<Record<string, string | undefined>>,
): Record<string, string> {
  return Object.fromEntries(
    Object.entries(env).filter(
      (entry): entry is [string, string] =>
        entry[1] !== undefined && !entry[0].startsWith("GIT_"),
    ),
  );
}

let directory: string | undefined;

afterEach(() => {
  if (directory) {
    rmSync(directory, { recursive: true, force: true });
  }
  directory = undefined;
});

function argumentsPassedToNode(
  line: string,
  env: Record<string, string>,
): string[] {
  directory = mkdtempSync(join(tmpdir(), "scan-command-"));
  const bin = join(directory, "bin");
  mkdirSync(bin);
  const argsFile = join(directory, "args.txt");
  const node = join(bin, "node");
  writeFileSync(node, '#!/bin/sh\nprintf \'%s\\n\' "$@" > "$ARGS_FILE"\n');
  chmodSync(node, 0o755);
  const literal = Object.fromEntries(
    Object.entries(env).filter(([, value]) => !value.includes("${{")),
  );
  spawnSync("bash", ["--noprofile", "--norc", "-eo", "pipefail", "-c", line], {
    cwd: repository,
    encoding: "utf8",
    env: cleanGitEnv({
      ...placeholders,
      ...literal,
      PATH: `${bin}:/usr/bin:/bin`,
      ARGS_FILE: argsFile,
      GITHUB_WORKSPACE: repository,
      RUNNER_TEMP: directory,
    }),
  });
  if (!existsSync(argsFile)) {
    return [];
  }
  return readFileSync(argsFile, "utf8").split("\n").filter(Boolean);
}

test("finds all eight scan commands in the release job", () => {
  expect(scanCommands).toHaveLength(8);
});

test.each(scanCommands.map((command) => [command.step, command]))(
  "passes the scan script and --target as separate arguments in %s",
  (_step, command) => {
    const args = argumentsPassedToNode(command.line, command.env);
    expect(args).toContain("--target");
    expect(
      args.some(
        (arg) =>
          arg === "tools/kore/src/images/image-scan-run.ts" ||
          arg.endsWith("/tools/kore/src/images/image-scan-run.ts"),
      ),
    ).toBe(true);
  },
);
