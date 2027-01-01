package dev.kore.lanes.mcp

import org.assertj.core.api.Assertions.assertThat
import org.assertj.core.api.Assertions.assertThatThrownBy
import org.junit.jupiter.api.Test

class LanesWriteToolsTest {
    private val knownToken = "tok-known-7f3a"
    private val weightArguments = mapOf(
        "product" to "alpha",
        "weight" to "3",
        "reason" to "more lanes",
        "version" to "1",
    )
    private val queueArguments = mapOf(
        "product" to "alpha",
        "leaves" to "7,9",
        "reason" to "leaf 7 first",
        "version" to "4",
    )

    private fun defaultServer(api: LanesApi) = LanesMcpServer.fromFlags(
        flags = mapOf("lanes-mcp" to true),
        api = api,
        log = McpLog {},
    )

    @Test
    fun `set_weight sends one PUT weights alpha with the version given and a printable 1 to 64 character Idempotency-Key`() {
        val api = FakeWriteLanesApi(setOf(knownToken))

        val answer = defaultServer(api).callTool("set_weight", weightArguments, McpSession(knownToken))

        assertThat(answer).isEqualTo(ApiAnswer(204, ""))
        val call = api.calls.single()
        assertThat(call.request.method).isEqualTo("PUT")
        assertThat(call.request.path).isEqualTo("/weights/alpha")
        assertThat(call.request.body).isEqualTo("""{"weight":3,"reason":"more lanes","version":1}""")
        assertThat(call.request.headers).containsEntry("Content-Type", "application/json")
        val key = call.request.headers.getValue("Idempotency-Key")
        assertThat(key.length).isBetween(1, 64)
        assertThat(Regex("[\\x21-\\x7e]+").matches(key)).isTrue()
        assertThat(call.headers).containsEntry("Authorization", "Bearer $knownToken")
    }

    @Test
    fun `order_queue sends one PUT queues alpha with leaves in order and the version given`() {
        val api = FakeWriteLanesApi(setOf(knownToken))

        val answer = defaultServer(api).callTool("order_queue", queueArguments, McpSession(knownToken))

        assertThat(answer).isEqualTo(ApiAnswer(200, FakeWriteLanesApi.ORDER_BODY))
        val call = api.calls.single()
        assertThat(call.request.method).isEqualTo("PUT")
        assertThat(call.request.path).isEqualTo("/queues/alpha")
        assertThat(call.request.body).isEqualTo("""{"leaves":[7,9],"reason":"leaf 7 first","version":4}""")
        assertThat(call.request.headers).containsEntry("Content-Type", "application/json")
        assertThat(call.request.headers.getValue("Idempotency-Key").length).isBetween(1, 64)
        assertThat(call.headers).containsEntry("Authorization", "Bearer $knownToken")
    }

    @Test
    fun `a repeat sends the same key and version and the fake API adds one write`() {
        val cases = listOf(
            Triple("set_weight", weightArguments, ApiAnswer(204, "")),
            Triple("order_queue", queueArguments, ApiAnswer(200, FakeWriteLanesApi.ORDER_BODY)),
        )
        for ((tool, arguments, expected) in cases) {
            val api = FakeWriteLanesApi(setOf(knownToken))
            val server = defaultServer(api)

            val first = server.callTool(tool, arguments, McpSession(knownToken))
            val repeat = server.callTool(tool, arguments, McpSession(knownToken))

            assertThat(first).isEqualTo(expected)
            assertThat(repeat).isEqualTo(first)
            assertThat(api.calls).hasSize(2)
            assertThat(api.calls[1].request).isEqualTo(api.calls[0].request)
            assertThat(api.writes).isEqualTo(1)
        }
    }

    @Test
    fun `passes parity for set_weight and order_queue with a valid token and an unknown token`() {
        val cases = listOf("set_weight" to weightArguments, "order_queue" to queueArguments)
        for ((tool, arguments) in cases) {
            for (token in listOf(knownToken, "tok-unknown")) {
                val api = FakeWriteLanesApi(setOf(knownToken))
                val rig = ParityRig(defaultServer(api), api, defaultTools())

                rig.assertParity(tool, arguments, token)
            }
        }
    }

    @Test
    fun `refuses a write with a product that is not a slug and sends no API call`() {
        val api = FakeWriteLanesApi(setOf(knownToken))
        val server = defaultServer(api)

        for (toolName in listOf("set_weight", "order_queue")) {
            assertThatThrownBy {
                server.callTool(toolName, mapOf("product" to "../weights"), McpSession(knownToken))
            }
                .isInstanceOf(LanesMcpException::class.java)
                .hasMessageContaining("../weights")
                .hasMessageContaining("slug")
                .hasMessageContaining("alpha")
        }
        assertThat(api.calls).isEmpty()
    }

    @Test
    fun `refuses a negative weight, version or leaf and sends no API call`() {
        data class Case(val tool: String, val arguments: Map<String, String>, val field: String, val fix: String)

        val cases = listOf(
            Case("set_weight", weightArguments + ("weight" to "-1"), "weight", "zero or more"),
            Case("set_weight", weightArguments + ("version" to "-1"), "version", "zero or more"),
            Case("order_queue", queueArguments + ("version" to "-1"), "version", "zero or more"),
            Case("order_queue", queueArguments + ("leaves" to "-1"), "leaves", "1 or more"),
        )

        for (case in cases) {
            val api = FakeWriteLanesApi(setOf(knownToken))
            val server = defaultServer(api)

            assertThatThrownBy {
                server.callTool(case.tool, case.arguments, McpSession(knownToken))
            }
                .isInstanceOf(LanesMcpException::class.java)
                .hasMessageContaining(case.field)
                .hasMessageContaining(case.fix)
            assertThat(api.calls).isEmpty()
        }
    }

    @Test
    fun `refuses a write with a non-whole number or no reason and names the field`() {
        val api = FakeWriteLanesApi(setOf(knownToken))
        val server = defaultServer(api)
        val cases = listOf(
            Triple("set_weight", weightArguments + ("weight" to "three"), "weight"),
            Triple("order_queue", queueArguments + ("leaves" to "7,leaf"), "leaves"),
            Triple("set_weight", weightArguments - "reason", "reason"),
            Triple("order_queue", queueArguments - "reason", "reason"),
        )

        for ((toolName, arguments, field) in cases) {
            assertThatThrownBy {
                server.callTool(toolName, arguments, McpSession(knownToken))
            }
                .isInstanceOf(LanesMcpException::class.java)
                .hasMessageContaining(field)
        }
        assertThat(api.calls).isEmpty()
    }
}
