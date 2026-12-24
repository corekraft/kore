import { readFile } from "node:fs/promises";
import { join } from "node:path";

const serviceFlag = "agent-runtime.substrate";
const hostList =
  "apps/agent-runtime/src/main/resources/sandbox-egress-hosts.txt";

export async function loadSandboxEgressHosts(
  root: string,
  environmentName: string,
): Promise<string[] | undefined> {
  const state = join(
    root,
    "infra/environments",
    environmentName,
    "flags/agent-runtime.json",
  );
  if (!(await serviceFlagOn(state))) {
    return undefined;
  }
  return await readHosts(join(root, hostList), state);
}

async function serviceFlagOn(state: string): Promise<boolean> {
  try {
    const { flags } = JSON.parse(await readFile(state, "utf8")) as {
      flags?: Record<string, unknown>;
    };
    return flags?.[serviceFlag] === true;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") {
      return false;
    }
    throw new Error(
      `${state} does not tell whether ${serviceFlag} is on (${String(error)}), so kore does not know which hosts an agent sandbox may reach. To fix: make the file readable JSON with a "flags" object.`,
      { cause: error },
    );
  }
}

async function readHosts(file: string, state: string): Promise<string[]> {
  const unusable = (problem: string, cause?: unknown) =>
    new Error(
      `${file} ${problem}, and ${serviceFlag} is on in ${state}, so the egress gateway would let no host out. To fix: write each host that an agent sandbox needs on its own line, or turn ${serviceFlag} off.`,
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
  return hosts;
}
