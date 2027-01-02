import { execFile } from "node:child_process";
import { join } from "node:path";
import { promisify } from "node:util";
import {
  componentValues,
  featureHelmArgs,
  findRoot,
  loadRepository,
  platformHelmArgs,
} from "../../src/config/index.js";

const run = promisify(execFile);

export const flagOn = ["--set", "features.lanes-token-scopes=true"];

export async function renderOverlay(
  name: string,
  chart: string,
  sets: string[] = [],
): Promise<string> {
  const repository = await loadRepository(name);
  const component = repository.catalog.components.find(
    (candidate) => candidate.name === "kore-platform-keycloak",
  )!;
  const valuesArgs = componentValues(repository, component).flatMap((file) => [
    "--values",
    join(repository.root, file),
  ]);
  const { stdout } = await run("helm", [
    "template",
    component.name,
    chart,
    "--namespace",
    component.namespace,
    ...valuesArgs,
    ...featureHelmArgs(repository.environment),
    ...platformHelmArgs(repository.environment, component.name),
    ...sets,
  ]);
  return stdout;
}

export const chartPath = async (): Promise<string> =>
  join(await findRoot(), "infra/charts/platform-keycloak");

export async function render(set: string[] = []): Promise<string> {
  return renderOverlay("local", await chartPath(), set);
}

export const renderWith = (agentClients: object): Promise<string> =>
  render(["--set-json", `agentClients=${JSON.stringify(agentClients)}`]);

export const renderWithTestClients = (agentClients: object): Promise<string> =>
  render([...flagOn, "--set-json", `agentClients=${JSON.stringify(agentClients)}`]);

const isPersonClient = (part: string): boolean =>
  /^  name: kore-lanes-person$/m.test(part);

export const clientDocuments = (rendered: string): string[] =>
  rendered
    .split(/^---$/m)
    .filter((part) => /^kind: Client$/m.test(part) && !isPersonClient(part));

export const documentsOf = (rendered: string, kind: string): string[] =>
  rendered
    .split(/^---$/m)
    .filter((part) => new RegExp(`^kind: ${kind}$`, "m").test(part))
    .filter((part) => !isPersonClient(part));

export const fieldOf = (document: string, field: string): string | undefined =>
  new RegExp(`^[ \\t]+${field}: (.+)$`, "m").exec(document)?.[1]?.trim();

export const objectNameOf = (document: string): string | undefined =>
  new RegExp(`^  name: (.+)$`, "m").exec(document)?.[1]?.trim();
