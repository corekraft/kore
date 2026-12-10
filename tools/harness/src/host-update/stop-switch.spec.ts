import { describe, expect, it, vi } from "vitest";
import { HostUpdateReadError } from "./read-error.js";
import { readStopSwitch } from "./stop-switch.js";

const REPO = "corekraft/kore";
const PATH = `repos/${REPO}/issues?labels=vps-host-update-stop&state=open&per_page=100`;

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
});
