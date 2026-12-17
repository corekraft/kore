import { createHash } from "node:crypto";
import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import type { Repository } from "../config/index.js";
import { withSecretsRedacted } from "../images/index.js";
import type { Runner } from "../runtime/index.js";
import {
  assertCurrentCertificate,
  controllerCertificatePath,
} from "./app-secret-certificate.js";

export interface AppSecretWrite {
  service: string;
  entry: string;
  name: string;
  value: string;
}

export interface AppSecretResult {
  secretPath: string;
  secretSha256: string;
  sealedPath: string;
  sealedSha256: string;
}

interface StdinCall {
  command: string;
  args: string[];
  input: string;
}

const secretNamePattern = /^[a-z0-9]([-a-z0-9]*[a-z0-9])?$/;
const sealedNamespace = "external";

function checkEntry(entry: string, prefix: string): void {
  if (!entry.startsWith(prefix)) {
    throw new Error(
      `the entry ${JSON.stringify(entry)} must sit under the path of its own Service, ${prefix}; rename the entry to start with ${prefix}`,
    );
  }
  const parts = entry.slice(prefix.length).split("/");
  if (parts.some((part) => part === "" || part === "." || part === "..")) {
    throw new Error(
      `the entry ${JSON.stringify(entry)} must name a secret below ${prefix} with no empty, "." or ".." part; drop that part`,
    );
  }
}

function checkWrite(repository: Repository, write: AppSecretWrite): void {
  const { service, entry, name, value } = write;
  if (value === "") {
    throw new Error(
      "the value read from stdin is empty: pipe a non-empty value on stdin, for example printf '%s' \"$VALUE\" | kore app-secret ..., or drop the empty pipe",
    );
  }
  if (!secretNamePattern.test(name)) {
    throw new Error(
      `--name must be lower-case letters, digits and hyphens, such as api-key; ${JSON.stringify(name)} is not a file name the secrets folder accepts`,
    );
  }
  const record = repository.serviceRecords?.find(
    (item) => item.name === service,
  );
  if (record === undefined) {
    throw new Error(
      `No Service record named \`${service}\`. Name a Service that has a record under infra/services, or check the --service spelling.`,
    );
  }
  checkEntry(entry, `${record.organization}/${service}/`);
}

async function assertControllerCertificate(
  repository: Repository,
): Promise<void> {
  const path = controllerCertificatePath(repository.environment.name);
  let pem: string;
  try {
    pem = await readFile(join(repository.root, path), "utf8");
  } catch {
    throw new Error(
      `No controller certificate at ${path}. Export it once from the controller, as the runbook Enter an application secret says, then commit it.`,
    );
  }
  assertCurrentCertificate(pem, path, new Date());
}

async function runRedacted(
  runner: Runner,
  cwd: string,
  value: string,
  call: StdinCall,
): Promise<string> {
  return await withSecretsRedacted([value], async () => {
    const { stdout } = await runner.run(call.command, call.args, {
      capture: true,
      cwd,
      input: call.input,
    });
    return stdout;
  });
}

function appSecretPaths(
  environment: string,
  name: string,
): { secretPath: string; sealedPath: string } {
  return {
    secretPath: join(
      "infra/environments",
      environment,
      "secrets",
      `${name}.enc.yaml`,
    ),
    sealedPath: join(
      "infra/environments",
      environment,
      "sealed",
      sealedNamespace,
      `${name}.yaml`,
    ),
  };
}

function sha256(text: string): string {
  return createHash("sha256").update(text).digest("hex");
}

export async function writeAppSecret(
  repository: Repository,
  runner: Runner,
  write: AppSecretWrite,
): Promise<AppSecretResult> {
  const { name, entry, value } = write;
  checkWrite(repository, write);
  await assertControllerCertificate(repository);
  const { secretPath, sealedPath } = appSecretPaths(
    repository.environment.name,
    name,
  );
  const secret = {
    apiVersion: "v1",
    kind: "Secret",
    metadata: { name, annotations: { "platform.kore.dev/entry": entry } },
    type: "Opaque",
    stringData: { value },
  };
  const secretCiphertext = await runRedacted(runner, repository.root, value, {
    command: "sops",
    args: [
      "--encrypt",
      "--input-type",
      "json",
      "--output-type",
      "yaml",
      "--filename-override",
      secretPath,
      "/dev/stdin",
    ],
    input: JSON.stringify(secret),
  });
  const sealedCiphertext = await runRedacted(runner, repository.root, value, {
    command: "kubeseal",
    args: [
      "--cert",
      join(
        repository.root,
        controllerCertificatePath(repository.environment.name),
      ),
      "--scope",
      "strict",
      "--namespace",
      sealedNamespace,
      "--name",
      name,
      "--format",
      "yaml",
    ],
    input: JSON.stringify({
      ...secret,
      metadata: { ...secret.metadata, namespace: sealedNamespace },
    }),
  });
  await writeFile(join(repository.root, secretPath), secretCiphertext, "utf8");
  await writeFile(join(repository.root, sealedPath), sealedCiphertext, "utf8");
  return {
    secretPath,
    secretSha256: sha256(secretCiphertext),
    sealedPath,
    sealedSha256: sha256(sealedCiphertext),
  };
}
