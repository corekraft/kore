import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { type Repository } from "../../src/config/index.js";
import { helmTemplateArgs } from "../../src/platform/index.js";
import { withAbsoluteChart } from "../../src/testing/index.js";

export function render(
  repository: Repository,
  extraArgs: string[] = [],
): string {
  const component = repository.catalog.components.find(
    (c) => c.name === "kore-platform-config",
  )!;
  return execFileSync(
    "helm",
    withAbsoluteChart(repository, component, [
      ...helmTemplateArgs(repository, component),
      ...extraArgs,
    ]),
    { cwd: repository.root, encoding: "utf8" },
  );
}

export function documentNamed(
  output: string,
  kind: string,
  name: string,
): string | undefined {
  return output
    .split(/^---$/m)
    .find(
      (document) =>
        new RegExp(`^kind: ${kind}$`, "m").test(document) &&
        new RegExp(`^  name: ${name}$`, "m").test(document),
    );
}

export interface ServicePort {
  name?: string;
  port: number;
  nodePort?: number;
}

export function overlayPorts(output: string): ServicePort[] {
  const block = /\n\s+ports:\n((?:\s+(?:- )?\w+: [^\n]+\n)+)/.exec(output);
  assert.ok(block, "the overlay declares ports");
  return block[1]!
    .split(/^\s+- /m)
    .filter((entry) => entry.trim() !== "")
    .map((entry) => {
      const field = (key: string) =>
        new RegExp(`(?:^|\\s)${key}: (\\S+)`).exec(`\n${entry}`)?.[1];
      const name = field("name");
      const nodePort = field("nodePort");
      return {
        ...(name === undefined ? {} : { name }),
        port: Number(field("port")),
        ...(nodePort === undefined ? {} : { nodePort: Number(nodePort) }),
      };
    });
}

export function generatedPorts(
  gatewayClass: string,
  port: number,
  databasePort?: number,
): ServicePort[] {
  const database =
    databasePort === undefined
      ? []
      : [
          {
            name:
              gatewayClass === "agentgateway"
                ? `listener-${databasePort}`
                : "postgres",
            port: databasePort,
          },
        ];
  return gatewayClass === "agentgateway"
    ? [{ name: `listener-${port}`, port }, ...database]
    : [
        { name: "status-port", port: 15021 },
        { name: "https", port },
        ...database,
      ];
}

export function merge(generated: ServicePort[], overlay: ServicePort[]) {
  const merged = generated.map((p) => ({ ...p }));
  for (const entry of overlay) {
    const match = merged.find((p) => p.port === entry.port);
    if (match) {
      Object.assign(match, entry);
    } else {
      merged.push({ ...entry });
    }
  }
  return merged;
}
