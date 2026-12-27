import { join } from "node:path";
import { exists } from "./files.js";
import { loadJSON } from "./overlay-files.js";
import type { Repository } from "./types.js";

export const hostPortTablePath = "infra/hosts/vps/port-table.yaml";

const gatewayComponent = "kore-platform-config";
const gatewayServiceType = ["gateway", "service", "type"];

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
  flag?: string;
}

const nodePortSettings: NodePortSetting[] = [
  {
    component: "kore-platform-config",
    path: ["externalGateway", "service", "nodePort"],
    service: "kore-gateway-external",
  },
  {
    component: "kore-platform-config",
    path: ["externalGateway", "service", "httpsNodePort"],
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
    flag: "platform-dns-host-address",
  },
];

function settingApplies(
  features: Record<string, boolean> | undefined,
  setting: NodePortSetting,
): boolean {
  return setting.flag === undefined || features?.[setting.flag] === true;
}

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
        `${setting.component}: ${key} ${shown} in ${valuesPath} is not published for ${setting.service} in ${hostPortTablePath}; publish it in the table, then rerun the check; no host run publishes the table now, because kore-vps expired`,
      ];
}

function describeType(type: unknown): string {
  return typeof type === "string" ? type : JSON.stringify(type);
}

async function gatewayTypeErrors(
  root: string,
  valuesPath: string,
): Promise<string[]> {
  const file = join(root, valuesPath);
  if (!(await exists(file))) {
    return [];
  }
  const type = valueAt(await loadJSON<unknown>(file), gatewayServiceType);
  if (type === undefined || type === null || type === "NodePort") {
    return [];
  }
  const shown = describeType(type);
  return [
    `kore-platform-config: gateway.service.type is ${shown} in ${valuesPath}, but host-published-ports needs NodePort for kore-gateway, whose node ports ${hostPortTablePath} publishes; set gateway.service.type to NodePort`,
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
      `${hostPortTablePath} does not exist; host-published-ports needs the host's port table. Restore ${hostPortTablePath}, or set host-published-ports to false in the vps overlay`,
    ];
  }
  const { publish = [] } = await loadJSON<PortTable>(tablePath);
  const checks = await Promise.all(
    nodePortSettings
      .filter((setting) => settingApplies(environment.features, setting))
      .flatMap((setting) =>
        (environment.componentValues?.[setting.component] ?? []).map((path) =>
          unpublishedPortErrors(root, path, setting, publish),
        ),
      ),
  );
  const typeChecks = await Promise.all(
    (environment.componentValues?.[gatewayComponent] ?? []).map((path) =>
      gatewayTypeErrors(root, path),
    ),
  );
  return [...checks.flat(), ...typeChecks.flat()];
}
