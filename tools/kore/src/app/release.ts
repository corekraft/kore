import { isAbsolute, relative, resolve } from "node:path";
import {
  absolute,
  isLocalProvider,
  platformPlan,
  registryPlan,
  type Repository,
  internalGateway,
} from "../config/index.js";
import type { LockedImage } from "../images/index.js";

function valuesFilePath(repository: Repository, path: string): string {
  if (isAbsolute(path)) {
    throw new Error(
      `application values path is absolute: ${path}; use a path relative to the repository root, or remove the entry`,
    );
  }
  const resolved = resolve(repository.root, path);
  const inner = relative(repository.root, resolved);
  if (inner.startsWith("..") || isAbsolute(inner)) {
    throw new Error(
      `application values path leaves the repository root: ${path}; use a path inside the repository, or remove the entry`,
    );
  }
  return absolute(repository, path);
}

export function releaseArgs(
  repository: Repository,
  name: string,
  release: string,
  chartPath: string,
  extras: {
    image?: LockedImage;
    secretVersion?: string;
    values?: string[];
  } = {},
): string[] {
  const { image, secretVersion, values } = extras;
  const args = [
    "upgrade",
    "--install",
    release,
    chartPath,
    ...(values ?? []).flatMap((path) => [
      "--values",
      valuesFilePath(repository, path),
    ]),
    "--namespace",
    name,
    "--kube-context",
    repository.environment.kubeContext,
    "--wait",
    "--timeout",
    "10m",
    "--rollback-on-failure",
    "--set-string",
    `platform.gateway.name=${internalGateway(repository.environment).name}`,
    "--set-string",
    `platform.gateway.namespace=${internalGateway(repository.environment).namespace}`,
    "--set-string",
    `platform.gateway.hostname=${platformPlan(repository.environment).domain}`,
    "--set-string",
    `platform.registry.address=${registryPlan(repository.environment).address}`,
    "--set-string",
    `platform.secretStore=${repository.environment.secrets.storeName}`,
    "--set-string",
    `platform.otlpEndpoint=${repository.environment.telemetry.otlpEndpoint}`,
  ];
  if (secretVersion) {
    args.push("--set-string", `secretVersion=${secretVersion}`);
  }
  if (image) {
    args.push(...imageReleaseArgs(repository, name, image));
  }
  if (image && isLocalProvider(repository.environment)) {
    args.push(...localImagePullPolicyArgs());
  }
  return args;
}

export function imageReleaseArgs(
  _repository: Repository,
  _name: string,
  image: LockedImage,
): string[] {
  const separator = image.reference.lastIndexOf("@");
  if (separator < 1) {
    throw new Error("locked image reference must include a digest");
  }
  return [
    "--set-string",
    `image.repository=${image.reference.slice(0, separator)}`,
    "--set-string",
    `image.digest=${image.digest}`,
  ];
}

export function localImagePullPolicyArgs(): string[] {
  return ["--set-string", "image.pullPolicy=Never"];
}
