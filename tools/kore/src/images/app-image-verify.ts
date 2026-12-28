import { CommandError, type Runner } from "../runtime/index.js";
import type { AppImageComponent, AppImageService } from "./app-image-lock.js";
import { attestationTypes } from "./registry-copy.js";

export type AppImageVerdict = "ready" | "absent";

type Component = keyof AppImageService["components"];

const componentNames: readonly Component[] = ["frontend", "bff"];
const oidcIssuer = "https://token.actions.githubusercontent.com";
const unknownManifestPattern = /MANIFEST_UNKNOWN|manifest unknown/;
const sourcePattern = /^github\.com\/([A-Za-z0-9-]+\/[A-Za-z0-9._-]+)$/;
const subjectPattern =
  /^https:\/\/github\.com\/corekraft\/kore\/\.github\/workflows\/app-images\.yml@[0-9a-f]{40}$/;

function lockCommand(service: string, entry: AppImageService): string {
  const frontend =
    entry.components.frontend === undefined ? "" : " --frontend sha256:<hex>";
  return `kore images lock --environment <name> --service ${service} --commit <40 hex>${frontend} --bff sha256:<hex> --source <folder>`;
}

interface PresentComponent {
  name: Component;
  component: AppImageComponent;
}

interface ComponentCheck extends PresentComponent {
  runner: Runner;
  service: string;
  entry: AppImageService;
  repositoryName: string;
  subjects: readonly string[];
}

export async function verifyAppImageService(
  runner: Runner,
  service: string,
  entry: AppImageService,
  source: string,
  subjects: readonly string[],
): Promise<AppImageVerdict> {
  const components = presentComponents(entry);
  const missing = await missingComponents(runner, service, components);
  if (missing.length === components.length) {
    return "absent";
  }
  if (missing.length > 0) {
    const listed = missing
      .map(({ name, component }) => `${name} at ${referenceOf(component)}`)
      .join(", ");
    throw new Error(
      `app image service ${service} has ${listed} missing from its registry while the other component is present, so the service is half published and not ready. To fix: publish the service again from a new commit (the version tag may already be applied to ${entry.commit}), then run ${lockCommand(service, entry)} with the new commit and digests`,
    );
  }
  const repositoryName = sourceRepository(service, source);
  refuseSubjects(service, subjects);
  const failures: string[] = [];
  for (const { name, component } of components) {
    failures.push(
      ...(await verifyComponent({
        runner,
        service,
        entry,
        name,
        component,
        repositoryName,
        subjects,
      })),
    );
  }
  if (failures.length > 0) {
    throw new Error(
      `app image service ${service} is not ready, so it cannot be deployed: ${failures.join("; ")}`,
    );
  }
  return "ready";
}

function referenceOf(component: AppImageComponent): string {
  return `${component.repository}@${component.digest}`;
}

function presentComponents(entry: AppImageService): PresentComponent[] {
  return componentNames.flatMap((name) => {
    const component = entry.components[name];
    return component === undefined ? [] : [{ name, component }];
  });
}

async function missingComponents(
  runner: Runner,
  service: string,
  components: readonly PresentComponent[],
): Promise<PresentComponent[]> {
  const missing: PresentComponent[] = [];
  for (const item of components) {
    if (!(await digestPresent(runner, service, item.name, item.component))) {
      missing.push(item);
    }
  }
  return missing;
}

async function digestPresent(
  runner: Runner,
  service: string,
  name: Component,
  component: AppImageComponent,
): Promise<boolean> {
  const reference = referenceOf(component);
  try {
    await runner.run("crane", ["digest", reference]);
    return true;
  } catch (error) {
    if (!(error instanceof CommandError)) {
      throw error;
    }
    if (unknownManifestPattern.test(error.result.stderr)) {
      return false;
    }
    throw new Error(
      `could not read ${reference} for app image service ${service} ${name}: ${error.message}. To fix: check that the registry at ${component.repository} is reachable and readable, then rerun the check`,
      { cause: error },
    );
  }
}

function sourceRepository(service: string, source: string): string {
  const repository = sourcePattern.exec(source)?.[1];
  if (repository === undefined) {
    throw new Error(
      `app image service ${service} has the source ${source}, which is not github.com/<owner>/<name>, so its workflow identity cannot be checked. To fix: give the source repository of the Service record as github.com/<owner>/<name>, then rerun the check`,
    );
  }
  return repository;
}

function refuseSubjects(service: string, subjects: readonly string[]): void {
  if (subjects.length === 0) {
    throw new Error(
      `app image service ${service} has no trusted subject, so no signature can be checked. To fix: name the platform image workflow at its 40 hex commit as the trusted subject, then rerun the check`,
    );
  }
  for (const subject of subjects) {
    if (!subjectPattern.test(subject)) {
      throw new Error(
        `app image service ${service} trusts ${subject}, which is not the platform image workflow at a 40 hex commit (https://github.com/corekraft/kore/.github/workflows/app-images.yml@<40 hex>). A release.yaml, a branch, a short commit and another repository are refused. To fix: trust only that workflow at the commit it was released from, then rerun the check`,
      );
    }
  }
}

async function verifyComponent(check: ComponentCheck): Promise<string[]> {
  const failures: string[] = [];
  for (const subject of check.subjects) {
    const subjectFailures = await verifyAgainst(check, subject);
    if (subjectFailures.length === 0) {
      return [];
    }
    failures.push(...subjectFailures);
  }
  return failures;
}

async function verifyAgainst(
  check: ComponentCheck,
  subject: string,
): Promise<string[]> {
  const { runner, service, entry, name, component, repositoryName } = check;
  const reference = referenceOf(component);
  const flags = [
    "--certificate-identity",
    subject,
    "--certificate-oidc-issuer",
    oidcIssuer,
    "--certificate-github-workflow-repository",
    repositoryName,
    "--certificate-github-workflow-sha",
    entry.commit,
  ];
  const signature = {
    label: "signature",
    args: ["verify", ...flags, reference],
    fix: `if the cosign output above is a network or registry-auth error, correct it and run ${lockCommand(service, entry)} again with the same commit and digests; otherwise publish the service again from a new commit so the platform workflow signs its new digests, then run ${lockCommand(service, entry)} with the new commit and digests`,
  };
  const attestations = attestationTypes.map((type) => ({
    label: `attestation ${type}`,
    args: ["verify-attestation", "--type", type, ...flags, reference],
    fix: `if the cosign output above is a network or registry-auth error, correct it and run ${lockCommand(service, entry)} again with the same commit and digests; otherwise publish the service again from a new commit so the platform workflow records ${type} for its new digests, then run ${lockCommand(service, entry)} with the new commit and digests`,
  }));
  const failures: string[] = [];
  for (const { label, args, fix } of [signature, ...attestations]) {
    try {
      await runner.run("cosign", args);
    } catch (error) {
      if (!(error instanceof CommandError)) {
        throw error;
      }
      failures.push(
        `app image service ${service} ${name} (${reference}) failed the ${label} check for subject ${subject}: ${error.result.stderr.trim() || error.message}. To fix: ${fix}`,
      );
    }
  }
  return failures;
}
