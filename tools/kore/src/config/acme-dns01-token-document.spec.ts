import { beforeEach, expect, test, vi } from "vitest";
import { acmeDns01TokenDocumentErrors } from "./acme-dns01-token-document.js";
import { featureEnabled } from "./features.js";
import { exists } from "./files.js";
import { fakeEnvironment, fakeRepository } from "./config-support.js";

vi.mock("./features.js", () => ({
  acmeDns01Flag: "acme-dns01",
  acmeDns01TokenCheckFlag: "acme-dns01-token-check",
  featureEnabled: vi.fn(),
}));
vi.mock("./files.js");

const documentPath =
  "/repo/infra/environments/nonprod/secrets/cloudflare-acme-dns01.enc.yaml";

const nonprod = fakeRepository({
  root: "/repo",
  environment: fakeEnvironment({ name: "nonprod" }),
});

function flagsOn(...names: string[]) {
  vi.mocked(featureEnabled).mockImplementation((_environment, flag) =>
    names.includes(flag),
  );
}

beforeEach(() => {
  flagsOn();
  vi.mocked(exists).mockResolvedValue(false);
});

test("with acme-dns01 and acme-dns01-token-check both off, adds no error even when the token document is missing", async () => {
  flagsOn();
  vi.mocked(exists).mockResolvedValue(false);
  expect(await acmeDns01TokenDocumentErrors(nonprod)).toEqual([]);
});

test("with acme-dns01 on and acme-dns01-token-check off, adds no error when the token document is missing", async () => {
  flagsOn("acme-dns01");
  vi.mocked(exists).mockResolvedValue(false);
  expect(await acmeDns01TokenDocumentErrors(nonprod)).toEqual([]);
});

test("with both flags on and the token document present, adds no error", async () => {
  flagsOn("acme-dns01", "acme-dns01-token-check");
  vi.mocked(exists).mockResolvedValue(true);
  expect(await acmeDns01TokenDocumentErrors(nonprod)).toEqual([]);
});

test("with both flags on and the token document missing, names the environment and the missing path and the two ways out", async () => {
  flagsOn("acme-dns01", "acme-dns01-token-check");
  vi.mocked(exists).mockImplementation(async (path) => path !== documentPath);
  expect(await acmeDns01TokenDocumentErrors(nonprod)).toEqual([
    "environment nonprod turns on acme-dns01, which needs the token document infra/environments/nonprod/secrets/cloudflare-acme-dns01.enc.yaml, and that file is missing; make the file with the sops decrypt-and-encrypt pipe and commit it, or turn acme-dns01 off in the nonprod environment overlay",
  ]);
});
