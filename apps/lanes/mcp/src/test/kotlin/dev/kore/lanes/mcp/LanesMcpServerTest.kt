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
    fun `lists no tools while lanesMcpEnabled is true, because the server has no tool yet`() {
        val server = LanesMcpServer(lanesMcpEnabled = true)

        assertThat(server.toolList()).isEmpty()
    }

    @Test
    fun `defaults lanesMcpEnabled to false when no setting is given`() {
        assertThat(LanesMcpServer().lanesMcpEnabled).isFalse()
    }
}
