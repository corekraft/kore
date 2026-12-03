import { cpuMillis, formatCpu, formatMemory, memoryMiB } from "./quantity.js";

interface Amounts {
  cpuMillis: number;
  memoryMiB: number;
  pods: number;
  storageMiB: number;
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

function amountsOf(quota: unknown): Amounts | undefined {
  if (!isRecord(quota) || !isRecord(quota.requests)) {
    return undefined;
  }
  const { cpu, memory } = quota.requests;
  const { pods, storage } = quota;
  if (
    typeof cpu !== "string" ||
    typeof memory !== "string" ||
    typeof storage !== "string" ||
    typeof pods !== "number"
  ) {
    return undefined;
  }
  const cpuAmount = cpuMillis(cpu);
  const memoryAmount = memoryMiB(memory);
  const storageAmount = memoryMiB(storage);
  return cpuAmount === undefined ||
    memoryAmount === undefined ||
    storageAmount === undefined
    ? undefined
    : {
        cpuMillis: cpuAmount,
        memoryMiB: memoryAmount,
        pods,
        storageMiB: storageAmount,
      };
}

function over(
  name: string,
  requested: number,
  limit: number,
  show: (amount: number) => string,
): string | undefined {
  return requested > limit
    ? `${name} ${show(requested)} requested, quota ${show(limit)}`
    : undefined;
}

const count = (amount: number): string => String(amount);

export function previewQuotaErrors(file: string, manifest: unknown): string[] {
  if (!isRecord(manifest) || !isRecord(manifest.spec)) {
    return [];
  }
  const quota = amountsOf(manifest.spec.quota);
  const preview = amountsOf(manifest.spec.preview);
  if (quota === undefined || preview === undefined) {
    return [];
  }
  const exceeded = [
    over("cpu", preview.cpuMillis, quota.cpuMillis, formatCpu),
    over("memory", preview.memoryMiB, quota.memoryMiB, formatMemory),
    over("pods", preview.pods, quota.pods, count),
    over("storage", preview.storageMiB, quota.storageMiB, formatMemory),
  ].filter((text): text is string => text !== undefined);
  if (exceeded.length === 0) {
    return [];
  }
  const name = String(
    isRecord(manifest.metadata) ? manifest.metadata.name : "",
  );
  return [
    `${file}.spec.preview: the preview exceeds the quota of suborg ${name}: ${exceeded.join("; ")}; lower spec.preview or raise spec.quota`,
  ];
}
