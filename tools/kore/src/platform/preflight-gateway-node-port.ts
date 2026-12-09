import { readFile } from "node:fs/promises";
import { join } from "node:path";
import type { Repository } from "../config/index.js";
import type { MissingPrerequisite } from "./preflight-message.js";

const COMPONENT = "kore-platform-config";
const NAME = "internal Gateway node port";
const KEY = "gateway.hostPublished.nodePort";
const FIX =
  "turn host-published-ports on in the vps overlay through harness flag activate after its recorded outcome, or remove gateway.hostPublished.nodePort from the values file, then rerun the preflight";

function nodePortOf(source: unknown): unknown {
  const gateway = (
    source as { gateway?: { hostPublished?: { nodePort?: unknown } } } | null
  )?.gateway;
  return gateway?.hostPublished?.nodePort;
}

type Read = { nodePort: unknown } | MissingPrerequisite;

async function readNodePort(root: string, file: string): Promise<Read> {
  const unreadable = (why: string): MissingPrerequisite => ({
    name: NAME,
    problem: `the values file ${file} ${why}, so the preflight cannot tell whether ${KEY} is set`,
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
    return { nodePort: nodePortOf(JSON.parse(text)) };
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
    const read = await readNodePort(repository.root, file);
    if ("problem" in read) {
      problems.push(read);
    } else if (read.nodePort !== undefined && read.nodePort !== null) {
      problems.push({
        name: NAME,
        problem: `${KEY} is ${JSON.stringify(read.nodePort)} in ${file}, and host-published-ports is not on, so the node port would be open on the public interface with no host firewall drop`,
        fix: FIX,
      });
    }
  }
  return problems;
}
