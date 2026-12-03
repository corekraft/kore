import type { FlowReport, SendBackTiers } from "../flow/index.js";
import { sendBackTierLines } from "./flow-lines-send-back.js";

export function sendBackTierReportLines({
  sendBackTiers,
  sendBackTiersSplit,
}: Pick<FlowReport, "sendBackTiers" | "sendBackTiersSplit">): string[] {
  if (sendBackTiersSplit === undefined) {
    return sendBackTierLines(sendBackTiers);
  }
  const { at, before, after } = sendBackTiersSplit;
  const indented = (tiers: SendBackTiers) =>
    sendBackTierLines(tiers).map((line) => `  ${line}`);
  return [
    ...sendBackTierLines(sendBackTiers),
    `Send-backs by writer tier, before ${at}:`,
    ...indented(before),
    `Send-backs by writer tier, on or after ${at}:`,
    ...indented(after),
  ];
}
