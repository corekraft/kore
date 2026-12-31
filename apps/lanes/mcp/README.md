# Lanes MCP server module

This folder is the Gradle module `mcp` of the [Lanes service](../README.md). It holds the MCP server class of Lanes. The server holds no state and no credential.

The server has two tools while `lanesMcpEnabled` is true:

- `read_weights` sends one `GET /weights` call and answers with its status and body, including `version`.
- `read_queue` sends one `GET /queues/{product}` call with the `product` argument and answers with its status and body, including `version`.

Each tool sends one API call. A tool never sends two.

The server lists tools only while the setting `lanesMcpEnabled` is true. The setting defaults to false. The module is not wired into the Lanes application, so it changes no running behaviour.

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
- `src/test/kotlin/dev/kore/lanes/mcp/` holds the tests. They are plain JUnit 5 and AssertJ tests with no Spring context and no process.
