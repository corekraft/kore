import { describe, expect, it, vi } from "vitest";
import {
  FakeTerminals,
  HcTerminals,
  terminalError,
} from "../terminal/index.js";
import { ProcessLineStream } from "../runtime/index.js";
import { fakeDeps } from "./deps-support.js";
import type { SessionRecord } from "./registry.js";
import { hcMessage, routeSession, terminalsFor } from "./backend.js";

vi.mock("../terminal/index.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../terminal/index.js")>()),
  HcTerminals: vi.fn(),
}));

const HERDR_RECORD: SessionRecord = {
  name: "image-trust-writer",
  paneId: "w3:p9",
  callerPane: "w3:p1",
  model: "claude-sonnet-5-5",
  role: "writer",
  effort: "high",
  createdAt: "2026-01-02T03:04:05.000Z",
};

const HC_RECORD: SessionRecord = {
  version: 1,
  backend: "hc",
  terminal: "t7",
  name: "image-trust-writer",
  paneId: "t7",
  model: "claude-sonnet-5-5",
  role: "writer",
  effort: "high",
  createdAt: "2026-01-02T03:04:05.000Z",
};

describe("routeSession sends a record to its hc terminals, and refuses one with no terminal id", () => {
  it("routes a record with a terminal id to the injected hc terminals", () => {
    const hc = new FakeTerminals();

    expect(routeSession(HC_RECORD, hc)).toStrictEqual({ terminals: hc });
  });

  it("refuses a record with no terminal id, and never routes it", () => {
    const hc = new FakeTerminals();

    expect(routeSession(HERDR_RECORD, hc)).toStrictEqual({
      error:
        "Session image-trust-writer has no terminal id, so it is not on hc and nothing can be sent to or read from it. Its record stays open and nothing clears it; spawn under another name.",
    });
  });

  it("says a non-hc record's record stays open, names no close command, and never says it is free to spawn again", () => {
    const routed = routeSession(HERDR_RECORD, new FakeTerminals());

    expect(JSON.stringify(routed)).toContain(
      "Its record stays open and nothing clears it",
    );
    expect(JSON.stringify(routed)).not.toContain("session close");
    expect(JSON.stringify(routed)).not.toContain("--force-record");
    expect(JSON.stringify(routed)).not.toContain("free to spawn again");
  });

  it("says an hc record with no terminal id is free to spawn again, and names no close command", () => {
    const hc = new FakeTerminals();
    const noTerminal: SessionRecord = { ...HC_RECORD };
    delete noTerminal.terminal;

    const routed = routeSession(noTerminal, hc, true);

    expect(routed).toStrictEqual({
      error:
        "Session image-trust-writer has no terminal id, so it is not on hc and nothing can be sent to or read from it. On hc its name is free to spawn again.",
    });
    expect(JSON.stringify(routed)).not.toContain("session close");
  });
});

describe("terminalsFor builds the hc adapter over the caller's runner and environment", () => {
  it("constructs HcTerminals over the injected runner and environment, and a process line stream to follow events", () => {
    const deps = fakeDeps();
    deps.env = { HC_TERMINAL_ID: "t7" };

    terminalsFor(deps);

    expect(HcTerminals).toHaveBeenCalledWith({
      runner: deps.runner,
      env: deps.env,
      lines: expect.any(ProcessLineStream),
    });
  });
});

describe("terminalsFor takes the line stream it is given, so a test can stand in for hc events", () => {
  it("builds the adapter over the line stream passed to it", () => {
    const deps = fakeDeps();
    const lines = { lines: vi.fn() };

    terminalsFor(deps, lines);

    expect(HcTerminals).toHaveBeenCalledWith({
      runner: deps.runner,
      env: deps.env,
      lines,
    });
  });
});

describe("hcMessage gives hc's message, with its hint in brackets when hc gives one", () => {
  it("adds the hint in brackets", () => {
    expect(
      hcMessage(
        terminalError(
          "not-found",
          "no terminal t2",
          "check the id with list()",
        ),
      ),
    ).toBe("no terminal t2 (check the id with list())");
  });

  it("gives the message alone when hc gives no hint", () => {
    expect(
      hcMessage(
        terminalError("timeout", "nothing has finished within 60000 ms"),
      ),
    ).toBe("nothing has finished within 60000 ms");
  });
});

const STARTING: SessionRecord = {
  version: 1,
  backend: "hc",
  name: "image-trust-writer",
  paneId: "",
  model: "claude-sonnet-5-5",
  role: "writer",
  effort: "high",
  createdAt: "2026-01-02T03:04:05.000Z",
  starting: true,
};

describe("routeSession with session-stuck-start-frees off names no close command and says nothing clears the record (#2848, #2797)", () => {
  it("refuses a starting record as blocked, names that nothing clears it, and names no stuck-age freeing", () => {
    const routed = routeSession(STARTING, new FakeTerminals(), false);

    expect(routed).toStrictEqual({
      error:
        "Session image-trust-writer never started a terminal, so it is blocked, not live: it was lost before its start was recorded. Nothing clears its record while session-stuck-start-frees is off; spawn under another name.",
    });
    expect(JSON.stringify(routed)).not.toContain("session close");
    expect(JSON.stringify(routed)).not.toContain("hc ls");
    expect(JSON.stringify(routed)).not.toContain("10 minutes");
  });

  it("refuses an hc record with no terminal id, says its record stays open, and never says it is free", () => {
    const noTerminal: SessionRecord = { ...HC_RECORD };
    delete noTerminal.terminal;

    const routed = routeSession(noTerminal, new FakeTerminals(), false);

    expect(routed).toStrictEqual({
      error:
        "Session image-trust-writer has no terminal id, so it is not on hc and nothing can be sent to or read from it. Its record stays open and nothing clears it; spawn under another name.",
    });
    expect(JSON.stringify(routed)).not.toContain("session close");
    expect(JSON.stringify(routed)).not.toContain("--force-record");
    expect(JSON.stringify(routed)).not.toContain("free to spawn again");
  });

  it("still routes a record with a terminal id to the hc terminals", () => {
    const hc = new FakeTerminals();

    expect(routeSession(HC_RECORD, hc, false)).toStrictEqual({ terminals: hc });
  });

  it("gives the flag-off message when the flag is left to its default", () => {
    const routed = routeSession(STARTING, new FakeTerminals());

    expect(JSON.stringify(routed)).toContain(
      "Nothing clears its record while session-stuck-start-frees is off; spawn under another name.",
    );
  });
});

describe("routeSession refuses a starting record that never got a terminal", () => {
  it("refuses it as blocked, not live, and never sends it to a terminal", () => {
    const hc = new FakeTerminals();

    expect(routeSession(STARTING, hc, true)).toStrictEqual({
      error:
        "Session image-trust-writer never started a terminal, so it is blocked, not live: it was lost before its start was recorded. Check hc ls --label kore-session=image-trust-writer, and kill or remove any leftover terminal it lists (hc kill <t>, hc rm <t>). Its name frees once its record is 10 minutes old and no live hc terminal is labelled kore-session=image-trust-writer.",
    });
  });

  it("gives the hc steps to check and clear a leftover terminal, then says when the name frees", () => {
    const routed = routeSession(STARTING, new FakeTerminals(), true);

    expect(JSON.stringify(routed)).toContain(
      "hc ls --label kore-session=image-trust-writer",
    );
    expect(JSON.stringify(routed)).toContain("hc kill <t>");
    expect(JSON.stringify(routed)).toContain("hc rm <t>");
    expect(JSON.stringify(routed)).toContain("10 minutes old");
  });

  it("names no session close command, since the name frees itself", () => {
    const routed = routeSession(STARTING, new FakeTerminals(), true);

    expect(JSON.stringify(routed)).not.toContain("session close");
  });
});
