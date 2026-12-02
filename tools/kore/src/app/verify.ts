import {
  isLocalProvider,
  trustedSigners,
  type Repository,
} from "../config/index.js";
import {
  koreManagesRegistryAuth,
  loadRegistryCa,
  loadRegistryCredential,
  localRegistryReference,
  reachedThroughForward,
  withRegistryClient,
  type LockedImage,
  hostRegistryAddress,
} from "../images/index.js";
import { environmentStatePath, type Runner } from "../runtime/index.js";

export function verifyLockedImageArgs(
  image: LockedImage,
  publicKey?: string,
  registryCaFile?: string,
): string[] {
  return [
    "verify",
    ...(registryCaFile ? ["--registry-cacert", registryCaFile] : []),
    ...(publicKey
      ? ["--insecure-ignore-tlog", "--key", publicKey]
      : [
          "--certificate-identity",
          image.signer,
          "--certificate-oidc-issuer",
          "https://token.actions.githubusercontent.com",
        ]),
    image.reference,
  ];
}

export function localPublicKeyPath(root: string, environment: string): string {
  return environmentStatePath(root, environment, "local-signing.pub");
}

function localPublicKey(
  repository: Repository,
  image: LockedImage,
): string | undefined {
  return isLocalProvider(repository.environment) &&
    image.signer === "local-kore-key"
    ? localPublicKeyPath(repository.root, repository.environment.name)
    : undefined;
}

export function assertTrustedSigner(
  repository: Repository,
  image: LockedImage,
): void {
  if (!trustedSigners(repository).includes(image.signer)) {
    throw new Error(
      `image signer ${image.signer} is not trusted by environment ${repository.environment.name}; its image policy admits only its configured authority (the local key is never trusted by a managed environment). Rebuild or relock the image with that identity`,
    );
  }
}

export async function verifyImage(
  repository: Repository,
  runner: Runner,
  image: LockedImage,
  publicKeyOverride?: string,
): Promise<void> {
  assertTrustedSigner(repository, image);
  const verificationImage = {
    ...image,
    reference: await localRegistryReference(
      repository,
      runner,
      image.reference,
    ),
  };
  const publicKey = publicKeyOverride ?? localPublicKey(repository, image);
  if (
    (!isLocalProvider(repository.environment) &&
      !reachedThroughForward(repository, image.reference)) ||
    !koreManagesRegistryAuth(repository)
  ) {
    await runner.run(
      "cosign",
      verifyLockedImageArgs(verificationImage, publicKey),
      { capture: false },
    );
    return;
  }
  const credential = await loadRegistryCredential(repository, runner, "read");
  const ca = await loadRegistryCa(repository, runner);
  await withRegistryClient(
    credential,
    ca,
    async (client) => {
      await runner.run(
        "cosign",
        verifyLockedImageArgs(verificationImage, publicKey, client.caFile),
        { capture: false, env: { ...process.env, ...client.env } },
      );
    },
    hostRegistryAddress(repository.environment),
  );
}
