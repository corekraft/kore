import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { matchedText } from "./matched-text.js";
import {
  MONEY_SCREEN_REASON,
  moneyScreenHolds,
  moneyScreenReason,
  screenedText,
} from "./money-screen.js";

vi.mock("./matched-text.js", () => ({
  matchedText: vi.fn(),
}));

const HOLDS: readonly string[] = [
  "Should we enable the Hetzner backup add-on for kore-vps?",
  "Turn on the uptime addon at Cloudflare.",
  "Enable Hetzner backups for kore-vps.",
  "Turn on the Hetzner snapshots.",
  "Option B: keep logs in Loki. Cost: usage-based.",
  "Register the domain for the new service.",
  "Renew the domain for another year.",
  "Order a new VPS for the backups.",
  "Create a cloud bucket for the backups.",
  "Store the archive in a bucket on Backblaze.",
  "It costs 40 a month.",
  "Pay the invoice before Friday.",
  "Start the free trial today.",
  "Move to the pricing page.",
  "Charge $5 a month.",
  "The plan costs 5 USD.",
  "Upgrade the plan to the paid tier.",
  "The hosting budget is 40 EUR.",
  "Buy the license key.",
  "It costs nothing.",
  "PRICING is unchanged.",
  "Register the example.com domain.",
  "Renew the example.com domain for another year.",
  "Register example.com as the platform domain.",
  "Provision a CPX31 (4 vCPU, 8.0 GB) server for the cluster.",
  "Store the archive in the aws.example bucket.",
  "Add two seats to GitHub Team.",
  "We added a seat for the new reviewer.",
  "Add a seat on the GitHub Team plan.",
  "Upgrade to GitHub Team.",
  "Upgrading to a paid GitHub plan.",
  "Get a second node for the cluster.",
  "Create a droplet for the backups.",
  "Ordered a node for the cluster.",
  "Rented a node for the review.",
  "Added a node to the cluster.",
  "Provisioned a node for the cluster.",
  "Use Object Storage for the backups.",
  "Create a Storage Box for the backups.",
  "Start the 14-day trial today.",
  "Start the trial on Friday.",
  "The trial expires on Friday.",
  "The trial is expiring on Friday.",
  "The trial is converting next week.",
  "The trial converts next week.",
  "The trial ended on Monday.",
  "Started the trial on Monday.",
  "Extended the trial by a week.",
  "The monthly bill goes up in May.",
  "The overage charges start in May.",
  "Signed up for Resend this morning.",
  "Register with Resend before the release.",
  "Attach a 200 GB Hetzner volume for the backups and issue its read-write API token.",
  "Dispatch the live workflow that provisions a second Hetzner volume for backups.",
  "Move the loop backups to a bigger Hetzner box in the same class.",
  "Approve the idea to attach a 200 GB volume and add its API token.",
  "Accept the recurring charge.",
  "Add a second volume for the backups.",
  "Use a 200 GB disk.",
  "Attach a volume for the backups.",
  "Use block storage.",
  "The vendor charges us.",
  "The saving has a ceiling of about 10 percent of all-in cost.",
  "The running costs go up in May.",
  "Accept the cost of the Resend account.",
  "Hetzner lists the cost on its site.",
  "The cost per month is not known.",
  "The cost is 40.",
  "The bigger machine is more costly to host.",
  "How much does the mail service cost?",
  "The brief does not say what the mail relay costs.",
  "Approve the cost.",
  "The second option costs more.",
  "It costs us a fortune.",
  "It costs the owner a fortune.",
  "The model costs rise with each review.",
  "The cost of the server is open.",
  "The extra cost starts in May.",
  "Option B: move the vps to a CX42. Cost: about double the current one.",
  "Use managed Postgres from Neon. Cost: ongoing, and it rises with each tenant.",
  "Take the larger class. Cost: roughly twice the present one.",
  "Cost: a public name and an annual registration.",
  "The ongoing cost is not known.",
  "- B. Add a CX52 at Hetzner. - Cost: about the same as today's host.",
  "This doubles the cost of every pull request.",
  "Resize the agents host to the next size up. It costs about twice as much as today.",
  "Move kore-agents to the next size up. Cost: more than today.",
  "Send it through Postmark. Cost: grows with the number of alerts.",
  "Use Blacksmith runners. Cost: per minute of run time.",
  "Move to the next size up. **Cost:** half as much again.",
  "Take the managed one. The cost goes up with each tenant.",
  "Use a new vendor. Cost: not known.",
  "Cost: $0.50 a month.",
  "Cost: $0 up front. Buy the license key.",
  "Cost: $0 now, then $40 a month.",
  "Cost: 0.5 USD.",
  "Cost: $10 a month.",
  "Cost: 0 and a second node for the cluster.",
  "Cost: 12.00 USD.",
  "It is 1.0 USD a month.",
  "Cost: 1,000 euros a year.",
  "It is 12.00 USD.",
  "The bill is 1,000 euros.",
  "It is 1 000 USD.",
  "It is 1'000 euros.",
];

const CLEAN: readonly string[] = [
  "Install the metrics add-on in the cluster.",
  "Enable the nightly backups in the cluster.",
  "Restore the backups on the Hetzner host.",
  "The order of the vps proofs stays.",
  "Review the product domain documents.",
  "Renew the certificate.",
  "Which store holds the backups?",
  "Keep the old server running until the review.",
  "The dotted name example.com stays in the docs.",
  "Rename the node label for the review.",
  "The sign-off sheet stays with the review.",
  "Read the trial log from the last run.",
  "Keep the second reviewer on the brief.",
  "Keep the object store notes in the wiki.",
  "The seating chart for the workshop stays.",
  "The host keeps the budget it is already charged for the node.",
  "Keep a larger volume of logs for the proof.",
  "Which Hetzner box gets the proof run?",
  "Mount the config volume into the collector pod.",
  "Cost: one settings change by the owner.",
  "The brief sets B aside for the cost of one more namespace.",
  "Cap the lanes at six. Cost: fewer merged pull requests per hour.",
  "Move half the lanes to the Mac. Cost: the Mac must stay awake.",
  "Cost: every app namespace could then write to the backup bucket.",
  "A monthly window halves the lost time, at the cost of a kernel fix waiting up to four weeks.",
  "Cost: up to one short outage a week, only in a week with a kernel update.",
  "This deserves attention more than the token cost the brief names.",
  "It costs: OpenTofu becomes a second writer of OpenBao config.",
  "Rotation has an operator and a recovery cost.",
  "That costs little owner time and keeps the destructive steps with a person.",
  "It should cost the owner as little time as possible.",
  "The cost is a capability request to a dormant domain.",
  "Build the batch record step behind a harness flag that is off. Cost: $0.",
  "Option (j) costs $0. Option (k) costs $0.00. Option (l) costs 0 USD.",
  "Cost: 0 USD. Estimate of weekly proofs: unknown.",
  "Cost: $0 each. The step saves the time of writing each record by hand.",
  "Cost: 0. The step runs offline, on saved logs.",
  "Cost: €0 a month, and $00 in the run log.",
];

beforeEach(() => {
  vi.resetAllMocks();
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe("moneyScreenHolds", () => {
  it.each(HOLDS)("holds the brief whose screened text is %s", (text) => {
    expect(moneyScreenHolds(text)).toBe(true);
  });

  it.each(CLEAN)(
    "does not hold the brief whose screened text is %s",
    (text) => {
      expect(moneyScreenHolds(text)).toBe(false);
    },
  );

  it("holds when the screened text is empty, so an unreadable text is never sent to the advisor", () => {
    expect(moneyScreenHolds("")).toBe(true);
  });

  it("holds when the screened text is only whitespace after trimming", () => {
    expect(moneyScreenHolds("   \n\t  ")).toBe(true);
  });

  it("holds when the screen throws, because it fails closed, and names the caught error in the hold reason", () => {
    vi.spyOn(String.prototype, "trim").mockImplementation(() => {
      throw new Error("trim broke");
    });

    expect(moneyScreenHolds("Which store?")).toBe(true);
    expect(moneyScreenReason("Which store?")).toBe(
      "the money screen threw (trim broke), so the owner keeps it: money is the owner's (ADR 0222)",
    );
  });

  it("gives the money reason when the screen holds, and no reason when it does not", () => {
    expect(moneyScreenReason("Pay the invoice before Friday.")).toBe(
      MONEY_SCREEN_REASON,
    );
    expect(moneyScreenReason("Which store holds the backups?")).toBeUndefined();
  });

  it("passes a brief whose only cost text is a zero amount, so a zero cost is not held for the owner", () => {
    expect(
      moneyScreenHolds(
        "Build the batch record step behind a flag that is off. Cost: $0. Option (k) costs $0.00.",
      ),
    ).toBe(false);
  });

  it("holds a brief with a zero cost that also names a thing to buy", () => {
    expect(
      moneyScreenHolds(
        "Build the batch record step behind a flag that is off. Cost: $0. Buy a license key for it.",
      ),
    ).toBe(true);
  });

  it("reads no negation, so a text that says money is spent is held", () => {
    expect(moneyScreenHolds("No money is spent on this.")).toBe(true);
  });
});

describe("screenedText", () => {
  it("joins the matched text, the reversibility line and each tried line, then turns every whitespace run into one space", () => {
    vi.mocked(matchedText).mockReturnValue("Which store?\nUse S3.\nOption A\n");
    const brief = {
      question: "Which store?",
      recommendation: "Use S3.",
      reversibility: "Flag off.\tSplit  in two.",
      tried: {
        flag: "Flag   it.",
        split: "Split it.",
        staged: "Stage it.",
        alternative: "Alternative.",
        firstStep: "First\nstep.",
      },
    };
    expect(screenedText("body", brief)).toBe(
      "Which store? Use S3. Option A Flag off. Split in two. Flag it. Split it. Stage it. Alternative. First step.",
    );
  });

  it("adds no tried line when the brief declares none", () => {
    vi.mocked(matchedText).mockReturnValue("Q\nR");
    expect(
      screenedText("body", {
        question: "Q",
        recommendation: "R",
        reversibility: "Reversible by a flag.",
      }),
    ).toBe("Q R Reversible by a flag.");
  });

  it("leaves out the evidence, the door tests and the declared category", () => {
    vi.mocked(matchedText).mockReturnValue("Q\nR");
    const brief = {
      question: "Q",
      recommendation: "R",
      reversibility: "Reversible by a flag.",
      category: "product-scope",
      evidence: ["Evidence costs 5 USD."],
      tests: { noExternalEffect: true, destroysNothing: true },
    };
    expect(screenedText("body", brief)).toBe("Q R Reversible by a flag.");
  });

  it("holds a brief whose only money word is in its tried lines", () => {
    vi.mocked(matchedText).mockReturnValue("Q\nR");
    const text = screenedText("body", {
      question: "Q",
      recommendation: "R",
      reversibility: "Reversible.",
      tried: {
        flag: "Flag off.",
        split: "Split it.",
        staged: "Stage the invoice.",
        alternative: "Alternative.",
        firstStep: "First step.",
      },
    });
    expect(moneyScreenHolds(text)).toBe(true);
  });
});

describe("screenedText reads the options only when an advisor flag asks for all of them", () => {
  const BRIEF = { question: "Q", recommendation: "R", reversibility: "V" };

  it("reads the decision body through the matched text with the charter matcher on and no subheading reading by default", () => {
    vi.mocked(matchedText).mockReturnValue("text");
    screenedText("the whole body", BRIEF);
    expect(matchedText).toHaveBeenCalledWith(
      "the whole body",
      BRIEF,
      true,
      false,
    );
  });

  it("holds money under a later Options subheading only when the flag reads all the options", () => {
    vi.mocked(matchedText).mockImplementation((_body, _brief, _charter, all) =>
      all === true ? "Q\nR\n### Option B\nPay 5 EUR." : "Q\nR",
    );
    expect(moneyScreenHolds(screenedText("body", BRIEF))).toBe(false);
    expect(moneyScreenHolds(screenedText("body", BRIEF, true))).toBe(true);
  });
});
