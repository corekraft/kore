# Data outlives its workload

An app keeps its data apart from its workload, so a change to the workload never touches the data. This rule applies to each Kore platform component and to each app that Kore hosts.

- Each app has two releases. The resources release holds its claims, such as a database, a bucket or a volume. The workload release holds its pods, services and routes.
- The resources release is ready before the workload release starts.
- Each claim that holds data declares a retention policy. The default keeps the data.
- A removal of the app keeps its data. Only an explicit purge deletes data.

Part of the [Safety principles](README.md).
