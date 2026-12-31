package dev.kore.lanes.mcp

import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.Test

class LanesMcpServerTest {
    @Test
    fun `lists no tools while lanesMcpEnabled is false`() {
        val server = LanesMcpServer(lanesMcpEnabled = false)

        assertThat(server.toolList()).isEmpty()
    }

    @Test
    fun `lists exactly read_weights and read_queue while lanesMcpEnabled is true`() {
        val server = LanesMcpServer(lanesMcpEnabled = true)

        assertThat(server.toolList()).containsExactly("read_weights", "read_queue")
    }

    @Test
    fun `lists none of the read tools while lanesMcpEnabled is false`() {
        val server = LanesMcpServer(lanesMcpEnabled = false)

        assertThat(server.toolList()).doesNotContain("read_weights", "read_queue")
    }

    @Test
    fun `defaults lanesMcpEnabled to false when no setting is given`() {
        assertThat(LanesMcpServer().lanesMcpEnabled).isFalse()
    }
}
