import { beforeEach, expect, test, vi } from "vitest";
import { acmeDns01TokenDocumentErrors } from "./acme-dns01-token-document.js";
import { featureEnabled } from "./features.js";
import { exists } from "./files.js";
import { fakeEnvironment, fakeRepository } from "./config-support.js";

vi.mock("./features.js", () => ({
  acmeDns01Flag: "acme-dns01",
  featureEnabled: vi.fn(),
}));
vi.mock("./files.js");

const documentPath =
  "/repo/infra/environments/nonprod/secrets/cloudflare-acme-dns01.enc.yaml";

const nonprod = fakeRepository({
  root: "/repo",
  environment: fakeEnvironment({ name: "nonprod" }),
});

beforeEach(() => {
  vi.mocked(featureEnabled).mockReturnValue(false);
  vi.mocked(exists).mockResolvedValue(false);
});

test("with acme-dns01 off and no token document, adds no error", async () => {
  vi.mocked(featureEnabled).mockReturnValue(false);
  vi.mocked(exists).mockResolvedValue(false);
  expect(await acmeDns01TokenDocumentErrors(nonprod)).toEqual([]);
});

test("with acme-dns01 on and the token document present, adds no error", async () => {
  vi.mocked(featureEnabled).mockReturnValue(true);
  vi.mocked(exists).mockResolvedValue(true);
  expect(await acmeDns01TokenDocumentErrors(nonprod)).toEqual([]);
});

test("with acme-dns01 on and the token document missing, names the environment and the missing path and the two ways out", async () => {
  vi.mocked(featureEnabled).mockReturnValue(true);
  vi.mocked(exists).mockImplementation(async (path) => path !== documentPath);
  expect(await acmeDns01TokenDocumentErrors(nonprod)).toEqual([
    "environment nonprod turns on acme-dns01, which needs the token document infra/environments/nonprod/secrets/cloudflare-acme-dns01.enc.yaml, and that file is missing; make the file with the sops decrypt-and-encrypt pipe and commit it, or turn acme-dns01 off in the nonprod environment overlay",
  ]);
});
