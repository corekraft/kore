---
status: active
summary: The facts behind the plan for merges in less than five minutes. They cover app start times, paths that go live on merge, review findings, GitHub event limits, the defects that Haiku misses and the job time of each merge.
last-verified: 2027-01-02
---

# Research: a pull request merges less than five minutes after its push

Date: 2027-01-02. Each fact has a mark: **measured**, **read** or **not verified**.

## R1. How does an agent start each app, and how long does it take?

- **read**: The repository has one Docker Compose file, for Lanes. The command is `kore lanes-proof up`.
- **measured**: Two starts of Lanes took 143 and 102 seconds, with the image build. The stop left no container.
- **read**: The Lanes proof has no sign-in and no flag file. The other seven apps have no one-command start.
- **read**: `gh pr comment --attach` takes an image or a video. Text output goes into the comment.
- **not verified**: the start time of each other app, and the processors that a proof uses.

## R2. Which paths go live on merge?

- **read**: Nonprod and prod read `infra/charts/golden-path-workload` and `infra/services` from main. Argo CD applies changes automatically.
- **read**: The folder `infra/environments/<environment>` is the layer of an environment.
- **read**: The Undercurrent image workflow publishes nonprod images at the merge.
- **not verified**: the value of the variable that starts the cockpit publish job, and the delay of Argo CD.

## R3. Which findings can a fixed check find?

- **measured**: Haiku put 222 findings into three groups. A fixed check can find 65, a run can find 68, and a reader can find 89.
- **measured**: 63 of the 222 are defects.
- **not verified**: each single group decision. A person read only a sample.

## R4. What are the limits of the event subscriptions?

- **read**: One subscription covers one pull request. An account can have 100. A subscription ends after 24 hours.
- **read**: GitHub does not send a lost event again. The events do not cover commit statuses.
- **measured**: 2 of 2 events came in 20 minutes, with 2 requests.
- **not verified**: the number of streams that one account can open at the same time.

## R5. How many defects does Haiku miss?

- **measured**: On 21 known defects in 16 pull requests, Haiku found 9 in each of two runs. Sonnet found 11.
- **measured**: Haiku with the two draft skills found 12. It wrote 65 findings, and Sonnet wrote 36.
- **not verified**: the correctness of most new findings. In a sample of 14, at least one was wrong.

## R6. Can the checks use less than 6 job-minutes for each merge?

- **measured**: One head uses about 47 job-minutes today. The jobs that run on each push use about 3.6.
- **measured**: One Kotlin job took 446 seconds on average in 3 runs. This time alone is more than five minutes.
- **measured in a simulation**: At 200 merges in one hour, short checks on GitHub only merge 53 percent in time.
- **measured in a simulation**: When agents attach their own test results, 91.5 percent merge in time with one machine. The machine is then 89 percent busy. With two machines, all merge in time.
- **not verified**: the planned job times in the simulation, and the processors of each test.

## Knip, the check for unused code

- **measured**: Knip 6.59.0 read the two tool packages at the same time in 9 seconds, with no settings.
- **measured**: It found 290 exports and 184 types with no user in the harness, and 236 exports and 131 types in the kore tool.
- **measured**: It also named programs such as `helm` and `kubectl` as missing packages. The repository installs them in another way, so these findings are wrong.
- **read**: Knip can leave out test code and can ignore an export that only its own file uses.
- **not verified**: how many of the findings are real, and the findings of the apps.

## Settled answers that the research breaks

- "A merge is not dangerous" is not true today for the two shared folders. It becomes true when each environment names its version.
- "Each pull request has a runtime proof" cannot work today for seven of the eight apps.
- "An agent removes the throwaway cluster" cannot work today. The permission rules refuse the command that removes it for an agent.
