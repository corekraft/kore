---
summary: A platform app with equal domains answers through the https-platform listener in local
hypothesis: With service-listener-sets on in local and the internal and platform domains equal, a route from an app in the namespace platform has the parent https-platform and answers over HTTPS by name.
expected-outcome: The route has the parent https-platform with status Accepted, and HTTPS to the app by name gives 200, verified against the local CA.
measurement: Live check in local: deploy an app in the namespace platform while the internal and platform domains are equal, then read the parent and status of its route, and request the app over HTTPS by name, verified against the local CA.
safety-pattern: dark-launched
date: 2026-12-18
issue: https://github.com/corekraft/kore/issues/6754
---

# Idea 0346: A platform app answers through the https-platform listener in local
