import { describe, expect, it, vi } from "vitest";
import {
  INVENTORY_PATH,
  InventoryError,
  WINDOW_HOST,
  parseBlockMap,
  readMaintenance,
  windowOf,
  windowRefusal,
  type BlockMap,
  type MaintenanceRead,
} from "./panes-window-check.js";

vi.mock("node:path", () => ({
  join: vi.fn((...parts: string[]) => parts.join("/")),
}));

const INVENTORY = `all:
  hosts:
    kore-vps:
      ansible_user: debian
      ansible_become: true
      k3s_maintenance_window:
        confirmed: true
        weekday: sunday
        hour_utc: 3
    kore-agents:
      ansible_host: 10.77.0.10
      ansible_ssh_common_args: -o ProxyJump=debian@kore-vps -o StrictHostKeyChecking=accept-new
`;

function inventoryWith(
  window: BlockMap | undefined,
  host = WINDOW_HOST,
): BlockMap {
  return {
    all: {
      hosts: {
        [host]: window === undefined ? {} : { k3s_maintenance_window: window },
      },
    },
  };
}

const SUNDAY_AT_THREE: BlockMap = {
  confirmed: "true",
  weekday: "sunday",
  hour_utc: "3",
};

const OPEN_AT = "2026-12-06T03:30:00.000Z";

const GRACE_MS = 300_000;

describe("parseBlockMap reads the block-style maps of the inventory and refuses any other shape", () => {
  it("reads nested keys and their scalar values, as the inventory states them", () => {
    expect(parseBlockMap(INVENTORY)).toEqual({
      all: {
        hosts: {
          "kore-vps": {
            ansible_user: "debian",
            ansible_become: "true",
            k3s_maintenance_window: {
              confirmed: "true",
              weekday: "sunday",
              hour_utc: "3",
            },
          },
          "kore-agents": {
            ansible_host: "10.77.0.10",
            ansible_ssh_common_args:
              "-o ProxyJump=debian@kore-vps -o StrictHostKeyChecking=accept-new",
          },
        },
      },
    });
  });

  it("ignores blank lines and whole-line comments", () => {
    expect(parseBlockMap("# the inventory\n\nall:\n  hosts: {}\n")).toEqual({
      all: { hosts: "{}" },
    });
  });

  it.each([
    ["a list item", "all:\n  - one\n"],
    ["a line with no key", "all\n"],
    ["a tab for indentation", "all:\n\thosts: {}\n"],
    ["a key repeated in one map", "all: 1\nall: 2\n"],
    ["a line indented under a value", "all: 1\n  hosts: 2\n"],
  ])("refuses %s, and names the line", (_label, text) => {
    expect(() => parseBlockMap(text)).toThrow(InventoryError);
    expect(() => parseBlockMap(text)).toThrow(/line \d+/);
  });
});

describe("windowOf reads the maintenance window that the inventory names for kore-vps", () => {
  it("reads the weekday and the whole hour UTC of kore-vps's k3s_maintenance_window", () => {
    expect(windowOf(inventoryWith(SUNDAY_AT_THREE))).toEqual({
      window: { weekday: "sunday", hourUtc: 3 },
    });
  });

  it("accepts a quoted weekday in any case, as the playbook's lower filter does", () => {
    expect(
      windowOf(inventoryWith({ ...SUNDAY_AT_THREE, weekday: '"Sunday"' })),
    ).toEqual({ window: { weekday: "sunday", hourUtc: 3 } });
  });

  it("refuses an inventory with no kore-vps host, and names the host", () => {
    const read = windowOf(inventoryWith(SUNDAY_AT_THREE, "kore-agents"));
    expect(read).toEqual({ unreadable: expect.stringContaining(WINDOW_HOST) });
  });

  it("refuses a kore-vps host with no k3s_maintenance_window, and names the key", () => {
    expect(windowOf(inventoryWith(undefined))).toEqual({
      unreadable: expect.stringContaining("k3s_maintenance_window"),
    });
  });

  it("refuses a weekday that is not a day name, and names the weekday", () => {
    const read = windowOf(
      inventoryWith({ ...SUNDAY_AT_THREE, weekday: "someday" }),
    );
    expect(read).toEqual({ unreadable: expect.stringContaining("weekday") });
  });

  it.each(["3.5", "24", "-1", "three", ""])(
    "refuses hour_utc %j, which is not a whole hour from 0 to 23, and names hour_utc",
    (raw) => {
      const read = windowOf(
        inventoryWith({ ...SUNDAY_AT_THREE, hour_utc: raw }),
      );
      expect(read).toEqual({ unreadable: expect.stringContaining("hour_utc") });
    },
  );
});

describe("readMaintenance reads the inventory at its repository path and refuses when it cannot", () => {
  it("reads the inventory under the root it is given, and returns its window", async () => {
    const paths: string[] = [];
    const read = await readMaintenance((path) => {
      paths.push(path);
      return Promise.resolve(INVENTORY);
    }, "/repo");

    expect(paths).toEqual([`/repo/${INVENTORY_PATH}`]);
    expect(read).toEqual({ window: { weekday: "sunday", hourUtc: 3 } });
  });

  it("refuses, and names the file and the cause, when the inventory cannot be read", async () => {
    const read = await readMaintenance(
      () => Promise.reject(new Error("ENOENT: no such file")),
      "/repo",
    );

    expect(read).toEqual({
      unreadable: expect.stringContaining("ENOENT: no such file"),
    });
    expect(read).toEqual({
      unreadable: expect.stringContaining(INVENTORY_PATH),
    });
  });

  it("refuses, and names the line, when the inventory has a shape this reader does not read", async () => {
    const read = await readMaintenance(
      () => Promise.resolve("all:\n  - one\n"),
      "/repo",
    );

    expect(read).toEqual({
      unreadable: expect.stringContaining("line 2"),
    });
  });
});

describe("windowRefusal lets the stop run only inside the window the inventory names", () => {
  const sundayAtThree: MaintenanceRead = {
    window: { weekday: "sunday", hourUtc: 3 },
  };

  it("lets the stop run at any minute of the window's weekday and hour UTC", () => {
    expect(windowRefusal(sundayAtThree, OPEN_AT, GRACE_MS)).toBeUndefined();
    expect(
      windowRefusal(sundayAtThree, "2026-12-06T03:54:59.999Z", GRACE_MS),
    ).toBeUndefined();
  });

  it("refuses a stop whose grace period would end after the window, so no pane is stopped outside it", () => {
    const refusal = windowRefusal(
      sundayAtThree,
      "2026-12-06T03:55:00.000Z",
      GRACE_MS,
    );
    expect(refusal).toContain(
      "the grace period would end at 2026-12-06T04:00:00.000Z",
    );
    expect(refusal).toContain("Nothing was notified or stopped");
  });

  it.each([
    ["the hour before", "2026-12-06T02:59:00.000Z", "sunday at hour 2"],
    ["the hour after", "2026-12-06T04:00:00.000Z", "sunday at hour 4"],
    [
      "another day at the same hour",
      "2026-12-07T03:00:00.000Z",
      "monday at hour 3",
    ],
  ])("refuses %s and names the window and the clock", (_label, now, clock) => {
    const refusal = windowRefusal(sundayAtThree, now, GRACE_MS);
    expect(refusal).toContain("sunday at hour 3 UTC");
    expect(refusal).toContain(`the clock reads ${clock} UTC`);
    expect(refusal).toContain("Nothing was notified or stopped");
  });

  it("refuses when the window was not read at all, and says the window cannot be read", () => {
    expect(windowRefusal(undefined, OPEN_AT, GRACE_MS)).toEqual(
      expect.stringContaining("cannot be read"),
    );
  });

  it("refuses an unreadable window, names the cause, and says nothing was stopped", () => {
    const refusal = windowRefusal(
      { unreadable: "the file is missing" },
      OPEN_AT,
      GRACE_MS,
    );
    expect(refusal).toContain("the file is missing");
    expect(refusal).toContain("Nothing was notified or stopped");
  });

  it("names the issue that removes --window, and tells no agent to restore the removed host", () => {
    const refusal = windowRefusal(
      { unreadable: "the file is missing" },
      OPEN_AT,
      GRACE_MS,
    );
    expect(refusal).toContain("https://github.com/corekraft/kore/issues/8249");
    expect(refusal).not.toContain("Fix the window under");
  });

  it("tells the agent what to run instead: a stop without --window, and each other pane's creator to close it", () => {
    const refusal = windowRefusal(
      { unreadable: "the file is missing" },
      OPEN_AT,
      GRACE_MS,
    );
    expect(refusal).toContain("run harness panes stop --yes");
    expect(refusal).toContain("let each other pane's creator close it");
  });
});
