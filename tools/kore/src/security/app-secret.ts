import { createHash } from "node:crypto";
import { writeFile } from "node:fs/promises";
import { join } from "node:path";
import type { Repository } from "../config/index.js";
import { withSecretsRedacted } from "../images/index.js";
import type { Runner } from "../runtime/index.js";

export interface AppSecretWrite {
  service: string;
  entry: string;
  name: string;
  value: string;
}

const secretNamePattern = /^[a-z0-9]([-a-z0-9]*[a-z0-9])?$/;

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

export interface AppSecretResult {
  path: string;
  sha256: string;
}

export async function writeAppSecret(
  repository: Repository,
  runner: Runner,
  write: AppSecretWrite,
): Promise<AppSecretResult> {
  const { service, entry, name, value } = write;
  if (value === "") {
    throw new Error(
      "the value read from stdin is empty: no command calls this writer now, because an application secret never enters git and no route exists yet. Do not write an empty value; read the runbook Enter an application secret at https://github.com/corekraft/kore/blob/main/docs/domains/secrets/runbooks/enter-an-application-secret.md.",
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
  const relative = join(
    "infra/environments",
    repository.environment.name,
    "secrets",
    `${name}.enc.yaml`,
  );
  const manifest = JSON.stringify({
    apiVersion: "v1",
    kind: "Secret",
    metadata: { name, annotations: { "platform.kore.dev/entry": entry } },
    type: "Opaque",
    stringData: { value },
  });
  const ciphertext = await withSecretsRedacted([value], async () => {
    const { stdout } = await runner.run(
      "sops",
      [
        "--encrypt",
        "--input-type",
        "json",
        "--output-type",
        "yaml",
        "--filename-override",
        relative,
        "/dev/stdin",
      ],
      { capture: true, cwd: repository.root, input: manifest },
    );
    return stdout;
  });
  await writeFile(join(repository.root, relative), ciphertext, "utf8");
  return {
    path: relative,
    sha256: createHash("sha256").update(ciphertext).digest("hex"),
  };
}
