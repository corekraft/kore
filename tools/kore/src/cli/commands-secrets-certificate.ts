import {
  assertCertificateCaptureEnabled,
  captureCertificateSecret,
  certificateSecrets,
  encryptDump,
  exportRecipients,
  s3ObjectStore,
  type CertificateSecretList,
} from "../cluster/index.js";
import { backupWriteCredentials } from "../security/index.js";
import type { Runner } from "../runtime/index.js";
import type { CommandContext } from "./context.js";
import { secretsCommand } from "./commands-local.js";
import { boolFlag, stringFlag } from "./flags.js";
import { print } from "./output.js";

const usage =
  "kore secrets certificate capture --environment <name> --namespace <namespace> [--write]";

async function kubectl(
  runner: Runner,
  kubeContext: string,
  namespace: string,
  args: readonly string[],
): Promise<string> {
  const result = await runner.run(
    "kubectl",
    ["--context", kubeContext, "--namespace", namespace, ...args],
    { capture: true },
  );
  return result.stdout;
}

async function listSecrets(
  runner: Runner,
  kubeContext: string,
  namespace: string,
): Promise<CertificateSecretList> {
  return certificateSecrets(
    await kubectl(runner, kubeContext, namespace, [
      "get",
      "secrets",
      "-o",
      "json",
    ]),
  );
}

async function dryRun(
  context: CommandContext,
  namespace: string,
): Promise<number> {
  const listed = await listSecrets(
    context.runner,
    context.repository.environment.kubeContext,
    namespace,
  );
  print(
    {
      status: "dry-run",
      namespace,
      secrets: listed.captured,
      skipped: listed.skipped,
      next: "run kore secrets certificate capture with --write to store the encrypted copies",
    },
    context.json,
  );
  return 0;
}

async function captureSecrets(
  context: CommandContext,
  writer: Runner,
  namespace: string,
): Promise<number> {
  const { repository, json } = context;
  const { environment } = repository;
  const declared = environment.backup;
  if (declared === undefined) {
    throw new Error(
      `no backup.target is declared for ${environment.name}; declare backup.target in the ${environment.name} overlay before capturing a certificate`,
    );
  }
  const recipients = await exportRecipients(repository);
  const store = s3ObjectStore({
    target: declared.target,
    credentials: await backupWriteCredentials(repository, writer),
  });
  const listed = await listSecrets(writer, environment.kubeContext, namespace);
  const objects: { secret: string; object: string }[] = [];
  for (const { name } of listed.captured) {
    const secretJson = await kubectl(
      writer,
      environment.kubeContext,
      namespace,
      ["get", "secret", name, "-o", "json"],
    );
    objects.push({
      secret: name,
      object: await captureCertificateSecret(
        {
          environment,
          recipients,
          store,
          encrypt: (checked, plaintext) =>
            encryptDump(writer, checked, plaintext),
          now: () => new Date(),
        },
        { name, json: secretJson },
      ),
    });
  }
  print(
    { status: "captured", namespace, objects, skipped: listed.skipped },
    json,
  );
  return 0;
}

export async function certificateCommand(
  context: CommandContext,
): Promise<number> {
  const { parsed, repository } = context;
  if (parsed.positional.join(" ") !== "capture") {
    throw new Error(
      `kore secrets certificate takes one action, capture. Usage: ${usage}`,
    );
  }
  const namespace = stringFlag(parsed, "namespace");
  if (namespace === undefined) {
    throw new Error(
      `kore secrets certificate capture needs --namespace, the namespace of the certificate Secrets. Usage: ${usage}`,
    );
  }
  if (!boolFlag(parsed, "write")) {
    return await dryRun(context, namespace);
  }
  assertCertificateCaptureEnabled(repository.environment);
  return await context.mutate("secrets certificate capture", async (writer) =>
    captureSecrets(context, writer, namespace),
  );
}

export async function secretsRoute(context: CommandContext): Promise<number> {
  if (context.action === "certificate") {
    return await certificateCommand(context);
  }
  return await secretsCommand(context);
}
