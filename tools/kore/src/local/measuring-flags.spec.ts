import { describe, expect, it, vi } from "vitest";
import {
  LEDGER_PATH,
  MEASURES_LOCAL_FLAG,
  measuringPointer,
  type PointerInput,
} from "./measuring-flags.js";

const ROOT = "/repo";
const LINE_END = "\n";
const POINTER_PREFIX =
  "Flags on in local under the measurement proof, with no verification outcome yet: ";
const POINTER_SUFFIX =
  ". Run `harness flag progress --environment local` to see each flag and its proof.";

function activation(label: string, proof?: string): string {
  return JSON.stringify({
    kind: "flag.activated",
    label,
    ...(proof === undefined ? {} : { proof }),
  });
}

function input(
  lines: string[],
  overrides: Partial<PointerInput> = {},
): PointerInput {
  return {
    root: ROOT,
    environment: {
      name: "local",
      features: { [MEASURES_LOCAL_FLAG]: true, "review-delta": true },
    },
    readText: vi.fn(() => Promise.resolve(lines.join(LINE_END))),
    ...overrides,
  };
}

describe("measuringPointer", () => {
  it("names each flag on in local that was activated under the measurement proof", async () => {
    const pointer = await measuringPointer(
      input(
        [
          activation("review-delta@local", "measurement"),
          activation("unit-spec-mock-lint@local", "measurement"),
        ],
        {
          environment: {
            name: "local",
            features: {
              [MEASURES_LOCAL_FLAG]: true,
              "review-delta": true,
              "unit-spec-mock-lint": true,
            },
          },
        },
      ),
    );
    expect(pointer).toBe(
      `${POINTER_PREFIX}review-delta, unit-spec-mock-lint${POINTER_SUFFIX}`,
    );
  });

  it("reads the ledger under the repository root", async () => {
    const read = vi.fn(() => Promise.resolve(""));
    await measuringPointer(input([], { readText: read }));
    expect(read).toHaveBeenCalledWith(`${ROOT}/${LEDGER_PATH}`);
  });
});

describe("measuringPointer stays silent", () => {
  it("names nothing when the gate flag is off, so the failure is unchanged", async () => {
    const pointer = await measuringPointer(
      input([activation("review-delta@local", "measurement")], {
        environment: {
          name: "local",
          features: { [MEASURES_LOCAL_FLAG]: false, "review-delta": true },
        },
      }),
    );
    expect(pointer).toBeUndefined();
  });

  it("names nothing in an environment other than local", async () => {
    const pointer = await measuringPointer(
      input([activation("review-delta@vps", "measurement")], {
        environment: {
          name: "vps",
          features: { [MEASURES_LOCAL_FLAG]: true, "review-delta": true },
        },
      }),
    );
    expect(pointer).toBeUndefined();
  });

  it("names nothing for an activation that recorded a verification outcome, not a measurement", async () => {
    const pointer = await measuringPointer(
      input([activation("review-delta@local")], {
        environment: {
          name: "local",
          features: { [MEASURES_LOCAL_FLAG]: true, "review-delta": true },
        },
      }),
    );
    expect(pointer).toBeUndefined();
  });

  it("leaves out a flag that is no longer on in local", async () => {
    const pointer = await measuringPointer(
      input([activation("review-delta@local", "measurement")], {
        environment: {
          name: "local",
          features: { [MEASURES_LOCAL_FLAG]: true, "review-delta": false },
        },
      }),
    );
    expect(pointer).toBeUndefined();
  });

  it("names a flag once when it was activated under measurement more than once", async () => {
    const pointer = await measuringPointer(
      input([
        activation("review-delta@local", "measurement"),
        activation("review-delta@local", "measurement"),
      ]),
    );
    expect(pointer).toBe(`${POINTER_PREFIX}review-delta${POINTER_SUFFIX}`);
  });

  it("skips a ledger line that is not JSON and still names the rest", async () => {
    const pointer = await measuringPointer(
      input(["not json", activation("review-delta@local", "measurement")]),
    );
    expect(pointer).toBe(`${POINTER_PREFIX}review-delta${POINTER_SUFFIX}`);
  });

  it("names nothing when the ledger cannot be read, so the real failure is never replaced", async () => {
    const pointer = await measuringPointer(
      input([], {
        readText: () => Promise.reject(new Error("ENOENT: no such file")),
      }),
    );
    expect(pointer).toBeUndefined();
  });
});
