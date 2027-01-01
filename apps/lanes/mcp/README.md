# Lanes MCP server module

This folder is the Gradle module `mcp` of the [Lanes service](../README.md). It holds the MCP server class of Lanes. The server holds no state and no credential.

The server has six tools while the flag `lanes-mcp` is on:

- `read_weights` sends one `GET /weights` call and answers with its status and body, including `version`.
- `read_queue` sends one `GET /queues/{product}` call with the `product` argument and answers with its status and body, including `version`.
- `set_weight` sends one `PUT /weights/{product}` call with the `weight`, `reason` and `version` arguments, and an `Idempotency-Key` that the tool makes from the arguments.
- `order_queue` sends one `PUT /queues/{product}` call with the `leaves`, `reason` and `version` arguments, and an `Idempotency-Key` that the tool makes from the arguments.
- `next_claim` sends one `POST /next-claim` call with the `product` and `sandbox` arguments, and an `Idempotency-Key`. It sends the optional `idempotencyKey` argument unchanged as the header when it is present, and makes the key from the arguments by default. It refuses an `idempotencyKey` outside 1 to 64 printable characters with no spaces, and names the argument in the refusal.
- `give_back_claim` sends one `POST /claims/{key}/give-back` call with the `key` and `reason` arguments.

Each tool sends one API call. A repeat with the same arguments sends the same `Idempotency-Key` for `set_weight`, `order_queue` and `next_claim`, unless `next_claim` takes a new `idempotencyKey` after a refusal that asks for one. The weight and queue tools take `version` from the caller and never read a version just before the send. `give_back_claim` sends the reason unchanged; the API runs its redaction check on the reason and returns its refusal unchanged. A tool never logs or echoes a reason.

The flag `lanes-mcp` is off by default. While the flag is off, the server registers no tool. The test `gives an empty tool list and a refusal that names lanes-mcp when the flag map has no lanes-mcp` shows the off state. The flag `lanes-mcp` carries the criteria of `lanes-weights` because its write tools change weights and queues. The module is not wired into the Lanes application, so it changes no running behaviour.

A tool call passes through to the Lanes API at the setting `lanesApiBase`, the base address of the API:

- The token of the caller comes from the MCP session. The call sends it in the header `Authorization: Bearer <token>`, with the token unchanged. A call with no token sends no header.
- An API answer comes back as the tool result, with its status and body unchanged. A refusal keeps its `code`, `message` and `next`.
- The server logs one line per call with the tool name and the status. The log holds no token.

## Test command

Run the tests from the folder of the Lanes service, `apps/lanes`:

```sh
./gradlew :mcp:test
```

The command exits 0 when every test passes.

## Layout

- `src/main/kotlin/dev/kore/lanes/mcp/LanesMcpServer.kt` holds the server class.
- `src/main/kotlin/dev/kore/lanes/mcp/LanesReadTools.kt` holds the two read tools and the default tool list.
- `src/main/kotlin/dev/kore/lanes/mcp/LanesWriteTools.kt` holds the two weight and queue tools.
- `src/main/kotlin/dev/kore/lanes/mcp/LanesClaimTools.kt` holds the two claim tools.
- `src/test/kotlin/dev/kore/lanes/mcp/` holds the tests. They are plain JUnit 5 and AssertJ tests with no Spring context and no process.
