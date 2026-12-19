import { readFile } from "node:fs/promises";
import { beforeEach, expect, test, vi } from "vitest";
import { errno } from "./journal-support.js";
import { secretOutputOn } from "./secret-output-flag.js";

vi.mock("node:fs/promises");

const OVERLAY = "/repo/infra/environments/local/environment.yaml";

beforeEach(() => {
  vi.mocked(readFile).mockRejectedValue(errno("ENOENT"));
});

test("the secret-output-check flag is on when the local overlay turns it on", async () => {
  vi.mocked(readFile).mockResolvedValue(
    JSON.stringify({ features: { "secret-output-check": true } }),
  );
  expect(await secretOutputOn("/repo")).toBe(true);
  expect(readFile).toHaveBeenCalledWith(OVERLAY, "utf8");
});

test("the secret-output-check flag is off when the local overlay leaves it out", async () => {
  vi.mocked(readFile).mockResolvedValue(
    JSON.stringify({ features: { "github-read-cache": true } }),
  );
  expect(await secretOutputOn("/repo")).toBe(false);
});

test("the secret-output-check flag is off when the local overlay is missing", async () => {
  expect(await secretOutputOn("/repo")).toBe(false);
});

test("reading the secret-output-check flag throws, naming the overlay, when the overlay cannot be read for another reason", async () => {
  vi.mocked(readFile).mockRejectedValue(errno("EACCES"));
  await expect(secretOutputOn("/repo")).rejects.toThrow(OVERLAY);
});

test("reading the secret-output-check flag throws, naming the overlay, when the overlay is not valid JSON", async () => {
  vi.mocked(readFile).mockResolvedValue("{ not json");
  await expect(secretOutputOn("/repo")).rejects.toThrow(OVERLAY);
});
