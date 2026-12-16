export const testUserEndAttribute = "kore-test-ends-at";

export interface TestUserRecord {
  id: string;
  attributes?: Record<string, string[] | undefined> | undefined;
}

export type RemoveTestUser = (id: string) => Promise<void>;

function endTimeOf(user: TestUserRecord): number | undefined {
  const raw = user.attributes?.[testUserEndAttribute]?.[0];
  if (raw === undefined) {
    return undefined;
  }
  const time = Date.parse(raw);
  if (Number.isNaN(time)) {
    throw new Error(
      `test user ${user.id} has an end time that is not a date: "${raw}". The sweep removed nobody. Give the user an ISO 8601 end time through the test-user creator, then run the sweep again.`,
    );
  }
  return time;
}

export async function sweepExpiredTestUsers(
  users: readonly TestUserRecord[],
  now: Date,
  remove: RemoveTestUser,
): Promise<string[]> {
  const expired = users.flatMap((user) => {
    const endsAt = endTimeOf(user);
    return endsAt !== undefined && endsAt < now.getTime() ? [user.id] : [];
  });
  const removed: string[] = [];
  for (const id of expired) {
    try {
      await remove(id);
    } catch (error) {
      const reason = error instanceof Error ? error.message : String(error);
      throw new Error(
        `test user ${id} is past its end time but was not removed: ${reason}. Removed before it: ${removed.join(", ") || "none"}. Fix the cause, then run the sweep again; it skips the users already removed.`,
      );
    }
    removed.push(id);
  }
  return removed;
}
