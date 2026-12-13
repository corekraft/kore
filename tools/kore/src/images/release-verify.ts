import { CommandError, type Runner } from "../runtime/index.js";
import { ghcrHost, ghcrOrganization } from "./image-copy-plan.js";
import { integrationFailureOf } from "./release-mark.js";

const oidcIssuer = "https://token.actions.githubusercontent.com";
const digestPattern = /^sha256:[0-9a-f]{64}$/;
const componentNames = ["frontend", "bff"] as const;

type ComponentName = (typeof componentNames)[number];

export interface ReleaseVerdict {
  component: string;
  digest: string;
  ok: boolean;
  line: string;
}

interface ReleaseEntry {
  name: ComponentName;
  digest: string;
  attestation: string | undefined;
  rejected: string[];
}

interface Judged {
  service: string;
  entry: ReleaseEntry;
  subjects: readonly string[];
  file: string;
  runner: Runner;
  checkIntegrationMark: boolean;
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

function entriesOf(manifest: unknown, file: string): [string, ReleaseEntry[]] {
  const metadata = isRecord(manifest) ? manifest["metadata"] : undefined;
  const service = isRecord(metadata) ? metadata["name"] : undefined;
  if (typeof service !== "string" || service === "") {
    throw new Error(
      `${file}: metadata.name must name the service. To fix: give the release file a metadata.name, then rerun kore images verify-release`,
    );
  }
  const spec = isRecord(manifest) ? manifest["spec"] : undefined;
  const components = isRecord(spec) ? spec["components"] : undefined;
  const named = componentNames.filter(
    (name) => isRecord(components) && name in components,
  );
  if (!isRecord(components) || named.length === 0) {
    throw new Error(
      `${file}: spec.components must name frontend, bff or both. To fix: add the components of the release to ${file}, then rerun kore images verify-release`,
    );
  }
  return [service, named.map((name) => entryOf(name, components[name], file))];
}

function entryOf(
  name: ComponentName,
  value: unknown,
  file: string,
): ReleaseEntry {
  const digest = isRecord(value) ? value["digest"] : undefined;
  if (typeof digest !== "string" || !digestPattern.test(digest)) {
    throw new Error(
      `${file}: spec.components.${name}.digest must match ^sha256:[0-9a-f]{64}$. To fix: set the image digest of the component, then rerun kore images verify-release`,
    );
  }
  const attestation = isRecord(value) ? value["attestation"] : undefined;
  const rejected = isRecord(value) ? value["rejected"] : undefined;
  return {
    name,
    digest,
    attestation:
      typeof attestation === "string" && attestation !== ""
        ? attestation
        : undefined,
    rejected: Array.isArray(rejected)
      ? rejected.filter((item): item is string => typeof item === "string")
      : [],
  };
}

function commandCause(error: unknown): string {
  if (!(error instanceof CommandError)) {
    throw error;
  }
  return error.result.stderr.trim() || error.message;
}

function failure(judged: Judged, cause: string): ReleaseVerdict {
  const { service, entry } = judged;
  const component = `${service}/${entry.name}`;
  return {
    component,
    digest: entry.digest,
    ok: false,
    line: `fail ${component} ${entry.digest}: ${cause}`,
  };
}

async function attestationCause(judged: Judged): Promise<string | undefined> {
  const { entry, file, runner } = judged;
  const field = `spec.components.${entry.name}.attestation`;
  if (entry.attestation === undefined) {
    return `missing attestation, ${field} is not set in ${file}. To fix: set it to the ${ghcrHost} reference of the attestation of the digest`;
  }
  try {
    await runner.run("crane", ["digest", entry.attestation]);
    return undefined;
  } catch (error) {
    return `missing attestation, ${entry.attestation} is not readable in the registry: ${commandCause(error)}. To fix: publish the attestation of the digest, or correct ${field} in ${file}`;
  }
}

async function signedBy(judged: Judged): Promise<string | string[]> {
  const { service, entry, subjects, runner } = judged;
  const reference = `${ghcrHost}/${ghcrOrganization}/${service}/${entry.name}@${entry.digest}`;
  const causes: string[] = [];
  for (const subject of subjects) {
    try {
      await runner.run("cosign", [
        "verify",
        "--certificate-identity",
        subject,
        "--certificate-oidc-issuer",
        oidcIssuer,
        reference,
      ]);
      return subject;
    } catch (error) {
      causes.push(
        `bad signature for subject ${subject}: ${commandCause(error)}`,
      );
    }
  }
  return causes;
}

async function judge(judged: Judged): Promise<ReleaseVerdict> {
  const { service, entry, subjects, file } = judged;
  if (entry.rejected.includes(entry.digest)) {
    return failure(
      judged,
      `rejected digest, it is in the rejected list of ${file}. To fix: put the digest of a release that is not rejected in ${file}`,
    );
  }
  if (subjects.length === 0) {
    return failure(
      judged,
      "no trusted subject, trust.subjects is empty for the environment. To fix: set a keyless trust.subjects in the kore-image-policy values of the environment overlay",
    );
  }
  const missing = await attestationCause(judged);
  if (missing !== undefined) {
    return failure(judged, missing);
  }
  const signed = await signedBy(judged);
  if (Array.isArray(signed)) {
    return failure(
      judged,
      `${signed.join("; ")}. To fix: sign the digest with the release workflow, or put the digest of a signed release in ${file}`,
    );
  }
  const marked = judged.checkIntegrationMark
    ? await integrationFailureOf(judged.runner, signed)
    : undefined;
  if (marked !== undefined) {
    return failure(judged, marked);
  }
  const component = `${service}/${entry.name}`;
  return {
    component,
    digest: entry.digest,
    ok: true,
    line: `ok ${component} ${entry.digest} signed by ${signed}`,
  };
}

export async function verifyRelease(
  runner: Runner,
  manifest: unknown,
  subjects: readonly string[],
  file: string,
  checkIntegrationMark = false,
): Promise<ReleaseVerdict[]> {
  const [service, entries] = entriesOf(manifest, file);
  const verdicts: ReleaseVerdict[] = [];
  for (const entry of entries) {
    verdicts.push(
      await judge({
        service,
        entry,
        subjects,
        file,
        runner,
        checkIntegrationMark,
      }),
    );
  }
  return verdicts;
}
