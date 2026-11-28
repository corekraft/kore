// Docs: docs/decisions/0149-a-feature-flag-retires-after-it-soaks-on-in-every-environment-it-applies-to.md
import { beforeEach, describe, expect, it, vi } from "vitest";
import { featuresSpan, FlagError, type Overlay } from "./overlay.js";
import { removeMember } from "./retire-remove.js";
import { withoutFlag } from "./retire-overlay.js";

vi.mock("./overlay.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./overlay.js")>()),
  featuresSpan: vi.fn(),
}));
vi.mock("./retire-remove.js");

const PATH = "infra/environments/local/environment.yaml";
const OPEN = '"features": {';
/** What the removal returns for any span, so the test checks what withoutFlag does with it. */
const REMOVED = '{"name":"local","features":{}}';

/** A local overlay as prettier writes it, with the features map the given text lays out. */
function overlayOf(features: string): Overlay {
  const text = `{\n  "name": "local",\n  ${OPEN}\n${features}\n  },\n  "imageInventory": "audit"\n}\n`;
  return {
    environment: "local",
    path: PATH,
    text,
    features: {},
    production: false,
  };
}

/** The span of the first occurrence of a member's text in the overlay, as removeMember is given it. */
function spanOfMember(text: string, member: string): [number, number] {
  const start = text.indexOf(member);
  if (start === -1) {
    throw new Error(`fixture has no ${member}`);
  }
  return [start, start + member.length];
}

/** featuresSpan as the overlay reads it: the text between a features map's braces, or undefined without one. */
function featuresSpanStub(text: string): [number, number] | undefined {
  const open = text.indexOf(OPEN);
  if (open === -1) {
    return undefined;
  }
  const start = open + OPEN.length;
  return [start, text.indexOf("\n  }", start)];
}

const ON =
  '    "suborg-tenancy": true,\n    "platform-sync-window": false,\n    "acme-dns01": true';

beforeEach(() => {
  vi.mocked(featuresSpan).mockImplementation(featuresSpanStub);
  vi.mocked(removeMember).mockReturnValue(REMOVED);
});

describe("withoutFlag", () => {
  it("reads the features map of the overlay it was given", () => {
    const overlay = overlayOf(ON);
    withoutFlag(overlay, "platform-sync-window");
    expect(featuresSpan).toHaveBeenCalledWith(overlay.text);
  });

  it("removes the span of an entry that is on, and returns the text the removal leaves", () => {
    const overlay = overlayOf(ON);
    const result = withoutFlag(overlay, "platform-sync-window");
    expect(removeMember).toHaveBeenCalledWith(
      overlay.text,
      ...spanOfMember(overlay.text, '"platform-sync-window": false'),
    );
    expect(result).toBe(REMOVED);
  });

  it("removes the span of an entry that is off, the same as one that is on", () => {
    const overlay = overlayOf(
      '    "suborg-tenancy": false,\n    "acme-dns01": true',
    );
    withoutFlag(overlay, "suborg-tenancy");
    expect(removeMember).toHaveBeenCalledWith(
      overlay.text,
      ...spanOfMember(overlay.text, '"suborg-tenancy": false'),
    );
  });

  it("removes the span of the last entry of the features map", () => {
    const overlay = overlayOf('    "acme-dns01": true');
    withoutFlag(overlay, "acme-dns01");
    expect(removeMember).toHaveBeenCalledWith(
      overlay.text,
      ...spanOfMember(overlay.text, '"acme-dns01": true'),
    );
  });

  it("never removes the span of a flag whose name only starts another's", () => {
    const overlay = overlayOf(
      '    "suborg": true,\n    "suborg-tenancy": true',
    );
    withoutFlag(overlay, "suborg");
    expect(removeMember).toHaveBeenCalledWith(
      overlay.text,
      ...spanOfMember(overlay.text, '"suborg": true'),
    );
  });

  it("refuses a flag the overlay does not declare, naming the overlay, and removes nothing", () => {
    const overlay = overlayOf('    "acme-dns01": true');
    expect(() => withoutFlag(overlay, "suborg-tenancy")).toThrow(FlagError);
    expect(() => withoutFlag(overlay, "suborg-tenancy")).toThrow(
      `${PATH} does not declare suborg-tenancy in its features map`,
    );
    expect(removeMember).not.toHaveBeenCalled();
  });

  it("refuses an overlay with no features map, and removes nothing", () => {
    const overlay = { ...overlayOf(ON), text: '{ "name": "local" }\n' };
    expect(() => withoutFlag(overlay, "acme-dns01")).toThrow(
      `${PATH} does not declare acme-dns01 in its features map`,
    );
    expect(removeMember).not.toHaveBeenCalled();
  });

  it("refuses a removal that would leave the overlay unreadable, so the file is never written broken", () => {
    vi.mocked(removeMember).mockReturnValue('{ "features": ');
    const overlay = overlayOf(ON);
    expect(() => withoutFlag(overlay, "acme-dns01")).toThrow(
      `Removing acme-dns01 would leave ${PATH} unreadable, so it is unchanged.`,
    );
  });
});
