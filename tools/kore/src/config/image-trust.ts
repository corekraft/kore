import { applicationImageErrors } from "./application-images.js";
import { enrollmentExemptionErrors } from "./enrollment.js";
import {
  appDeliveryFlag,
  featureEnabled,
  goldenPathTemplateAdmissionFlag,
} from "./features.js";
import { platformSubjectError } from "./platform-subject.js";
import { registryPlan } from "./registry-address.js";
import type { Repository } from "./types.js";

export const imagePolicyComponent = "kore-image-policy";

const githubIssuer = "https://token.actions.githubusercontent.com";
const exactReleaseSubject =
  /^https:\/\/github\.com\/corekraft\/kore\/\.github\/workflows\/release\.yaml@refs\/tags\/v\d+\.\d+\.\d+(?:-[A-Za-z0-9.]+)?$/;
const forbidden = ["subjectRegExp", "issuerRegExp", "subjectRegexp"];

type Trust = Record<string, unknown>;

const isTrust = (value: unknown): value is Trust =>
  typeof value === "object" && value !== null;

const isText = (value: unknown): value is string =>
  typeof value === "string" && value.trim() !== "";

const platformWorkflowPath = "/.github/workflows/app-images.yml";

const isReleaseSubject = (subject: unknown): boolean =>
  typeof subject === "string" && exactReleaseSubject.test(subject);

function subjectError(
  subject: unknown,
  setting: string,
  platformOn: boolean,
): string | undefined {
  if (isReleaseSubject(subject)) {
    return undefined;
  }
  if (
    platformOn &&
    typeof subject === "string" &&
    subject.includes(platformWorkflowPath)
  ) {
    const reason = platformSubjectError(subject);
    return reason === undefined ? undefined : `${setting}: ${reason}`;
  }
  return `${setting}: subject ${String(subject)} must be the exact corekraft/kore release workflow on a release tag (https://github.com/corekraft/kore/.github/workflows/release.yaml@refs/tags/vX.Y.Z); wildcards, branches, and pull requests are not allowed`;
}

function keylessErrors(
  trust: Trust,
  setting = "image trust",
  platformOn = false,
): string[] {
  const subjects = Array.isArray(trust.subjects) ? trust.subjects : [];
  return [
    ...(trust.issuer === githubIssuer
      ? []
      : [`${setting}: keyless issuer must be ${githubIssuer}`]),
    ...(subjects.length
      ? []
      : [
          `${setting}: keyless needs at least one exact subject (the release workflow identity)`,
        ]),
    ...subjects.flatMap((s) => {
      const error = subjectError(s, setting, platformOn);
      return error === undefined ? [] : [error];
    }),
    ...(subjects.length && !subjects.some(isReleaseSubject)
      ? [
          `${setting}: keyless needs a release workflow subject (the exact release workflow on a release tag, https://github.com/corekraft/kore/.github/workflows/release.yaml@refs/tags/vX.Y.Z) in subjects; add it. A platform workflow subject is not the release identity, so a list with only platform subjects leaves Policy Controller no identity to render`,
        ]
      : []),
    ...(trust.keyRef === undefined
      ? []
      : [`${setting}: keyless authority must not also set keyRef`]),
  ];
}

function keyErrors(trust: Trust, repository: Repository): string[] {
  const ref = trust.keyRef as Record<string, unknown> | undefined;
  const controllerNamespace = repository.catalog.components?.find(
    (c) => c.name === "policy-controller",
  )?.namespace;
  return [
    ...(isText(ref?.namespace) &&
    controllerNamespace !== undefined &&
    ref.namespace !== controllerNamespace
      ? [
          `image trust: keyRef.namespace must be ${controllerNamespace}, the policy-controller namespace; Policy Controller cannot read key Secrets elsewhere. Publish a public-key-only Secret there (the local signer does this) and reference it`,
        ]
      : []),
    ...(isText(ref?.name) && isText(ref?.namespace)
      ? []
      : [
          "image trust: key authority needs keyRef.name and keyRef.namespace (the public key Secret)",
        ]),
    ...(trust.issuer !== undefined || trust.subjects !== undefined
      ? [
          "image trust: key authority must not also set keyless issuer or subjects",
        ]
      : []),
  ];
}

const globPattern = (glob: string): RegExp =>
  new RegExp(
    `^${glob
      .split("**")
      .map((part) =>
        part
          .split("*")
          .map((s) => s.replace(/[.+?^${}()|[\]\\]/g, "\\$&"))
          .join("[^/]*"),
      )
      .join(".*")}$`,
  );

function canonical(image: string): string {
  const head = image.split("/")[0] ?? "";
  return image.includes("/") && /[.:]|^localhost$/.test(head)
    ? image
    : `docker.io/${image.includes("/") ? image : `library/${image}`}`;
}

export function registryGlob(repository: Repository): string {
  return `${registryPlan(repository.environment).address}/**`;
}

function imageErrors(trust: Trust, repository: Repository): string[] {
  if (trust.images !== undefined) {
    return [
      "image trust: images is derived from registry.address; remove it from the values overlay so the address is written once",
    ];
  }
  if (!parseableAddress(repository)) {
    return [];
  }
  const glob = registryGlob(repository);
  const pattern = globPattern(glob);
  return (repository.seeds?.seeds ?? [])
    .map((s) => canonical(s.image))
    .filter((seed) => pattern.test(seed))
    .map(
      (seed) =>
        `image trust: registry.address glob ${glob} covers seed ${seed}; seeds stay out of scope until they are rolled to signed internal digests`,
    );
}

function parseableAddress(repository: Repository): boolean {
  try {
    registryPlan(repository.environment);
    return true;
  } catch {
    return false;
  }
}

const templateSetting = "templates.trust";

function templateTrustErrors(repository: Repository): string[] {
  if (
    !featureEnabled(repository.environment, goldenPathTemplateAdmissionFlag)
  ) {
    return [];
  }
  const templates = repository.imageTrustValues?.["templates"];
  const template = isTrust(templates) ? templates["trust"] : undefined;
  if (!isTrust(template)) {
    return [
      `${templateSetting}: ${goldenPathTemplateAdmissionFlag} needs its own keyless trust setting, ${templateSetting}, in the ${imagePolicyComponent} values overlay of environment ${repository.environment.name}. The kore-template-images policy renders only under a keyless authority, because the templates are signed keylessly by the release. Add type keyless, issuer, subjects and mode, or turn the flag off`,
    ];
  }
  if (template.type !== "keyless") {
    return [
      `${templateSetting}: type must be keyless (the kore-template-images policy is signed keylessly by the release)`,
    ];
  }
  return [
    ...forbidden
      .filter((name) => name in template)
      .map(
        (name) =>
          `${templateSetting}: ${name} is not allowed (regexp identities admit other workflows or branches); list exact subjects`,
      ),
    ...(template.mode === "warn" || template.mode === "enforce"
      ? []
      : [`${templateSetting}: mode must be warn or enforce`]),
    ...keylessErrors(template, templateSetting),
  ];
}

export function imageTrustErrors(repository: Repository): string[] {
  return [
    ...enrollmentExemptionErrors(repository),
    ...trustValueErrors(repository),
    ...templateTrustErrors(repository),
    ...applicationImageErrors(repository),
  ];
}

export const localSigner = "local-kore-key";

export function trustedSigners(repository: Repository): string[] {
  const trust = repository.imageTrustValues?.trust as Trust | undefined;
  if (trust?.type === "key") {
    return [localSigner];
  }
  return trust?.type === "keyless" && Array.isArray(trust.subjects)
    ? trust.subjects.filter(isText)
    : [];
}

function trustValueErrors(repository: Repository): string[] {
  const hasComponent = repository.catalog.components?.some(
    (c) => c.name === imagePolicyComponent,
  );
  if (!hasComponent) {
    return [];
  }
  const trust = repository.imageTrustValues?.trust as Trust | undefined;
  if (!trust || typeof trust !== "object") {
    return [
      `image trust authority is required: set trust in the ${imagePolicyComponent} values overlay of environment ${repository.environment.name} (type: key or keyless)`,
    ];
  }
  const regexps = forbidden
    .filter((name) => name in trust)
    .map(
      (name) =>
        `image trust: ${name} is not allowed (regexp identities admit other workflows or branches); list exact subjects`,
    );
  if (trust.type !== "key" && trust.type !== "keyless") {
    return [...regexps, "image trust: type must be key or keyless"];
  }
  return [
    ...regexps,
    ...(trust.type === "key" && repository.environment.provider === "managed"
      ? [
          `image trust: managed environment ${repository.environment.name} must use a keyless authority; a key authority is the local signing key and is never trusted outside the local profile`,
        ]
      : []),
    ...(trust.mode === "warn" || trust.mode === "enforce"
      ? []
      : [
          "image trust: mode must be warn or enforce (new environments start at warn; audit before enforce)",
        ]),
    ...(trust.type === "keyless"
      ? keylessErrors(
          trust,
          "image trust",
          featureEnabled(repository.environment, appDeliveryFlag),
        )
      : keyErrors(trust, repository)),
    ...imageErrors(trust, repository),
  ];
}

export function noMatchPolicy(repository: Repository): "warn" | "deny" {
  const trust = repository.imageTrustValues?.trust as Trust | undefined;
  return trust?.mode === "warn" ? "warn" : "deny";
}
