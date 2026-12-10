import { describe, expect, it, vi } from "vitest";
import * as listDayFilesModule from "./list-day-files.js";
import * as reader from "./reader.js";

const { listDayFilesMock } = vi.hoisted(() => ({
  listDayFilesMock: vi.fn(async () => ["2026-12-05"]),
}));

vi.mock("./list-day-files.js", () => ({
  listDayFiles: listDayFilesMock,
}));

describe("reader", () => {
  it("exports listDayFiles from the list-day-files module, the same function", () => {
    expect(reader.listDayFiles).toBe(listDayFilesModule.listDayFiles);
    expect(reader.listDayFiles).toBe(listDayFilesMock);
  });

  it("exposes no other runtime export, so callers reach the lister only through this module", () => {
    expect(Object.keys(reader).sort()).toEqual(["listDayFiles"]);
  });
});
