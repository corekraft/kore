import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { featureEnabled } from "./features.js";
import type { Environment } from "./types.js";

const serviceFeature = "agent-runtime-service";
const hostList =
  "apps/agent-runtime/src/main/resources/sandbox-egress-hosts.txt";
const hostName = /^([a-z0-9]([a-z0-9-]*[a-z0-9])?\.)+[a-z]+$/;

export async function loadSandboxEgressHosts(
  root: string,
  environment: Pick<Environment, "features">,
): Promise<string[] | undefined> {
  if (!featureEnabled(environment, serviceFeature)) {
    return undefined;
  }
  const file = join(root, hostList);
  const unusable = (problem: string, cause?: unknown) =>
    new Error(
      `${file} ${problem}, and ${serviceFeature} is on, so kore does not know which hosts an agent sandbox may reach. To fix: write one full host name on each line, with no wildcard, address or port, or turn ${serviceFeature} off.`,
      { cause },
    );
  let text: string;
  try {
    text = await readFile(file, "utf8");
  } catch (error) {
    throw unusable(`cannot be read (${String(error)})`, error);
  }
  const hosts = text
    .split("\n")
    .map((line) => line.trim())
    .filter((line) => line !== "");
  if (hosts.length === 0) {
    throw unusable("names no host");
  }
  const refused = hosts.find((host) => !hostName.test(host));
  if (refused !== undefined) {
    throw unusable(`holds "${refused}"`);
  }
  return hosts;
}
