import { execFileSync } from "node:child_process";
import { cp, mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import {
  checkAppRecords,
  type AppRecordCheck,
  type AppRecordReport,
} from "../../src/config/index.js";
import { ProcessRunner, type Runner } from "../../src/runtime/index.js";

export type Files = Record<string, string>;

export const dir = "infra/environments/local/services";
export const digest = `sha256:${"a".repeat(64)}`;
export const attestation = `ghcr.io/corekraft/kore/leads-attestation@sha256:${"c".repeat(64)}`;
export const commit = "b".repeat(40);
export const runner: Runner = new ProcessRunner();

const repository = new URL("../../../../", import.meta.url);
const copied = ["infra/catalog/schemas/service-release.schema.json"];
const chart = "infra/charts/platform-apis";

export interface Fixture {
  root: string;
  check(options?: Partial<AppRecordCheck>): Promise<AppRecordReport>;
  remove(): Promise<void>;
}

const withoutGit = () =>
  Object.fromEntries(
    Object.entries(process.env).filter(([name]) => !name.startsWith("GIT_")),
  );

export function record(
  name: string,
  spec: Record<string, unknown> = {},
): string {
  return JSON.stringify(
    {
      apiVersion: "platform.kore.dev/v1alpha1",
      kind: "Service",
      metadata: { name },
      spec: {
        organization: "platform",
        environments: ["local"],
        components: { frontend: {} },
        ...spec,
      },
    },
    null,
    2,
  );
}

export function release(
  name: string,
  spec: Record<string, unknown> = {},
): string {
  return JSON.stringify(
    {
      apiVersion: "platform.kore.dev/v1alpha1",
      kind: "ServiceRelease",
      metadata: { name },
      spec: {
        commit,
        components: { frontend: { digest, attestation } },
        ...spec,
      },
    },
    null,
    2,
  );
}

export async function fixture(
  files: Files,
  { base = {}, origin = true }: { base?: Files; origin?: boolean } = {},
): Promise<Fixture> {
  const root = await mkdtemp(join(tmpdir(), "kore-app-records-"));
  const git = (...args: string[]) =>
    execFileSync(
      "git",
      [
        "-C",
        root,
        "-c",
        "user.name=kore-test",
        "-c",
        "user.email=test@example.com",
        "-c",
        "commit.gpgsign=false",
        ...args,
      ],
      { encoding: "utf8", env: withoutGit() },
    );
  const write = async (path: string, text: string) => {
    await mkdir(dirname(join(root, path)), { recursive: true });
    await writeFile(join(root, path), text);
  };
  git("init", "--quiet");
  for (const path of copied) {
    await write(path, await readFile(new URL(path, repository), "utf8"));
  }
  await cp(new URL(chart, repository), join(root, chart), { recursive: true });
  for (const [path, text] of Object.entries(base)) {
    await write(path, text);
  }
  git("add", "-A");
  git("commit", "--quiet", "-m", "chore: start the checkout");
  if (origin) {
    git("update-ref", "refs/remotes/origin/main", "HEAD");
  }
  for (const [path, text] of Object.entries(files)) {
    await write(path, text);
  }
  return {
    root,
    check: (overrides = {}) =>
      checkAppRecords({
        root,
        environment: "local",
        runner,
        yqVersion: "4.54.2",
        helmVersion: "4.3.1",
        ...overrides,
      }),
    remove: () => rm(root, { recursive: true, force: true }),
  };
}

export const withoutHelm: Runner = {
  run: (command, args, options) =>
    command === "helm"
      ? Promise.reject(
          Object.assign(new Error("spawn helm ENOENT"), { code: "ENOENT" }),
        )
      : runner.run(command, args, options),
};

export const withoutYq: Runner = {
  run: (command, args, options) =>
    command === "yq"
      ? Promise.reject(
          Object.assign(new Error("spawn yq ENOENT"), { code: "ENOENT" }),
        )
      : runner.run(command, args, options),
};
