import { beforeEach, describe, expect, it, vi } from "vitest";
import { FlagError } from "./overlay.js";
import { entryName, entrySpans } from "./manifest-entries.js";
import { removeMember } from "./retire-remove.js";
import { withoutManifestEntry } from "./retire-manifest.js";

vi.mock("./manifest-entries.js");
vi.mock("./retire-remove.js");

const MANIFEST = `{
  "$schema": "./schemas/flags.schema.json",
  "retireSoakDays": 14,
  "flags":
    [
      {
        "name": "agentgateway-mesh-enrollment",
        "kind": "feature",
        "applies": ["local", "vps"]
      },
      {
        "name": "suborg-tenancy",
        "kind": "feature",
        "applies": ["local", "vps"],
        "requires":
          [
            "platform-organization-service-apis"
          ]
      },
      { "name": "acme-dns01", "kind": "feature", "applies": ["vps"] }
    ]
}
`;

const AGENTGATEWAY_ENTRY = `{
        "name": "agentgateway-mesh-enrollment",
        "kind": "feature",
        "applies": ["local", "vps"]
      }`;
const SUBORG_ENTRY = `{
        "name": "suborg-tenancy",
        "kind": "feature",
        "applies": ["local", "vps"],
        "requires":
          [
            "platform-organization-service-apis"
          ]
      }`;
const ACME_ENTRY =
  '{ "name": "acme-dns01", "kind": "feature", "applies": ["vps"] }';

const REMOVED = '{"retireSoakDays":14,"flags":[]}';

function spanOfEntry(text: string, entry: string): [number, number] {
  const start = text.indexOf(entry);
  if (start === -1) {
    throw new Error(`fixture has no entry ${entry.slice(0, 24)}`);
  }
  return [start, start + entry.length];
}

beforeEach(() => {
  vi.mocked(removeMember).mockReturnValue(REMOVED);
  vi.mocked(entryName).mockImplementation(
    (entry) => (JSON.parse(entry) as { name?: unknown }).name,
  );
  vi.mocked(entrySpans).mockReturnValue([
    spanOfEntry(MANIFEST, AGENTGATEWAY_ENTRY),
    spanOfEntry(MANIFEST, SUBORG_ENTRY),
    spanOfEntry(MANIFEST, ACME_ENTRY),
  ]);
});

describe("withoutManifestEntry", () => {
  it("removes the span of the named entry that spans several lines, and returns the text the removal leaves", () => {
    const result = withoutManifestEntry(MANIFEST, "suborg-tenancy");
    expect(removeMember).toHaveBeenCalledWith(
      MANIFEST,
      ...spanOfEntry(MANIFEST, SUBORG_ENTRY),
    );
    expect(result).toBe(REMOVED);
  });

  it("removes the span of the named entry written on one line, the last one in the list", () => {
    withoutManifestEntry(MANIFEST, "acme-dns01");
    expect(removeMember).toHaveBeenCalledWith(
      MANIFEST,
      ...spanOfEntry(MANIFEST, ACME_ENTRY),
    );
  });

  it("never removes an entry that only names the flag in its requires", () => {
    const manifest =
      '{ "flags": [ { "name": "a", "kind": "feature", "applies": [], "requires": ["b"] }, { "name": "b", "kind": "feature", "applies": [] } ] }';
    const entryA =
      '{ "name": "a", "kind": "feature", "applies": [], "requires": ["b"] }';
    const entryB = '{ "name": "b", "kind": "feature", "applies": [] }';
    vi.mocked(entrySpans).mockReturnValue([
      spanOfEntry(manifest, entryA),
      spanOfEntry(manifest, entryB),
    ]);

    withoutManifestEntry(manifest, "b");
    expect(removeMember).toHaveBeenCalledWith(
      manifest,
      ...spanOfEntry(manifest, entryB),
    );
  });

  it("refuses a flag the manifest does not declare, naming the manifest, and removes nothing", () => {
    expect(() => withoutManifestEntry(MANIFEST, "no-such-flag")).toThrow(
      FlagError,
    );
    expect(() => withoutManifestEntry(MANIFEST, "no-such-flag")).toThrow(
      /infra\/catalog\/flags\.yaml does not declare no-such-flag/,
    );
    expect(removeMember).not.toHaveBeenCalled();
  });

  it("refuses a removal that would leave the manifest unreadable, so the file is never written broken", () => {
    vi.mocked(removeMember).mockReturnValue('{ "flags": [');
    expect(() => withoutManifestEntry(MANIFEST, "acme-dns01")).toThrow(
      /Removing acme-dns01 would leave infra\/catalog\/flags\.yaml unreadable, so it is unchanged\./,
    );
  });
});
