import { describe, expect, it } from "vitest";
import { domainGuides, registryProblems, rootGuide } from "../help/index.js";
import { domains } from "./domains.js";
import { factoryPublishHelp, publishHelp, uptimeHelp } from "./cockpit-help.js";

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

describe("publishHelp says which step link the snapshot leaves out", () => {
  it("names each github.com issue or pull link that is not an allowed link of the repository of the records", () => {
    expect(publishHelp.purpose).toContain(
      "a github.com issue or pull link that is not an allowed link of https://github.com/corekraft/kore/",
    );
  });
});

describe("publishHelp tells the truth about the network and the credential", () => {
  it("says the dry run makes no network call and reads no credential", () => {
    expect(publishHelp.flags["dry-run"]).toContain("makes no network call");
    expect(publishHelp.flags["dry-run"]).toContain("reads no credential");
  });
});

describe("publishHelp names the platform commit and what an empty value does", () => {
  it("says an empty value leaves the platform services out, and that the commit is read from this clone", () => {
    expect(publishHelp.flags["platform-commit"]).toContain(
      "An empty value leaves the platform services out.",
    );
    expect(publishHelp.flags["platform-commit"]).toContain(
      "git fetch --depth=1 origin <commit>",
    );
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

describe("factoryPublishHelp says how main is judged", () => {
  it.each([
    "readMainRed",
    "the rules of main",
    "the push runs",
    "check runs",
    "prints its causes on stderr",
    "never green",
    "name no required check",
    "failed, timed out, was cancelled, did not start or needs an action",
    "is stale, is only skipped, is only neutral",
    "the push runs of the head commit cannot be read",
    "each with a next step",
    "ended without success",
    "may not have posted its checks",
  ])("names %s", (words) => {
    const { purpose, effects } = factoryPublishHelp;

    expect(`${purpose} ${effects.detail}`).toContain(words);
  });
});

describe("factoryPublishHelp says which failures end the command", () => {
  const meaningOf = (code: number) =>
    factoryPublishHelp.exits.find((exit) => exit.code === code)?.meaning;

  it("exits 0 with an unknown state of main", () => {
    expect(meaningOf(0)).toContain("also when the state of main is unknown");
  });

  it("names the reads that stop the command", () => {
    expect(meaningOf(1)).toContain("the GitHub query, a gh run list call");
  });

  it("names the read of the flag file on main among them", () => {
    expect(meaningOf(1)).toContain("the read of the flag file on main");
  });
});
