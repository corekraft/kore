import { describe, expect, it } from "vitest";
import { domainGuides, registryProblems, rootGuide } from "../help/index.js";
import { domains } from "./domains.js";
import { publishHelp } from "./cockpit-help.js";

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
  it("names each issue or pull link outside the repository of the records", () => {
    expect(publishHelp.purpose).toContain(
      "a github.com issue or pull link outside https://github.com/corekraft/kore/",
    );
  });
});

describe("publishHelp tells the truth about the network and the credential", () => {
  it("says the dry run makes no network call and reads no credential", () => {
    expect(publishHelp.flags["dry-run"]).toContain("makes no network call");
    expect(publishHelp.flags["dry-run"]).toContain("reads no credential");
  });
});
