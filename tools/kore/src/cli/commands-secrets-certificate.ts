import {
  assertCertificateCaptureEnabled,
  captureCertificateSecret,
  certificateCaptureFlag,
  certificateSecrets,
  type CertificateSecretList,
} from "../cluster/index.js";
import { featureEnabled, type Repository } from "../config/index.js";
import type { Runner } from "../runtime/index.js";
import type { CommandContext } from "./context.js";
import { boolFlag } from "./flags.js";
import {
  productionSources,
  type CaptureSourcesReader,
} from "./commands-secrets-certificate-sources.js";
import { print } from "./output.js";

async function listTlsSecrets(
  runner: Runner,
  repository: Repository,
): Promise<string> {
  const { stdout } = await runner.run(
    "kubectl",
    [
      "--context",
      repository.environment.kubeContext,
      "get",
      "secrets",
      "--all-namespaces",
      "--field-selector",
      "type=kubernetes.io/tls",
      "--output",
      "json",
    ],
    { capture: true },
  );
  return stdout;
}

function secretJsonOf(list: string, name: string): string {
  const { items } = JSON.parse(list) as {
    items: { metadata: { name: string }; type?: string }[];
  };
  const item = items.find(
    (candidate) =>
      candidate.metadata.name === name &&
      candidate.type === "kubernetes.io/tls",
  );
  if (item === undefined) {
    throw new Error(
      `the Secret ${name} is missing from the kubectl list it was captured from, so nothing was encrypted or stored; rerun kore secrets certificate capture --write`,
    );
  }
  return JSON.stringify(item);
}

function refuseSharedNames(captured: CertificateSecretList["captured"]): void {
  const names = captured.map((row) => row.name);
  const shared = names.find((name, index) => names.indexOf(name) !== index);
  if (shared !== undefined) {
    throw new Error(
      `two certificate Secrets are named ${shared}, and the capture names each object by its Secret name alone, so nothing was encrypted or stored; rename or delete one of them, then rerun kore secrets certificate capture --write`,
    );
  }
}

export async function certificateCommand(
  context: CommandContext,
  readSources: CaptureSourcesReader = productionSources,
): Promise<number> {
  const { repository, json } = context;
  const environment = repository.environment.name;
  if (context.parsed.positional[0] !== "capture") {
    throw new Error(
      `kore secrets certificate needs the capture action: run kore secrets certificate capture --environment ${environment}`,
    );
  }
  if (!boolFlag(context.parsed, "write")) {
    const { captured } = certificateSecrets(
      await listTlsSecrets(context.runner, repository),
    );
    print(
      {
        status: captured.length === 0 ? "nothing-to-capture" : "dry-run",
        secrets: captured,
        next: `run kore secrets certificate capture --environment ${environment} --write to encrypt each Secret to the owner recovery recipient and store it in the backup target`,
      },
      json,
    );
    return 0;
  }
  if (!featureEnabled(repository.environment, certificateCaptureFlag)) {
    assertCertificateCaptureEnabled(repository.environment);
  }
  return await context.mutate("secrets certificate capture", async (runner) => {
    const sources = await readSources(repository, runner);
    const list = await listTlsSecrets(runner, repository);
    const { captured } = certificateSecrets(list);
    refuseSharedNames(captured);
    const objects: string[] = [];
    for (const row of captured) {
      objects.push(
        await captureCertificateSecret(
          {
            environment: repository.environment,
            recipients: sources.recipients,
            otherRealDataRules: sources.otherRealDataRules,
            store: sources.store,
            encrypt: sources.encrypt,
            now: () => new Date(),
          },
          { name: row.name, json: secretJsonOf(list, row.name) },
        ),
      );
    }
    print(
      {
        status: objects.length === 0 ? "nothing-to-capture" : "captured",
        objects,
      },
      json,
    );
    return 0;
  });
}
