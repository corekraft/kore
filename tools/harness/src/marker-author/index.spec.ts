import { describe, expect, it, vi } from "vitest";
import * as flag from "./flag.js";
import * as knownAccounts from "./known-accounts.js";
import * as read from "./read.js";
import * as trust from "./trust.js";
import * as markerAuthor from "./index.js";

vi.mock("./flag.js");
vi.mock("./known-accounts.js");
vi.mock("./read.js");
vi.mock("./trust.js");

const PUBLIC_NAMES = [
  "KNOWN_APP_LOGINS",
  "MARKER_AUTHORS_FLAG",
  "MARKER_AUTHORS_HELP",
  "authorOf",
  "authorShapeError",
  "isTrusted",
  "issueAuthorsOf",
  "markerAuthorsOn",
  "trustedAuthor",
  "trustedComments",
  "trustedRows",
];

describe("marker-author barrel", () => {
  it("exposes exactly the public names, and no internal helper", () => {
    expect(Object.keys(markerAuthor).sort()).toEqual(PUBLIC_NAMES);
  });

  it("re-exports the known accounts and help text the known-accounts module defines", () => {
    expect(markerAuthor.KNOWN_APP_LOGINS).toBe(knownAccounts.KNOWN_APP_LOGINS);
    expect(markerAuthor.MARKER_AUTHORS_HELP).toBe(
      knownAccounts.MARKER_AUTHORS_HELP,
    );
  });

  it("re-exports the flag name and the flag reader the flag module defines", () => {
    expect(markerAuthor.MARKER_AUTHORS_FLAG).toBe(flag.MARKER_AUTHORS_FLAG);
    expect(markerAuthor.markerAuthorsOn).toBe(flag.markerAuthorsOn);
  });

  it("re-exports the author readers the read module defines", () => {
    expect(markerAuthor.authorOf).toBe(read.authorOf);
    expect(markerAuthor.authorShapeError).toBe(read.authorShapeError);
  });

  it("re-exports the trust checks the trust module defines", () => {
    expect(markerAuthor.trustedAuthor).toBe(trust.trustedAuthor);
    expect(markerAuthor.trustedComments).toBe(trust.trustedComments);
  });
});
