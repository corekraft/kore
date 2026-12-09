import {
  appImageTrustFlag,
  featureEnabled,
  goldenPathAppImagesFlag,
  goldenPathTemplateAdmissionFlag,
  suborgImagePolicyFlag,
} from "./features.js";
import { isLocalProvider } from "./provider.js";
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

function modeItems(name: string, trust: unknown): string[] {
  const mode = isRecord(trust) ? trust.mode : undefined;
  return mode === "enforce"
    ? []
    : [
        `${name} is ${typeof mode === "string" ? mode : "missing"}: set it to enforce in the ${imagePolicyComponent} values overlay`,
      ];
}

export function goldenPathAppImagesErrors(
  repository: Pick<Repository, "environment" | "imageTrustValues">,
): string[] {
  const { environment, imageTrustValues } = repository;
  if (
    isLocalProvider(environment) ||
    !featureEnabled(environment, goldenPathAppImagesFlag)
  ) {
    return [];
  }
  const templates = imageTrustValues?.templates;
  const unmet = [
    ...[
      suborgImagePolicyFlag,
      appImageTrustFlag,
      goldenPathTemplateAdmissionFlag,
    ]
      .filter((flag) => !featureEnabled(environment, flag))
      .map(
        (flag) =>
          `${flag} is off: run harness flag activate ${flag} --environment ${environment.name} after its live-run outcome is recorded`,
      ),
    ...modeItems("trust.mode", imageTrustValues?.trust),
    ...modeItems(
      "templates.trust.mode",
      isRecord(templates) ? templates.trust : undefined,
    ),
  ];
  return unmet.length === 0
    ? []
    : [
        `${goldenPathAppImagesFlag} is on in environment ${environment.name}, but ${unmet.join("; ")}. Fix each one, or turn ${goldenPathAppImagesFlag} off.`,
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
