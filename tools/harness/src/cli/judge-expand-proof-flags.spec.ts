import { beforeEach, describe, expect, it, vi } from "vitest";
import { flagRefusals, refusalsOf } from "./judge-expand-proof-flags.js";
import {
  flagsAdded,
  proofRulesOnMain,
  type ProofRule,
  type ProofRules,
  verifiedFlagsOnMain,
} from "./judge-expand-proof-outcomes.js";

vi.mock("./judge-expand-proof-outcomes.js", () => ({
  flagsAdded: vi.fn(),
  proofRulesOnMain: vi.fn(),
  verifiedFlagsOnMain: vi.fn(),
}));

const REPO = "corekraft/kore";
const CATALOG = "infra/catalog/flags.yaml";
const PATCH = '+      "name": "new-flag",\n';
const LOCAL = ["local", "k3d-kore-local"];
const LOCAL_RULE: ProofRule = {
  environment: "local",
  names: LOCAL,
  live: false,
};
const VPS_RULE: ProofRule = { environment: "vps", names: "vps", live: true };

function localRules(names: readonly string[]): ProofRules {
  return {
    kind: "rules",
    rules: new Map(
      names.map((name): [string, ProofRule] => [name, LOCAL_RULE]),
    ),
  };
}

function apiReturning(output: string) {
  return vi.fn(async (_args: readonly string[]) => output);
}

function catalogRow(patch: string | null): string {
  return `${JSON.stringify([CATALOG, patch])}\n`;
}

const UNREADABLE_PATCH = `GitHub gave no readable patch for ${CATALOG}, so the flags it adds cannot be read. GitHub omits the patch of a large diff, and a rerun gets the same omission, so this command cannot prove expand PR 42. Send its contract back as missing proof with \`harness judge send-back <contract-pr> --reason "<why>" --category missing-proof\`, and name expand PR 42 to the lead.`;

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(proofRulesOnMain).mockImplementation(
    async (_api, _repo, _pr, names) => localRules(names),
  );
});

describe("flagRefusals passes an expand PR that adds no flag", () => {
  it("passes, and reads no flag name, when the expand PR does not change the flag catalog", async () => {
    expect(await flagRefusals(apiReturning(""), REPO, 42, LOCAL)).toEqual({
      kind: "passed",
    });
    expect(flagsAdded).not.toHaveBeenCalled();
  });

  it("passes when every flag the catalog patch adds has a confirmed local verification on main", async () => {
    vi.mocked(flagsAdded).mockReturnValue(["new-flag"]);
    vi.mocked(verifiedFlagsOnMain).mockResolvedValue(new Set(["new-flag"]));
    expect(
      await flagRefusals(apiReturning(catalogRow(PATCH)), REPO, 42, LOCAL),
    ).toEqual({ kind: "passed" });
  });

  it("passes a catalog patch that only removes a flag, because flagsAdded names no flag to check", async () => {
    vi.mocked(flagsAdded).mockReturnValue([]);
    expect(
      await flagRefusals(
        apiReturning(catalogRow('-  "name": "old",\n')),
        REPO,
        42,
        LOCAL,
      ),
    ).toEqual({ kind: "passed" });
    expect(verifiedFlagsOnMain).not.toHaveBeenCalled();
  });
});

describe("flagRefusals names each added flag with no confirmed local verification", () => {
  it("names an added flag that has no confirmed local verification on main", async () => {
    vi.mocked(flagsAdded).mockReturnValue(["new-flag"]);
    vi.mocked(verifiedFlagsOnMain).mockResolvedValue(new Set());
    expect(
      await flagRefusals(apiReturning(catalogRow(PATCH)), REPO, 42, LOCAL),
    ).toEqual({
      kind: "unverified",
      flags: [{ name: "new-flag", environment: "local" }],
    });
  });

  it("names only the added flags without a verification, and passes the verified one", async () => {
    vi.mocked(flagsAdded).mockReturnValue(["a-flag", "b-flag"]);
    vi.mocked(verifiedFlagsOnMain).mockResolvedValue(new Set(["b-flag"]));
    expect(
      await flagRefusals(apiReturning(catalogRow(PATCH)), REPO, 42, LOCAL),
    ).toEqual({
      kind: "unverified",
      flags: [{ name: "a-flag", environment: "local" }],
    });
  });

  it("reads the verified flags of main for the repository and the environment names, with no live run for local", async () => {
    const api = apiReturning(catalogRow(PATCH));
    vi.mocked(flagsAdded).mockReturnValue(["new-flag"]);
    vi.mocked(verifiedFlagsOnMain).mockResolvedValue(new Set(["new-flag"]));
    await flagRefusals(api, REPO, 42, LOCAL);
    expect(verifiedFlagsOnMain).toHaveBeenCalledWith(api, REPO, LOCAL, false);
  });
});

describe("flagRefusals asks each flag's proving environment, and a live run outside local", () => {
  beforeEach(() => {
    vi.mocked(flagsAdded).mockReturnValue(["new-flag"]);
    vi.mocked(proofRulesOnMain).mockResolvedValue({
      kind: "rules",
      rules: new Map([["new-flag", VPS_RULE]]),
    });
  });

  it("passes a vps-only flag that a vps live run confirms on main", async () => {
    vi.mocked(verifiedFlagsOnMain).mockImplementation(
      async (_api, _repo, names, live) =>
        new Set(names === "vps" && live === true ? ["new-flag"] : []),
    );
    expect(
      await flagRefusals(apiReturning(catalogRow(PATCH)), REPO, 42, LOCAL),
    ).toEqual({ kind: "passed" });
  });

  it("names a vps-only flag that no vps live run confirms, and the refusal names --environment vps", async () => {
    vi.mocked(verifiedFlagsOnMain).mockResolvedValue(new Set());
    const check = await flagRefusals(
      apiReturning(catalogRow(PATCH)),
      REPO,
      42,
      LOCAL,
    );
    expect(check).toEqual({
      kind: "unverified",
      flags: [{ name: "new-flag", environment: "vps" }],
    });
    expect(refusalsOf(42, check).join("\n")).toContain("--environment vps");
  });

  it("refuses with the catalog refusals, and reads no outcome, when the proving environments cannot be read", async () => {
    vi.mocked(proofRulesOnMain).mockResolvedValue({
      kind: "refused",
      refusals: ["catalog refusal"],
    });
    expect(
      await flagRefusals(apiReturning(catalogRow(PATCH)), REPO, 42, LOCAL),
    ).toEqual({ kind: "unreadable-catalog", refusals: ["catalog refusal"] });
    expect(verifiedFlagsOnMain).not.toHaveBeenCalled();
  });
});

describe("flagRefusals refuses a catalog patch it cannot read", () => {
  it("refuses with the unreadable-patch refusal when GitHub gives no patch for the catalog, and reads no outcome", async () => {
    expect(
      await flagRefusals(apiReturning(catalogRow(null)), REPO, 42, LOCAL),
    ).toEqual({ kind: "unreadable-patch", refusal: UNREADABLE_PATCH });
    expect(verifiedFlagsOnMain).not.toHaveBeenCalled();
  });

  it("refuses an empty patch the same way, because it names no flag to read", async () => {
    vi.mocked(flagsAdded).mockReturnValue(undefined);
    expect(
      await flagRefusals(apiReturning(catalogRow("")), REPO, 42, LOCAL),
    ).toEqual({
      kind: "unreadable-patch",
      refusal: UNREADABLE_PATCH,
    });
    expect(verifiedFlagsOnMain).not.toHaveBeenCalled();
  });
});

describe("flagRefusals reads GitHub's answer for the changed files", () => {
  it("asks GitHub for the changed files with a jq filter that reads each file in the array", async () => {
    const api = apiReturning("");
    await flagRefusals(api, REPO, 42, LOCAL);
    expect(api).toHaveBeenCalledWith([
      "api",
      "--paginate",
      "repos/corekraft/kore/pulls/42/files",
      "--jq",
      `.[] | select(.filename == "${CATALOG}") | [.filename, .patch] | @json`,
    ]);
  });

  it("reports unreadable files, and reads no outcome, when a changed-file row is not JSON", async () => {
    expect(
      await flagRefusals(apiReturning("not json\n"), REPO, 42, LOCAL),
    ).toEqual({ kind: "unreadable-files" });
    expect(verifiedFlagsOnMain).not.toHaveBeenCalled();
  });
});

describe("refusalsOf words each refusal for the person who ran the command", () => {
  it("gives no refusal for a passed check", () => {
    expect(refusalsOf(42, { kind: "passed" })).toEqual([]);
  });

  it("names harness judge expand-proof with the PR in the unreadable-output refusal", () => {
    expect(refusalsOf(42, { kind: "unreadable-files" })).toEqual([
      "gh returned unreadable output for the changed files of expand PR #42. Check `gh auth status`, then rerun `harness judge expand-proof 42`.",
    ]);
  });

  it("gives the unreadable-patch refusal the check already carries", () => {
    expect(
      refusalsOf(42, { kind: "unreadable-patch", refusal: UNREADABLE_PATCH }),
    ).toEqual([UNREADABLE_PATCH]);
  });

  it("gives the catalog refusals the check already carries", () => {
    expect(
      refusalsOf(42, { kind: "unreadable-catalog", refusals: ["one", "two"] }),
    ).toEqual(["one", "two"]);
  });

  it("gives one local refusal per flag, each naming the flag and harness judge expand-proof", () => {
    const flags = [
      { name: "a-flag", environment: "local" },
      { name: "b-flag", environment: "local" },
    ];
    expect(refusalsOf(42, { kind: "unverified", flags })).toEqual([
      "flag a-flag, added to infra/catalog/flags.yaml by expand PR #42, has no confirmed local verification outcome on main. Record one with `harness outcome record --idea <idea> --kind verification --source live-run --result confirmed --flag a-flag --environment local --evidence <run> --summary <text> --path <flagged path>`, merge it to main, then rerun `harness judge expand-proof 42`.",
      "flag b-flag, added to infra/catalog/flags.yaml by expand PR #42, has no confirmed local verification outcome on main. Record one with `harness outcome record --idea <idea> --kind verification --source live-run --result confirmed --flag b-flag --environment local --evidence <run> --summary <text> --path <flagged path>`, merge it to main, then rerun `harness judge expand-proof 42`.",
    ]);
  });

  it("gives a non-local refusal that names its environment, the live run and the release lock", () => {
    const [refusal] = refusalsOf(42, {
      kind: "unverified",
      flags: [{ name: "vps-flag", environment: "vps" }],
    });
    expect(refusal).toContain("has no confirmed vps verification outcome");
    expect(refusal).toContain("--source live-run --result confirmed");
    expect(refusal).toContain("--environment vps");
    expect(refusal).toContain("--lock release --charts <the lock's charts>");
  });
});
