import { beforeEach, expect, test, vi, type MockInstance } from "vitest";
import { trustedAppSubjects, type Repository } from "../config/index.js";
import {
  readAppImageLock,
  readServiceSourceRepository,
  verifyAppImageService,
} from "../images/index.js";
import type { Runner } from "../runtime/index.js";
import { applyGoldenPathAppImages } from "./golden-path-delivery-app-images-apply.js";
import { fakeRepository } from "./platform-support.js";

vi.mock("../config/index.js");
vi.mock("../images/index.js");

const subject =
  "https://github.com/corekraft/kore/.github/workflows/app-images.yml@" +
  "b".repeat(40);
const sha = "a".repeat(40);
const digest = (c: string) => `sha256:${c.repeat(64)}`;

function lockService(name: string) {
  return {
    commit: sha,
    components: {
      frontend: {
        repository: `ghcr.io/corekraft/${name}/frontend`,
        digest: digest("3"),
      },
      bff: {
        repository: `ghcr.io/corekraft/${name}/bff`,
        digest: digest("4"),
      },
    },
  };
}

const repository = fakeRepository({
  name: "local",
  features: { "golden-path-app-images": true, "app-image-trust": true },
}) as unknown as Repository;
const run = vi.fn();
const runner = { run } as unknown as Runner;
let stderr: MockInstance<typeof process.stderr.write>;

function absentWarningFor(service: string): string {
  const warning = vi
    .mocked(stderr)
    .mock.calls.map(([chunk]) => String(chunk))
    .find((chunk) => chunk.includes(`app image service ${service} is absent`));
  if (warning === undefined) {
    throw new Error(`no absent warning was written for ${service}`);
  }
  return warning;
}

beforeEach(() => {
  vi.mocked(trustedAppSubjects).mockReturnValue([subject]);
  vi.mocked(readAppImageLock).mockResolvedValue({
    version: 1,
    services: {
      undercurrent: lockService("undercurrent"),
      ledger: lockService("ledger"),
    },
  });
  vi.mocked(readServiceSourceRepository).mockImplementation(
    async (_root, _environment, service) => ({
      file: `/repo/services/${service}.yaml`,
      repository: `github.com/corekraft/${service}`,
      signingRepository: "github.com/corekraft/kore",
      declaresFrontend: true,
    }),
  );
  vi.mocked(verifyAppImageService).mockImplementation(
    async (_runner, service) => (service === "ledger" ? "absent" : "ready"),
  );
  stderr = vi.spyOn(process.stderr, "write").mockReturnValue(true);
});

test("the absent warning for a bff-only entry names only --bff, because the entry has no frontend", async () => {
  vi.mocked(readServiceSourceRepository).mockImplementation(
    async (_root, _environment, service) => ({
      file: `/repo/services/${service}.yaml`,
      repository: `github.com/corekraft/${service}`,
      signingRepository: "github.com/corekraft/kore",
      declaresFrontend: service !== "ledger",
    }),
  );
  vi.mocked(readAppImageLock).mockResolvedValue({
    version: 1,
    services: {
      undercurrent: lockService("undercurrent"),
      ledger: {
        commit: sha,
        components: { bff: lockService("ledger").components.bff },
      },
    },
  });

  await applyGoldenPathAppImages(repository, runner);

  const warning = absentWarningFor("ledger");
  expect(warning).toContain("--bff sha256:<hex> --source <folder>");
  expect(warning).not.toContain("--frontend");
});

test("the absent warning for an entry with a frontend names --frontend with its digest and --source", async () => {
  await applyGoldenPathAppImages(repository, runner);

  expect(absentWarningFor("ledger")).toContain(
    "--frontend sha256:<hex> --bff sha256:<hex> --source <folder>",
  );
});
