import assert from "node:assert/strict";
import { readFile, readdir } from "node:fs/promises";
import { join } from "node:path";
import { test } from "vitest";
import { parseAllDocuments } from "yaml";

const infraEnvironments = new URL(
  "../../../../infra/environments/",
  import.meta.url,
);

function tlsCertificateKeys(document: unknown): string[] {
  const configs = (
    document as { configs?: { tls?: { certificates?: unknown } } }
  )?.configs;
  const certificates = configs?.tls?.certificates;
  return certificates !== null && typeof certificates === "object"
    ? Object.keys(certificates)
    : [];
}

async function valueFiles(directory: string): Promise<string[]> {
  const entries = await readdir(directory, { withFileTypes: true });
  const files = await Promise.all(
    entries.map(async (entry) => {
      const path = join(directory, entry.name);
      if (entry.isDirectory()) {
        return valueFiles(path);
      }
      return /\.(ya?ml|json)$/.test(entry.name) ? [path] : [];
    }),
  );
  return files.flat();
}

test("a values document that sets configs.tls.certificates names its host keys", () => {
  assert.deepEqual(
    tlsCertificateKeys({
      configs: { tls: { certificates: { "10.43.0.50": "pem" } } },
    }),
    ["10.43.0.50"],
  );
});

test("no environment values file sets configs.tls.certificates, so the Argo CD release writes no registry trust entry", async () => {
  const files = await valueFiles(infraEnvironments.pathname);
  const setters: string[] = [];
  for (const file of files) {
    const documents = parseAllDocuments(await readFile(file, "utf8")).map(
      (document) => document.toJS() as unknown,
    );
    for (const document of documents) {
      const keys = tlsCertificateKeys(document);
      if (keys.length > 0) {
        setters.push(`${file}: ${keys.join(", ")}`);
      }
    }
  }
  assert.ok(files.length > 0, "the scan found no values files to check");
  assert.deepEqual(setters, []);
});
