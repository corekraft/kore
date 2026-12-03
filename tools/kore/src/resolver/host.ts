import { Resolver } from "node:dns/promises";
import { readFile } from "node:fs/promises";
import { createInterface } from "node:readline/promises";
import type { ResolverHost } from "./resolver.js";

const probeTimeoutMs = 2000;

export async function readResolverFile(
  path: string,
): Promise<string | undefined> {
  try {
    return await readFile(path, "utf8");
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") {
      return undefined;
    }
    throw error;
  }
}

export async function probeDns(
  name: string,
  server: { address: string; port: number },
): Promise<string[]> {
  const resolver = new Resolver({ timeout: probeTimeoutMs, tries: 1 });
  resolver.setServers([`${server.address}:${server.port}`]);
  return await resolver.resolve4(name);
}

async function askOnTerminal(question: string): Promise<boolean> {
  const readline = createInterface({
    input: process.stdin,
    output: process.stderr,
  });
  try {
    return /^y(es)?$/i.test((await readline.question(question)).trim());
  } finally {
    readline.close();
  }
}

export function terminalConfirm(
  isTerminal: boolean,
): ((question: string) => Promise<boolean>) | undefined {
  return isTerminal ? askOnTerminal : undefined;
}

export function systemResolverHost(): ResolverHost {
  return { read: readResolverFile, probe: probeDns };
}
