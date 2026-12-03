import { renderSizing, type SizingQuota } from "./app-sizing.js";
import { capacityFit, type Amount } from "./capacity-fit.js";
import { committedFraction, nodeBudget } from "./node-capacity.js";
import { cpuMillis, formatCpu, formatMemory, memoryMiB } from "./quantity.js";
import type { Environment } from "./types.js";

const platform = "platform";

const dnsLabel = /^[a-z0-9]([-a-z0-9]{0,61}[a-z0-9])?$/;

export interface ComponentRequests {
  component: string;
  cpu: string | undefined;
  memory: string | undefined;
  memoryLimit?: string | undefined;
  ephemeralStorage?: string | undefined;
  minReplicas?: number | undefined;
  maxReplicas?: number | undefined;
}

export interface ServiceFacts {
  file: string;
  name: string;
  organization: string | undefined;
  allowFrom: readonly string[];
  requests: readonly ComponentRequests[];
}

export interface SuborgFacts {
  name: string;
  file: string;
  quota: { cpu: string; memory: string } | undefined;
  pods?: number | undefined;
  storage?: string | undefined;
}

export interface CrossFileRulesInput {
  environment: Environment;
  organizationsDirectory: string;
  services: readonly ServiceFacts[];
  suborgs: readonly SuborgFacts[];
  sizing?: boolean;
}

export interface CrossFileRulesReport {
  errors: string[];
  warnings: string[];
}

interface Grant {
  suborg: string;
  service: string;
}

function parseGrant(entry: string): Grant | undefined {
  const parts = entry.split("/");
  if (parts.length !== 2) {
    return undefined;
  }
  const [suborg, service] = parts as [string, string];
  return dnsLabel.test(suborg) && dnsLabel.test(service)
    ? { suborg, service }
    : undefined;
}

function quotaAmount(quota: {
  cpu: string;
  memory: string;
}): Amount | undefined {
  const cpu = cpuMillis(quota.cpu);
  const memory = memoryMiB(quota.memory);
  return cpu === undefined || memory === undefined
    ? undefined
    : { cpuMillis: cpu, memoryMiB: memory };
}

function sizingQuotaOf(suborg: SuborgFacts): SizingQuota | undefined {
  const amount =
    suborg.quota === undefined ? undefined : quotaAmount(suborg.quota);
  const ephemeral =
    suborg.storage === undefined ? undefined : memoryMiB(suborg.storage);
  if (
    amount === undefined ||
    ephemeral === undefined ||
    suborg.pods === undefined
  ) {
    return undefined;
  }
  return {
    name: suborg.name,
    file: suborg.file,
    cpuMillis: amount.cpuMillis,
    memoryMiB: amount.memoryMiB,
    ephemeralMiB: ephemeral,
    pods: suborg.pods,
  };
}

function requestFormErrors(service: ServiceFacts): string[] {
  const errors: string[] = [];
  for (const { component, cpu, memory } of service.requests) {
    const base = `${service.file}.spec.components.${component}.resources.requests`;
    if (cpu !== undefined && cpuMillis(cpu) === undefined) {
      errors.push(`${base}.cpu: must be a CPU quantity such as 500m or 1`);
    }
    if (memory !== undefined && memoryMiB(memory) === undefined) {
      errors.push(
        `${base}.memory: must be a memory quantity such as 512Mi or 1Gi`,
      );
    }
  }
  return errors;
}

function quotaFitErrors(service: ServiceFacts, suborg: SuborgFacts): string[] {
  if (suborg.quota === undefined) {
    return [];
  }
  const quota = quotaAmount(suborg.quota);
  if (quota === undefined) {
    return [];
  }
  let cpu = 0;
  let memory = 0;
  for (const request of service.requests) {
    const requestCpu = request.cpu === undefined ? 0 : cpuMillis(request.cpu);
    const requestMemory =
      request.memory === undefined ? 0 : memoryMiB(request.memory);
    if (requestCpu === undefined || requestMemory === undefined) {
      return [];
    }
    cpu += requestCpu;
    memory += requestMemory;
  }
  const over: string[] = [];
  if (cpu > quota.cpuMillis) {
    over.push(
      `cpu ${formatCpu(cpu)} requested, quota ${formatCpu(quota.cpuMillis)}`,
    );
  }
  if (memory > quota.memoryMiB) {
    over.push(
      `memory ${formatMemory(memory)} requested, quota ${formatMemory(quota.memoryMiB)}`,
    );
  }
  return over.length === 0
    ? []
    : [
        `${service.file}.spec.components: the requests of ${service.name} exceed the quota of suborg ${suborg.name}: ${over.join("; ")}; lower the components' resources.requests or raise spec.quota in ${suborg.file}`,
      ];
}

const namedService = (services: readonly ServiceFacts[], name: string) =>
  services.find(
    (service) => service.name === name && service.organization !== undefined,
  );

function malformedGrantError(
  entry: string,
  path: string,
  services: readonly ServiceFacts[],
): string {
  if (!entry.includes("/") && dnsLabel.test(entry)) {
    const holder = namedService(services, entry);
    const example =
      holder === undefined
        ? ""
        : `, for example "${holder.organization ?? ""}/${entry}"`;
    return `${path}: "${entry}" does not name its grantee's suborg: write it as <suborg>/<service>${example}`;
  }
  return `${path}: "${entry}" must name its grantee as <suborg>/<service>, both DNS labels`;
}

function grantErrors(
  service: ServiceFacts,
  services: readonly ServiceFacts[],
  environment: string,
): string[] {
  const path = `${service.file}.spec.allowFrom`;
  const own =
    service.organization === undefined
      ? undefined
      : `${service.organization}/${service.name}`;
  const errors: string[] = [];
  for (const entry of service.allowFrom) {
    const grant = parseGrant(entry);
    if (grant === undefined) {
      errors.push(malformedGrantError(entry, path, services));
      continue;
    }
    if (entry === own) {
      errors.push(
        `${path}: "${entry}" is this service: a service may not grant itself access; remove the entry`,
      );
      continue;
    }
    const exists = services.some(
      (candidate) =>
        candidate.organization === grant.suborg &&
        candidate.name === grant.service,
    );
    if (exists) {
      continue;
    }
    const elsewhere = namedService(services, grant.service);
    const hint =
      elsewhere === undefined
        ? ""
        : `, or write the suborg the service is in, which is ${elsewhere.organization}/${grant.service}`;
    errors.push(
      `${path}: "${entry}" is not a service of environment ${environment} in suborg ${grant.suborg}: a grant needs an existing service there; remove the entry if the service was removed${hint}`,
    );
  }
  return errors;
}

function organizationErrors(
  service: ServiceFacts,
  suborgs: ReadonlySet<string>,
  environment: string,
  organizationsDirectory: string,
): string[] {
  const organization = service.organization;
  if (
    organization === undefined ||
    organization === platform ||
    suborgs.has(organization)
  ) {
    return [];
  }
  return [
    `${service.file}.spec.organization: "${organization}" is not a suborg of environment ${environment}: create ${organizationsDirectory}/${organization}.json, or name an existing suborg (platform is the tenant root)`,
  ];
}

function capacityReport(input: CrossFileRulesInput): CrossFileRulesReport {
  const { environment, organizationsDirectory } = input;
  const quotas = input.suborgs
    .map((suborg) =>
      suborg.quota === undefined ? undefined : quotaAmount(suborg.quota),
    )
    .filter((amount): amount is Amount => amount !== undefined);
  if (quotas.length === 0) {
    return { errors: [], warnings: [] };
  }
  const budget = nodeBudget(environment);
  const fraction = committedFraction(environment);
  const fit = capacityFit({ quotas, budget, committedFraction: fraction });
  const name = environment.name;
  if (fit.status === "unjudged") {
    const missing = fit.missing;
    return {
      errors: [],
      warnings: [
        `${organizationsDirectory}: the suborg quotas are not checked against the capacity of environment ${name}: ${missing.join(", ")} ${missing.length === 1 ? "is" : "are"} not declared (ADR 0152), so the sum is not judged`,
      ],
    };
  }
  if (fit.status === "over") {
    const nodes = budget.judged ? budget.nodes : 0;
    const parts = fit.over.map((over) => {
      const format = over.dimension === "cpu" ? formatCpu : formatMemory;
      return `${over.dimension} ${format(over.requested)} against ${format(over.allowed)}`;
    });
    const who = fit.platformSubtracted
      ? "the suborg quotas and the platform's requests"
      : "the suborg quotas";
    return {
      errors: [
        `${organizationsDirectory}: ${who} together exceed what environment ${name} can commit: ${parts.join("; ")} (allocatable × ${nodes} ${nodes === 1 ? "node" : "nodes"} × committedFraction ${fraction}); lower a suborg's spec.quota or declare more capacity (ADR 0152)`,
      ],
      warnings: [],
    };
  }
  return {
    errors: [],
    warnings: fit.platformSubtracted
      ? []
      : [
          `${organizationsDirectory}: the suborg quotas fit the committed share of environment ${name}'s capacity, but the platform's pod requests are not yet subtracted, so the capacity budget is not fully judged (ADR 0152)`,
        ],
  };
}

export function crossFileRules(
  input: CrossFileRulesInput,
): CrossFileRulesReport {
  const { environment, organizationsDirectory, services, suborgs } = input;
  const suborgNames = new Set(suborgs.map((suborg) => suborg.name));
  const suborgByName = new Map(suborgs.map((suborg) => [suborg.name, suborg]));
  const errors: string[] = [];
  for (const service of services) {
    errors.push(...requestFormErrors(service));
    errors.push(
      ...organizationErrors(
        service,
        suborgNames,
        environment.name,
        organizationsDirectory,
      ),
    );
    const suborg =
      service.organization === undefined
        ? undefined
        : suborgByName.get(service.organization);
    if (input.sizing === true) {
      const quota = suborg === undefined ? undefined : sizingQuotaOf(suborg);
      errors.push(...renderSizing(service, quota).errors);
    } else if (suborg !== undefined) {
      errors.push(...quotaFitErrors(service, suborg));
    }
    errors.push(...grantErrors(service, services, environment.name));
  }
  const capacity = capacityReport(input);
  return {
    errors: [...errors, ...capacity.errors],
    warnings: capacity.warnings,
  };
}
