import { readFile } from "node:fs/promises";
import { beforeEach, expect, test, vi } from "vitest";
import { writeAppSecret } from "../security/index.js";
import { appSecretCommand } from "./commands-app-secret.js";

vi.mock("node:fs/promises");
vi.mock("../security/index.js");

beforeEach(() => {
  vi.clearAllMocks();
});

test("refuses to write the file, and names why and that no other route exists yet", async () => {
  const error = await appSecretCommand().catch((caught) => caught);
  expect(String(error.message)).toContain(
    "application secret never enters git, not even encrypted",
  );
  expect(String(error.message)).toContain(
    "The secrets API has no route now, so no other way to enter an application secret exists yet",
  );
  expect(String(error.message)).toContain(
    "docs/domains/secrets/runbooks/enter-an-application-secret.md",
  );
});

test("refuses before it reads stdin or writes anything", async () => {
  await expect(appSecretCommand()).rejects.toThrow("never enters git");
  expect(readFile).not.toHaveBeenCalled();
  expect(writeAppSecret).not.toHaveBeenCalled();
});
