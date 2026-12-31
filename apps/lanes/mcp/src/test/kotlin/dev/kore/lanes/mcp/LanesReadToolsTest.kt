package dev.kore.lanes.mcp

import org.assertj.core.api.Assertions.assertThat
import org.assertj.core.api.Assertions.assertThatThrownBy
import org.junit.jupiter.api.Test

class LanesReadToolsTest {
    private val knownToken = "tok-known-7f3a"
    private val queueArguments = mapOf("product" to "alpha")

    private fun defaultServer(api: LanesApi) = LanesMcpServer.fromFlags(
        flags = mapOf("lanes-mcp" to true),
        api = api,
        log = McpLog {},
    )

    @Test
    fun `read_weights answers with the JSON of GET weights unchanged, including version`() {
        val api = FakeReadLanesApi(knownTokens = setOf(knownToken))

        val answer = defaultServer(api).callTool("read_weights", emptyMap(), McpSession(knownToken))

        assertThat(answer).isEqualTo(ApiAnswer(200, FakeReadLanesApi.WEIGHTS_BODY))
        assertThat(api.calls.single().route).isEqualTo(ApiRoute("GET", "/weights"))
        assertThat(api.calls).hasSize(1)
    }

    @Test
    fun `read_queue for alpha answers with the JSON of GET queues alpha unchanged, including version`() {
        val api = FakeReadLanesApi(knownTokens = setOf(knownToken))

        val answer = defaultServer(api).callTool("read_queue", queueArguments, McpSession(knownToken))

        assertThat(answer).isEqualTo(ApiAnswer(200, FakeReadLanesApi.QUEUE_BODY))
        assertThat(api.calls.single().route).isEqualTo(ApiRoute("GET", "/queues/alpha"))
        assertThat(api.calls).hasSize(1)
    }

    @Test
    fun `sends the caller token unchanged for read_weights`() {
        val api = FakeReadLanesApi(knownTokens = setOf(knownToken))

        defaultServer(api).callTool("read_weights", emptyMap(), McpSession(knownToken))

        assertThat(api.calls.single().headers).containsEntry("Authorization", "Bearer $knownToken")
    }

    @Test
    fun `sends the caller token unchanged for read_queue`() {
        val api = FakeReadLanesApi(knownTokens = setOf(knownToken))

        defaultServer(api).callTool("read_queue", queueArguments, McpSession(knownToken))

        assertThat(api.calls.single().headers).containsEntry("Authorization", "Bearer $knownToken")
    }

    @Test
    fun `passes parity for read_weights with a valid token`() {
        val api = FakeReadLanesApi(knownTokens = setOf(knownToken))
        val rig = ParityRig(defaultServer(api), api, defaultTools())

        rig.assertParity("read_weights", emptyMap(), knownToken)
    }

    @Test
    fun `passes parity for read_queue with a valid token`() {
        val api = FakeReadLanesApi(knownTokens = setOf(knownToken))
        val rig = ParityRig(defaultServer(api), api, defaultTools())

        rig.assertParity("read_queue", queueArguments, knownToken)
    }

    @Test
    fun `passes parity for the refusal of read_weights with an unknown token`() {
        val api = FakeReadLanesApi(knownTokens = setOf(knownToken))
        val rig = ParityRig(defaultServer(api), api, defaultTools())

        rig.assertParity("read_weights", emptyMap(), "tok-unknown")
    }

    @Test
    fun `passes parity for the refusal of read_queue with an unknown token`() {
        val api = FakeReadLanesApi(knownTokens = setOf(knownToken))
        val rig = ParityRig(defaultServer(api), api, defaultTools())

        rig.assertParity("read_queue", queueArguments, "tok-unknown")
    }

    @Test
    fun `refuses read_queue with no product and names the argument`() {
        val api = FakeReadLanesApi(knownTokens = setOf(knownToken))

        assertThatThrownBy {
            defaultServer(api).callTool("read_queue", emptyMap(), McpSession(knownToken))
        }
            .isInstanceOf(LanesMcpException::class.java)
            .hasMessageContaining("product")
    }

    @Test
    fun `refuses read_queue with a path traversal product and an example slug`() {
        val api = FakeReadLanesApi(knownTokens = setOf(knownToken))

        assertThatThrownBy {
            defaultServer(api).callTool("read_queue", mapOf("product" to "../weights"), McpSession(knownToken))
        }
            .isInstanceOf(LanesMcpException::class.java)
            .hasMessageContaining("../weights")
            .hasMessageContaining("slug")
            .hasMessageContaining("alpha")
        assertThat(api.calls).isEmpty()
    }

    @Test
    fun `refuses read_queue with a query in the product and an example slug`() {
        val api = FakeReadLanesApi(knownTokens = setOf(knownToken))

        assertThatThrownBy {
            defaultServer(api).callTool("read_queue", mapOf("product" to "alpha?x=1"), McpSession(knownToken))
        }
            .isInstanceOf(LanesMcpException::class.java)
            .hasMessageContaining("alpha?x=1")
            .hasMessageContaining("slug")
            .hasMessageContaining("alpha")
        assertThat(api.calls).isEmpty()
    }

    @Test
    fun `refuses read_queue with a space in the product and an example slug`() {
        val api = FakeReadLanesApi(knownTokens = setOf(knownToken))

        assertThatThrownBy {
            defaultServer(api).callTool("read_queue", mapOf("product" to "a b"), McpSession(knownToken))
        }
            .isInstanceOf(LanesMcpException::class.java)
            .hasMessageContaining("a b")
            .hasMessageContaining("slug")
            .hasMessageContaining("alpha")
        assertThat(api.calls).isEmpty()
    }

    @Test
    fun `refuses read_queue with an upper-case product and an example slug`() {
        val api = FakeReadLanesApi(knownTokens = setOf(knownToken))

        assertThatThrownBy {
            defaultServer(api).callTool("read_queue", mapOf("product" to "Alpha"), McpSession(knownToken))
        }
            .isInstanceOf(LanesMcpException::class.java)
            .hasMessageContaining("Alpha")
            .hasMessageContaining("slug")
            .hasMessageContaining("alpha")
        assertThat(api.calls).isEmpty()
    }

    @Test
    fun `passes no Authorization header when the call has no token`() {
        val api = FakeReadLanesApi(knownTokens = setOf(knownToken))

        defaultServer(api).callTool("read_weights", emptyMap(), McpSession(null))

        assertThat(api.calls.single().headers).doesNotContainKey("Authorization")
    }
}
