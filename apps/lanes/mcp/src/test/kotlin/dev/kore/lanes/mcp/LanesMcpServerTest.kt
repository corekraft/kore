package dev.kore.lanes.mcp

import org.assertj.core.api.Assertions.assertThat
import org.assertj.core.api.Assertions.assertThatThrownBy
import org.junit.jupiter.api.Test

class LanesMcpServerTest {
    private fun serverWithFlags(flags: Map<String, Boolean>) =
        LanesMcpServer.fromFlags(
            flags = flags,
            api = FakeLanesApi(emptySet()),
            log = McpLog {},
        )

    @Test
    fun `gives an empty tool list and a refusal that names lanes-mcp when the flag map has no lanes-mcp`() {
        val server = serverWithFlags(emptyMap())

        assertThat(server.toolList()).isEmpty()
        assertThatThrownBy {
            server.callTool("read_weights", emptyMap(), McpSession("tok-7f3a"))
        }
            .isInstanceOf(LanesMcpException::class.java)
            .hasMessageContaining("lanes-mcp")
            .hasMessageNotContaining("lanesMcpEnabled")
    }

    @Test
    fun `gives an empty tool list and a refusal that names lanes-mcp when lanes-mcp is false`() {
        val server = serverWithFlags(mapOf("lanes-mcp" to false))

        assertThat(server.toolList()).isEmpty()
        assertThatThrownBy {
            server.callTool("read_weights", emptyMap(), McpSession("tok-7f3a"))
        }
            .isInstanceOf(LanesMcpException::class.java)
            .hasMessageContaining("lanes-mcp")
            .hasMessageNotContaining("lanesMcpEnabled")
    }

    @Test
    fun `tells the caller to ask lanes-lead about lanes-mcp when the flag is off`() {
        val server = serverWithFlags(mapOf("lanes-mcp" to false))

        assertThatThrownBy {
            server.callTool("read_weights", emptyMap(), McpSession("tok-7f3a"))
        }
            .isInstanceOf(LanesMcpException::class.java)
            .hasMessage(
                "No tool named `read_weights` is registered, because the flag `lanes-mcp` is off. " +
                    "Ask lanes-lead about `lanes-mcp`; the flag stays off until its criteria in " +
                    "apps/lanes/flags.yaml hold.",
            )
    }

    @Test
    fun `lists read_weights, read_queue, set_weight, order_queue, next_claim and give_back_claim when lanes-mcp is true`() {
        val server = serverWithFlags(mapOf("lanes-mcp" to true))

        assertThat(server.toolList()).containsExactly(
            "read_weights",
            "read_queue",
            "set_weight",
            "order_queue",
            "next_claim",
            "give_back_claim",
        )
    }

    @Test
    fun `does not list set_weight or order_queue while lanes-mcp is off`() {
        val server = serverWithFlags(mapOf("lanes-mcp" to false))

        assertThat(server.toolList()).doesNotContain("set_weight", "order_queue")
    }

    @Test
    fun `does not list next_claim or give_back_claim while lanes-mcp is off`() {
        val server = serverWithFlags(mapOf("lanes-mcp" to false))

        assertThat(server.toolList()).doesNotContain("next_claim", "give_back_claim")
    }

    @Test
    fun `keeps the server off when only another flag is true`() {
        val server = serverWithFlags(mapOf("lanes-claims" to true))

        assertThat(server.toolList()).isEmpty()
    }

    @Test
    fun `names the flag constant lanes-mcp`() {
        assertThat(LanesMcpServer.FLAG).isEqualTo("lanes-mcp")
    }
}
