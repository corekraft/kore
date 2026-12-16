import { describe, expect, it, vi } from "vitest";
import {
  sweepExpiredTestUsers,
  testUserEndAttribute,
  type TestUserRecord,
} from "./signin-test-user-sweep.js";

const now = new Date("2026-12-16T12:00:00.000Z");

function testUser(id: string, endsAt?: string): TestUserRecord {
  return {
    id,
    attributes:
      endsAt === undefined ? {} : { [testUserEndAttribute]: [endsAt] },
  };
}

describe("sweepExpiredTestUsers", () => {
  it("removes each test user whose end time has passed, and keeps the one still in its window", async () => {
    const remove = vi.fn(async (_id: string) => {});
    const removed = await sweepExpiredTestUsers(
      [
        testUser("u-1", "2026-12-16T11:59:00.000Z"),
        testUser("u-2", "2026-12-16T12:01:00.000Z"),
      ],
      now,
      remove,
    );
    expect(removed).toEqual(["u-1"]);
    expect(remove).toHaveBeenCalledTimes(1);
    expect(remove).toHaveBeenCalledWith("u-1");
  });

  it("leaves a user with no end time alone, so an account without the mark is never removed", async () => {
    const remove = vi.fn(async (_id: string) => {});
    const removed = await sweepExpiredTestUsers(
      [testUser("u-person")],
      now,
      remove,
    );
    expect(removed).toEqual([]);
    expect(remove).not.toHaveBeenCalled();
  });

  it("refuses an end time it cannot read, names the user by its id, and removes nobody", async () => {
    const remove = vi.fn(async (_id: string) => {});
    await expect(
      sweepExpiredTestUsers(
        [
          testUser("u-1", "2026-12-16T11:59:00.000Z"),
          testUser("u-3", "not-a-date"),
        ],
        now,
        remove,
      ),
    ).rejects.toThrow(/test user u-3 has an end time that is not a date/);
    expect(remove).not.toHaveBeenCalled();
  });

  it("names the user it could not remove, and lists the users it removed before it", async () => {
    const remove = vi.fn(async (id: string) => {
      if (id === "u-2") {
        throw new Error("Keycloak refused: HTTP 500");
      }
    });
    await expect(
      sweepExpiredTestUsers(
        [
          testUser("u-1", "2026-12-16T11:00:00.000Z"),
          testUser("u-2", "2026-12-16T11:30:00.000Z"),
        ],
        now,
        remove,
      ),
    ).rejects.toThrow(
      "test user u-2 is past its end time but was not removed: Keycloak refused: HTTP 500. Removed before it: u-1. Fix the cause, then run the sweep again; it skips the users already removed.",
    );
  });
});
