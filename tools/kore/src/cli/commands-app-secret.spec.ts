import { readFile, writeFile } from "node:fs/promises";
import { beforeEach, expect, test, vi } from "vitest";
import { writeAppSecret } from "../security/index.js";
import { appSecretCommand } from "./commands-app-secret.js";

vi.mock("node:fs/promises");
vi.mock("../security/index.js");

beforeEach(() => {
  vi.clearAllMocks();
});

test("refuses to write, and says that no route exists yet and that the decision forbids git", async () => {
  const error = await appSecretCommand().catch((caught) => caught);
  expect(String(error.message)).toContain("refuses to write");
  expect(String(error.message)).toContain("No route exists yet");
  expect(String(error.message)).toContain(
    "Application secrets never enter git, not even encrypted",
  );
  expect(String(error.message)).toContain(
    "https://github.com/corekraft/kore/blob/main/docs/domains/secrets/decisions/0292-application-secrets-never-enter-git-not-even-encrypted-they-enter-the-platform-only-through-the-secrets-api-of-the-secrets-product-the-store-keeps-them-encrypted-at-rest.md",
  );
  expect(String(error.message)).toContain(
    "Build the secrets API in front of OpenBao: a value in the body and a least-role token for each caller, behind a dark flag",
  );
  expect(String(error.message)).toContain(
    "https://github.com/corekraft/kore/issues/6369",
  );
  expect(String(error.message)).toContain(
    "the runbook Enter an application secret at https://github.com/corekraft/kore/blob/main/docs/domains/secrets/runbooks/enter-an-application-secret.md",
  );
  expect(String(error.message)).toContain(
    "Stop and report to the owner of the Secrets product, and name the ticket that needs the value",
  );
});

test("refuses before it reads a value or writes a file, so the command writes no file", async () => {
  await expect(appSecretCommand()).rejects.toThrow("refuses to write");
  expect(readFile).not.toHaveBeenCalled();
  expect(writeFile).not.toHaveBeenCalled();
  expect(writeAppSecret).not.toHaveBeenCalled();
});
