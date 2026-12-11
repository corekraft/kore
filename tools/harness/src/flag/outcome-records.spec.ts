import { describe, expectTypeOf, it } from "vitest";
import type { IdeaRecord } from "../idea/index.js";
import type { OutcomeRecords } from "./outcome-records.js";

describe("the outcome records", () => {
  it("lists the idea records as a promise of records", () => {
    expectTypeOf<OutcomeRecords["list"]>().returns.toEqualTypeOf<
      Promise<IdeaRecord[]>
    >();
  });

  it("reads one record's source as a promise of its text", () => {
    expectTypeOf<OutcomeRecords["source"]>()
      .parameter(0)
      .toEqualTypeOf<IdeaRecord>();
    expectTypeOf<OutcomeRecords["source"]>().returns.toEqualTypeOf<
      Promise<string>
    >();
  });
});
