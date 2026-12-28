import { expect, test, vi } from "vitest";
import * as ticketResult from "./index.js";
import { commitResult } from "./commit.js";
import { readNamed } from "./result-body.js";
import { unpackResult } from "./unpack.js";

vi.mock("./commit.js", () => ({ commitResult: vi.fn() }));
vi.mock("./result-body.js", () => ({ readNamed: vi.fn() }));
vi.mock("./unpack.js", () => ({ unpackResult: vi.fn() }));

test("the ticket-result barrel exposes exactly commitResult, readNamed, and unpackResult", () => {
  expect(Object.keys(ticketResult).sort()).toEqual([
    "commitResult",
    "readNamed",
    "unpackResult",
  ]);
  expect(ticketResult.commitResult).toBe(commitResult);
  expect(ticketResult.readNamed).toBe(readNamed);
  expect(ticketResult.unpackResult).toBe(unpackResult);
});
