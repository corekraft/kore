import { readFile } from "node:fs/promises";
import { join } from "node:path";
import type { Repository } from "../config/index.js";
import type { MissingPrerequisite } from "./preflight-message.js";

const COMPONENT = "kore-platform-config";
const NAME = "internal Gateway node port";

interface Setting {
  key: string;
  path: readonly string[];
  refused: (value: unknown) => boolean;
}

const isSet = (value: unknown) => value !== undefined && value !== null;

const settings: Setting[] = [
  {
    key: "gateway.hostPublished.nodePort",
    path: ["gateway", "hostPublished", "nodePort"],
    refused: isSet,
  },
  {
    key: "gateway.service.nodePort",
    path: ["gateway", "service", "nodePort"],
    refused: isSet,
  },
  {
    key: "gateway.service.type",
    path: ["gateway", "service", "type"],
    refused: (value) => value === "NodePort",
  },
];

function fixFor(key: string): string {
  return `turn host-published-ports on in the vps overlay through harness flag activate after its recorded outcome, or remove ${key} from the values file, then rerun the preflight`;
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

type Read = { source: unknown } | MissingPrerequisite;

async function readValues(root: string, file: string): Promise<Read> {
  const unreadable = (why: string): MissingPrerequisite => ({
    name: NAME,
    problem: `the values file ${file} ${why}, so the preflight cannot tell whether the internal Gateway node port is set`,
    fix: `restore ${file} as a JSON object in the kore-platform-config values, then rerun the preflight`,
  });
  let text: string;
  try {
    text = await readFile(join(root, file), "utf8");
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") {
      return unreadable("does not exist");
    }
    throw error;
  }
  try {
    return { source: JSON.parse(text) };
  } catch (error) {
    if (error instanceof SyntaxError) {
      return unreadable(`is not valid JSON (${error.message})`);
    }
    throw error;
  }
}

export async function gatewayNodePortProblems(
  repository: Repository,
): Promise<MissingPrerequisite[]> {
  if (repository.environment.features?.["host-published-ports"] === true) {
    return [];
  }
  const files = repository.environment.componentValues?.[COMPONENT] ?? [];
  const problems: MissingPrerequisite[] = [];
  for (const file of files) {
    const read = await readValues(repository.root, file);
    if ("problem" in read) {
      problems.push(read);
      continue;
    }
    for (const setting of settings) {
      const value = valueAt(read.source, setting.path);
      if (setting.refused(value)) {
        problems.push({
          name: NAME,
          problem: `${setting.key} is ${JSON.stringify(value)} in ${file}, and host-published-ports is not on, so the internal Gateway Service would open a node port on the public interface with no host firewall drop`,
          fix: fixFor(setting.key),
        });
      }
    }
  }
  return problems;
}
