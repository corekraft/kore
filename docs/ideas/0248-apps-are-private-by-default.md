---
summary: A new app is private; its owner grants access to people, groups, agents or services, through the products, teams and users access model
hypothesis: Each new app is private until its owner grants access. Then no person, agent or service without a grant can reach the app.
expected-outcome: A new app refuses each caller with no grant. A grant to a person, a group, an agent or a service opens the app to that caller only.
measurement: On kore-nonprod, call a new app as four callers with no grant, then grant each one and call again.
safety-pattern: feature-flagged
date: 2026-12-13
issue: https://github.com/corekraft/kore/issues/5441
---

# Idea 0248: Apps are private by default

## Context

The owner took this idea from the Uber blog post on Vibe, its internal platform for AI-built apps (https://www.uber.com/ca/en/blog/ai-vibe-coding/), on 2026-12-13.

It uses the access model of the vision: products, teams and users. It extends the owner grant between services to people, groups and agents. Lane: kore-api-lead.
