package dev.kore.lanes.mcp

import org.assertj.core.api.Assertions.assertThat
import org.assertj.core.api.Assertions.assertThatThrownBy
import org.junit.jupiter.api.Test

class LanesMcpPassThroughTest {
    private val knownToken = "tok-known-7f3a"
    private val claimArguments = mapOf("id" to "7")

    private fun serverWith(
        api: LanesApi,
        enabled: Boolean = true,
        log: McpLog = McpLog {},
    ) = LanesMcpServer(
        lanesMcpEnabled = enabled,
        tools = listOf(FakeClaimTool()),
        api = api,
        log = log,
    )

    @Test
    fun `passes parity for a fake tool that calls a fake API route`() {
        val api = FakeLanesApi(knownTokens = setOf(knownToken))
        val rig = ParityRig(serverWith(api), api, listOf(FakeClaimTool()))

        rig.assertParity("claim_read", claimArguments, knownToken)
    }

    @Test
    fun `fails parity when the tool answers differently from its API call`() {
        val api = DriftingLanesApi()
        val rig = ParityRig(serverWith(api), api, listOf(FakeClaimTool()))

        assertThatThrownBy { rig.assertParity("claim_read", claimArguments, knownToken) }
            .isInstanceOf(AssertionError::class.java)
            .hasMessageContaining("claim_read")
    }

    @Test
    fun `returns the API answer for a known token`() {
        val api = FakeLanesApi(knownTokens = setOf(knownToken))

        val answer = serverWith(api).callTool("claim_read", claimArguments, McpSession(knownToken))

        assertThat(answer).isEqualTo(ApiAnswer(200, FakeLanesApi.CLAIM_BODY))
    }

    @Test
    fun `sends no Authorization header and answers with the unauthorized error body when the call has no token`() {
        val api = FakeLanesApi(knownTokens = setOf(knownToken))

        val answer = serverWith(api).callTool("claim_read", claimArguments, McpSession(null))

        assertThat(api.calls.single().headers).doesNotContainKey("Authorization")
        assertThat(answer).isEqualTo(ApiAnswer(401, FakeLanesApi.UNAUTHORIZED_BODY))
    }

    @Test
    fun `sends the caller token unchanged as a bearer Authorization header`() {
        val api = FakeLanesApi(knownTokens = setOf(knownToken))

        serverWith(api).callTool("claim_read", claimArguments, McpSession(knownToken))

        assertThat(api.calls.single().headers).containsEntry("Authorization", "Bearer $knownToken")
    }

    @Test
    fun `passes a refusal of an unknown token through unchanged`() {
        val api = FakeLanesApi(knownTokens = setOf(knownToken))

        val answer = serverWith(api).callTool("claim_read", claimArguments, McpSession("tok-unknown"))

        assertThat(answer).isEqualTo(ApiAnswer(401, FakeLanesApi.UNAUTHORIZED_BODY))
    }

    @Test
    fun `writes no token to the log`() {
        val lines = mutableListOf<String>()
        val api = FakeLanesApi(knownTokens = setOf(knownToken))
        val server = serverWith(api, log = McpLog { lines += it })

        server.callTool("claim_read", claimArguments, McpSession(knownToken))
        server.callTool("claim_read", claimArguments, McpSession(null))

        assertThat(lines).hasSize(2)
        assertThat(lines.joinToString("\n")).doesNotContain(knownToken)
    }

    @Test
    fun `lists the fake tool only while lanesMcpEnabled is true`() {
        val api = FakeLanesApi(knownTokens = setOf(knownToken))

        assertThat(serverWith(api, enabled = true).toolList()).containsExactly("claim_read")
        assertThat(serverWith(api, enabled = false).toolList()).isEmpty()
    }

    @Test
    fun `registers no tool while lanesMcpEnabled is false, so a call to the fake tool is refused`() {
        val api = FakeLanesApi(knownTokens = setOf(knownToken))

        assertThatThrownBy {
            serverWith(api, enabled = false).callTool("claim_read", claimArguments, McpSession(knownToken))
        }
            .isInstanceOf(LanesMcpException::class.java)
            .hasMessageContaining("lanesMcpEnabled")
    }

    @Test
    fun `names the tool list when a tool name is unknown`() {
        val api = FakeLanesApi(knownTokens = setOf(knownToken))

        assertThatThrownBy {
            serverWith(api).callTool("claim_write", claimArguments, McpSession(knownToken))
        }
            .isInstanceOf(LanesMcpException::class.java)
            .hasMessageContaining("toolList()")
    }
}
