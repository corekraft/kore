---
summary: For a high-risk feature, the code behind an off flag is not in the production image
hypothesis: For a high-risk feature, the production image does not contain the code behind an off flag. Then a flag mistake cannot expose it.
expected-outcome: Some flags guard code that a build can leave out, at an acceptable build cost.
measurement: Find the flags that guard code that a build can leave out. Record the build cost of a separate image.
safety-pattern: no-behaviour-change
date: 2026-12-13
issue: https://github.com/corekraft/kore/issues/5492
---

# Idea 0268: Dark code is left out of the production build

## Context

Lane: app-delivery-lead. Low priority. Now the production image contains the code behind each flag.
