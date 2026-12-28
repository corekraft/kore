import { expect, test, vi } from "vitest";
import * as local from "./index.js";
import { withHostResolver } from "./host-resolver.js";
import { localDown, localUp } from "./local.js";
import { measuredFlagsNote } from "./measurement-pointer.js";

vi.mock("./host-resolver.js", () => ({ withHostResolver: vi.fn() }));
vi.mock("./local.js", () => ({ localUp: vi.fn(), localDown: vi.fn() }));
vi.mock("./measurement-pointer.js", () => ({ measuredFlagsNote: vi.fn() }));

test("the local barrel exposes exactly the local up and down entry points, the host resolver wrapper and the measured flags note", () => {
  expect(Object.keys(local).sort()).toEqual([
    "localDown",
    "localUp",
    "measuredFlagsNote",
    "withHostResolver",
  ]);
  expect(local.localUp).toBe(localUp);
  expect(local.localDown).toBe(localDown);
  expect(local.withHostResolver).toBe(withHostResolver);
  expect(local.measuredFlagsNote).toBe(measuredFlagsNote);
});
