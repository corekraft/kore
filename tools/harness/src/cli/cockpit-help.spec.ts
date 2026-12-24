import { describe, expect, it } from "vitest";
import { domainGuides, registryProblems, rootGuide } from "../help/index.js";
import { domains } from "./domains.js";
import { factoryPublishHelp, publishHelp } from "./cockpit-help.js";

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

describe("factoryPublishHelp says how main is judged", () => {
  it.each([
    "readMainRed",
    "the rules of main",
    "the push runs",
    "check runs",
    "prints its causes on stderr",
    "never green",
    "name no required check",
    "ended with no verdict",
    "ended without success",
    "may not have posted its checks",
  ])("names %s", (words) => {
    const { purpose, effects } = factoryPublishHelp;

    expect(`${purpose} ${effects.detail}`).toContain(words);
  });
});
