---
status: active
summary: The capabilities the agent runtime offers, each with its status written by harness capability status from its evidence.
last-verified: 2026-12-19
capabilities:
  [
    {
      id: agent-sandboxes,
      title: "Start, get, list and stop an agent sandbox through the API of the agent runtime. Each agent sandbox is a throwaway Kata Containers microVM on Kubernetes.",
      status: decided,
      flag: agent-runtime.sandbox-api,
      products: [agent-runtime],
      items: [],
      decided-by: [316],
      environments: {},
    },
    {
      id: archive,
      title: "The transcript and the OpenTelemetry data of each session are archived before its agent sandbox ends.",
      status: decided,
      flag: none,
      flag-reason: "This entry records a decision and changes no runtime behaviour, so no flag gates it.",
      products: [agent-runtime],
      items: [],
      decided-by: [316],
      environments: {},
    },
    {
      id: herdr-steering,
      title: "An hc runs in each agent sandbox, and the sync on the owner's Mac adds the agent sandbox to Herdr.",
      status: decided,
      flag: none,
      flag-reason: "This entry records a decision and adds no runtime behaviour yet, so no flag gates it.",
      products: [agent-runtime],
      items: [],
      decided-by: [316],
      environments: {},
    },
    {
      id: interim-grants,
      title: "The interim grants of the factory suborg are one list that the API reads, until Identity decides the grants.",
      status: decided,
      flag: none,
      flag-reason: "This entry records a decision and changes no runtime behaviour, so no flag gates it.",
      products: [agent-runtime],
      items: [],
      decided-by: [316],
      environments: {},
    },
    {
      id: lane-move,
      title: "One lane at a time moves from the host to agent sandboxes, and the kubelet reservation goes down after each move.",
      status: decided,
      flag: none,
      flag-reason: "This entry records a decision and this change alters no runtime behaviour, so no flag gates it.",
      products: [agent-runtime],
      items: [],
      decided-by: [317],
      environments: {},
    },
    {
      id: sandbox-image,
      title: "The agent sandbox image has a pinned base and pinned agent tools, and it holds no token.",
      status: decided,
      flag: none,
      flag-reason: "This entry records a decision and this change alters no runtime behaviour, so no flag gates it.",
      products: [agent-runtime],
      items: [],
      decided-by: [316],
      environments: {},
    },
    {
      id: token-path,
      title: "A token is added to an outgoing request outside the microVM, so that token is not readable in the guest.",
      status: decided,
      flag: none,
      flag-reason: "This entry records a decision and adds no runtime behaviour yet, so no flag gates it.",
      products: [agent-runtime],
      items: [],
      decided-by: [316],
      environments: {},
    },
    {
      id: warm-pool,
      title: "Two warm agent sandboxes wait in the factory suborg, and the pool refills when one is claimed or ends.",
      status: decided,
      flag: none,
      flag-reason: "This entry records a decision and adds no runtime behaviour yet, so no flag gates it.",
      products: [agent-runtime],
      items: [],
      decided-by: [316],
      environments: {},
    },
    {
      id: runtime-proof-browser,
      title: "Each agent sandbox has a pinned headless browser that an agent drives to use the application as a person does.",
      status: decided,
      flag: none,
      flag-reason: "This entry records a decision and adds no runtime behaviour yet, so no flag gates it.",
      products: [agent-runtime],
      items: [],
      decided-by: [319],
      environments: {},
    },
    {
      id: proof-grant,
      title: "Each agent sandbox gets a proof grant that reaches the application address and the sign-in provider of one environment, and nothing else.",
      status: decided,
      flag: none,
      flag-reason: "This entry records a decision and adds no runtime behaviour yet, so no flag gates it.",
      products: [agent-runtime],
      items: [],
      decided-by: [319],
      environments: {},
    },
    {
      id: proof-identities,
      title: "The agent runtime makes temporary test users and test agents in each environment, prod included, and deletes each one after its proof.",
      status: decided,
      flag: none,
      flag-reason: "This entry records a decision and changes no runtime behaviour, so no flag gates it.",
      products: [agent-runtime],
      items: [],
      decided-by: [319],
      environments: {},
    },
    {
      id: proof-check,
      title: "A reader checks a runtime proof through the link to its sandbox archive. A signed record and a replay by the judge are later steps.",
      status: decided,
      flag: none,
      flag-reason: "This entry records a decision and adds no runtime behaviour yet, so no flag gates it.",
      products: [agent-runtime],
      items: [],
      decided-by: [319],
      environments: {},
    },
  ]
---

# Agent runtime capabilities

A capability enters this file when the first ticket names it, with its slug and
its state, as
[A product is long-lived and has one lane, and each ticket names one capability](../../decisions/0315-a-product-is-long-lived-and-has-one-lane-and-each-ticket-names-one-capability.md)
requires. The first ticket named `agent-sandboxes`, listed above.

## Not yet a capability

Each entry is decided by
[Agents run in throwaway Kata Containers agent sandboxes on Kubernetes, and tokens stay outside the sandbox](../../decisions/0316-agents-run-in-throwaway-kata-containers-agent-sandboxes-on-kubernetes-and-tokens-stay-outside-the-sandbox.md).
