import { expect, test, vi } from "vitest";
import {
  shadowDigestPullRequest,
  writeDigestPullRequestFile,
} from "../platform/index.js";
import { platformCommand } from "./commands-infra.js";
import { flags } from "./commands-infra-support.js";
import { fakeContext, fakeRepository, sharedRunner } from "./cli-support.js";
import { print } from "./output.js";

vi.mock("../platform/index.js");
vi.mock("./context.js");
vi.mock("./flags.js");
vi.mock("./output.js");

const repository = fakeRepository();
const body = "Digest pull request for release v1.2.3";

test("platform digest-pr prints the pull request body of the tag it is given", async () => {
  flags({ tag: "v1.2.3" });
  vi.mocked(shadowDigestPullRequest).mockResolvedValue(body);
  const context = fakeContext({ command: "platform", action: "digest-pr" });
  expect(await platformCommand(context)).toBe(0);
  expect(shadowDigestPullRequest).toHaveBeenCalledWith(
    sharedRunner,
    repository,
    "v1.2.3",
  );
  expect(print).toHaveBeenCalledWith(body, false);
});

test("platform digest-pr --write writes the digest file of the tag and prints its path", async () => {
  flags({ tag: "v1.2.3", write: true });
  const path = "/repo/infra/environments/nonprod/release-digests.json";
  vi.mocked(writeDigestPullRequestFile).mockResolvedValue(path);
  const context = fakeContext({ command: "platform", action: "digest-pr" });
  expect(await platformCommand(context)).toBe(0);
  expect(writeDigestPullRequestFile).toHaveBeenCalledWith(
    sharedRunner,
    repository,
    "v1.2.3",
  );
  expect(shadowDigestPullRequest).not.toHaveBeenCalled();
  expect(print).toHaveBeenCalledWith({ written: path }, false);
});

test("platform digest-pr is read-only: it takes no environment mutation lock", async () => {
  flags({ tag: "v1.2.3" });
  vi.mocked(shadowDigestPullRequest).mockResolvedValue(body);
  const context = fakeContext({ command: "platform", action: "digest-pr" });
  await platformCommand(context);
  expect(context.mutate).not.toHaveBeenCalled();
});

test("platform digest-pr refuses a run with no --tag, and names the flag to pass", async () => {
  flags({});
  const context = fakeContext({ command: "platform", action: "digest-pr" });
  await expect(platformCommand(context)).rejects.toThrow(
    "platform digest-pr needs --tag <vX.Y.Z>",
  );
  expect(shadowDigestPullRequest).not.toHaveBeenCalled();
});
