---
status: active
summary: The capabilities Undercurrent offers, each with its state written by harness capability status from its evidence.
last-verified: 2026-12-18
capabilities:
  [
    {
      id: product-card,
      title: "Undercurrent shows one card for each product, with its domains, its lane and the uptime of its services",
      status: decided,
      flag: undercurrent.cockpit-product-card,
      products: [undercurrent],
      items: [],
      decided-by: [315],
      environments: {},
    },
    {
      id: cockpit,
      title: "The cockpit shows the verdict, the look-first list and one card for each registered service",
      status: decided,
      flag: undercurrent.cockpit-screen,
      products: [undercurrent],
      items: [],
      decided-by: [281, 306],
      environments: {},
    },
    {
      id: platform-service,
      title: "Undercurrent runs as a platform service in every environment, and the prod instance is the single view of the factory",
      status: decided,
      flag: none,
      flag-reason: "No flag is declared for this capability yet.",
      products: [undercurrent],
      items: [],
      decided-by: [306],
      environments: {},
    },
    {
      id: outside-prober,
      title: "An outside prober reports when Undercurrent is unreachable",
      status: decided,
      flag: none,
      flag-reason: "No flag is declared for this capability yet.",
      products: [undercurrent],
      items: [],
      decided-by: [306],
      environments: {},
    },
    {
      id: subject-registration,
      title: "The owner of each subject registers it through one registration API",
      status: decided,
      flag: none,
      flag-reason: "No flag is declared for this capability yet.",
      products: [undercurrent],
      items: [],
      decided-by: [306],
      environments: {},
    },
    {
      id: agent-registration,
      title: "An agent registers, and its state comes from OpenTelemetry",
      status: decided,
      flag: none,
      flag-reason: "No flag is declared for this capability yet.",
      products: [undercurrent],
      items: [],
      decided-by: [306],
      environments: {},
    },
    {
      id: factory-band,
      title: "The cockpit shows the factory band and the agent statistics",
      status: decided,
      flag: undercurrent.cockpit-factory,
      products: [undercurrent],
      items: [],
      decided-by: [306],
      environments: {},
    },
    {
      id: spend-detail,
      title: "Spend is shown with its projection and its detail by capability",
      status: decided,
      flag: none,
      flag-reason: "No flag is declared for this capability yet.",
      products: [undercurrent],
      items: [],
      decided-by: [306],
      environments: {},
    },
    {
      id: lane-drill-in,
      title: "A person opens the lane of a product and sees the capabilities worked on now, with their agents, states and spend",
      status: decided,
      flag: none,
      flag-reason: "The flag undercurrent.cockpit-lane-capabilities is not declared yet. The ticket \"feat(undercurrent): the lane view lists the capabilities, agents and states of a lane, behind a flag, off\" declares it.",
      products: [undercurrent],
      items: [],
      decided-by: [315],
      environments: {},
    },
  ]
---

# Undercurrent capabilities

A capability enters this file at state decided when the first ticket names it, as [A product is long-lived and has one lane, and each ticket names one capability](../../decisions/0315-a-product-is-long-lived-and-has-one-lane-and-each-ticket-names-one-capability.md) says. The entries follow the steps of [Undercurrent Cockpit Plan](../../../infra/plans/24-undercurrent-cockpit.md).
