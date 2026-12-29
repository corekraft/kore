import { beforeEach, describe, expect, it, vi } from "vitest";
import { scan } from "./retro-scan.js";
import type { SessionSource } from "./retro-scan.js";
import { add, at, sourcesOf, wireSessions } from "./retro-scan-support.js";

vi.mock("./retro-transcript.js", () => ({ parseTranscript: vi.fn() }));
vi.mock("./retro-session.js", () => ({ SessionAnalysis: vi.fn() }));

const gone: SessionSource = {
  id: "gone",
  first: at("10:00:00"),
  last: at("10:05:00"),
  read: async () => ({ id: "gone", events: [], skipped: 0, unavailable: true }),
};

beforeEach(() => {
  wireSessions();
  add("ok");
});

describe("scan: a session whose transcript could not be read", () => {
  it("is left out of the count and the list, and the other sessions' counts do not change", async () => {
    const alone = await scan(sourcesOf(["ok"]));
    const withGone = await scan([...sourcesOf(["ok"]), gone]);
    expect(withGone.sessions).toEqual(alone.sessions);
    expect(withGone.sessions.count).toBe(1);
    expect(withGone.guards).toEqual(alone.guards);
  });
});
