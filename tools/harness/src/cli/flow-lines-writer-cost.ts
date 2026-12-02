import type { FlowReport } from "../flow/index.js";

export const changes = (n: number) => `${n} merged change${n === 1 ? "" : "s"}`;

type OkWriterCost = Extract<
  FlowReport["writerCost"]["current"],
  { status: "ok" }
>;
type TierDollarLine = NonNullable<
  OkWriterCost["tiers"][string]["perMergedChangeDollars"]
>;

const money = (value: number) => `$${value}`;

const notReadForPrice = (name: string, models: string[]) =>
  `${name} not read: no price for ${models.join(", ")}`;

function pricedTiers(
  figure: OkWriterCost,
): { name: string; merged: number; dollars: TierDollarLine }[] {
  return Object.entries(figure.tiers).flatMap(([name, t]) =>
    t.perMergedChangeDollars === null
      ? []
      : [{ name, merged: t.mergedChanges, dollars: t.perMergedChangeDollars }],
  );
}

function tierDollarsText(figure: OkWriterCost): string {
  const tiers = pricedTiers(figure);
  if (tiers.length === 0) {
    return "no tier joined to a merged change, not read";
  }
  return tiers
    .map(({ name, merged, dollars: d }) =>
      "status" in d
        ? notReadForPrice(name, d.models)
        : `${name} ${money(d.allIn)} mean over ${changes(merged)}, median ${money(d.median)} (writer ${money(d.writer)}, reviewer ${money(d.reviewer)}, judge ${money(d.judge)}, orchestrate ${money(d.orchestrate)})`,
    )
    .join("; ");
}

function trailingDollarsLine(
  trailing: WriterCostTrailing,
  trailingDays: number,
): string {
  const label = "All-in cost per merged change, trailing average";
  if (trailing.status !== "ok") {
    return `${label}: no average: ${changes(trailing.merged)} in the trailing ${trailingDays} days (${trailing.needed} needed)`;
  }
  const means = pricedTiers(trailing)
    .map(({ name, dollars: d }) =>
      "status" in d
        ? notReadForPrice(name, d.models)
        : `${name} ${money(d.allIn)} mean`,
    )
    .join("; ");
  return `${label} over the ${trailingDays} days before: ${means || "no tier joined to a merged change, not read"}`;
}

type WriterCostTrailing = FlowReport["writerCost"]["trailingAverage"];

type OkOrchestrate = OkWriterCost["orchestrate"];

function orchestrateBasisText(o: OkOrchestrate): string {
  if ("status" in o) {
    return `Orchestrating dollars not read: no price for ${o.models.join(", ")}.`;
  }
  const recorded = `the recorded ${o.recordedModels.length === 1 ? "model" : "models"} ${o.recordedModels.join(", ")}, from token.split readings`;
  const assumed = `${o.model} (assumed model)`;
  const sentences: Record<OkOrchestrate["basis"], string> = {
    none: "Orchestrating dollars: no main-session tokens in this range.",
    recorded: `Orchestrating dollars are priced at ${recorded}.`,
    "assumed model": `Orchestrating dollars are priced at ${assumed}: this range has no token.split reading for its main session, so its token totals are priced at that model's input rate, a floor.`,
    "recorded and assumed model": `Orchestrating dollars are priced at ${recorded}, and the token totals with no reading at ${assumed}, at its input rate, a floor.`,
  };
  return sentences[o.basis];
}

export function writerDollarsLines(w: FlowReport["writerCost"]): string[] {
  const { current, trailingAverage, trailingDays, pricesAsOf } = w;
  if (current.status !== "ok") {
    return [
      `All-in cost per merged change: not read, ${changes(current.merged)} in this range (${current.needed} needed)`,
      trailingDollarsLine(trailingAverage, trailingDays),
    ];
  }
  const writers = current.unmergedWriterSessions;
  return [
    `All-in cost per merged change by first-launch tier (prices read ${pricesAsOf}): ${tierDollarsText(current)}; ${current.unjoinable} unjoinable; ${writers} writer session${writers === 1 ? "" : "s"} with no merged change, left out`,
    `${orchestrateBasisText(current.orchestrate)} The parts are means and do not sum to the median.`,
    trailingDollarsLine(trailingAverage, trailingDays),
  ];
}

const readOrNot = (value: number | null): string =>
  value === null ? "not read" : String(value);

export function writerTierLines(
  w: Pick<FlowReport["writerCost"], "current">,
): string[] {
  const { current } = w;
  if (current.status !== "ok") {
    return [
      `Writer tiers beyond cost: not read, ${changes(current.merged)} in this range (${current.needed} needed)`,
    ];
  }
  return Object.entries(current.tiers).map(([name, t]) =>
    t.sessions === 0
      ? `Writer tier ${name}: no writer session`
      : `Writer tier ${name}: ${t.sessions} writer session${t.sessions === 1 ? "" : "s"}; blocked share ${readOrNot(t.blockedShare)}; follow-ups per session ${readOrNot(t.followUpsPerSession)}; rework per merged change ${readOrNot(t.reworkPerMergedChange)}; owner minutes per merged change ${readOrNot(t.ownerMinutesPerMergedChange)}; over-100K share ${readOrNot(t.over100kShare)} of ${t.requests} requests; first-request prompt median ${readOrNot(t.firstPromptP50)} and p90 ${readOrNot(t.firstPromptP90)}`,
  );
}
