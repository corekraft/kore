import { execFile } from "node:child_process";
import { join } from "node:path";
import { promisify } from "node:util";
import {
  type Environment,
  type Repository,
  nodeCount,
} from "../config/index.js";
import { yamlDocuments } from "./upstream.live.js";
import { rolloutProblems } from "./rollout-feasibility.js";

const run = promisify(execFile);

const frontendImage = `ghcr.io/corekraft/kore/static-frontend-template@sha256:${"a".repeat(64)}`;
const bffImage = `ghcr.io/corekraft/kore/kotlin-bff-template@sha256:${"b".repeat(64)}`;

export async function renderGoldenPathWorkload(
  repository: Repository,
): Promise<unknown[]> {
  const { stdout } = await run("helm", [
    "template",
    "golden-path-workload",
    join(repository.root, "infra/charts/golden-path-workload"),
    "--set",
    "service=auth",
    "--set",
    `frontend.image=${frontendImage}`,
    "--set",
    `bff.image=${bffImage}`,
    "--set",
    "safetyDefaults=true",
  ]);
  return yamlDocuments(stdout);
}

export async function goldenPathFeasibility(
  environment: Environment,
  render: () => Promise<unknown[]>,
): Promise<string[]> {
  const manifests = await render();
  return rolloutProblems(manifests, nodeCount(environment));
}
