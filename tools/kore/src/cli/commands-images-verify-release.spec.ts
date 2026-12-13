import { readFile } from "node:fs/promises";
import { beforeEach, expect, test, vi } from "vitest";
import { featureEnabled, releaseVerifySubjects } from "../config/index.js";
import { verifyRelease, type ReleaseVerdict } from "../images/index.js";
import { imagesCommand } from "./commands-images.js";
import { fakeContext, parsedArgs } from "./cli-support.js";
import { print } from "./output.js";

vi.mock("../config/index.js", () => ({
  featureEnabled: vi.fn(),
  releaseIntegrationParallelFlag: "release-integration-parallel",
  releaseVerifySubjects: vi.fn(),
}));
vi.mock("node:fs/promises");
vi.mock("../images/index.js");
vi.mock("./output.js");

const frontend = `sha256:${"1".repeat(64)}`;
const bff = `sha256:${"2".repeat(64)}`;

beforeEach(() => {
  vi.clearAllMocks();
});

const releaseFile =
  "infra/environments/local/services/undercurrent.release.json";
const releaseSubject =
  "https://github.com/corekraft/kore/.github/workflows/release.yaml@refs/tags/v1.2.3";
const manifest = { metadata: { name: "undercurrent" } };

const okVerdict: ReleaseVerdict = {
  component: "undercurrent/frontend",
  digest: frontend,
  ok: true,
  line: `ok undercurrent/frontend ${frontend} signed by ${releaseSubject}`,
};
const failedVerdict: ReleaseVerdict = {
  component: "undercurrent/bff",
  digest: bff,
  ok: false,
  line: `fail undercurrent/bff ${bff}: rejected digest`,
};

function verifyReleaseContext(json = false) {
  return fakeContext({
    command: "images",
    action: "verify-release",
    parsed: parsedArgs({}, [releaseFile]),
    json,
  });
}

test("images verify-release needs the release file, names the usage, and reads nothing when it is missing", async () => {
  const context = fakeContext({
    command: "images",
    action: "verify-release",
    parsed: parsedArgs(),
  });

  await expect(imagesCommand(context)).rejects.toThrow(
    "images verify-release needs the release file: kore images verify-release <file> --environment <name>",
  );
  expect(readFile).not.toHaveBeenCalled();
  expect(verifyRelease).not.toHaveBeenCalled();
});

test("images verify-release names the file and the fix when the file cannot be read", async () => {
  vi.mocked(readFile).mockRejectedValue(new Error("ENOENT"));

  await expect(imagesCommand(verifyReleaseContext())).rejects.toThrow(
    `images verify-release could not read ${releaseFile}: ENOENT. To fix: pass the path of a <service>.release.json file`,
  );
  expect(verifyRelease).not.toHaveBeenCalled();
});

test("images verify-release names the file and the fix when the file is not JSON", async () => {
  vi.mocked(readFile).mockResolvedValue("not json");

  await expect(imagesCommand(verifyReleaseContext())).rejects.toThrow(
    `images verify-release: ${releaseFile} must be strict JSON`,
  );
  expect(verifyRelease).not.toHaveBeenCalled();
});

test("images verify-release checks the file against the trust subjects of the environment, prints one line per component and exits 0 on all ok", async () => {
  vi.mocked(readFile).mockResolvedValue(JSON.stringify(manifest));
  vi.mocked(releaseVerifySubjects).mockReturnValue([releaseSubject]);
  vi.mocked(verifyRelease).mockResolvedValue([okVerdict]);
  vi.mocked(featureEnabled).mockReturnValue(false);
  const context = verifyReleaseContext();

  await expect(imagesCommand(context)).resolves.toBe(0);
  expect(verifyRelease).toHaveBeenCalledWith(
    context.runner,
    manifest,
    [releaseSubject],
    releaseFile,
    false,
  );
  expect(print).toHaveBeenCalledWith([okVerdict.line], false);
  expect(context.mutate).not.toHaveBeenCalled();
});

test("images verify-release exits 1 when any component fails, and still prints every line", async () => {
  vi.mocked(readFile).mockResolvedValue(JSON.stringify(manifest));
  vi.mocked(releaseVerifySubjects).mockReturnValue([releaseSubject]);
  vi.mocked(verifyRelease).mockResolvedValue([okVerdict, failedVerdict]);

  await expect(imagesCommand(verifyReleaseContext())).resolves.toBe(1);
  expect(print).toHaveBeenCalledWith(
    [okVerdict.line, failedVerdict.line],
    false,
  );
});

test("images verify-release prints the verdicts as data with --json", async () => {
  vi.mocked(readFile).mockResolvedValue(JSON.stringify(manifest));
  vi.mocked(releaseVerifySubjects).mockReturnValue([releaseSubject]);
  vi.mocked(verifyRelease).mockResolvedValue([okVerdict, failedVerdict]);

  await expect(imagesCommand(verifyReleaseContext(true))).resolves.toBe(1);
  expect(print).toHaveBeenCalledWith([okVerdict, failedVerdict], true);
});

test("images verify-release stops with the refusal for key trust and runs no check", async () => {
  vi.mocked(readFile).mockResolvedValue(JSON.stringify(manifest));
  vi.mocked(releaseVerifySubjects).mockImplementation(() => {
    throw new Error("images verify-release needs keyless trust.subjects");
  });

  await expect(imagesCommand(verifyReleaseContext())).rejects.toThrow(
    "images verify-release needs keyless trust.subjects",
  );
  expect(verifyRelease).not.toHaveBeenCalled();
  expect(print).not.toHaveBeenCalled();
});

test.each([true, false])(
  "images verify-release reads the integration mark exactly when release-integration-parallel is %s for the environment",
  async (on) => {
    vi.mocked(readFile).mockResolvedValue(JSON.stringify(manifest));
    vi.mocked(releaseVerifySubjects).mockReturnValue([releaseSubject]);
    vi.mocked(verifyRelease).mockResolvedValue([okVerdict]);
    vi.mocked(featureEnabled).mockReturnValue(on);
    const context = verifyReleaseContext();

    await imagesCommand(context);

    expect(featureEnabled).toHaveBeenCalledWith(
      context.repository.environment,
      "release-integration-parallel",
    );
    expect(verifyRelease).toHaveBeenCalledWith(
      context.runner,
      manifest,
      [releaseSubject],
      releaseFile,
      on,
    );
  },
);
