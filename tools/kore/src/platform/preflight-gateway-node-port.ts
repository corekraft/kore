import { readFile } from "node:fs/promises";
import { join } from "node:path";
import type { Repository } from "../config/index.js";
import type { MissingPrerequisite } from "./preflight-message.js";

const COMPONENT = "kore-platform-config";
const NAME = "internal Gateway node port";
const KEY = "gateway.service.nodePort";
const FIX =
  "turn host-published-ports on in the vps overlay through harness flag activate after its recorded outcome, or remove gateway.service.nodePort from the values file, then rerun the preflight";

function nodePortOf(source: unknown): unknown {
  const gateway = (source as { gateway?: { service?: { nodePort?: unknown } } })
    ?.gateway;
  return gateway?.service?.nodePort;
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
    const nodePort = nodePortOf(
      JSON.parse(await readFile(join(repository.root, file), "utf8")),
    );
    if (nodePort !== undefined && nodePort !== null) {
      problems.push({
        name: NAME,
        problem: `${KEY} is ${JSON.stringify(nodePort)} in ${file}, and host-published-ports is not on, so the node port would be open on the public interface with no host firewall drop`,
        fix: FIX,
      });
    }
  }
  return problems;
}
