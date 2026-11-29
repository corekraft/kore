// Docs: docs/decisions/0152-one-node-capacity-is-a-declared-budget-that-quotas-enforce-and-memory-favours-the-cluster.md
// The memory eviction floor is read through node-capacity.ts, the one quantity grammar, and checked there.
import type { Environment } from "./types.js";

type Kubelet = NonNullable<NonNullable<Environment["cluster"]>["kubelet"]>;

const prefix = "environment.cluster.kubelet";
const percent = /^(\d+(?:\.\d+)?)%$/;
const memoryQuantity = /^\d+(Ki|Mi|Gi|Ti)$/;
const duration = /^(\d+)(s|m|h)$/;
const durationSeconds: Record<string, number> = { s: 1, m: 60, h: 3600 };

/** A percent from 0 to 100, such as 10% (kubelet's eviction thresholds). */
function isPercent(text: string): boolean {
  const match = percent.exec(text);
  return match !== null && Number(match[1]) <= 100;
}

/** Whether a text is a duration kubelet reads, in seconds, or undefined when it is not one. */
function seconds(text: string): number | undefined {
  const match = duration.exec(text);
  return match
    ? Number(match[1]) * (durationSeconds[match[2] ?? ""] ?? 0)
    : undefined;
}

/** The percent-or-quantity eviction signals, and the percent-only ones. */
function evictionErrors(kubelet: Kubelet): string[] {
  const hard = kubelet.evictionHard ?? {};
  const errors: string[] = [];
  const signals: [keyof typeof hard, boolean][] = [
    ["nodefsAvailable", true],
    ["nodefsInodesFree", false],
    ["imagefsAvailable", true],
    ["imagefsInodesFree", false],
  ];
  for (const [signal, allowsQuantity] of signals) {
    const text = hard[signal];
    if (
      text === undefined ||
      isPercent(text) ||
      (allowsQuantity && memoryQuantity.test(text))
    ) {
      continue;
    }
    const takes = allowsQuantity
      ? "a percent such as 10% or a memory quantity such as 2Gi"
      : "a percent such as 5%";
    errors.push(`${prefix}.evictionHard.${signal} must be ${takes}`);
  }
  return errors;
}

/** The image garbage-collection thresholds: whole percents, low not above high. */
function imageGcErrors(kubelet: Kubelet): string[] {
  const high = kubelet.imageGCHighThresholdPercent;
  const low = kubelet.imageGCLowThresholdPercent;
  const errors: string[] = [];
  const whole = (value: number | undefined): boolean =>
    value === undefined ||
    (Number.isInteger(value) && value >= 0 && value <= 100);
  if (!whole(high)) {
    errors.push(
      `${prefix}.imageGCHighThresholdPercent must be a whole percent from 0 to 100, for example 85`,
    );
  }
  if (!whole(low)) {
    errors.push(
      `${prefix}.imageGCLowThresholdPercent must be a whole percent from 0 to 100, for example 80`,
    );
  }
  if (
    high !== undefined &&
    low !== undefined &&
    whole(high) &&
    whole(low) &&
    low > high
  ) {
    errors.push(
      `${prefix}.imageGCLowThresholdPercent must not exceed imageGCHighThresholdPercent, for example 80 with 85`,
    );
  }
  return errors;
}

/** The graceful-shutdown periods: durations, with the critical-pod period not above the whole one. */
function shutdownErrors(kubelet: Kubelet): string[] {
  const whole = kubelet.shutdownGracePeriod;
  const critical = kubelet.shutdownGracePeriodCriticalPods;
  const errors: string[] = [];
  const example = "a duration such as 10m, 30s or 1h";
  if (whole !== undefined && seconds(whole) === undefined) {
    errors.push(`${prefix}.shutdownGracePeriod must be ${example}`);
  }
  if (critical !== undefined && seconds(critical) === undefined) {
    errors.push(`${prefix}.shutdownGracePeriodCriticalPods must be ${example}`);
  }
  const wholeSeconds = whole === undefined ? undefined : seconds(whole);
  const criticalSeconds =
    critical === undefined ? undefined : seconds(critical);
  if (
    wholeSeconds !== undefined &&
    criticalSeconds !== undefined &&
    criticalSeconds > wholeSeconds
  ) {
    errors.push(
      `${prefix}.shutdownGracePeriodCriticalPods must not exceed shutdownGracePeriod, the whole shutdown period`,
    );
  }
  return errors;
}

/**
 * Errors of the kubelet's eviction, image garbage-collection and graceful-shutdown
 * settings, each naming its field and how to fix it. An overlay that declares none
 * of them reports nothing; an absent setting is judged by the role, not here.
 */
export function kubeletSettingErrors(environment: Environment): string[] {
  const kubelet = environment.cluster?.kubelet;
  if (kubelet === undefined) {
    return [];
  }
  return [
    ...evictionErrors(kubelet),
    ...imageGcErrors(kubelet),
    ...shutdownErrors(kubelet),
  ];
}
