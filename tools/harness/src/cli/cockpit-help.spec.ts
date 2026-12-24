import { describe, expect, it } from "vitest";
import { domainGuides, registryProblems, rootGuide } from "../help/index.js";
import { domains } from "./domains.js";
import { publishHelp, uptimeHelp } from "./cockpit-help.js";

describe("the whole command table passes the help registry the CLI checks, with the cockpit domain in it", () => {
  it("reports no problem for any command, help record or guide", () => {
    expect(
      registryProblems({
        domains,
        guides: domainGuides,
        root: rootGuide,
      }),
    ).toEqual([]);
  });
});

describe("publishHelp tells the truth about the network and the credential", () => {
  it("says the dry run makes no network call and reads no credential", () => {
    expect(publishHelp.flags["dry-run"]).toContain("makes no network call");
    expect(publishHelp.flags["dry-run"]).toContain("reads no credential");
  });
});

describe("the cockpit post help names no default target", () => {
  it("says a post with neither variable set is refused, and names no default target", () => {
    expect({
      publish: publishHelp.whenNot,
      uptime: uptimeHelp.purpose,
    }).toStrictEqual({
      publish: expect.stringContaining("is refused"),
      uptime: expect.stringContaining("is refused"),
    });
    expect(publishHelp.whenNot).not.toContain("goes to nonprod");
    expect(uptimeHelp.purpose).not.toContain("goes to nonprod");
    expect(uptimeHelp.exits[1]!.meaning).not.toContain("otherwise");
  });
});
