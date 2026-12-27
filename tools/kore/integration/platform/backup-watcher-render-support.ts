import { execFileSync } from "node:child_process";
import type { Repository } from "../../src/config/index.js";
import { helmTemplateArgs } from "../../src/platform/index.js";
import { withAbsoluteChart } from "../../src/testing/index.js";
import {
  copyFacts,
  vpsRepository,
} from "../contracts/secrets/backup-copy-support.js";

export function renderWatcherChart(
  repository: Repository,
  extra: string[] = [],
): string {
  const component = repository.catalog.components.find(
    (c) => c.name === "kore-platform-config",
  )!;
  return execFileSync(
    "helm",
    withAbsoluteChart(repository, component, [
      ...helmTemplateArgs(repository, component),
      ...extra,
    ]),
    { cwd: repository.root, encoding: "utf8" },
  );
}

export function documentsOf<T>(text: string): T[] {
  const json = execFileSync("yq", ["-o=json", "-I=0", "."], {
    input: text,
    encoding: "utf8",
  });
  return json
    .split("\n")
    .filter((line) => line.trim() !== "" && line !== "null")
    .map((line): T => JSON.parse(line) as T);
}

export async function withWatcherFlags(
  database: boolean,
  hook: boolean | undefined,
): Promise<Repository> {
  const base = await vpsRepository(database, copyFacts);
  const features: Record<string, boolean> = {
    ...base.environment.features,
  };
  if (hook === undefined) {
    delete features["backup-request-hook"];
  } else {
    features["backup-request-hook"] = hook;
  }
  return { ...base, environment: { ...base.environment, features } };
}
