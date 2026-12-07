import {
  decisionBriefDedupeOn,
  decisionCharterMatcherOn,
  decisionInboxCounterOn,
  decisionInboxRecheckOn,
  decisionDoubtToAdvisorOn,
  decisionKeepMoneyOnlyOn,
  decisionNoDefaultAdvisorOn,
  decisionTwoWayCheckOn,
  decisionUnreadableVerdictOn,
  markerAuthorsOn,
  type CarriedOf,
  ownerPageGateOn,
  type PageStateOf,
} from "../decision/index.js";
import { FlagError } from "../flag/index.js";
import type { Ledger } from "../ledger/index.js";
import type { CommandContext } from "../runtime/index.js";
import { carriedOfPort } from "./decision-carry.js";
import { listedPagesOf, type ListedPages } from "./decision-page-state.js";
import {
  trustedIssueComments,
  type AuthorTrust,
} from "./marker-author-reads.js";
import { markerTrustOf } from "./poll-helpers.js";

export interface InboxFlags {
  readonly twoWayOn: boolean;
  readonly charterOn: boolean;
  readonly unreadableOn?: boolean;
  readonly noDefaultAdvisorOn?: boolean;
  readonly doubtToAdvisorOn?: boolean;
  readonly moneyOnlyOn?: boolean;
  readonly recheckOn: boolean;
  readonly counterOn: boolean;
  readonly carriedOf: CarriedOf | undefined;
  readonly authored?: ReturnType<typeof authoredReaderOf>;
  readonly pageState?: PageStateOf;
  readonly pageGateOn?: boolean;
  readonly pageless: ListedPages["pageless"];
}

function authoredReaderOf(
  context: CommandContext,
  repo: string,
  trust: AuthorTrust,
) {
  return async (issue: number) => {
    const read = await trustedIssueComments(context, repo, issue, trust);
    return "error" in read
      ? read.error
      : read.value.map(({ id, login, body, createdAt }) => ({
          id,
          login,
          body,
          at: createdAt,
        }));
  };
}

async function pageFlagsOf(
  { deps }: CommandContext,
  { repo, root }: { readonly repo: string; readonly root: string },
): Promise<Pick<InboxFlags, "pageState" | "pageGateOn" | "pageless"> | string> {
  const pageGateOn = await ownerPageGateOn(deps.fs, root);
  const pages = await listedPagesOf(deps.runner, repo);
  if (!("error" in pages)) {
    return { pageGateOn, ...pages };
  }
  if (pageGateOn) {
    return `The decision pages on owner-pages cannot be listed, so owner-page-gate cannot tell which items have a page, and the decision inbox writes nothing: ${pages.error.replace(/\.$/, "")}. Fix that read, then rerun harness decision inbox.`;
  }
  return {
    pageGateOn,
    pageless: () => Promise.resolve({ error: pages.error }),
  };
}

export async function inboxFlags(
  context: CommandContext,
  { repo, root }: { readonly repo: string; readonly root: string },
  ledger: Pick<Ledger, "listOfKind">,
): Promise<InboxFlags | string> {
  const { fs } = context.deps;
  try {
    const trust = await markerTrustOf(
      context,
      (await markerAuthorsOn(fs, root)) === true,
    );
    if ("error" in trust) {
      return trust.error;
    }
    const unreadableOn = (await decisionUnreadableVerdictOn(fs, root)) === true;
    const pages = await pageFlagsOf(context, { repo, root });
    if (typeof pages === "string") {
      return pages;
    }
    return {
      twoWayOn: await decisionTwoWayCheckOn(fs, root),
      charterOn: await decisionCharterMatcherOn(fs, root),
      ...(unreadableOn ? { unreadableOn: true } : {}),
      ...((await decisionNoDefaultAdvisorOn(fs, root))
        ? { noDefaultAdvisorOn: true }
        : {}),
      ...((await decisionDoubtToAdvisorOn(fs, root))
        ? { doubtToAdvisorOn: true }
        : {}),
      ...((await decisionKeepMoneyOnlyOn(fs, root))
        ? { moneyOnlyOn: true }
        : {}),
      recheckOn: await decisionInboxRecheckOn(fs, root),
      counterOn: await decisionInboxCounterOn(fs, root),
      carriedOf: (await decisionBriefDedupeOn(fs, root))
        ? carriedOfPort(context, repo, ledger, unreadableOn, trust.value)
        : undefined,
      ...(trust.value === undefined
        ? {}
        : { authored: authoredReaderOf(context, repo, trust.value) }),
      ...pages,
    };
  } catch (error) {
    if (error instanceof FlagError) {
      return error.message;
    }
    throw error;
  }
}
