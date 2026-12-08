---
summary: Argo CD delivers the Undercurrent Service record in local, behind the undercurrent-delivery flag
hypothesis: With undercurrent-delivery on, Argo CD delivers the Undercurrent Service record in local, and its workload runs in the undercurrent--local namespace behind its own Gateway.
expected-outcome: golden-path-undercurrent, service-records and golden-path-example are Synced and Healthy, and the Undercurrent host answers over HTTPS.
measurement: A local live run of kore platform up from a proof commit with the flag on, recorded as a live-run verification outcome.
safety-pattern: feature-flagged
date: 2026-12-08
issue: 3846
outcome: confirmed
---

# Idea 0145: Argo CD delivers Undercurrent in local

## Outcome

- Result: confirmed
- Kind: verification
- Source: live-run
- Flag: undercurrent-delivery
- Environment: local
- Lock: main
- Charts: opa-authorizer=0.0.0-4d894147a1e2@sha256:552ce35f11815cead9d8da21050c61bbbfb8e69789007b8b8900a56ed3da6b3f; kore-postgresql-api=0.0.0-8b0a6d105fdd@sha256:07ca31076ba26923d62c03df76275aa495e6fbc2fc7fb561f5d2ede2864d3da5; kore-policy-templates=0.0.0-b8f4944fd4f4@sha256:004a864043849aef1951fc17981388fc92902cfd736c1669423bba0e03de7135; kore-policy-constraints=0.0.0-9bb266494d21@sha256:8d27236f584640ce20b312ec46557b43dc1efdd4fa63fb512585c2c84ac146c6; kore-policy-sync=0.0.0-d398f0cfa6fe@sha256:657ee4288bc29d9d32134514e6057ec10f378f515213ac096eb336d504fd9836; kore-hostname-ownership-templates=0.0.0-505b861b5c46@sha256:575b6f371770a1b5a3d8de7dee3e8da884a708ee20f07fee8a761b3173f2c886; kore-hostname-ownership=0.0.0-27e7f1b7989c@sha256:2e385470530dea876cc811570ddb31e3146995b797707fd86c000f7d5c689973; kore-workload-defaults-templates=0.0.0-a0c884486e2a@sha256:49b4dbcda7b82395a5570f9d5fae61942377f3067626c74c4a25580f7134de6f; kore-workload-defaults=0.0.0-6311fa353d72@sha256:eb8bf7c336e0ed9fb2b0994eef1101596e0bc56b4c50c674c26dc2057bd08dce; kore-pvc-ownership-templates=0.0.0-822ec68844d2@sha256:3a3fd7c03b5a854310b2888ee4fde3bdbbbfa4f5727aa271318e840061d0bf43; kore-pvc-ownership=0.0.0-490ab9e8dbd1@sha256:9f2df360209cef807a1944c98c463158cdfb59726a71b5fff0795ca0a539e8c3; kore-local-tls=0.0.0-7041d669f6f1@sha256:26c455e352cf95517244863f8f0c33aa809ecb3df99993cd7aa6230842e5a1f7; kore-platform-config=0.0.0-b2c3b7faee73@sha256:a84f93fabc27379c4d1f6b8c479930523403b82acd87b3186e86ba46dba29269
- Build: d840a789191066b2ffbd957259779394a0c0bb0c
- Wiring: undercurrent-delivery on; features sha256:5fc997095ae1d802793cc9e6d180ad03a4c6b76c4c6983177af3b02857075d6a
- Path: golden-path delivery of undercurrent through a route on the shared kore-gateway
- Evidence: P2 7513d471cbc7363b4b45287eedf5022abbedab62, 2026-12-08, delivery 3: https://github.com/corekraft/kore/issues/3481#issuecomment-7511013155
- Recorded: 2026-12-08

Delivery 3 turned the flag on from the flag-off state of commit 6ff0e6777. golden-path-undercurrent, service-records and golden-path-golden-path-example were Synced and Healthy, the frontend had 2 of 2 and the BFF 1 of 1 pods ready, with images by digest, and the Undercurrent host answered over HTTPS with the local CA. The workload uses a route on the shared kore-gateway, not its own Gateway as the hypothesis says. The images are the platform templates, not the Undercurrent app. Deliveries 1 (on) and 2 (off) passed too: with the flag off Argo CD removed the workload and the Service record stayed.

The delivered build is `7513d471cbc7363b4b45287eedf5022abbedab62`. `harness outcome record` wrote the Build line from its own checkout, `d840a789191066b2ffbd957259779394a0c0bb0c`. That commit adds only the outcome of `suborg-gateway-listeners` to its idea document, so both commits deliver the same files. The lock named `main` is the chart lock that CI built on `main` for commit `6ff0e6777d5d4bf34b24f0f6e92a6eb65cf6b425`. The template image lock was the one of release 0.52.0.
