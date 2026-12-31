import { describe, expect, it } from "vitest";
import { POST_GAP_MS } from "./lane-post.js";
import { FACTORY, HOLD, START, world } from "./watch-test-support.js";

describe("the watch across hosts and a hold file during a post", () => {
  it("waits until 4 minutes after the newest run of another host", async () => {
    const watch = world({ stopAfterSleeps: 8 });
    const created = START - 3 * 60_000;
    watch.add({
      databaseId: 5,
      workflow: FACTORY,
      status: "completed",
      conclusion: "success",
      createdAt: new Date(created).toISOString(),
    });
    watch.log(5, "202");
    const factoryAt: number[] = [];
    watch.publish.factory.mockImplementationOnce(async () => {
      factoryAt.push(watch.now());
      return watch.dispatch(FACTORY);
    });

    await watch.watch();

    expect(factoryAt).toHaveLength(1);
    expect(factoryAt[0]).toBeGreaterThanOrEqual(created + POST_GAP_MS);
    expect(watch.stdout.join("")).toContain("posts at most once in 4 minutes");
  });

  it("stops before the post when a hold file appears during the listing", async () => {
    const watch = world({ stopAfterSleeps: 100 });
    watch.onList(() => watch.files.add(HOLD));

    expect(await watch.watch()).toBe(0);
    expect(watch.publish.factory).not.toHaveBeenCalled();
    expect(watch.publish.lane).not.toHaveBeenCalled();
    expect(watch.stdout.at(-1)).toContain(HOLD);
  });
});
