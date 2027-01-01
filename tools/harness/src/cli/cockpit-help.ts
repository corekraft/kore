import type { CommandHelp } from "../runtime/index.js";

export const publishHelp: CommandHelp = {
  purpose:
    "Builds the cockpit snapshot of each registered service that has a plan, from the plan file the plan catalog names, and prints it as one JSON document. For a service with a plan, only the plan block is built: each service's ideas are empty, and changes is empty, because this run reads no GitHub issue and no flag. With --platform-commit, it also lists each platform service of kore-nonprod at that commit: each component whose readiness names a deployment, a statefulset or a daemonset. Its uptime state is unknown. A component whose feature flag is not true at that commit has one feature, named for the flag, that is off. A service that has a plan is listed once, with its plan. A component with a displayName in the checkout's catalog is named by it, then its catalog name. A line that names the commit and the read time comes before the platform services. Without --platform-commit, the platform services are left out and nothing about them is printed. When the commit cannot be read, stderr says why. The uptime of each service with a plan is empty, except the undercurrent service when --tiles-url names an environment. Before it prints, it runs the redaction check and the snapshot contract check, and it prints nothing when either one refuses. A step link that is a github.com issue or pull link that is not an allowed link of https://github.com/corekraft/kore/ is left out of the step, and stderr names the step and never prints the link.",
  when: "To see the plan block that the cockpit would show for each service, before anything posts to Undercurrent.",
  whenNot:
    "To post a snapshot by hand. The post runs in a workflow, and it stays off until COCKPIT_PUBLISH is 1. Set COCKPIT_TARGET to nonprod or prod to select the ingest address. When COCKPIT_TARGET is unset, COCKPIT_INGEST_URL names the ingest address, and with neither variable set the post is refused. When both are set, COCKPIT_TARGET wins.",
  flags: {
    "dry-run":
      "Prints the snapshot to stdout and posts nothing. Without --tiles-url, the run makes no network call and reads no credential. With --tiles-url, the run makes the tiles requests, one per try, and reads no credential.",
    "tiles-url":
      "Checks this tiles route from outside, with three tries and a five second timeout per try. The check passes on HTTP 200 with a numeric seq. Its field goes into the uptime of the undercurrent service, under the environment named by --environment, in the same snapshot. A failed check posts a down field and prints the problem of the last try to stderr; it never stops the post.",
    environment:
      "The environment name that the tiles check is filed under, such as kore-nonprod. Required with --tiles-url.",
    "platform-commit":
      "The full 40 character commit that kore-nonprod runs. The records infra/catalog/components.yaml and infra/environments/nonprod/environment.yaml are read at that commit with git, never from the working tree. The commit must be in this clone: fetch it first with git fetch --depth=1 origin <commit>. An empty value leaves the platform services out.",
  },
  examples: [
    {
      command: "harness cockpit publish --dry-run",
      shows:
        "one JSON snapshot whose plans list holds the plan block of each service that has a plan",
    },
    {
      command:
        "harness cockpit publish --dry-run --platform-commit d4e9e2cc963b32d33fd5a18371e0fe2bdaaa3039",
      shows:
        "the snapshot with each platform service of kore-nonprod at that commit, its uptime state unknown",
    },
    {
      command:
        "harness cockpit publish --environment kore-nonprod --tiles-url https://undercurrent.platform.nonprod.corekraft.ca/api/tiles",
      shows:
        "the snapshot posted once, with the kore-nonprod tiles field under the undercurrent service's uptime",
    },
  ],
  exits: [
    {
      code: 0,
      meaning: "the snapshot is printed as one JSON document",
    },
    {
      code: 1,
      meaning:
        "--dry-run is missing, a plan holds a file path, a network address, a local host name, an at sign (@), a token, a key, an owner name, a long run of letters and digits, a word that starts with /, or a web address that is not an allowed link of https://github.com/corekraft/kore/, a plan has no Purpose section, COCKPIT_TARGET is not nonprod or prod, or neither COCKPIT_TARGET nor COCKPIT_INGEST_URL is set for a post, or the snapshot fails the contract; the reason is printed to stderr and nothing is printed to stdout",
    },
  ],
  effects: {
    kind: "read-only",
    detail:
      "Reads the service records, the plan catalog and the plan files it names. With --platform-commit, it also reads the two platform records at that commit through git, from this clone. It writes no file, makes no network call and reads no credential.",
  },
  seeAlso: ["plan active"],
};

export const uptimeHelp: CommandHelp = {
  purpose:
    "Reads the canary log day files in the folder named by COCKPIT_LOG_DIR and classifies the newest record as up, down, unknown or not-measured. The environment is the folder's name. It prints the uptime field. With no --dry-run, and only when COCKPIT_PUBLISH is 1, it posts the field of the service undercurrent with COCKPIT_INGEST_TOKEN as the bearer credential. The address comes from COCKPIT_TARGET, or from COCKPIT_INGEST_URL when COCKPIT_TARGET is unset. With neither set, the post is refused. The strip, the worst day and the deploys are empty until the 14-day strip is built.",
  when: "To see the uptime field of one environment's canary log before it is posted, or to post it from the uptime CronJob.",
  whenNot:
    "To read the canary report by day. The canary report reads the canary log through kubectl.",
  flags: {
    "dry-run":
      "Prints the uptime field to stdout and posts nothing. The run makes no network call and reads no credential.",
  },
  examples: [
    {
      command: "harness cockpit uptime --dry-run",
      shows:
        "one JSON object keyed by the environment nonprod, with its state and lastRecord, for a COCKPIT_LOG_DIR of /var/lib/undercurrent/nonprod",
    },
  ],
  exits: [
    {
      code: 0,
      meaning: "the field is printed, or posted and accepted by Undercurrent",
    },
    {
      code: 1,
      meaning:
        "COCKPIT_LOG_DIR or COCKPIT_INGEST_TOKEN is not set, COCKPIT_TARGET is not nonprod or prod, neither COCKPIT_TARGET nor COCKPIT_INGEST_URL is set for a post, COCKPIT_PUBLISH is not 1 for a post, the folder name is not an environment name, the field fails the contract, or the post is refused; the reason is printed to stderr",
    },
  ],
  effects: {
    kind: "mutates",
    detail:
      "Reads the day files of the log folder. Without --dry-run it also posts one request to the ingest address that COCKPIT_TARGET selects, or COCKPIT_INGEST_URL when COCKPIT_TARGET is unset; with --dry-run it makes no network call and reads no credential.",
  },
  seeAlso: ["cockpit publish"],
};

export const lanePublishHelp: CommandHelp = {
  purpose:
    "Builds the cockpit record of the lane undercurrent and posts it with the workflow cockpit-lane-post.yml. The text comes from the `## Cockpit` section of handoff/undercurrent-lead.md, with the lines `Goal:`, `Now:`, `Blocker:`, `Blocker since <UTC time>:`, `Ask <lane>:`, `Writer <terminal name>` and `Pull #<n> waits on <lane>`. No other line of a lane file leaves the host. The pulls come from one GitHub query. The writers are the writer sessions under the undercurrent-lead terminal and each live terminal that a `Writer` line names. Before it prints or posts, it runs the redaction checks and the lane record schema check. A pull title that a redaction check refuses does not stop the command: the record holds `#<number>: title not shown` in its place, and stderr names the pull request.",
  when: "To show the goal, the blockers, the open asks, the pulls and the writers of the lane undercurrent on the Undercurrent screen.",
  whenNot:
    "To post another lane: the lane name is fixed. A second post within 4 minutes is refused, and a hold file in the lanes folder stops a post before the dispatch.",
  flags: {
    "dry-run": "Prints the record and dispatches nothing.",
    "lanes-dir":
      "The folder that holds undercurrent-lead.state and handoff/undercurrent-lead.md. The default is HOME/lanes.",
    "accept-run":
      "The database ids of the failed or unread earlier runs that you already read, as `--accept-run <id>[,<id>]`: a comma-separated list of whole numbers above 0, such as `9,10`, with at most 5 ids. The command ignores the refusal of those runs and dispatches once. Use it only after you read each run and fixed its cause. The stop message of an earlier run names this flag with the run ids.",
  },
  examples: [
    {
      command: "harness cockpit lane-publish --dry-run",
      shows: "the lane record as one JSON document, with nothing dispatched",
    },
  ],
  exits: [
    { code: 0, meaning: "the record is printed, or its post is dispatched" },
    {
      code: 1,
      meaning:
        "a lane file or its Cockpit section is missing or unreadable, a field other than a pull title holds a path, an address, an owner name or a token, the record fails the schema or is above 6144 bytes, the GitHub query, hc or the dispatch fails, the flag is not true on main and in this checkout, a hold file exists in the lanes folder, another lane post holds the lock, the last post was under 4 minutes ago on this host or on GitHub, an earlier run did not answer 202 or its answer is not read, or the dispatched run did not answer 202 or its answer is not read; the reason is printed to stderr",
    },
  ],
  effects: {
    kind: "mutates",
    detail:
      "A post without --dry-run needs the flag `undercurrent.cockpit-lane-publish` set to true on main and in this checkout. Before the dispatch it lists the runs of cockpit-lane-post.yml, reads the newest answer of each lane, refuses while a run is live or the newest run is under 4 minutes old on any host, and stops when an earlier answer is not 202 or is not read, unless `--accept-run <id>[,<id>]` names those runs after you read them and fixed their cause. It stops before the dispatch when cockpit-post.hold or merge.hold is in the lanes folder, also when the file appears during the post. Removing `cockpit-post.hold` is the fix when the screen reads again; `merge.hold` is not yours to delete, so wait until whoever set it removes it. Then it dispatches one run of cockpit-lane-post.yml on main, keeps a lock file and the time of the last post in ~/.kore/locks (KORE_HOST_ROOT moves it), waits up to 10 minutes for the run to finish, and reads its ingest answer: a run that answers other than 202 or whose answer is not read stops the command. The lock holds for one host only; the 4 minute gap holds across hosts through the run times on GitHub. Both modes read GitHub and write, then remove, scratch files under .kore/cockpit, except the file of a check that did not answer in 60 seconds or named no field, which stays for you to check and delete.",
  },
  seeAlso: ["cockpit publish"],
};

export const watchHelp: CommandHelp = {
  purpose:
    "Posts the cockpit top line and the lane row in turn, each one 4 minutes apart: the factory record with the workflow cockpit-factory-post.yml, then the record of the lane undercurrent with cockpit-lane-post.yml. It prints its process id at the start and runs until the file cockpit-post.hold or merge.hold is in the lanes folder, and it also stops before a post when a hold file appears during the listing of runs. Before each post it lists the runs of both workflows, and it skips the post while a run is not completed. It also skips a post while the newest run of that workflow is under 4 minutes old on any host, and waits until 4 minutes after that run. Before each post it also reads the answer of each run that it has not read, of every lane and of the factory, and at its start the newest run of each, so a watch that starts again reads what the last one left. After a dispatch it waits up to 10 minutes for the newer runs of that post to finish, and it reads the ingest answer in the log of each one: for the lane row, the runs named cockpit-lane-post undercurrent; for the factory, all of them. Each command that it runs has a limit of 60 seconds. A lane row whose last activity is 30 minutes old or older is not posted. A refusal or a failed command before a dispatch prints its reason, and the watch goes on. While the answer of a dispatched run is not read, the watch posts nothing: it reads that answer again at its next turns, 4 minutes apart, and the third failed read ends the watch with the cause and the command that reads the answer. A dispatch that did not answer counts as dispatched. An ingest answer other than 202, a run that answered 202 and then ended without success, or a run that GitHub skipped ends the watch, and the run URL is printed. After such a stop, fix the cause and post once by hand with harness cockpit factory-publish --accept-run <id>[,<id>] or harness cockpit lane-publish --accept-run <id>[,<id>], or have the other lane post again: each start stops again while the newest run of a lane or of the factory did not answer 202.",
  when: "To keep the top line and the lane row of the Undercurrent screen no older than 5 minutes, on the agent host, until the watch is stopped.",
  whenNot:
    "To post one record by hand: use cockpit factory-publish or cockpit lane-publish. This command posts again and again until a hold file is in the lanes folder.",
  flags: {
    "lanes-dir":
      "The folder that holds the lane files and the hold files. The default is HOME/lanes.",
  },
  examples: [
    {
      command: "harness cockpit watch",
      shows:
        "the process id, then one post of each kind every 4 minutes, until cockpit-post.hold is in HOME/lanes",
    },
  ],
  exits: [
    {
      code: 0,
      meaning: "a hold file is in the lanes folder, and the watch stopped",
    },
    {
      code: 1,
      meaning:
        "HOME is not set and no --lanes-dir is given, or a finished post run answered other than 202, answered 202 and ended without success, or was skipped, or the answer of a dispatched run was not read in 3 reads; the reason and the run URL or the command that reads it are printed to stderr",
    },
  ],
  effects: {
    kind: "mutates",
    detail:
      "Dispatches one run of cockpit-factory-post.yml and one run of cockpit-lane-post.yml on main, each at most once in 4 minutes, while the flags undercurrent.cockpit-factory and undercurrent.cockpit-lane-publish are true on main and in this checkout. Keeps the lock files and the times of the last posts in ~/.kore/locks, as the two publish commands do.",
  },
  seeAlso: ["cockpit lane-publish", "cockpit factory-publish"],
};

export const factoryPublishHelp: CommandHelp = {
  purpose:
    "Builds the cockpit record of the factory and posts it with the workflow cockpit-factory-post.yml: the state of main, the two environments, the latest release, the open issues and pull requests of corekraft/kore with the label `ready-for-human`, and the totals. The wait on the owner comes from no other source. Of the host names of hc, only kore-agent-runner leaves the host. Before it prints or posts, it runs the redaction check and the factory record schema check. A title of a waiting item that the redaction check refuses does not stop the command: the record holds `#<number>: title not shown` in its place, and stderr names the item. The workflow reads the two public names again from its GitHub runner and writes its own reading into `envs`, so the posted `envs` can differ from the dry run. The state of main is red when the merge gate's reading of main (readMainRed) holds a run, or when a required check of the head commit of main failed, timed out, was cancelled, did not start or needs an action. Else it is unknown when the gate cannot be read, when the rules of main cannot be read or name no required check, when the push runs of the head commit cannot be read, or when a required check is missing, still runs, is stale, is only skipped, is only neutral or cannot be read. Else it is also unknown while the push workflow with the name of a required check runs, and when that run ended without success, because such a run may not have posted its checks, and another workflow can post a passed check of the same name. Else it is green, so it is never green without both readings clear. An unknown state prints its causes on stderr, each with a next step.",
  when: "To show main, the environments, the release, the wait on the owner and the totals on the Undercurrent screen.",
  whenNot:
    "To post on a schedule: use cockpit watch. A second post within 4 minutes is refused.",
  flags: {
    "dry-run": "Prints the record and dispatches nothing.",
    "accept-run":
      "The database ids of the failed or unread earlier runs that you already read, as `--accept-run <id>[,<id>]`: a comma-separated list of whole numbers above 0, such as `9,10`, with at most 5 ids. The command ignores the refusal of those runs and dispatches once. Use it only after you read each run and fixed its cause. The stop message of an earlier run names this flag with the run ids.",
  },
  examples: [
    {
      command: "harness cockpit factory-publish --dry-run",
      shows: "the factory record as one JSON document, with nothing dispatched",
    },
  ],
  exits: [
    {
      code: 0,
      meaning:
        "the record is printed, or its post is dispatched, also when the state of main is unknown",
    },
    {
      code: 1,
      meaning:
        "the GitHub query, a gh run list call, the read of the flag file on main, hc or the dispatch fails, a free text other than a title holds a path, an address, an owner name or a token, the record fails the schema, the flag is not true on main and in this checkout, a hold file exists in the lanes folder, another factory post holds the lock, the last post was under 4 minutes ago on this host or on GitHub, an earlier run did not answer 202 or its answer is not read, or the dispatched run did not answer 202 or its answer is not read; the reason is printed to stderr",
    },
  ],
  effects: {
    kind: "mutates",
    detail:
      "A post without --dry-run needs the flag `undercurrent.cockpit-factory` set to true on main and in this checkout. Before the dispatch it lists the runs of cockpit-factory-post.yml, reads the newest answer, refuses while a run is live or the newest run is under 4 minutes old on any host, and stops when an earlier answer is not 202 or is not read, unless `--accept-run <id>[,<id>]` names those runs after you read them and fixed their cause. It stops before the dispatch when cockpit-post.hold or merge.hold is in the lanes folder, also when the file appears during the post. Removing `cockpit-post.hold` is the fix when the screen reads again; `merge.hold` is not yours to delete, so wait until whoever set it removes it. Then it dispatches one run of cockpit-factory-post.yml on main, keeps a lock file and the time of the last post in ~/.kore/locks (KORE_HOST_ROOT moves it), waits up to 10 minutes for the run to finish, and reads its ingest answer: a run that answers other than 202 or whose answer is not read stops the command. The lock holds for one host only; the 4 minute gap holds across hosts through the run times on GitHub. Both modes make one GitHub query and two gh run list calls, read main with readMainRed as the merge gate does, read the rules of main, the push runs of the head commit and its check runs through gh api, ask the two public names of Undercurrent, list the hc terminals, and write, then remove, scratch files under .kore/cockpit, except the file of a check that did not answer in 60 seconds or named no field, which stays for you to check and delete.",
  },
  seeAlso: ["cockpit lane-publish", "cockpit watch"],
};
