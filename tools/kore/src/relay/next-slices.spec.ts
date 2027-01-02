import { expect, test, vi } from "vitest";
import { nextSlices } from "./next-slices.js";

vi.mock("node:child_process", () => ({ execFile: vi.fn() }));

const PARENT = 10042;
const OWNER = "junners";

type Author = { login: string; type: "User" | "Bot" };
type Sub = { number: number; title: string; state: string; user: Author };
type Blocker = { number: number; state: string };

const owner: Author = { login: OWNER, type: "User" };
const outsider: Author = { login: "someone-else", type: "User" };
const writerApp: Author = { login: "kore-writer[bot]", type: "Bot" };

function slice(number: number, user: Author, state = "open"): Sub {
  return { number, title: `slice ${number}`, state, user };
}

function fakeGh(subs: Sub[], blockers: Record<number, Blocker[]>) {
  return vi.fn(async (args: readonly string[]) => {
    const path = args[args.length - 1] ?? "";
    if (
      path === `repos/corekraft/kore/issues/${PARENT}/sub_issues?per_page=100`
    ) {
      return JSON.stringify(subs);
    }
    const match = /issues\/(\d+)\/dependencies\/blocked_by/.exec(path);
    if (match) {
      return JSON.stringify(blockers[Number(match[1])] ?? []);
    }
    throw new Error(`unexpected gh path ${path}`);
  });
}

test("a parent with three open slices, one behind an open blocker, returns the other two", async () => {
  const gh = fakeGh([slice(101, owner), slice(102, owner), slice(103, owner)], {
    102: [{ number: 90, state: "open" }],
  });
  const found = await nextSlices(PARENT, { owner: OWNER, gh });
  expect(found.map((s) => s.number)).toEqual([101, 103]);
});

test("the slices come back lowest number first, whatever order GitHub lists them in", async () => {
  const gh = fakeGh(
    [slice(130, owner), slice(110, owner), slice(120, owner)],
    {},
  );
  const found = await nextSlices(PARENT, { owner: OWNER, gh });
  expect(found.map((s) => s.number)).toEqual([110, 120, 130]);
});

test("a slice whose author is neither the owner nor a kore app is dropped", async () => {
  const otherApp: Author = { login: "dependabot[bot]", type: "Bot" };
  const gh = fakeGh(
    [
      slice(101, owner),
      slice(102, outsider),
      slice(103, writerApp),
      slice(104, otherApp),
    ],
    {},
  );
  const found = await nextSlices(PARENT, { owner: OWNER, gh });
  expect(found.map((s) => s.number)).toEqual([101, 103]);
});

test("a slice with an author login the owner's login names but a Bot type is dropped", async () => {
  const gh = fakeGh(
    [slice(101, { login: OWNER, type: "Bot" }), slice(102, owner)],
    {},
  );
  const found = await nextSlices(PARENT, { owner: OWNER, gh });
  expect(found.map((s) => s.number)).toEqual([102]);
});

test("a closed slice is not returned", async () => {
  const gh = fakeGh([slice(101, owner, "closed"), slice(102, owner)], {});
  const found = await nextSlices(PARENT, { owner: OWNER, gh });
  expect(found.map((s) => s.number)).toEqual([102]);
});

test("a closed blocker does not hold a slice back", async () => {
  const gh = fakeGh([slice(101, owner)], {
    101: [{ number: 90, state: "closed" }],
  });
  const found = await nextSlices(PARENT, { owner: OWNER, gh });
  expect(found.map((s) => s.number)).toEqual([101]);
});

test("an open blocker holds a slice back whoever opened it", async () => {
  const gh = fakeGh([slice(101, owner)], {
    101: [{ number: 91, state: "open" }],
  });
  const found = await nextSlices(PARENT, { owner: OWNER, gh });
  expect(found).toEqual([]);
});

test("a failed read of the sub-issues names the parent and the command to run", async () => {
  const gh = vi.fn(async () => {
    throw new Error("HTTP 404");
  });
  await expect(nextSlices(PARENT, { owner: OWNER, gh })).rejects.toThrow(
    `Could not read the sub-issues of issue ${PARENT}. HTTP 404. Run \`gh api repos/corekraft/kore/issues/${PARENT}/sub_issues\` to see the error, fix that cause, then run again.`,
  );
});

test("a failed read of a slice's blockers refuses the whole list, naming that slice", async () => {
  const gh = vi.fn(async (args: readonly string[]) => {
    const path = args[args.length - 1] ?? "";
    if (path.includes("/sub_issues")) {
      return JSON.stringify([slice(101, owner), slice(102, owner)]);
    }
    if (path.includes("/issues/101/")) {
      throw new Error("HTTP 502");
    }
    return JSON.stringify([]);
  });
  await expect(nextSlices(PARENT, { owner: OWNER, gh })).rejects.toThrow(
    'Could not read the blockers of issue 101, "slice 101". HTTP 502. Run `gh api repos/corekraft/kore/issues/101/dependencies/blocked_by` to see the error, fix that cause, then run again.',
  );
});

test("a blocker answer that is not a list refuses the whole list, naming that slice", async () => {
  const gh = vi.fn(async (args: readonly string[]) => {
    const path = args[args.length - 1] ?? "";
    if (path.includes("/sub_issues")) {
      return JSON.stringify([slice(101, owner)]);
    }
    return JSON.stringify({ message: "Not Found" });
  });
  await expect(nextSlices(PARENT, { owner: OWNER, gh })).rejects.toThrow(
    'Could not read the blockers of issue 101, "slice 101". The answer is not a list. Run `gh api repos/corekraft/kore/issues/101/dependencies/blocked_by` to see the answer, fix the cause that it shows, then run again.',
  );
});
