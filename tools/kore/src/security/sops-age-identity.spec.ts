import { readFile } from "node:fs/promises";
import { afterEach, expect, test, vi } from "vitest";
import {
  ageIdentitySources,
  identityRecipients,
  sopsFileRecipients,
} from "./sops-age-identity.js";
import { errno, fakeRunner } from "./security-support.js";

vi.mock("node:fs/promises");
vi.mock("../config/index.js", () => ({
  isAgeRecipient: (value: string) => value.startsWith("age1"),
}));

const IDENTITY = ["AGE-SECRET-KEY-1", "Q".repeat(58)].join("");
const PUBLIC = `age1${"q".repeat(58)}`;
const OTHER = `age1${"p".repeat(58)}`;
const KEY_FILE = "/keys/operator.txt";

afterEach(() => {
  vi.unstubAllEnvs();
});

test("the recipients of an encrypted file are the age recipients in its sops metadata", async () => {
  vi.mocked(readFile).mockResolvedValue(
    `sops:\n  age:\n    - recipient: ${PUBLIC}\n    - recipient: ${OTHER}\n`,
  );
  await expect(sopsFileRecipients("/repo/alpha.enc.yaml")).resolves.toEqual([
    PUBLIC,
    OTHER,
  ]);
});

test("a file whose sops metadata lists no age recipient has none, so no age identity matches it", async () => {
  vi.mocked(readFile).mockResolvedValue("sops:\n  kms: []\n");
  await expect(sopsFileRecipients("/repo/kms.enc.yaml")).resolves.toEqual([]);
});

test("the identity sources are the SOPS_AGE_KEY variable and each key file that exists", async () => {
  vi.stubEnv("SOPS_AGE_KEY", IDENTITY);
  vi.stubEnv("SOPS_AGE_KEY_FILE", KEY_FILE);
  vi.mocked(readFile).mockImplementation(async (path) => {
    if (path !== KEY_FILE) {
      throw errno("ENOENT");
    }
    return IDENTITY;
  });
  await expect(ageIdentitySources()).resolves.toEqual([
    { name: "SOPS_AGE_KEY", text: IDENTITY },
    { name: KEY_FILE, text: IDENTITY },
  ]);
});

test("the public key of an identity is the one age-keygen -y prints for it, with the identity on stdin and never in the arguments", async () => {
  const { runner, run } = fakeRunner(() => `${PUBLIC}\n`);
  await expect(
    identityRecipients(runner, [{ name: "SOPS_AGE_KEY", text: IDENTITY }]),
  ).resolves.toEqual(new Set([PUBLIC]));
  expect(run).toHaveBeenCalledWith("age-keygen", ["-y"], {
    capture: true,
    input: IDENTITY,
  });
});

test("an identity that age-keygen cannot read fails with an error that names its source and never the key", async () => {
  const { runner, run } = fakeRunner();
  run.mockRejectedValue(new Error(`age-keygen failed on ${IDENTITY}`));
  const failure = await identityRecipients(runner, [
    { name: "SOPS_AGE_KEY", text: IDENTITY },
  ]).catch((error: unknown) => String(error));
  expect(failure).toContain("SOPS_AGE_KEY");
  expect(failure).not.toContain(IDENTITY);
});
