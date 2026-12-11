import {
  alertEmailErrors,
  featureEnabled,
  platformAlertKeepFlag,
  type Repository,
} from "../config/index.js";
import {
  CommandError,
  CommandTimeoutError,
  type Runner,
} from "../runtime/index.js";

type AlertEmail = NonNullable<Repository["environment"]["alertEmail"]>;
type Json = Record<string, unknown>;
interface Live {
  addresses?: string[] | undefined;
  host?: string | undefined;
  port?: number | undefined;
  from?: string | undefined;
}

type Field = "addresses" | "host" | "port" | "from";

const fixedError =
  "the alert delivery settings of the live release are not readable or not complete; set the KORE_ALERT_ variables or environment.alertEmail";
const helmMissingError =
  "the helm program is not installed or not on PATH; install helm, then rerun";
const timeoutError =
  "helm get values grafana timed out; check that the cluster answers, then rerun";
const badContextError =
  "the kube context of the environment is not usable; check kubeContext of the environment, then rerun";
const notJsonError =
  "helm returned output that is not JSON; rerun once helm prints JSON";
const unclassifiedError = (name: string) =>
  `helm get values grafana failed with error class ${name}; check that helm runs and the cluster answers, then rerun`;
const badContextPattern =
  /context .* does not exist|unreachable|no such host|connection refused/i;
const variables: Record<Field, string> = {
  addresses: "KORE_ALERT_EMAIL_ADDRESSES",
  host: "KORE_ALERT_SMTP_HOST",
  port: "KORE_ALERT_SMTP_PORT",
  from: "KORE_ALERT_SMTP_FROM",
};
const fields: Field[] = ["addresses", "host", "port", "from"];

const isJson = (value: unknown): value is Json =>
  typeof value === "object" && value !== null && !Array.isArray(value);
const text = (value: unknown): string | undefined =>
  typeof value === "string" ? value : undefined;
const objectAt = (parent: Json, key: string): Json => {
  const value = parent[key];
  return isJson(value) ? value : {};
};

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

function failureText(error: unknown): string {
  if (error instanceof CommandTimeoutError) {
    return timeoutError;
  }
  if (!(error instanceof Error)) {
    return fixedError;
  }
  if ("code" in error && error.code === "ENOENT") {
    return helmMissingError;
  }
  const stderr = error instanceof CommandError ? error.result.stderr : "";
  return badContextPattern.test(`${error.message}\n${stderr}`)
    ? badContextError
    : unclassifiedError(error.name);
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
    throw new Error(failureText(error));
  }
  let values: unknown;
  try {
    values = JSON.parse(stdout);
  } catch {
    throw new Error(notJsonError);
  }
  return isJson(values) ? liveFrom(values) : undefined;
}

export async function liveAlertEmail(
  repository: Repository,
  runner: Runner,
  env: NodeJS.ProcessEnv = process.env,
): Promise<Repository> {
  const { environment } = repository;
  if (!featureEnabled(environment, platformAlertKeepFlag)) {
    return repository;
  }
  const block: AlertEmail = environment.alertEmail ?? {};
  const given = (field: Field) =>
    Boolean(env[variables[field]]) ||
    (field === "addresses"
      ? block.addresses !== undefined
      : block.smtp?.[field] !== undefined);
  const absent = fields.filter((field) => !given(field));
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
