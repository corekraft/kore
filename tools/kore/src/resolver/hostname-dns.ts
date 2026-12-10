import type { ResolverHost } from "./resolver.js";

export type DnsFact =
  | { hostname: string; state: "answering"; addresses: string[] }
  | { hostname: string; state: "absent" };

const absentErrorCodes = new Set(["ENOTFOUND", "ENODATA"]);

function errorCode(error: unknown): string | undefined {
  return error instanceof Error &&
    "code" in error &&
    typeof error.code === "string"
    ? error.code
    : undefined;
}

export async function hostnameDns(
  host: Pick<ResolverHost, "probe">,
  server: { address: string; port: number },
  hostname: string,
): Promise<DnsFact> {
  let addresses: string[];
  try {
    addresses = await host.probe(hostname, server);
  } catch (error) {
    const code = errorCode(error);
    if (code !== undefined && absentErrorCodes.has(code)) {
      return { hostname, state: "absent" };
    }
    throw error;
  }
  return addresses.length > 0
    ? { hostname, state: "answering", addresses }
    : { hostname, state: "absent" };
}
