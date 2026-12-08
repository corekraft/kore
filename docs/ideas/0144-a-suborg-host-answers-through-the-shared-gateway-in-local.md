---
summary: A suborg host answers through the shared gateway in local
hypothesis: A suborg host served by the shared kore-gateway answers in local
expected-outcome: HTTPS to a host of the suborg canary on 127.0.0.1:443, checked with the local CA, gets the app's answer
measurement: The live run recorded as the outcome of suborg-gateway-listeners
safety-pattern: feature-flagged
date: 2026-12-08
issue: 3851
---

# Idea 0144: A suborg host answers through the shared gateway in local
