import type { CommandHelp } from "../runtime/index.js";

export const recordHelp: CommandHelp = {
  purpose:
    "Appends one validated event to the stage ledger, the shared record of what happened, from flags or from one JSON event on stdin. Each field is checked against the event's kind, and an event the ledger cannot hold is refused; the ledger sets the event's schema and recordedAt, and its id when no --id is given.",
  when: "When something happened that no other command records, such as a session starting by hand, and flow, status or the outcome reports need it in the ledger.",
  whenNot:
    "When a command already records the event: decision make and decision ask record their decisions, and ledger poll-github records GitHub's records. GitHub's own records are refused here: a source of github, and the kinds only the poller writes, such as pr.merged.",
  flags: {
    id: "The event's id, a name of letters, digits and . _ : / # @ - up to 128 characters. Without it the ledger assigns one.",
    source:
      "Where the event came from: claude, herdr, terminal or github. Required; github is refused, as only ledger poll-github writes GitHub's records. terminal is what the ledger watch writes for hc terminals.",
    kind: "The event's kind, one of the ledger's kinds, such as session.start or tool.end. Required; a kind only the poller writes is refused.",
    "occurred-at":
      "When the event happened, as an ISO 8601 UTC time such as 2026-01-02T03:04:05.000Z. Required; the ledger does not stamp it.",
    session:
      "The session the event belongs to, as a name of letters, digits and . _ : / # @ - up to 128 characters.",
    pane: "The pane or terminal the event belongs to, as a name of the same form.",
    agent:
      "The agent the event belongs to, as a name of the same form; required on pr.linked, which names the writer's agent.",
    idea: "The idea the event concerns, as a name of the same form.",
    stage:
      "A name for the stage the event belongs to, of the same form. The ledger stores it as given and does not check it against a list of stages.",
    tool: "The tool name, of letters, digits and . _ : - up to 100 characters; allowed only on tool.start and tool.end.",
    outcome:
      "success or failure; allowed only on tool.end, ci.main and ci.nightly.",
    label:
      "A label of 1 to 100 characters with no control characters; required on the kinds that carry one, such as decision.made, where it is the decision's category.",
    number:
      "A positive whole number, the issue or pull request the event is about; required on the kinds that carry one, such as pr.merged and guard.pass, and optional on decision.made, decision.routed and guard.audit.",
    tokens:
      "A positive whole number of the session's cumulative tokens; required on token.usage and allowed only there.",
    role: "The role a session was launched as, as a name of the same form; required on session.launch and spawn.unstamped, and optional on github.call, where it names the role that made the gh call.",
    tier: "The model tier a session launched on, as a name of the same form; required on session.launch and allowed only there.",
    ledger:
      "The ledger file to append to, resolved from the working directory. Default: the shared ledger under the main checkout root (.kore/state/ledger.jsonl), where KORE_ROOT overrides the root.",
  },
  examples: [
    {
      command:
        "harness ledger record --source claude --kind session.start --occurred-at 2026-01-02T03:00:00Z --session s1",
      shows: "one event appended, printed as recorded <id> session.start",
    },
    {
      command: "harness ledger record < event.json",
      shows:
        "one JSON event read from event.json, appended and printed the same way",
    },
  ],
  exits: [
    {
      code: 0,
      meaning:
        "the event is appended; its id and kind are printed, or the event itself under --json",
    },
    {
      code: 1,
      meaning:
        "the event is refused and nothing is appended: a field fails its rule, the source is github or the kind is poller-only, stdin is not valid JSON, or no shared ledger root can be found",
    },
    {
      code: 2,
      meaning: "no event is given: no event flag, and an empty stdin",
    },
  ],
  effects: {
    kind: "mutates",
    detail:
      "appends one line to the ledger file. The ledger is append-only and is written only through this command, never by hand, except that ledger archive and ledger restore move archived tool events (ADR 0221); nothing else changes.",
  },
  seeAlso: ["ledger list", "ledger poll-github"],
};

export const listHelp: CommandHelp = {
  purpose:
    "Reads the stage ledger and prints the events that match every filter given: by session, pane, idea, source, kind and time. A line of the ledger that is not a valid event is counted and skipped, not printed.",
  when: "When you need the events of one session, idea or kind, or of one time window, such as the events behind a stalled pane or a merged change.",
  whenNot:
    "When you need the state of the work rather than its events: use status. To add an event, use ledger record. This command writes nothing.",
  flags: {
    session: "Only the events of this session.",
    pane: "Only the events of this pane or terminal.",
    idea: "Only the events about this idea.",
    source:
      "Only the events from this source: claude, herdr, terminal or github. Any other value is refused with exit 2.",
    kind: "Only the events of this kind. A kind the ledger does not know is refused with exit 2.",
    since:
      "The earliest occurredAt to keep, inclusive, as an ISO 8601 UTC time such as 2026-01-02T03:04:05Z. A malformed time is refused with exit 2.",
    until:
      "The end of the window on occurredAt, exclusive, in the same form as --since.",
    ledger:
      "The ledger file to read, resolved from the working directory. Default: the shared ledger under the main checkout root (.kore/state/ledger.jsonl), where KORE_ROOT overrides the root.",
  },
  examples: [
    {
      command: "harness ledger list --session s1 --since 2026-01-02T00:00:00Z",
      shows:
        "the events of session s1 from that time on, one line each: the time, source, kind, and the session, pane and idea each event names",
    },
    {
      command: "harness ledger list --kind pr.merged --json",
      shows:
        "the merged-pull-request events as one object, with the count of malformed lines skipped",
    },
  ],
  exits: [
    {
      code: 0,
      meaning:
        "the matching events are printed, then a line counting any malformed lines skipped; no match prints nothing and still exits 0",
    },
    {
      code: 1,
      meaning: "no shared ledger root can be found and no --ledger is given",
    },
    {
      code: 2,
      meaning:
        "a filter is invalid: an unknown --source or --kind, or a --since or --until that is not an ISO 8601 UTC time",
    },
  ],
  effects: {
    kind: "read-only",
    detail:
      "reads the ledger file and prints; a missing ledger reads as empty. It writes nothing.",
  },
  seeAlso: ["ledger record", "status", "flow report"],
};

export const pollGithubHelp: CommandHelp = {
  purpose:
    "Reads GitHub through gh and appends what it finds: issue.opened, issue.labelled, issue.unlabelled (a label removed), issue.reopened (an issue reopened), issue.ready (an open ready-for-agent issue with no open blocker, once per readiness), pr.opened and pr.merged from the issues and pull requests; then the outcome signals agents cannot write: ci.main and ci.nightly from workflow runs, main.revert from commits on main, advisor.overturned, owner.action and owner.replied from the owner login's comments, events and reviews, and evidence.verdict (the advisor's real or false verdict on an evidence.would-refuse, as its pull request, head and real or false) from the advisor's evidence-verdict decision comments. It records numbers, labels, conclusions and GitHub times only, never titles, bodies, messages or logins. A run counts by its first attempt, so a failure later re-run to success still shows. Every lane shares one login's GitHub quota (#2517): a poll first checks gh api rate_limit and, with fewer than RATE_RESERVE (1500) core or GraphQL requests left, records nothing and warns with the reset time. Otherwise it makes at most POLL_REQUEST_BUDGET (150) gh calls, in fixed shares for the listings, the ready issues and the decided issues; what does not fit goes on at the next poll. With the local overlay's marker-known-authors flag on (off by default, [A marker counts only from a known account](https://github.com/corekraft/kore/blob/main/docs/domains/factory/decisions/0220-a-marker-counts-only-from-known-accounts.md)), owner.action, advisor.overturned and evidence.verdict count a comment only when its author is the ownerLogin in .claude/harness.json as a User, or a kore app account as a Bot; other comments are ignored. The poll then refuses its outcome signals, recording none, when no ownerLogin is set, when the repo root cannot be found, or when a comment carries no author or no type; the GitHub records are still written. owner.action from issue events and reviews keeps its owner-login check. With the flag off, every comment counts as before. With the flag on or off, the poll refuses its outcome signals in two cases. It cannot find the repo root, or it cannot read the local overlay.",
  when: "When the ledger needs GitHub's records, such as a merged pull request for evaluate or an owner's reply to a reserved question. A session start already runs it in the background.",
  whenNot:
    "When you need one pull request's checks: use pr checks. This command only reads GitHub: it never comments, labels or merges.",
  flags: {
    since:
      "The earliest time gh is asked for, as an ISO 8601 UTC time. It bounds only what gh is asked for, since recorded ids decide what is new. Default: the latest recorded GitHub event, and for the outcome signals a day before the latest recorded signal. A record, run or commit listing that reaches its limit fails the poll; for the GitHub records, pass a later --since. The owner's comment and issue-event listings record what they read up to their limit and print a `warning:` line naming the stretch they did not reach, or under --json add it to the payload's warnings list (#2481). A window of runs and commits longer than two days is read a day at a time, oldest first, so a catch-up larger than one poll's budget advances poll by poll (#2517).",
    repo: "The repository to poll, as owner/name. Default: corekraft/kore. A value that is not owner/name is refused with exit 2.",
    every:
      "Polls again every this many seconds, a whole number, until the process is stopped (#2408): each poll prints one line, a `warning:` line follows a poll for each listing it read only in part (#2481), and a failed poll prints `poll failed:` with its reason without stopping the loop. Refused with --json, since the loop prints plain lines. Each round runs as a new child process of the bundle, so a rebuilt bundle runs from the next round on, with no restart. A run with no bundle file is refused with exit 1. Default: one poll, then exit. One scheduled poller on a shared checkout lets session starts skip their own poll under the poll-schedule flag.",
    ledger:
      "The ledger file to append to, resolved from the working directory. Default: the shared ledger under the main checkout root (.kore/state/ledger.jsonl), where KORE_ROOT overrides the root.",
  },
  examples: [
    {
      command: "harness ledger poll-github --since 2026-01-01T00:00:00Z",
      shows:
        "the number of GitHub events recorded from that time on; polling the same window again records 0",
    },
    {
      command: "harness ledger poll-github --every 300",
      shows:
        "a poll every five minutes, one line each, until stopped, where a `warning:` line follows a poll for each listing it read only in part; each poll that succeeds stamps the ledger",
    },
  ],
  exits: [
    {
      code: 0,
      meaning:
        "the poll ran; the number of GitHub events recorded is printed, possibly 0, or under --json {recorded, events, warnings}, where warnings names each listing read only in part, each pass that spent its share of the request budget and where it resumes, or the rate reserve that kept the poll from listing anything",
    },
    {
      code: 1,
      meaning:
        "gh failed, with a rate limit named with its retry time where GitHub gives one; a listing reached the limit, so some events may be missing; another poll holds the lock; --every has no bundle file to start; the harness config names no readable owner login; or no shared ledger root can be found",
    },
    {
      code: 2,
      meaning:
        "--since is not an ISO 8601 UTC time, --repo is not owner/name, --every is not a whole number of seconds, or --every is given with --json",
    },
  ],
  effects: {
    kind: "mutates",
    detail:
      "reads issues, pull requests, workflow runs, commits and the owner's events through gh, and appends the new events to the ledger, which is append-only and written only here, except that ledger archive and ledger restore move archived tool events (ADR 0221). It holds a lock file beside the ledger while it runs. Under --every each round runs one poll as a child process and the parent writes the stamp: after each round that succeeds it writes the time it finished to a freshness stamp beside the ledger (ledger.jsonl.polled), which a session start reads under the poll-schedule flag; a one-shot poll writes no stamp (#2459). A pass that spends its share of the request budget keeps where the next poll resumes in a cursor file beside the ledger (ledger.jsonl.cursor), removed once every pass has caught up (#2517). It writes nothing on GitHub.",
  },
  seeAlso: ["ledger list", "harness wait"],
};

export const watchHelp: CommandHelp = {
  purpose:
    "Follows hc's terminals and appends each session terminal's reading to the ledger when it changes: pane.busy for working, pane.waiting for idle or done, pane.stalled for blocked or error, pane.spawned while nothing is reported, and pane.finished when it ends. It first records the terminals that changed while it was not running, then follows every hc event and reads each event's terminal, recording only the terminals that carry a kore-session label. hc's events take one K=V label at most, so the labels are read here, not in hc. A line hc prints that is no event is logged with its text, secrets redacted and cut, and skipped; the watch goes on. When the watch stops, it tells its owning terminal why.",
  when: "When the ledger should hold the sessions' statuses as they happen, without a poll. Run it by hand; session spawn will start it in a later step.",
  whenNot:
    "When you want one terminal's status now: use session wait, or hc get. This command follows the stream; its only send is one line to the terminal that owns it, when it stops (hc send), saying why.",
  flags: {
    ledger:
      "The ledger file to append to, resolved from the working directory. Default: the shared ledger under the main checkout root (.kore/state/ledger.jsonl), where KORE_ROOT overrides the root.",
  },
  examples: [
    {
      command: "harness ledger watch",
      shows:
        "the sessions' readings recorded as they change, until hc's events stop; then it says the stream ended and exits 0",
    },
  ],
  exits: [
    {
      code: 0,
      meaning:
        "hc's events stream ended, so the watch stopped cleanly; start it again to resume",
    },
    {
      code: 1,
      meaning:
        "the first listing or a read of a terminal failed, the ledger refused a record, hc's stream failed, or no shared ledger root can be found",
    },
  ],
  effects: {
    kind: "mutates",
    detail:
      "appends terminal events to the ledger, which is append-only, except that ledger archive and ledger restore move archived tool events (ADR 0221). It starts no terminal and sends nothing to one.",
  },
  seeAlso: ["ledger list", "session wait"],
};
