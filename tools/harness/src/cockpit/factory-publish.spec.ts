import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  checkedFactoryRecordOf,
  factoryDryRunOf,
  type FactoryCheckInput,
} from "./factory-publish.js";
import { factoryPartsOf } from "./factory-reads.js";
import { factoryRecordOf } from "./factory-record.js";
import { checkedFile, unsafeTextsOf } from "./lane-publish.js";

vi.mock("./factory-reads.js", () => ({ factoryPartsOf: vi.fn() }));
vi.mock("./factory-record.js", () => ({ factoryRecordOf: vi.fn() }));
vi.mock("./lane-publish.js", () => ({
  SCHEMA_DIR: "apps/undercurrent/schema",
  checkedFile: vi.fn(),
  unsafeTextsOf: vi.fn(),
}));

const PARTS = { main: { causes: [] } } as unknown as Exclude<
  Awaited<ReturnType<typeof factoryPartsOf>>,
  string
>;
const RECORD = {
  owner: [
    { url: "https://github.com/corekraft/kore/issues/7" },
    { url: "https://github.com/corekraft/kore/pull/31" },
  ],
};
const TEXTS: [string, string][] = [["$.owner[0].text", "invented title"]];
const INPUT = { root: "/repo" } as FactoryCheckInput;
const PASSED = { code: 0, stdout: "", stderr: "" };

const refusal = (line: string) => ({ ok: false, stderr: [line] });

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(factoryPartsOf).mockResolvedValue(PARTS);
  vi.mocked(factoryRecordOf).mockReturnValue({
    record: RECORD,
    texts: TEXTS,
  } as unknown as ReturnType<typeof factoryRecordOf>);
  vi.mocked(unsafeTextsOf).mockResolvedValue([]);
  vi.mocked(checkedFile).mockResolvedValue(PASSED);
});

describe("the checked factory record", () => {
  it("is the built record, after the redaction check of its texts and the schema check", async () => {
    const outcome = await checkedFactoryRecordOf(INPUT);

    expect(outcome).toEqual({ ok: true, record: RECORD, stderr: [] });
    expect(factoryRecordOf).toHaveBeenCalledWith(PARTS);
    expect(vi.mocked(unsafeTextsOf).mock.calls[0]?.[1]).toBe(TEXTS);
    const [, , value, args] = vi.mocked(checkedFile).mock.calls[0]!;
    expect(value).toBe(RECORD);
    expect(args("/record.json")).toEqual([
      "/repo/apps/undercurrent/schema/check-cli.mjs",
      "/repo/apps/undercurrent/schema/factory-record.schema.json",
      "/record.json",
    ]);
  });

  it.each([
    ["a source", () => vi.mocked(factoryPartsOf).mockResolvedValue("stopped")],
    [
      "the builder",
      () => vi.mocked(factoryRecordOf).mockReturnValue("stopped"),
    ],
  ])("is not there when %s stops, and no check runs", async (_who, stop) => {
    stop();

    expect(await checkedFactoryRecordOf(INPUT)).toEqual(refusal("stopped\n"));
    expect(unsafeTextsOf).not.toHaveBeenCalled();
    expect(checkedFile).not.toHaveBeenCalled();
  });

  it("is refused with each field, its rule and the address of its item, and without the text", async () => {
    vi.mocked(unsafeTextsOf).mockResolvedValue([
      { pointer: "$.owner[1].text", rule: "path or address" },
      { pointer: "$.release", rule: "owner name or secret" },
    ]);

    expect(await checkedFactoryRecordOf(INPUT)).toEqual(
      refusal(
        "The factory record is not clean. Nothing is posted. Fix the source of each field, a title of a waiting item, a release tag, a tier label or a host name:\n$.owner[1].text: path or address rule, https://github.com/corekraft/kore/pull/31\n$.release: owner name or secret rule\n",
      ),
    );
    expect(checkedFile).not.toHaveBeenCalled();
  });

  it("is refused when the redaction check itself fails", async () => {
    vi.mocked(unsafeTextsOf).mockResolvedValue("the check did not run");

    expect(await checkedFactoryRecordOf(INPUT)).toEqual(
      refusal("the check did not run\n"),
    );
  });

  it("is refused with the pointers of the schema check", async () => {
    vi.mocked(checkedFile).mockResolvedValue({
      ...PASSED,
      code: 1,
      stderr: "Fix these:\n$.owner\n",
    });

    expect(await checkedFactoryRecordOf(INPUT)).toEqual(
      refusal("Fix these:\n$.owner\n"),
    );
  });
});

describe("the dry run of the factory record", () => {
  it("prints the checked record as one JSON document", async () => {
    expect(await factoryDryRunOf(INPUT)).toEqual({
      ok: true,
      stdout: `${JSON.stringify(RECORD, null, 2)}\n`,
      stderr: [],
    });
  });

  it("says on stderr why main is not known", async () => {
    const parts = { main: { causes: ["gh cannot. Run it again."] } };
    vi.mocked(factoryPartsOf).mockResolvedValue(
      parts as unknown as typeof PARTS,
    );

    expect(await factoryDryRunOf(INPUT)).toMatchObject({
      stderr: ["The state of main is not known. gh cannot. Run it again.\n"],
    });
  });

  it("prints nothing when a check refuses the record", async () => {
    vi.mocked(unsafeTextsOf).mockResolvedValue("the check did not run");

    expect(await factoryDryRunOf(INPUT)).toEqual(
      refusal("the check did not run\n"),
    );
  });
});
