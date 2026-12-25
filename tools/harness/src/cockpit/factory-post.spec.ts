import { beforeEach, describe, expect, it, vi } from "vitest";
import { factoryPublishOf, type FactoryPublishInput } from "./factory-post.js";
import { checkedFactoryRecordOf, factoryDryRunOf } from "./factory-publish.js";
import { dispatchedOf, FACTORY_POST } from "./lane-post.js";

vi.mock("./factory-publish.js", () => ({
  checkedFactoryRecordOf: vi.fn(),
  factoryDryRunOf: vi.fn(),
}));
vi.mock("./lane-post.js", () => ({
  dispatchedOf: vi.fn(),
  FACTORY_POST: { workflow: "invented" },
}));

const RECORD = { schemaVersion: 1 };
const SENT = { ok: true as const, stdout: "sent\n" };
const inputOf = (dryRun: boolean) => ({ dryRun }) as FactoryPublishInput;

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(checkedFactoryRecordOf).mockResolvedValue({
    ok: true,
    record: RECORD as never,
    notices: [],
  });
  vi.mocked(dispatchedOf).mockResolvedValue(SENT);
  vi.mocked(factoryDryRunOf).mockResolvedValue({ ok: true, stdout: "dry\n" });
});

describe("the publish of the factory record", () => {
  it("sends the checked record under the rules of the factory post", async () => {
    const input = inputOf(false);

    expect(await factoryPublishOf(input)).toEqual(SENT);
    expect(dispatchedOf).toHaveBeenCalledWith(input, RECORD, FACTORY_POST);
  });

  it("keeps the cause of an unknown main on stderr beside the post", async () => {
    vi.mocked(checkedFactoryRecordOf).mockResolvedValue({
      ok: true,
      record: RECORD as never,
      notices: ["not known\n"],
    });
    vi.mocked(dispatchedOf).mockResolvedValue({ ...SENT, stderr: ["run 7\n"] });

    expect(await factoryPublishOf(inputOf(false))).toEqual({
      ...SENT,
      stderr: ["not known\n", "run 7\n"],
    });
  });

  it("says which title it replaced in the record that it sent", async () => {
    vi.mocked(checkedFactoryRecordOf).mockResolvedValue({
      ok: true,
      record: RECORD as never,
      notices: ["replaced\n"],
    });

    expect(await factoryPublishOf(inputOf(false))).toEqual({
      ...SENT,
      stderr: ["replaced\n"],
    });
  });

  it("sends nothing when a check refuses the record", async () => {
    const refused = { ok: false as const, stderr: ["not clean\n"] };
    vi.mocked(checkedFactoryRecordOf).mockResolvedValue(refused);

    expect(await factoryPublishOf(inputOf(false))).toEqual(refused);
    expect(dispatchedOf).not.toHaveBeenCalled();
  });

  it("sends nothing on a dry run", async () => {
    expect(await factoryPublishOf(inputOf(true))).toEqual({
      ok: true,
      stdout: "dry\n",
    });
    expect(dispatchedOf).not.toHaveBeenCalled();
  });
});
