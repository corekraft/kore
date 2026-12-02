import { describe, expect, it, vi } from "vitest";
import { FakeTerminals, terminalError } from "../terminal/index.js";
import type { Clock } from "../runtime/index.js";
import { isSessionClosed } from "./session-closed.js";
import { STUCK_START_AGE_MS } from "./spawn-hc-start.js";
import type { SessionRecord } from "./registry.js";

const CLOSED_AT = "2026-11-15T11:30:00.000Z";
const NOW = new Date("2026-11-15T11:30:00.000Z");
const CREATED_AT = "2026-11-15T11:00:00.000Z";

/** An hc record that names terminal t1 and was not closed. A spec overrides only what it reads. */
function hcRecord(over: Partial<SessionRecord> = {}): SessionRecord {
  return {
    version: 1,
    backend: "hc",
    name: "image-trust-reader",
    paneId: "",
    terminal: "t1",
    model: "claude-sonnet-5-5",
    role: "reader",
    effort: "high",
    createdAt: CREATED_AT,
    ...over,
  };
}

/** An hc record that names no terminal id, as a record written before its start was recorded would. */
function hcRecordWithoutTerminal(
  starting?: boolean,
  over: Partial<SessionRecord> = {},
): SessionRecord {
  const record = hcRecord({
    ...(starting === undefined ? {} : { starting }),
    ...over,
  });
  delete record.terminal;
  return record;
}

/** A starting hc record with no terminal, created at `createdAt`. */
function startingRecord(createdAt: string): SessionRecord {
  return hcRecordWithoutTerminal(true, { createdAt });
}

/** A record with no backend, which is herdr: the record names no terminal. */
function herdrRecord(): SessionRecord {
  const record = hcRecord();
  delete record.backend;
  delete record.terminal;
  return record;
}

/** A clock that reads `now` and never sleeps; the rule reads only its time. */
function clockAt(now: Date): Clock {
  return { now: () => now, sleep: vi.fn() };
}

describe("isSessionClosed treats a session as closed once its hc terminal is finished or gone", () => {
  it("is closed when its terminal has finished", async () => {
    const terminals = new FakeTerminals();
    await terminals.run({ argv: ["claude"], cwd: "/work" });
    terminals.finish("t1", 0);

    await expect(
      isSessionClosed(hcRecord(), terminals, clockAt(NOW)),
    ).resolves.toBe(true);
  });

  it("is closed when its terminal is not found, since it was removed", async () => {
    const terminals = new FakeTerminals();

    await expect(
      isSessionClosed(hcRecord(), terminals, clockAt(NOW)),
    ).resolves.toBe(true);
  });

  it("is open while its terminal is live, so its name stays blocked", async () => {
    const terminals = new FakeTerminals();
    await terminals.run({ argv: ["claude"], cwd: "/work" });

    await expect(
      isSessionClosed(hcRecord(), terminals, clockAt(NOW)),
    ).resolves.toBe(false);
  });

  it("is open when hc fails with another error, so a failing lookup never frees the name", async () => {
    const terminals = new FakeTerminals();
    vi.spyOn(terminals, "get").mockResolvedValue(
      terminalError("unavailable", "hc is not running", "start hc"),
    );

    await expect(
      isSessionClosed(hcRecord(), terminals, clockAt(NOW)),
    ).resolves.toBe(false);
  });

  it("is closed when its record carries closedAt, whatever its terminal does", async () => {
    const terminals = new FakeTerminals();
    await terminals.run({ argv: ["claude"], cwd: "/work" });

    await expect(
      isSessionClosed(
        hcRecord({ closedAt: CLOSED_AT }),
        terminals,
        clockAt(NOW),
      ),
    ).resolves.toBe(true);
  });

  it("reads no terminal for a record that has closedAt", async () => {
    const terminals = new FakeTerminals();
    const get = vi.spyOn(terminals, "get");

    await isSessionClosed(
      hcRecord({ closedAt: CLOSED_AT }),
      terminals,
      clockAt(NOW),
    );

    expect(get).not.toHaveBeenCalled();
  });

  it("is closed for an hc record that names no terminal and is not starting", async () => {
    const terminals = new FakeTerminals();

    await expect(
      isSessionClosed(hcRecordWithoutTerminal(), terminals, clockAt(NOW)),
    ).resolves.toBe(true);
  });

  it("keeps a record with no backend open until it is closed, and reads no terminal for it", async () => {
    const terminals = new FakeTerminals();
    const get = vi.spyOn(terminals, "get");

    await expect(
      isSessionClosed(herdrRecord(), terminals, clockAt(NOW)),
    ).resolves.toBe(false);
    expect(get).not.toHaveBeenCalled();
  });
});

describe("isSessionClosed frees a starting record with no terminal only once it is stuck (#2848)", () => {
  it("is closed once its createdAt is STUCK_START_AGE_MS old and no live terminal carries its label", async () => {
    const terminals = new FakeTerminals();
    const createdAt = new Date(NOW.getTime() - STUCK_START_AGE_MS);

    await expect(
      isSessionClosed(
        startingRecord(createdAt.toISOString()),
        terminals,
        clockAt(NOW),
        true,
      ),
    ).resolves.toBe(true);
  });

  it("stays open while its createdAt is not yet STUCK_START_AGE_MS old, and asks hc for nothing", async () => {
    const terminals = new FakeTerminals();
    const list = vi.spyOn(terminals, "list");
    const createdAt = new Date(NOW.getTime() - (STUCK_START_AGE_MS - 1000));

    await expect(
      isSessionClosed(
        startingRecord(createdAt.toISOString()),
        terminals,
        clockAt(NOW),
        true,
      ),
    ).resolves.toBe(false);
    expect(list).not.toHaveBeenCalled();
  });

  it("stays open past the age while a live terminal carries the session's kore-session label", async () => {
    const terminals = new FakeTerminals();
    await terminals.run({
      argv: ["claude"],
      cwd: "/work",
      labels: { "kore-session": "image-trust-reader" },
    });
    const createdAt = new Date(NOW.getTime() - STUCK_START_AGE_MS);

    await expect(
      isSessionClosed(
        startingRecord(createdAt.toISOString()),
        terminals,
        clockAt(NOW),
        true,
      ),
    ).resolves.toBe(false);
  });
});

describe("isSessionClosed settles a stuck start by its labelled terminal and its createdAt (#2848)", () => {
  it("is closed past the age when its labelled terminal has finished", async () => {
    const terminals = new FakeTerminals();
    await terminals.run({
      argv: ["claude"],
      cwd: "/work",
      labels: { "kore-session": "image-trust-reader" },
    });
    terminals.finish("t1", 0);
    const createdAt = new Date(NOW.getTime() - STUCK_START_AGE_MS);

    await expect(
      isSessionClosed(
        startingRecord(createdAt.toISOString()),
        terminals,
        clockAt(NOW),
        true,
      ),
    ).resolves.toBe(true);
  });

  it("stays open past the age when the labelled lookup fails, so a failing lookup never frees the name", async () => {
    const terminals = new FakeTerminals();
    vi.spyOn(terminals, "list").mockResolvedValue(
      terminalError("unavailable", "hc is not running", "start hc"),
    );
    const createdAt = new Date(NOW.getTime() - STUCK_START_AGE_MS);

    await expect(
      isSessionClosed(
        startingRecord(createdAt.toISOString()),
        terminals,
        clockAt(NOW),
        true,
      ),
    ).resolves.toBe(false);
  });

  it("stays open when its createdAt cannot be parsed, and asks hc for nothing", async () => {
    const terminals = new FakeTerminals();
    const list = vi.spyOn(terminals, "list");

    await expect(
      isSessionClosed(
        startingRecord("not a time"),
        terminals,
        clockAt(NOW),
        true,
      ),
    ).resolves.toBe(false);
    expect(list).not.toHaveBeenCalled();
  });
});

describe("isSessionClosed with session-stuck-start-frees off keeps a starting record open, as on main (#2848)", () => {
  it("stays open with no terminal once its createdAt is past STUCK_START_AGE_MS, and asks hc for nothing", async () => {
    const terminals = new FakeTerminals();
    const list = vi.spyOn(terminals, "list");
    const createdAt = new Date(NOW.getTime() - STUCK_START_AGE_MS * 3);

    await expect(
      isSessionClosed(
        startingRecord(createdAt.toISOString()),
        terminals,
        clockAt(NOW),
        false,
      ),
    ).resolves.toBe(false);
    expect(list).not.toHaveBeenCalled();
  });

  it("stays open with no terminal when the flag is left to its default", async () => {
    const createdAt = new Date(NOW.getTime() - STUCK_START_AGE_MS * 3);

    await expect(
      isSessionClosed(
        startingRecord(createdAt.toISOString()),
        new FakeTerminals(),
        clockAt(NOW),
      ),
    ).resolves.toBe(false);
  });

  it("is closed for an hc record with no terminal that is not starting, as on main", async () => {
    await expect(
      isSessionClosed(
        hcRecordWithoutTerminal(),
        new FakeTerminals(),
        clockAt(NOW),
        false,
      ),
    ).resolves.toBe(true);
  });
});
