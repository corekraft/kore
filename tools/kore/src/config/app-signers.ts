import { platformSubjectError } from "./platform-subject.js";
import type { Repository } from "./types.js";

export const localEnvironment = "local";

const appSignersSetting = "appSigners";
const appSignerFields = ["type", "issuer", "subjects"];
const githubIssuer = "https://token.actions.githubusercontent.com";

type Block = Record<string, unknown>;

const isBlock = (value: unknown): value is Block =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const isText = (value: unknown): value is string =>
  typeof value === "string" && value.trim() !== "";

function signerOf(block: unknown): Block | undefined {
  if (!isBlock(block)) {
    return undefined;
  }
  const signer = block["trust"];
  return isBlock(signer) ? signer : undefined;
}

export function appSignerErrors(repository: Repository): string[] {
  const block = repository.imageTrustValues?.[appSignersSetting];
  if (block === undefined) {
    return [];
  }
  const { name } = repository.environment;
  if (name !== localEnvironment) {
    return [
      `${appSignersSetting}: only the local environment reads it, so it is refused in ${name}. To fix: remove ${appSignersSetting} from the image-policy values of ${name}; that environment trusts its own trust.appSubjects`,
    ];
  }
  const signer = signerOf(block);
  if (!isBlock(block) || signer === undefined) {
    return [
      `${appSignersSetting}: needs a trust block with type keyless, issuer and subjects`,
    ];
  }
  return [
    ...(Object.keys(block).every((key) => key === "trust")
      ? []
      : [
          `${appSignersSetting}: only the trust block is allowed; remove the other keys`,
        ]),
    ...(Object.keys(signer).every((key) => appSignerFields.includes(key))
      ? []
      : [
          `${appSignersSetting}.trust: only type, issuer and subjects are allowed; remove the others`,
        ]),
    ...(signer["type"] === "keyless"
      ? []
      : [
          `${appSignersSetting}.trust: type must be keyless (the app signers are named by their workflow identity)`,
        ]),
    ...(signer["issuer"] === githubIssuer
      ? []
      : [`${appSignersSetting}.trust: issuer must be ${githubIssuer}`]),
    ...appSignerSubjectErrors(signer["subjects"]),
  ];
}

function appSignerSubjectErrors(subjects: unknown): string[] {
  if (!Array.isArray(subjects) || subjects.length === 0) {
    return [
      `${appSignersSetting}.trust: subjects must list the app images workflow at its exact 40 hex commit`,
    ];
  }
  return subjects.flatMap((subject) => {
    const reason = platformSubjectError(subject);
    return reason === undefined
      ? []
      : [`${appSignersSetting}.trust: ${reason}`];
  });
}

export function appSubjectsSetting(environmentName: string): string {
  return environmentName === localEnvironment
    ? `${appSignersSetting}.trust.subjects`
    : "trust.appSubjects";
}

export function localAppSubjects(repository: Repository): string[] {
  const signer = signerOf(repository.imageTrustValues?.[appSignersSetting]);
  return signer?.["type"] === "keyless" && Array.isArray(signer["subjects"])
    ? signer["subjects"].filter(isText)
    : [];
}
