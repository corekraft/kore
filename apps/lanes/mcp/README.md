# Lanes MCP server module

This folder is the Gradle module `mcp` of the [Lanes service](../README.md). It holds the MCP server class of Lanes. The server holds no state and no credential. It has no tool yet, so its tool list is empty.

The server lists tools only while the setting `lanesMcpEnabled` is true. The setting defaults to false. The module is not wired into the Lanes application, so it changes no running behaviour.

## Test command

Run the tests from the folder of the Lanes service, `apps/lanes`:

```sh
./gradlew :mcp:test
```

The command exits 0 when every test passes.

## Layout

- `src/main/kotlin/dev/kore/lanes/mcp/LanesMcpServer.kt` holds the server class.
- `src/test/kotlin/dev/kore/lanes/mcp/` holds the tests. They are plain JUnit 5 and AssertJ tests with no Spring context and no process.
