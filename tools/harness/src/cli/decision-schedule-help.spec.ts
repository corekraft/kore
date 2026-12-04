import { describe, expect, it } from "vitest";
import { decisionScheduleHelp } from "./decision-schedule-help.js";

describe("decision schedule help", () => {
  it("says it runs only while decision-schedule is on, and exits 0 with the flag off", () => {
    expect(decisionScheduleHelp.purpose).toMatch(
      /decision-schedule flag is on/,
    );
    expect(decisionScheduleHelp.purpose).toMatch(/exits 0/);
  });

  it("names systemctl as the way to run a pass by hand, never a direct run beside the timer", () => {
    expect(decisionScheduleHelp.when).toMatch(
      /systemctl start kore-decision-schedule\.service/,
    );
  });

  it("says neither decision answer nor decision default targets one decision, so the manual route is systemctl", () => {
    expect(decisionScheduleHelp.whenNot).toMatch(
      /neither decision answer nor decision default targets one decision/,
    );
    expect(decisionScheduleHelp.whenNot).toMatch(
      /systemctl start kore-decision-schedule\.service/,
    );
    expect(decisionScheduleHelp.whenNot).not.toMatch(/take their own flags/);
  });

  it("documents --json as one object with flagOn, failed and steps", () => {
    expect(decisionScheduleHelp.flags["json"]).toMatch(/flagOn/);
    expect(decisionScheduleHelp.flags["json"]).toMatch(/steps/);
  });
});
