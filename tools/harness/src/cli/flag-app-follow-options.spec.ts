import { describe, expect, it, vi } from "vitest";
import { followOptionsOf } from "./flag-app-follow-options.js";

const USAGE =
  "Run 'harness flag app follow --app <app> --rollout-ticket <n> --series-file <path>'.";
const PATH = "series.json";

const OPTIONS: Record<string, string> = {
  app: "checkout",
  "rollout-ticket": "7",
  "series-file": PATH,
};

const ITEMS = [
  { flag: "new-cart", stage: 1, result: "passed" },
  { flag: "new-cart", stage: 2, result: "failed" },
];

function readOf(values: Record<string, string>) {
  return (key: string) => values[key];
}

function without(values: Record<string, string>, key: string) {
  const copy = { ...values };
  delete copy[key];
  return copy;
}

function fsOf(text: string) {
  return { readFile: vi.fn(async () => text) };
}

function fsOfJson(value: unknown) {
  return fsOf(JSON.stringify(value));
}

async function problemOfItems(items: unknown[]) {
  return followOptionsOf(readOf(OPTIONS), fsOfJson(items));
}

describe("followOptionsOf reads the options and the series file of the command", () => {
  it("returns the app, the rollout ticket as a number and the series items in file order", async () => {
    const fs = fsOfJson(ITEMS);
    expect(await followOptionsOf(readOf(OPTIONS), fs)).toEqual({
      app: "checkout",
      rolloutTicket: 7,
      series: ITEMS,
    });
    expect(fs.readFile).toHaveBeenCalledWith(PATH);
  });

  it("returns an empty series when the series file holds an empty array", async () => {
    expect(await followOptionsOf(readOf(OPTIONS), fsOfJson([]))).toEqual({
      app: "checkout",
      rolloutTicket: 7,
      series: [],
    });
  });

  it.each(["app", "rollout-ticket", "series-file"])(
    "names --%s and the command to run when it is absent, and reads no file",
    async (key) => {
      const fs = fsOfJson([]);
      const outcome = await followOptionsOf(readOf(without(OPTIONS, key)), fs);
      expect(outcome).toEqual({ problem: `Missing --${key}. ${USAGE}` });
      expect(fs.readFile).not.toHaveBeenCalled();
    },
  );

  it("treats an option of empty text as missing", async () => {
    const fs = fsOfJson([]);
    const outcome = await followOptionsOf(readOf({ ...OPTIONS, app: "" }), fs);
    expect(outcome).toEqual({ problem: `Missing --app. ${USAGE}` });
    expect(fs.readFile).not.toHaveBeenCalled();
  });

  it("names the missing option before it checks the rollout ticket", async () => {
    const fs = fsOfJson([]);
    const outcome = await followOptionsOf(
      readOf({ app: "checkout", "rollout-ticket": "x" }),
      fs,
    );
    expect(outcome).toEqual({ problem: `Missing --series-file. ${USAGE}` });
  });

  it.each(["0", "-1", "1.5", "x"])(
    "refuses the rollout ticket %s as not a whole number above 0, and reads no file",
    async (ticket) => {
      const fs = fsOfJson([]);
      const outcome = await followOptionsOf(
        readOf({ ...OPTIONS, "rollout-ticket": ticket }),
        fs,
      );
      expect(outcome).toEqual({
        problem: `--rollout-ticket must be a whole number above 0, such as 7. ${USAGE}`,
      });
      expect(fs.readFile).not.toHaveBeenCalled();
    },
  );
});

describe("followOptionsOf refuses a series file it cannot read or parse", () => {
  it("names the path and the message when the file cannot be read", async () => {
    const fs = {
      readFile: vi.fn(async () => {
        throw new Error("ENOENT: no such file");
      }),
    };
    expect(await followOptionsOf(readOf(OPTIONS), fs)).toEqual({
      problem: `Cannot read the series file ${PATH}: ENOENT: no such file. Check the path, then run the command again.`,
    });
  });

  it("names the path and the text of a rejection that is not an Error", async () => {
    const fs = {
      readFile: vi.fn(async () => {
        throw "disk gone";
      }),
    };
    expect(await followOptionsOf(readOf(OPTIONS), fs)).toEqual({
      problem: `Cannot read the series file ${PATH}: disk gone. Check the path, then run the command again.`,
    });
  });

  it.each([
    ["text that is not JSON", "{not json"],
    ["a JSON object", '{"flag":"new-cart"}'],
    ["a JSON number", "5"],
    ["a JSON null", "null"],
  ])("names the path and the shape when the file holds %s", async (_, text) => {
    expect(await followOptionsOf(readOf(OPTIONS), fsOf(text))).toEqual({
      problem: `The series file ${PATH} must hold a JSON array of {flag, stage, result}.`,
    });
  });
});

describe("followOptionsOf refuses a series item that is wrong", () => {
  it.each([
    ["null", null],
    ["a number", 5],
    ["an array", []],
    ["text", "x"],
  ])("gives the item problem for an item that is %s", async (_, item) => {
    expect(await problemOfItems([ITEMS[0], item])).toEqual({
      problem: expect.stringMatching(/^Series item 1 is wrong: .+\.$/),
    });
  });

  it.each([
    ["flag", { stage: 1, result: "passed" }],
    ["flag", { flag: 3, stage: 1, result: "passed" }],
    ["stage", { flag: "new-cart", stage: 1.5, result: "passed" }],
    ["stage", { flag: "new-cart", stage: -1, result: "passed" }],
    ["stage", { flag: "new-cart", stage: "1", result: "passed" }],
    ["result", { flag: "new-cart", stage: 1, result: "maybe" }],
    ["result", { flag: "new-cart", stage: 1 }],
  ])(
    "names the index and the %s field of an item that is wrong",
    async (field, item) => {
      const outcome = await problemOfItems([ITEMS[0], ITEMS[1], item]);
      expect(outcome).toEqual({
        problem: expect.stringMatching(
          new RegExp(`^Series item 2 is wrong: .*${field}.*\\.$`),
        ),
      });
    },
  );

  it("accepts a stage of 0 and each of the three results", async () => {
    const items = [
      { flag: "a", stage: 0, result: "failed" },
      { flag: "a", stage: 0, result: "passed" },
      { flag: "a", stage: 0, result: "absent" },
    ];
    expect(await problemOfItems(items)).toEqual({
      app: "checkout",
      rolloutTicket: 7,
      series: items,
    });
  });

  it("drops a field that is not flag, stage or result from an item", async () => {
    const outcome = await problemOfItems([{ ...ITEMS[0], note: "extra" }]);
    expect(outcome).toEqual({
      app: "checkout",
      rolloutTicket: 7,
      series: [ITEMS[0]],
    });
  });
});
