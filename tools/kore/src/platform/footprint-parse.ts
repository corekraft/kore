export interface ContainerUsage {
  cpuMillicores: number;
  memoryMiB: number;
}

const memoryUnits: Record<string, number> = {
  B: 1 / 1024 ** 2,
  KiB: 1 / 1024,
  MiB: 1,
  GiB: 1024,
};

export function parseContainerStats(stdout: string): ContainerUsage {
  let parsed: unknown;
  try {
    parsed = JSON.parse(stdout);
  } catch {
    throw new Error("docker stats output is not valid JSON");
  }
  if (!isRecord(parsed)) {
    throw new Error("docker stats output is not valid JSON");
  }
  const cpuPerc = stringField(parsed["CPUPerc"]);
  const cpu = /^(\d+(?:\.\d+)?)%$/.exec(cpuPerc ?? "");
  if (!cpu) {
    throw new Error(`unreadable CPUPerc ${JSON.stringify(cpuPerc)}`);
  }
  return {
    cpuMillicores: Math.round(Number(cpu[1]) * 10),
    memoryMiB: memoryInUseMiB(stringField(parsed["MemUsage"])),
  };
}

const stringField = (value: unknown): string | undefined =>
  typeof value === "string" ? value : undefined;

function memoryInUseMiB(memUsage: string | undefined): number {
  const memory = /^(\d+(?:\.\d+)?)([A-Za-z]+) \//.exec(memUsage ?? "");
  const factor = memory ? memoryUnits[memory[2] ?? ""] : undefined;
  if (!memory || factor === undefined) {
    throw new Error(`unreadable MemUsage ${JSON.stringify(memUsage)}`);
  }
  return Math.round(Number(memory[1]) * factor * 10) / 10;
}

export function parseVmMemoryInUseMiB(stdout: string): number {
  const rows = stdout.split("\n").filter((row) => row.trim() !== "");
  if (rows.length === 0) {
    throw new Error(
      "unreadable Docker VM memory in use: docker stats listed no containers",
    );
  }
  return rows.reduce((total, row) => {
    let stats: unknown;
    try {
      stats = JSON.parse(row);
    } catch {
      throw new Error("docker stats output is not valid JSON");
    }
    if (!isRecord(stats)) {
      throw new Error("docker stats output is not valid JSON");
    }
    return total + memoryInUseMiB(stringField(stats["MemUsage"]));
  }, 0);
}

export function parseSwapTotalMiB(stdout: string): number {
  const total = /total = (\d+(?:\.\d+)?)([MG])/.exec(stdout);
  if (!total) {
    throw new Error(
      `unreadable swap usage report ${JSON.stringify(stdout.trim())}`,
    );
  }
  return Number(total[1]) * (total[2] === "G" ? 1024 : 1);
}

export function parseLinuxSwapMiB(meminfo: string): {
  totalMiB: number;
  usedMiB: number;
} {
  const total = /^SwapTotal:\s+(\d+)\s*kB/m.exec(meminfo);
  const free = /^SwapFree:\s+(\d+)\s*kB/m.exec(meminfo);
  if (!total || !free) {
    throw new Error(
      `unreadable host swap report ${JSON.stringify(meminfo.trim())}`,
    );
  }
  return {
    totalMiB: Math.round(Number(total[1]) / 1024),
    usedMiB: Math.round((Number(total[1]) - Number(free[1])) / 1024),
  };
}

export function parseSwapUsedMiB(stdout: string): number {
  const used = /used = (\d+(?:\.\d+)?)([MG])/.exec(stdout);
  if (!used) {
    throw new Error(
      `unreadable swap usage report ${JSON.stringify(stdout.trim())}`,
    );
  }
  return Number(used[1]) * (used[2] === "G" ? 1024 : 1);
}

interface ContainerState {
  lastState?: { terminated?: { reason?: string; finishedAt?: string } };
}

interface PodListing {
  items?: {
    metadata?: { namespace?: string; name?: string };
    status?: {
      containerStatuses?: ContainerState[];
      initContainerStatuses?: ContainerState[];
    };
  }[];
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

function isPodListing(value: unknown): value is PodListing {
  if (!isRecord(value)) {
    return false;
  }
  const items = value["items"];
  if (items === undefined) {
    return true;
  }
  return Array.isArray(items) && items.every(isRecord);
}

export function parseOomKilledPods(stdout: string, sinceMs: number): string[] {
  let parsed: unknown;
  try {
    parsed = JSON.parse(stdout);
  } catch {
    throw new Error("kubectl pod list output is not valid JSON");
  }
  if (!isPodListing(parsed)) {
    throw new Error("kubectl pod list output is not a pod list");
  }
  const listing = parsed;
  const pods = new Set<string>();
  for (const item of listing.items ?? []) {
    const name = `${item.metadata?.namespace ?? ""}/${item.metadata?.name ?? ""}`;
    const containers = [
      ...(item.status?.containerStatuses ?? []),
      ...(item.status?.initContainerStatuses ?? []),
    ];
    if (oomKilledSince(containers, name, sinceMs)) {
      pods.add(name);
    }
  }
  return [...pods].sort();
}

function oomKilledSince(
  containers: ContainerState[],
  name: string,
  sinceMs: number,
): boolean {
  return containers.some((container) => {
    const terminated = container.lastState?.terminated;
    if (terminated?.reason !== "OOMKilled") {
      return false;
    }
    const finished = Date.parse(terminated.finishedAt ?? "");
    if (Number.isNaN(finished)) {
      throw new Error(`unreadable finishedAt for ${name}`);
    }
    return finished >= sinceMs;
  });
}

export function parseVmMemoryMiB(stdout: string): number {
  const bytes = Number(stdout.trim());
  if (!Number.isFinite(bytes) || bytes <= 0 || stdout.trim() === "") {
    throw new Error(
      `unreadable Docker VM memory ${JSON.stringify(stdout.trim())}`,
    );
  }
  return Math.round(bytes / 1024 ** 2);
}
