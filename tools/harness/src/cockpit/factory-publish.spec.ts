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
const ISSUE = "https://github.com/corekraft/kore/issues/7";
const PULL = "https://github.com/corekraft/kore/pull/31";
const RECORD = {
  owner: [
    { text: "invented item", url: ISSUE },
    { text: "invented change", url: PULL },
  ],
};
const HELD = {
  owner: [RECORD.owner[0], { text: "#31: title not shown", url: PULL }],
};
const NOTICE = `The title of ${PULL} breaks the path or address rule. The record holds \`#31: title not shown\` in its place. Change that title to show it.\n`;
const TITLE = { pointer: "$.owner[1].text", rule: "path or address" };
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

    expect(outcome).toEqual({ ok: true, record: RECORD, notices: [] });
    expect(factoryRecordOf).toHaveBeenCalledWith(PARTS);
    expect(vi.mocked(unsafeTextsOf).mock.calls[0]?.[1]).toBe(TEXTS);
    const [, , value, args] = vi.mocked(checkedFile).mock.calls[0]!;
    expect(value).toEqual(RECORD);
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

  it("gives a refused waiting title a neutral text with its number, and says so", async () => {
    vi.mocked(unsafeTextsOf).mockResolvedValue([TITLE]);

    const outcome = await checkedFactoryRecordOf(INPUT);

    expect(outcome).toEqual({ ok: true, record: HELD, notices: [NOTICE] });
    expect(vi.mocked(checkedFile).mock.calls[0]?.[2]).toEqual(HELD);
  });

  it("is refused with each field of the factory itself and its rule, and without the text", async () => {
    vi.mocked(unsafeTextsOf).mockResolvedValue([
      TITLE,
      { pointer: "$.totals.terminals[0].host", rule: "path or address" },
      { pointer: "$.release", rule: "owner name or secret" },
    ]);

    expect(await checkedFactoryRecordOf(INPUT)).toEqual(
      refusal(
        "The factory record is not clean. Nothing is posted. Fix the source of each field, a release tag, a tier label or a host name. Remove a token, an owner name, an email address, a network address or a file path, and reword a word that starts with / or a web address that is not an allowed link of https://github.com/corekraft/kore/. Then run the command again:\n$.totals.terminals[0].host: path or address rule\n$.release: owner name or secret rule\n",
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

  it("says why main is not known and which title it replaced", async () => {
    const parts = { main: { causes: ["gh cannot. Run it again."] } };
    vi.mocked(factoryPartsOf).mockResolvedValue(
      parts as unknown as typeof PARTS,
    );
    vi.mocked(unsafeTextsOf).mockResolvedValue([TITLE]);

    expect(await factoryDryRunOf(INPUT)).toMatchObject({
      stderr: [
        "The state of main is not known. gh cannot. Run it again.\n",
        NOTICE,
      ],
    });
  });

  it("says which title it replaced", async () => {
    vi.mocked(unsafeTextsOf).mockResolvedValue([TITLE]);

    expect(await factoryDryRunOf(INPUT)).toEqual({
      ok: true,
      stdout: `${JSON.stringify(HELD, null, 2)}\n`,
      stderr: [NOTICE],
    });
  });

  it("prints nothing when a check refuses the record", async () => {
    vi.mocked(unsafeTextsOf).mockResolvedValue("the check did not run");

    expect(await factoryDryRunOf(INPUT)).toEqual(
      refusal("the check did not run\n"),
    );
  });
});
