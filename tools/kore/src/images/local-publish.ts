import type { Repository } from "../config/index.js";
import type { Runner } from "../runtime/index.js";
import type { ImageLockEntry } from "./image-lock.js";
import {
  imageDigestFromRegistryHead,
  k3dImagePublishArgs,
} from "./local-image-args.js";
import {
  loadRegistryCredential,
  withSecretsRedacted,
  type RegistryCredential,
} from "./registry-auth.js";
import { loadRegistryCa } from "./registry-tls.js";
import { withRegistryClient, type RegistryClient } from "./registry-client.js";
import {
  hostRegistryAddress,
  verifiedRegistryAddress,
} from "./registry-service.js";

const manifestAccept =
  "application/vnd.oci.image.index.v1+json, application/vnd.docker.distribution.manifest.list.v2+json, application/vnd.oci.image.manifest.v1+json, application/vnd.docker.distribution.manifest.v2+json";

export function requireK3d(
  repository: Repository,
): NonNullable<Repository["environment"]["k3d"]> {
  const { provider, k3d, name } = repository.environment;
  if (provider !== "k3d") {
    throw new Error(
      `provider ${provider} is not a local provider; local images need environment.provider k3d and environment.k3d (ADR 0076)`,
    );
  }
  if (k3d === undefined) {
    throw new Error(
      `environment ${name} is a k3d overlay without environment.k3d settings; add environment.k3d.clusterName`,
    );
  }
  return k3d;
}

export interface PublishSession {
  credential: RegistryCredential;
  ca: string;
  client: RegistryClient;
}

export async function withPublishSession<T>(
  repository: Repository,
  runner: Runner,
  action: (session: PublishSession) => Promise<T>,
): Promise<T> {
  requireK3d(repository);
  const credential = await loadRegistryCredential(repository, runner, "push");
  const ca = await loadRegistryCa(repository, runner);
  return await withRegistryClient(
    credential,
    ca,
    (client) => action({ credential, ca, client }),
    hostRegistryAddress(repository.environment),
  );
}

export async function publishImageCopy(
  repository: Repository,
  runner: Runner,
  copy: { tag: string; address: string; target: string },
  { credential, ca }: Pick<PublishSession, "credential" | "ca">,
): Promise<void> {
  if (!/^[a-z][a-z0-9-]*$/.test(credential.username)) {
    throw new Error(
      `local registry has an invalid username; the push identity must be lowercase letters, digits and hyphens`,
    );
  }
  const k3d = requireK3d(repository);
  const basic = Buffer.from(
    `${credential.username}:${credential.password}`,
  ).toString("base64");
  await withSecretsRedacted([credential.password, basic], () =>
    runner.run(
      "docker",
      k3dImagePublishArgs(
        k3d.clusterName,
        copy.tag,
        copy.address,
        copy.target,
        ca,
      ),
      { capture: true, input: `${basic}\n` },
    ),
  );
}

export function localRepositoryPath(entry: ImageLockEntry): string {
  const separator = entry.image.indexOf("/");
  if (separator < 1) {
    throw new Error("image repository path is unavailable");
  }
  return entry.image.slice(separator + 1).replace(/:[^/:]+$/, "");
}

export async function publishToLocalRegistry(
  repository: Repository,
  runner: Runner,
  entry: ImageLockEntry,
  { imageTag, extraTags = [] }: { imageTag: string; extraTags?: string[] },
  session: Pick<PublishSession, "credential" | "ca">,
): Promise<{ address: string; repositoryPath: string }> {
  const address = await verifiedRegistryAddress(repository, runner);
  const repositoryPath = localRepositoryPath(entry);
  for (const registryTag of [
    imageTag.slice(imageTag.lastIndexOf(":") + 1),
    ...extraTags,
  ]) {
    await publishImageCopy(
      repository,
      runner,
      {
        tag: imageTag,
        address,
        target: `${repositoryPath}:${registryTag}`,
      },
      session,
    );
  }
  return { address, repositoryPath };
}

async function headManifest(
  repositoryPath: string,
  client: Pick<RegistryClient, "address" | "authorization" | "head">,
  tag: string,
): ReturnType<RegistryClient["head"]> {
  const manifestPath = repositoryPath
    .split("/")
    .map(encodeURIComponent)
    .join("/");
  return await client.head(
    `https://${client.address}/v2/${manifestPath}/manifests/${tag}`,
    { Accept: manifestAccept, Authorization: client.authorization },
  );
}

export async function digestIfPublished(
  repositoryPath: string,
  client: Pick<RegistryClient, "address" | "authorization" | "head">,
  tag: string,
): Promise<string | undefined> {
  const manifest = await headManifest(repositoryPath, client, tag);
  return manifest.status === 404
    ? undefined
    : imageDigestFromRegistryHead(
        manifest.status,
        `docker-content-digest: ${manifest.digest}`,
      );
}

export async function publishedDigest(
  repositoryPath: string,
  client: Pick<RegistryClient, "address" | "authorization" | "head">,
  tag = "kore-local",
): Promise<string> {
  const manifest = await headManifest(repositoryPath, client, tag);
  return imageDigestFromRegistryHead(
    manifest.status,
    `docker-content-digest: ${manifest.digest}`,
  );
}
