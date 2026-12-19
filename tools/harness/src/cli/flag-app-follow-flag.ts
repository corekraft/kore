import type {
  ReturnNotice,
  ReturnOptions,
  SeriesInput,
  StageClockTicketGh,
} from "../flag/index.js";
import {
  FLAG_STAGES,
  openStageClockTicket,
  returnOnNotice,
} from "../flag/index.js";
import type { FollowAction } from "./flag-app-follow-return.js";
import { ageSecondsOf, stageNameOf } from "./flag-app-follow-state.js";
import type { FlagState } from "./flag-app-follow-state.js";

export interface FollowDeps {
  app: string;
  rolloutTicket: number;
  now: string;
  runReturn: (options: ReturnOptions) => Promise<number>;
  returnGh: Parameters<typeof returnOnNotice>[2];
  ticketGh: StageClockTicketGh;
}

export async function followFlag(
  state: FlagState,
  notice: ReturnNotice | undefined,
  series: SeriesInput,
  deps: FollowDeps,
): Promise<FollowAction[]> {
  const { returnCall, wouldReturn } = await returnOnNotice(
    {
      app: deps.app,
      revision: state.revision,
      rolloutTicket: deps.rolloutTicket,
      now: deps.now,
      notice,
      series,
    },
    deps.runReturn,
    deps.returnGh,
  );
  const actions: FollowAction[] = [];
  if (returnCall !== undefined && notice !== undefined) {
    actions.push({
      kind: "return",
      flag: state.flag,
      stage: notice.stage,
      outcome: returnCall,
    });
  }
  if (series.result === "failed") {
    actions.push({
      kind: "would-return",
      flag: state.flag,
      stage: series.stage,
      url: wouldReturn?.url,
    });
  }
  if (returnCall?.status !== "returned") {
    actions.push(...(await stageClockActions(state, deps)));
  }
  return actions;
}

async function stageClockActions(
  state: FlagState,
  deps: FollowDeps,
): Promise<FollowAction[]> {
  const name = stageNameOf(state.stage);
  const stage = FLAG_STAGES.find((candidate) => candidate === name);
  const age = ageSecondsOf(new Date(deps.now), state.clock_starts_at);
  if (stage === undefined || age === undefined) {
    return [];
  }
  const ticket = await openStageClockTicket(
    state.flag,
    stage,
    age,
    deps.ticketGh,
  );
  return [
    {
      kind: "stage-clock",
      flag: state.flag,
      stage: state.stage,
      url: ticket?.url,
    },
  ];
}
