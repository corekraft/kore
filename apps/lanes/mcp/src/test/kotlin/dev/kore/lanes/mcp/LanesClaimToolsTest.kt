package dev.kore.lanes.mcp

import org.assertj.core.api.Assertions.assertThat
import org.assertj.core.api.Assertions.assertThatThrownBy
import org.junit.jupiter.api.Test

class LanesClaimToolsTest {
    private val knownToken = "tok-known-7f3a"
    private val nextClaimArguments = mapOf("product" to "alpha", "sandbox" to "sbx-1")
    private val giveBackArguments = mapOf("key" to "c-123", "reason" to "leaf 7 needs another sandbox")

    private fun defaultServer(api: LanesApi) = LanesMcpServer.fromFlags(
        flags = mapOf("lanes-mcp" to true),
        api = api,
        log = McpLog {},
    )

    @Test
    fun `next_claim sends one POST next-claim with product and sandbox and a derived printable 1 to 64 character Idempotency-Key by default`() {
        val api = FakeClaimLanesApi(setOf(knownToken))

        val answer = defaultServer(api).callTool("next_claim", nextClaimArguments, McpSession(knownToken))

        assertThat(answer).isEqualTo(ApiAnswer(201, FakeClaimLanesApi.CLAIM_BODY))
        val call = api.calls.single()
        assertThat(call.request.method).isEqualTo("POST")
        assertThat(call.request.path).isEqualTo("/next-claim")
        assertThat(call.request.body).isEqualTo("""{"product":"alpha","sandbox":"sbx-1"}""")
        assertThat(call.request.headers).containsEntry("Content-Type", "application/json")
        val key = call.request.headers.getValue("Idempotency-Key")
        assertThat(key.length).isBetween(1, 64)
        assertThat(Regex("[\\x21-\\x7e]+").matches(key)).isTrue()
        assertThat(call.headers).containsEntry("Authorization", "Bearer $knownToken")
    }

    @Test
    fun `next_claim sends a given idempotencyKey unchanged as the Idempotency-Key header`() {
        val api = FakeClaimLanesApi(setOf(knownToken))
        val arguments = nextClaimArguments + ("idempotencyKey" to "retry-7f3a-2")

        val answer = defaultServer(api).callTool("next_claim", arguments, McpSession(knownToken))

        assertThat(answer).isEqualTo(ApiAnswer(201, FakeClaimLanesApi.CLAIM_BODY))
        val call = api.calls.single()
        assertThat(call.request.body).isEqualTo("""{"product":"alpha","sandbox":"sbx-1"}""")
        assertThat(call.request.headers).containsEntry("Idempotency-Key", "retry-7f3a-2")
    }

    @Test
    fun `a refused next_claim followed by a call with a new idempotencyKey reaches the API with a different key`() {
        val api = FakeClaimLanesApi(setOf(knownToken))
        val server = defaultServer(api)
        val arguments = mapOf("product" to "beta", "sandbox" to "sbx-1")

        val refused = server.callTool("next_claim", arguments, McpSession(knownToken))
        val retried = server.callTool(
            "next_claim",
            arguments + ("idempotencyKey" to "retry-after-refusal"),
            McpSession(knownToken),
        )

        assertThat(refused).isEqualTo(ApiAnswer(409, FakeClaimLanesApi.NOT_YOUR_TURN_BODY))
        assertThat(retried).isEqualTo(refused)
        assertThat(api.calls).hasSize(2)
        val firstKey = api.calls[0].request.headers.getValue("Idempotency-Key")
        val secondKey = api.calls[1].request.headers.getValue("Idempotency-Key")
        assertThat(secondKey).isEqualTo("retry-after-refusal")
        assertThat(secondKey).isNotEqualTo(firstKey)
    }

    @Test
    fun `give_back_claim sends one POST claims c-123 give-back with the reason and no Idempotency-Key`() {
        val api = FakeClaimLanesApi(setOf(knownToken))

        val answer = defaultServer(api).callTool("give_back_claim", giveBackArguments, McpSession(knownToken))

        assertThat(answer).isEqualTo(ApiAnswer(200, FakeClaimLanesApi.GIVEN_BACK_BODY))
        val call = api.calls.single()
        assertThat(call.request.method).isEqualTo("POST")
        assertThat(call.request.path).isEqualTo("/claims/c-123/give-back")
        assertThat(call.request.body).isEqualTo("""{"reason":"leaf 7 needs another sandbox"}""")
        assertThat(call.request.headers).containsEntry("Content-Type", "application/json")
        assertThat(call.request.headers).doesNotContainKey("Idempotency-Key")
        assertThat(call.headers).containsEntry("Authorization", "Bearer $knownToken")
    }

    @Test
    fun `a repeat of next_claim and give_back_claim sends the same call and adds no second write`() {
        val cases = listOf(
            Triple("next_claim", nextClaimArguments, ApiAnswer(201, FakeClaimLanesApi.CLAIM_BODY)),
            Triple("give_back_claim", giveBackArguments, ApiAnswer(200, FakeClaimLanesApi.GIVEN_BACK_BODY)),
        )
        for ((tool, arguments, expected) in cases) {
            val api = FakeClaimLanesApi(setOf(knownToken))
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
    fun `passes parity for next_claim and give_back_claim with a valid token and an unknown token`() {
        val cases = listOf("next_claim" to nextClaimArguments, "give_back_claim" to giveBackArguments)
        for ((tool, arguments) in cases) {
            for (token in listOf(knownToken, "tok-unknown")) {
                val api = FakeClaimLanesApi(setOf(knownToken))
                val rig = ParityRig(defaultServer(api), api, defaultTools())

                rig.assertParity(tool, arguments, token)
            }
        }
    }

    @Test
    fun `passes parity for the not-your-turn refusal of next_claim`() {
        val api = FakeClaimLanesApi(setOf(knownToken))
        val rig = ParityRig(defaultServer(api), api, defaultTools())
        val arguments = mapOf("product" to "beta", "sandbox" to "sbx-1")

        rig.assertParity("next_claim", arguments, knownToken)

        val answer = defaultServer(api).callTool("next_claim", arguments, McpSession(knownToken))
        assertThat(answer).isEqualTo(ApiAnswer(409, FakeClaimLanesApi.NOT_YOUR_TURN_BODY))
        assertThat(answer.body).contains("not-your-turn").contains("nextProduct").contains("waitFor")
    }

    @Test
    fun `passes parity for the claim-not-found refusal of give_back_claim`() {
        val api = FakeClaimLanesApi(setOf(knownToken))
        val rig = ParityRig(defaultServer(api), api, defaultTools())
        val arguments = mapOf("key" to "c-404", "reason" to "leaf 7 needs another sandbox")

        rig.assertParity("give_back_claim", arguments, knownToken)

        val answer = defaultServer(api).callTool("give_back_claim", arguments, McpSession(knownToken))
        assertThat(answer).isEqualTo(ApiAnswer(404, FakeClaimLanesApi.CLAIM_NOT_FOUND_BODY))
    }

    @Test
    fun `refuses next_claim with no product or no sandbox and sends no API call`() {
        data class Case(val arguments: Map<String, String>, val field: String)

        val cases = listOf(
            Case(nextClaimArguments - "product", "product"),
            Case(nextClaimArguments - "sandbox", "sandbox"),
            Case(nextClaimArguments + ("product" to "../weights"), "slug"),
            Case(nextClaimArguments + ("sandbox" to " "), "sandbox"),
        )

        for (case in cases) {
            val api = FakeClaimLanesApi(setOf(knownToken))
            val server = defaultServer(api)

            assertThatThrownBy {
                server.callTool("next_claim", case.arguments, McpSession(knownToken))
            }
                .isInstanceOf(LanesMcpException::class.java)
                .hasMessageContaining(case.field)
            assertThat(api.calls).isEmpty()
        }
    }

    @Test
    fun `refuses next_claim with an idempotencyKey outside 1 to 64 printable characters and sends no API call`() {
        val cases = listOf(
            "",
            "k".repeat(65),
            "claim retry",
            "claim\nretry",
            "claim-é",
        )

        for (idempotencyKey in cases) {
            val api = FakeClaimLanesApi(setOf(knownToken))
            val server = defaultServer(api)
            val arguments = nextClaimArguments + ("idempotencyKey" to idempotencyKey)

            assertThatThrownBy {
                server.callTool("next_claim", arguments, McpSession(knownToken))
            }
                .isInstanceOf(LanesMcpException::class.java)
                .hasMessageContaining("idempotencyKey")
                .hasMessageContaining("1 to 64")
            assertThat(api.calls).isEmpty()
        }
    }

    @Test
    fun `refuses give_back_claim with a bad key or no reason and sends no API call`() {
        data class Case(val arguments: Map<String, String>, val field: String, val fix: String)

        val cases = listOf(
            Case(giveBackArguments - "key", "key", "c-123"),
            Case(giveBackArguments + ("key" to "../claims"), "key", "c-123"),
            Case(giveBackArguments + ("key" to "claim-123"), "key", "c-123"),
            Case(giveBackArguments - "reason", "reason", "why the claim is given back"),
            Case(giveBackArguments + ("reason" to " "), "reason", "why the claim is given back"),
        )

        for (case in cases) {
            val api = FakeClaimLanesApi(setOf(knownToken))
            val server = defaultServer(api)

            assertThatThrownBy {
                server.callTool("give_back_claim", case.arguments, McpSession(knownToken))
            }
                .isInstanceOf(LanesMcpException::class.java)
                .hasMessageContaining(case.field)
                .hasMessageContaining(case.fix)
            assertThat(api.calls).isEmpty()
        }
    }
}
