import { describe, expect, it, vi } from "vitest";
import { HostUpdateReadError } from "./read-error.js";
import { readRolloutStopSwitch, readStopSwitch } from "./stop-switch.js";

const REPO = "corekraft/kore";
const PATH = `repos/${REPO}/issues?labels=vps-host-update-stop&state=open&per_page=100`;
const ROLLOUT_PATH = `repos/${REPO}/issues?labels=vps-rollout-stop&state=open&per_page=100`;

const answeringByLabel = (byLabel: Record<string, unknown>) =>
  vi.fn(async (path: string): Promise<unknown> => {
    const label = Object.keys(byLabel).find((name) =>
      path.includes(`labels=${name}&`),
    );
    const answer = label === undefined ? [] : byLabel[label];
    if (answer instanceof Error) {
      throw answer;
    }
    return answer;
  });

const readingAs = (answer: unknown) => vi.fn(async () => answer as unknown);

const failingWith = (error: unknown) =>
  vi.fn(async (): Promise<unknown> => {
    throw error;
  });

describe("readStopSwitch", () => {
  it("reads one page of open issues carrying the stop label", async () => {
    const get = readingAs([]);
    await readStopSwitch(get, REPO);
    expect(get).toHaveBeenCalledWith(PATH, "the stop switch issues");
  });

  it("gives clear for an empty list", async () => {
    await expect(readStopSwitch(readingAs([]), REPO)).resolves.toBe("clear");
  });

  it.each([
    ["an issue", { number: 3, pull_request: undefined }],
    ["a pull request", { number: 4, pull_request: { url: "x" } }],
    [
      "a full page of 100",
      Array.from({ length: 100 }, (_, i) => ({ number: i })),
    ],
  ])("gives open when the list holds %s", async (_case, answer) => {
    const list = Array.isArray(answer) ? answer : [answer];
    await expect(readStopSwitch(readingAs(list), REPO)).resolves.toBe("open");
  });

  it("gives unreadable for an answer that is not a list", async () => {
    await expect(
      readStopSwitch(readingAs({ message: "Not Found" }), REPO),
    ).resolves.toBe("unreadable");
  });

  it("gives unreadable when the getter throws a read error", async () => {
    const get = failingWith(new HostUpdateReadError("could not read"));
    await expect(readStopSwitch(get, REPO)).resolves.toBe("unreadable");
  });

  it("rethrows an error that is not a read error rather than reading it as unreadable", async () => {
    const bug = new TypeError("boom");
    await expect(readStopSwitch(failingWith(bug), REPO)).rejects.toBe(bug);
  });

  it("reads only its own label, never the rollout label", async () => {
    const get = answeringByLabel({ "vps-rollout-stop": [{ number: 9 }] });
    await readStopSwitch(get, REPO);
    expect(get).toHaveBeenCalledTimes(1);
    expect(get).toHaveBeenCalledWith(PATH, expect.any(String));
  });
});

describe("readRolloutStopSwitch", () => {
  it("reads one page of open issues for each of the two labels", async () => {
    const get = answeringByLabel({});
    await readRolloutStopSwitch(get, REPO);
    expect(get).toHaveBeenCalledTimes(2);
    expect(get).toHaveBeenCalledWith(ROLLOUT_PATH, expect.any(String));
    expect(get).toHaveBeenCalledWith(PATH, expect.any(String));
  });

  it("gives clear when neither label holds an open issue", async () => {
    await expect(
      readRolloutStopSwitch(answeringByLabel({}), REPO),
    ).resolves.toBe("clear");
  });

  it.each([
    ["the rollout label", "vps-rollout-stop"],
    ["the host update label", "vps-host-update-stop"],
  ])("gives open when %s holds an open issue", async (_case, label) => {
    const get = answeringByLabel({ [label]: [{ number: 5 }] });
    await expect(readRolloutStopSwitch(get, REPO)).resolves.toBe("open");
  });

  it("gives open when one label is open even though reading the other fails", async () => {
    const get = answeringByLabel({
      "vps-rollout-stop": [{ number: 5 }],
      "vps-host-update-stop": new HostUpdateReadError("could not read"),
    });
    await expect(readRolloutStopSwitch(get, REPO)).resolves.toBe("open");
  });

  it("gives unreadable when no label is open and one read fails", async () => {
    const get = answeringByLabel({
      "vps-host-update-stop": new HostUpdateReadError("could not read"),
    });
    await expect(readRolloutStopSwitch(get, REPO)).resolves.toBe("unreadable");
  });

  it("gives unreadable when a label answers with something that is not a list", async () => {
    const get = answeringByLabel({
      "vps-rollout-stop": { message: "Not Found" },
    });
    await expect(readRolloutStopSwitch(get, REPO)).resolves.toBe("unreadable");
  });
});
