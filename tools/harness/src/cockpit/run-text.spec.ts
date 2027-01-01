import { describe, expect, it } from "vitest";
import {
  acceptRunText,
  handPostOf,
  newestAcceptedOf,
  type Run,
} from "./run-text.js";

const run = (databaseId: number, displayTitle: string): Run => ({
  databaseId,
  displayTitle,
  status: "completed",
  conclusion: "success",
  url: `https://github.com/corekraft/kore/actions/runs/${databaseId}`,
});

describe("the accepted run ids of a post", () => {
  it("names the accepted run ids and the new run id once", () => {
    expect(acceptRunText([9, 10], 10)).toBe("9,10");
    expect(acceptRunText(undefined, 10)).toBe("10");
  });

  it("keeps an accepted run id only while it is the newest of its lane", () => {
    const runs = [
      run(9, "cockpit-lane-post other"),
      run(10, "cockpit-lane-post undercurrent"),
      run(11, "cockpit-lane-post undercurrent"),
    ];

    expect(newestAcceptedOf([9, 10], runs)).toEqual([9]);
    expect(newestAcceptedOf(undefined, runs)).toEqual([]);
  });

  it("names another lane by its name and the own lane by its command", () => {
    expect(
      handPostOf("cockpit-lane-post.yml", "cockpit-lane-post other", 9),
    ).toBe("have the lane `other` post again");
    expect(
      handPostOf("cockpit-lane-post.yml", "cockpit-lane-post undercurrent", 9),
    ).toBe(
      "post once by hand with `harness cockpit lane-publish --accept-run 9`",
    );
  });
});
