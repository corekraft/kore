import { readFile } from "node:fs/promises";
import { expect, test } from "vitest";

const root = new URL("../../../../", import.meta.url);
const read = (path: string) => readFile(new URL(path, root), "utf8");

function suborgsOf(tfvars: string): string[] {
  const match = /^suborgs\s*=\s*\[([^\]]*)\]/m.exec(tfvars);
  if (match === null) {
    throw new Error(
      "The tfvars file holds no suborgs list. Name the list as suborgs = [...].",
    );
  }
  return [...match[1]!.matchAll(/"([^"]*)"/g)].map((item) => item[1]!);
}

test("the secrets-api stack and the credential-provider stack take the same suborgs for kore-nonprod", async () => {
  const secretsApi = suborgsOf(
    await read("infra/tofu/stacks/secrets-api/kore-nonprod.tfvars"),
  );
  const provider = suborgsOf(
    await read("infra/tofu/stacks/credential-provider/kore-nonprod.tfvars"),
  );
  expect(secretsApi.length).toBeGreaterThan(0);
  expect(secretsApi).toEqual(provider);
});
