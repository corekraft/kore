import { join } from "node:path";
import { exists } from "./files.js";
import { loadJSON } from "./overlay-files.js";
import type { Repository } from "./types.js";

export const hostPortTablePath = "infra/hosts/vps/port-table.yaml";

interface PublishRule {
  service: string;
  nodePort: number;
}

interface PortTable {
  publish?: PublishRule[];
}

interface NodePortSetting {
  component: string;
  path: readonly string[];
  service: string;
}

const nodePortSettings: NodePortSetting[] = [
  {
    component: "kore-platform-config",
    path: ["externalGateway", "service", "nodePort"],
    service: "kore-gateway-external",
  },
  {
    component: "kore-platform-config",
    path: ["gateway", "service", "nodePort"],
    service: "kore-gateway",
  },
  {
    component: "kore-platform-dns",
    path: ["service", "nodePort"],
    service: "platform-dns",
  },
];

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function valueAt(source: unknown, path: readonly string[]): unknown {
  return path.reduce<unknown>(
    (node, key) => (isRecord(node) ? node[key] : undefined),
    source,
  );
}

async function unpublishedPortErrors(
  root: string,
  valuesPath: string,
  setting: NodePortSetting,
  publish: PublishRule[],
): Promise<string[]> {
  const file = join(root, valuesPath);
  if (!(await exists(file))) {
    return [];
  }
  const nodePort = valueAt(await loadJSON<unknown>(file), setting.path);
  if (nodePort === undefined || nodePort === null) {
    return [];
  }
  const key = setting.path.join(".");
  const listed = publish.some(
    (rule) =>
      rule.service === setting.service && rule.nodePort === Number(nodePort),
  );
  const shown =
    typeof nodePort === "string" || typeof nodePort === "number"
      ? String(nodePort)
      : JSON.stringify(nodePort);
  return listed
    ? []
    : [
        `${setting.component}: ${key} ${shown} in ${valuesPath} is not published for ${setting.service} in ${hostPortTablePath}; publish it in the table, then run mise run vps-apply to publish the host's facts`,
      ];
}

export async function hostPortTableErrors(
  repository: Repository,
): Promise<string[]> {
  const { environment, root } = repository;
  if (environment.features?.["host-published-ports"] !== true) {
    return [];
  }
  const tablePath = join(root, hostPortTablePath);
  if (!(await exists(tablePath))) {
    return [
      `${hostPortTablePath} does not exist; host-published-ports needs the host's port table`,
    ];
  }
  const { publish = [] } = await loadJSON<PortTable>(tablePath);
  const checks = await Promise.all(
    nodePortSettings.flatMap((setting) =>
      (environment.componentValues?.[setting.component] ?? []).map((path) =>
        unpublishedPortErrors(root, path, setting, publish),
      ),
    ),
  );
  return checks.flat();
}
