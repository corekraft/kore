import {
  alertEmailErrors,
  featureEnabled,
  platformAlertKeepFlag,
  platformPortalFlag,
  type Repository,
} from "../config/index.js";
import type { Runner } from "../runtime/index.js";

type AlertEmail = NonNullable<Repository["environment"]["alertEmail"]>;
type Json = Record<string, unknown>;
interface Live {
  addresses?: string[] | undefined;
  host?: string | undefined;
  port?: number | undefined;
  from?: string | undefined;
}

const fixedError =
  "the alert delivery settings of the live release are not readable or not complete; set the KORE_ALERT_ variables or environment.alertEmail";
const variables = {
  addresses: "KORE_ALERT_EMAIL_ADDRESSES",
  host: "KORE_ALERT_SMTP_HOST",
  port: "KORE_ALERT_SMTP_PORT",
  from: "KORE_ALERT_SMTP_FROM",
} as const;

const isJson = (value: unknown): value is Json =>
  typeof value === "object" && value !== null && !Array.isArray(value);
const text = (value: unknown): string | undefined =>
  typeof value === "string" ? value : undefined;
const objectAt = (parent: Json, key: string): Json =>
  isJson(parent[key]) ? (parent[key] as Json) : {};

function liveFrom(values: Json): Live | undefined {
  const files = objectAt(objectAt(values, "alerting"), "contactpoints.yaml");
  const points: unknown[] = Array.isArray(files["contactPoints"])
    ? files["contactPoints"]
    : [];
  const point = points.find(
    (candidate) =>
      isJson(candidate) && candidate["name"] === "kore-platform-email",
  );
  if (!isJson(point)) {
    return undefined;
  }
  const receiver: unknown = Array.isArray(point["receivers"])
    ? point["receivers"][0]
    : undefined;
  const settings = isJson(receiver) ? objectAt(receiver, "settings") : {};
  const smtp = objectAt(objectAt(values, "grafana.ini"), "smtp");
  const hostAndPort = text(smtp["host"]);
  const cut = hostAndPort?.lastIndexOf(":") ?? -1;
  const hasPort = hostAndPort !== undefined && cut !== -1;
  return {
    addresses: text(settings["addresses"])
      ?.split(";")
      .map((address) => address.trim())
      .filter(Boolean),
    host: hasPort ? hostAndPort.slice(0, cut) : hostAndPort,
    port: hasPort ? Number(hostAndPort.slice(cut + 1)) : undefined,
    from: text(smtp["from_address"]),
  };
}

async function readLive(repository: Repository, runner: Runner) {
  const args = [
    "get",
    "values",
    "grafana",
    "--namespace",
    "observability",
    "--kube-context",
    repository.environment.kubeContext,
    "--output",
    "json",
  ];
  let stdout: string;
  try {
    ({ stdout } = await runner.run("helm", args, { capture: true }));
  } catch (error) {
    if (error instanceof Error && /release: not found/.test(error.message)) {
      return undefined;
    }
    throw new Error(fixedError);
  }
  try {
    const values: unknown = JSON.parse(stdout);
    return isJson(values) ? liveFrom(values) : undefined;
  } catch {
    throw new Error(fixedError);
  }
}

export async function liveAlertEmail(
  repository: Repository,
  runner: Runner,
  env: NodeJS.ProcessEnv = process.env,
): Promise<Repository> {
  const { environment } = repository;
  if (
    !featureEnabled(environment, platformAlertKeepFlag) ||
    !featureEnabled(environment, platformPortalFlag)
  ) {
    return repository;
  }
  const block: AlertEmail = environment.alertEmail ?? {};
  const given = (field: keyof typeof variables) =>
    Boolean(env[variables[field]]) ||
    (field === "addresses"
      ? block.addresses !== undefined
      : block.smtp?.[field] !== undefined);
  const absent = (Object.keys(variables) as (keyof typeof variables)[]).filter(
    (field) => !given(field),
  );
  if (absent.length === 0) {
    return repository;
  }
  const live = await readLive(repository, runner);
  if (live === undefined) {
    return repository;
  }
  const alertEmail: AlertEmail = { ...block, smtp: { ...block.smtp } };
  for (const field of absent) {
    if (field === "addresses") {
      alertEmail.addresses = live.addresses ?? [];
    } else {
      alertEmail.smtp = { ...alertEmail.smtp, [field]: live[field] };
    }
  }
  const filled: Repository = {
    ...repository,
    environment: { ...environment, alertEmail },
  };
  if (alertEmailErrors(filled.environment, env).length > 0) {
    throw new Error(fixedError);
  }
  return filled;
}
