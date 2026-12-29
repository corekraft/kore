import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { parseAllDocuments } from "yaml";
import type { Component, Repository } from "../../src/config/index.js";
import { helmTemplateArgs } from "../../src/platform/index.js";
import { withAbsoluteChart } from "../../src/testing/index.js";

const run = promisify(execFile);

export const digest = `sha256:${"a".repeat(64)}`;

export interface Manifest {
  kind: string;
  metadata: { name: string };
  spec?: unknown;
}

export function component(repository: Repository, name: string): Component {
  const found = repository.catalog.components.find((c) => c.name === name);
  if (!found) {
    throw new Error(
      `No component named ${name}. Add it to infra/catalog/components.yaml.`,
    );
  }
  return found;
}

export function withService(repository: Repository): Repository {
  return withFlag(repository, true);
}

export function withoutService(repository: Repository): Repository {
  return withFlag(repository, false);
}

function withFlag(repository: Repository, on: boolean): Repository {
  return {
    ...repository,
    environment: {
      ...repository.environment,
      features: {
        ...repository.environment.features,
        "agent-runtime-service": on,
      },
    },
  };
}

export async function rendered(
  repository: Repository,
  name: string,
  ...args: string[]
): Promise<Manifest[]> {
  const target = component(repository, name);
  const { stdout } = await run(
    "helm",
    [
      ...withAbsoluteChart(
        repository,
        target,
        helmTemplateArgs(repository, target),
      ),
      ...args,
    ],
    { cwd: repository.root },
  );
  return parseAllDocuments(stdout)
    .map((document) => document.toJS() as Manifest | null)
    .filter((manifest): manifest is Manifest => manifest !== null);
}
