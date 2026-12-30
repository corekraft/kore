package dev.kore.agentruntime.identity

import java.io.IOException
import java.net.http.HttpTimeoutException
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertInstanceOf
import org.junit.jupiter.api.Assertions.assertThrows
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test

private class FakeGrants : GrantsTransport {
    val calls = mutableListOf<String>()
    var created = 0
    var answeredSecrets: (List<String>) -> List<String> = { it }
    var forced: GrantsReply? = null
    var fails: IOException? = null
    private val sandboxes = mutableSetOf<String>()

    override fun send(method: String, path: String, token: String, body: String?): GrantsReply {
        fails?.let { throw it }
        calls.add("$method $path")
        forced?.let { return it }
        if (method == "DELETE") return GrantsReply(204, "")
        val asked = MAPPER.readTree(body!!)
        val repeat = !sandboxes.add(asked.path("sandboxId").asString())
        if (!repeat) created++
        val secrets = answeredSecrets(asked.path("secrets").values().map { it.asString() })
        return GrantsReply(if (repeat) 200 else 201, identityJson(secrets = secrets))
    }
}

class GrantsWorkerIdentityPortTest {
    private val grants = FakeGrants()
    private val port = GrantsWorkerIdentityPort(grants, GrantsSignIn { TOKEN })

    @Test
    fun `a repeated issue for one sandbox gets the first worker identity and makes no second one`() {
        val first = assertInstanceOf(IdentityAnswer.Issued::class.java, port.issue(request))
        val second = assertInstanceOf(IdentityAnswer.Issued::class.java, port.issue(request))

        assertEquals("wid-1", first.workerIdentityId)
        assertEquals(first, second)
        assertEquals(1, grants.created)
    }

    @Test
    fun `a grant that Grants answers as empty is refused, its identity is revoked, and no start follows`() {
        grants.answeredSecrets = { emptyList() }

        val refused = assertInstanceOf(IdentityAnswer.Refused::class.java, port.issue(request))

        assertEquals(GRANT_MISMATCH, refused.code)
        assertTrue("made-up-payments" in refused.message, refused.message)
        assertEquals(
            listOf("POST /api/v1/worker-identities", "DELETE /api/v1/worker-identities/wid-1"),
            grants.calls,
        )
    }

    @Test
    fun `a sandbox id that differs from the request is refused, and its identity is revoked`() {
        val calls = mutableListOf<String>()
        val otherSandbox = GrantsWorkerIdentityPort(
            GrantsTransport { method, path, _, _ ->
                calls.add("$method $path")
                if (method == "DELETE") GrantsReply(204, "") else GrantsReply(201, identityJson().replace("sbx-1", "sbx-2"))
            },
            GrantsSignIn { TOKEN },
        )

        val refused = assertInstanceOf(IdentityAnswer.Refused::class.java, otherSandbox.issue(request))

        assertEquals(GRANT_MISMATCH, refused.code)
        assertEquals(
            listOf("POST /api/v1/worker-identities", "DELETE /api/v1/worker-identities/wid-1"),
            calls,
        )
    }

    @Test
    fun `a start with no answer, a time limit or a 503 fails and leaves no identity`() {
        grants.fails = HttpTimeoutException("The call timed out.")
        assertThrows(WorkerIdentityUnavailable::class.java) { port.issue(request) }

        grants.fails = null
        grants.forced = GrantsReply(503, problem(503, "KEY_SET_UNREACHABLE"))
        assertThrows(WorkerIdentityUnavailable::class.java) { port.issue(request) }

        assertEquals(0, grants.created)
    }

    @Test
    fun `a failed revoke throws and names the identity, so the sandbox stays`() {
        grants.forced = GrantsReply(503, problem(503, "KEY_SET_UNREACHABLE"))

        val failure = assertThrows(WorkerIdentityUnavailable::class.java) { port.revoke("wid-1") }

        assertTrue("wid-1" in failure.message!!, failure.message)
    }

    @Test
    fun `no token reaches a refusal, a failure or a revoke error`() {
        grants.forced = GrantsReply(403, problem(403, detail = "The token $TOKEN may not issue."))
        val refused = assertInstanceOf(IdentityAnswer.Refused::class.java, port.issue(request))
        assertFalse(TOKEN in refused.message, refused.message)

        grants.forced = GrantsReply(503, problem(503, detail = "Grants read $TOKEN."))
        val failure = assertThrows(WorkerIdentityUnavailable::class.java) { port.issue(request) }
        assertFalse(TOKEN in failure.message!!, failure.message)

        grants.forced = GrantsReply(401, problem(401, detail = "The token $TOKEN is not valid."))
        val revoke = assertThrows(WorkerIdentityUnavailable::class.java) { port.revoke("wid-1") }
        assertFalse(TOKEN in revoke.message!!, revoke.message)
    }

    @Test
    fun `with no Grants sign-in each start is refused at first use, and no call reaches Grants`() {
        val unsigned = GrantsWorkerIdentityPort(grants, NO_GRANTS_SIGN_IN)

        val failure = assertThrows(WorkerIdentityUnavailable::class.java) { unsigned.issue(request) }

        assertTrue("agent-runtime.grants.client-id" in failure.message!!, failure.message)
        assertEquals(emptyList<String>(), grants.calls)
    }
}
