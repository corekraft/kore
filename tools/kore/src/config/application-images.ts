import { featureEnabled, suborgImagePolicyFlag } from "./features.js";
import type { ApplicationImage, Repository } from "./types.js";

export type { ApplicationImage } from "./types.js";

const imagePolicyComponent = "kore-image-policy";

const githubRepository = /^github\.com\/[A-Za-z0-9-]+\/[A-Za-z0-9._-]+$/;

const componentOrder = ["frontend", "bff"];

export interface ApplicationRecord {
  service: string;
  file: string;
  spec: unknown;
  release: unknown;
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const specOf = (manifest: unknown): Record<string, unknown> => {
  const spec = isRecord(manifest) ? manifest.spec : undefined;
  return isRecord(spec) ? spec : {};
};

function digestsOf(release: unknown): string[] {
  const components = specOf(release).components;
  if (!isRecord(components)) {
    return [];
  }
  return componentOrder.flatMap((name) => {
    const component = components[name];
    const digest = isRecord(component) ? component.digest : undefined;
    return typeof digest === "string" ? [digest] : [];
  });
}

export function applicationImagesOf(
  records: readonly ApplicationRecord[],
): ApplicationImage[] {
  return records.flatMap(({ service, file, spec, release }) => {
    const digests = digestsOf(release);
    if (digests.length === 0) {
      return [];
    }
    const repository = specOf(spec).repository;
    return [
      {
        service,
        file,
        ...(typeof repository === "string" ? { repository } : {}),
        digests,
      },
    ];
  });
}

export function applicationImageArgs(
  repository: Pick<Repository, "environment" | "applicationImages">,
  component: string,
): string[] {
  if (
    component !== imagePolicyComponent ||
    !featureEnabled(repository.environment, suborgImagePolicyFlag)
  ) {
    return [];
  }
  const images = (repository.applicationImages ?? []).map(
    ({ service, repository: source, digests }) => ({
      service,
      repository: source,
      digests,
    }),
  );
  return ["--set-json", `applicationImages=${JSON.stringify(images)}`];
}

export function applicationImageErrors(
  repository: Pick<
    Repository,
    "environment" | "imageTrustValues" | "applicationImages"
  >,
): string[] {
  if (!featureEnabled(repository.environment, suborgImagePolicyFlag)) {
    return [];
  }
  const trust = repository.imageTrustValues?.trust;
  return [
    ...(isRecord(trust) && trust.type !== "keyless"
      ? [
          `image trust: ${suborgImagePolicyFlag} needs a keyless trust (the platform workflow identity) in the ${imagePolicyComponent} values overlay of environment ${repository.environment.name}; set trust.type keyless, or turn ${suborgImagePolicyFlag} off`,
        ]
      : []),
    ...(repository.applicationImages ?? []).flatMap(recordErrors),
  ];
}

function recordErrors({ file, repository }: ApplicationImage): string[] {
  if (repository === undefined) {
    return [
      `${file}: ${suborgImagePolicyFlag} admits a record's images only when the platform workflow signed them from the record's repository; set spec.repository (github.com/<owner>/<name>), or turn ${suborgImagePolicyFlag} off`,
    ];
  }
  return githubRepository.test(repository)
    ? []
    : [
        `${file}: repository ${repository} is not github.com/<owner>/<name>; ${suborgImagePolicyFlag} binds an image to the GitHub repository its platform workflow ran in, so set spec.repository to github.com/<owner>/<name>, or turn ${suborgImagePolicyFlag} off`,
      ];
}
