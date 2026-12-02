import { isIP } from "node:net";

export interface LoadRoute {
  path: string;
  status: number;
}

export interface LoadTarget {
  hostname: string;
  port: number;
  caRoot: string;
  requestsPerRoute: number;
  concurrency: number;
  address?: string;
}

export function resolveArgs(target: LoadTarget): string[] {
  const { hostname, port, address = "127.0.0.1" } = target;
  return isIP(address) === 0
    ? ["--connect-to", `${hostname}:${port}:${address}:${port}`]
    : ["--resolve", `${hostname}:${port}:${address}`];
}

export function loadArgs(target: LoadTarget, path: string): string[] {
  const { hostname, port, caRoot, requestsPerRoute, concurrency } = target;
  return [
    "--silent",
    "--show-error",
    "--output",
    "/dev/null",
    "--write-out",
    "%{http_code}\\n",
    "--connect-timeout",
    "5",
    "--max-time",
    "60",
    "--cacert",
    `${caRoot}/rootCA.pem`,
    ...resolveArgs(target),
    "--parallel",
    "--parallel-max",
    String(concurrency),
    `https://${hostname}:${port}${path}#[1-${requestsPerRoute}]`,
  ];
}

export function countRound(
  route: LoadRoute,
  stdout: string,
  sent: number,
): number {
  const statuses = stdout
    .split("\n")
    .map((line) => line.trim())
    .filter((line) => line !== "")
    .map(Number);
  const wrong = statuses.filter((status) => status !== route.status);
  if (wrong.length > 0) {
    throw new Error(
      `route ${route.path} answered ${wrong[0]} for ${wrong.length} of ${sent} requests, expected ${route.status}`,
    );
  }
  if (statuses.length !== sent) {
    throw new Error(
      `route ${route.path} completed ${statuses.length} of ${sent} requests`,
    );
  }
  return statuses.length;
}
