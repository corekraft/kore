import { describe, expect, it } from "vitest";
import { ghCallLabel } from "./github-call-label.js";

describe("ghCallLabel: naming a gh invocation without its values", () => {
  it("names a subcommand by its first two words and drops what follows", () => {
    expect(ghCallLabel(["pr", "checks", "12", "--watch"])).toBe("pr checks");
  });

  it("names a one-word command by that word", () => {
    expect(ghCallLabel(["status"])).toBe("status");
  });

  it("skips a flag that takes a value before the words, and the value", () => {
    expect(ghCallLabel(["-R", "acme/app", "pr", "list"])).toBe("pr list");
  });

  it("names a bare gh call by gh", () => {
    expect(ghCallLabel([])).toBe("gh");
  });

  it("names an api call by its path, with every number in the path shown as :number", () => {
    expect(ghCallLabel(["api", "repos/acme/app/pulls/42/comments"])).toBe(
      "api repos/acme/app/pulls/:number/comments",
    );
  });

  it("never reads the value of a method flag as the api path", () => {
    expect(
      ghCallLabel(["api", "-X", "POST", "repos/acme/app/issues/7/labels"]),
    ).toBe("api repos/acme/app/issues/:number/labels");
  });

  it("keeps a boolean flag from hiding the api path that follows it", () => {
    expect(ghCallLabel(["api", "--paginate", "graphql"])).toBe("api graphql");
  });

  it("names an api call with no path by api alone", () => {
    expect(ghCallLabel(["api"])).toBe("api");
  });

  it("drops the query string of an api path, since its values are not names", () => {
    expect(
      ghCallLabel(["api", "repos/acme/app/pulls?per_page=100&state=open"]),
    ).toBe("api repos/acme/app/pulls");
  });

  it("cuts a label to 100 characters, the most a ledger label holds", () => {
    const long = `repos/${"a".repeat(200)}`;

    expect(ghCallLabel(["api", long])).toHaveLength(100);
  });

  it("leaves control characters out, so the ledger keeps the label", () => {
    expect(ghCallLabel(["pr", "view\n"])).toBe("pr view");
  });
});
