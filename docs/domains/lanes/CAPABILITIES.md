---
status: active
summary: The capabilities Lanes offers, eight of them, from the trusted work graph and the relay of turns to the owner digest and the lanes view. Each enters when the first ticket names it.
last-verified: 2027-01-02
capabilities:
  [
    {
      id: wayfinder,
      title: "A product accepts its work into one trusted graph, and Lanes and Undercurrent read the same next leaf from it; an agent claims that leaf with its text final",
      status: decided,
      flag: none,
      flag-reason: "The flag of this capability comes with its first implementation ticket.",
      products: [lanes],
      items: [],
      decided-by: [318, 516],
      environments: {},
    },
    {
      id: turn-relay,
      title: "After its merge, the agent of one turn finishes it, and that starts the next agent with the goal brief, its leaf and a handoff of at most 1,000 characters, and no agent leads the work",
      status: decided,
      flag: none,
      flag-reason: "The flag of this capability comes with its first implementation ticket.",
      products: [lanes],
      items: [],
      decided-by: [516],
      environments: {},
    },
    {
      id: weights-and-queues,
      title: "The owner sets one weight for each product, a product ranks its goals, Wayfinder orders its queue, and a free slot goes to the product furthest below its share",
      status: decided,
      flag: none,
      flag-reason: "The flag of this capability comes with its first implementation ticket.",
      products: [lanes],
      items: [],
      decided-by: [318, 516],
      environments: {},
    },
    {
      id: requests,
      title: "A request moves from received to live, and Lanes records its idea-to-live time and its spend",
      status: decided,
      flag: none,
      flag-reason: "The flag of this capability comes with its first implementation ticket.",
      products: [lanes],
      items: [],
      decided-by: [318],
      environments: {},
    },
    {
      id: rules-on-events,
      title: "Each mechanical move is a rule in git that fires on one event and writes one timeline line",
      status: decided,
      flag: none,
      flag-reason: "The flag of this capability comes with its first implementation ticket.",
      products: [lanes],
      items: [],
      decided-by: [318],
      environments: {},
    },
    {
      id: owner-digest,
      title: "The owner reads one daily comment on one pinned issue and replies veto or steer",
      status: decided,
      flag: none,
      flag-reason: "The flag of this capability comes with its first implementation ticket.",
      products: [lanes],
      items: [],
      decided-by: [318],
      environments: {},
    },
    {
      id: lanes-view,
      title: "A person sees each product as one line of five stations with each request as a dot",
      status: decided,
      flag: none,
      flag-reason: "The flag of this capability comes with its first implementation ticket.",
      products: [lanes],
      items: [],
      decided-by: [318],
      environments: {},
    },
    {
      id: product-roles,
      title: "A product envoy and a lane lead run one product through the tools of Lanes",
      status: decided,
      flag: none,
      flag-reason: "The flag of this capability comes with its first implementation ticket.",
      products: [lanes],
      items: [],
      decided-by: [318],
      environments: {},
    },
  ]
---

# Lanes capabilities

A capability enters this file when the first ticket names it, with its slug and
its state, as
[A product is long-lived and has one lane, and each ticket names one capability](../../decisions/0315-a-product-is-long-lived-and-has-one-lane-and-each-ticket-names-one-capability.md)
requires. Each of these capabilities except `turn-relay` comes from
[A product envoy and a lane lead run each product, the owner sets weights, and Lanes moves work by events](../../decisions/0318-a-product-envoy-and-a-lane-lead-run-each-product-the-owner-sets-weights-and-lanes-moves-work-by-events.md).
Each one's flag comes with its first implementation ticket.

`turn-relay` comes from [Wayfinder orders the accepted work, and the merge of each turn starts the next](../../decisions/0516-wayfinder-orders-the-accepted-work-and-the-merge-of-each-turn-starts-the-next.md), which also changes `wayfinder` and `weights-and-queues`. The ticket that names the other seven, each with its `Capability: lanes/<slug>` line, is [docs(lanes): enter the seven capabilities of Lanes at state decided](https://github.com/corekraft/kore/issues/7448).
