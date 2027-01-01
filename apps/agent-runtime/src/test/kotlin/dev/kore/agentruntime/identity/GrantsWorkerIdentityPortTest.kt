package dev.kore.agentruntime.identity

import ch.qos.logback.classic.Level
import ch.qos.logback.classic.Logger
import ch.qos.logback.classic.spi.ILoggingEvent
import ch.qos.logback.core.read.ListAppender
import java.io.IOException
import java.net.http.HttpTimeoutException
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertInstanceOf
import org.junit.jupiter.api.Assertions.assertThrows
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test
import org.slf4j.LoggerFactory

private class FakeGrants : GrantsTransport {
    val calls = mutableListOf<String>()
    val bodies = mutableListOf<String>()
    var created = 0
    var answeredSecrets: (List<String>) -> List<String> = { it }
    var forced: GrantsReply? = null
    var fails: IOException? = null
    private val sandboxes = mutableSetOf<String>()

    override fun send(method: String, path: String, token: String, body: String?): GrantsReply {
        calls.add("$method $path")
        body?.let { bodies.add(it) }
        fails?.let { throw it }
        forced?.let { return it }
        if (method == "DELETE") return GrantsReply(204, "")
        val asked = MAPPER.readTree(body!!)
        val repeat = !sandboxes.add(asked.path("sandboxId").asString())
        if (!repeat) created++
        val secrets = answeredSecrets(asked.path("secrets").values().map { it.asString() })
        return GrantsReply(if (repeat) 200 else 201, identityJson(secrets = secrets))
    }
}

private fun <T> logged(block: () -> T): Pair<T, List<String>> {
    val logger = LoggerFactory.getLogger(GrantsWorkerIdentityPort::class.java) as Logger
    val lines = ListAppender<ILoggingEvent>().apply { start() }
    val level = logger.level
    logger.level = Level.INFO
    logger.addAppender(lines)
    try {
        return block() to lines.list.map { it.formattedMessage }
    } finally {
        logger.detachAppender(lines)
        logger.level = level
    }
}

private const val OTHER_AGENT_SANDBOX_MESSAGE =
    "Grants answered a worker identity for another agent sandbox. Nothing started, and this service did not revoke it. " +
        "Ask the owner of Grants to read the log, then send the start again."

class GrantsWorkerIdentityPortTest {
    private val grants = FakeGrants()
    private val port = GrantsWorkerIdentityPort(grants, GrantsSignIn { TOKEN }, SERVICE_CLIENT, fixedSuborg = "factory")

    private fun portAnswering(answer: String): Pair<GrantsWorkerIdentityPort, List<String>> {
        val calls = mutableListOf<String>()
        val answering = GrantsWorkerIdentityPort(
            GrantsTransport { method, path, _, _ ->
                calls.add("$method $path")
                if (method == "DELETE") GrantsReply(204, "") else GrantsReply(201, answer)
            },
            GrantsSignIn { TOKEN },
            SERVICE_CLIENT,
            fixedSuborg = "factory",
        )
        return answering to calls
    }

    @Test
    fun `a repeated issue for one sandbox gets the first worker identity and makes no second one`() {
        val first = assertInstanceOf(IdentityAnswer.Issued::class.java, port.issue(request))
        val second = assertInstanceOf(IdentityAnswer.Issued::class.java, port.issue(request))

        assertEquals("wid-1", first.workerIdentityId)
        assertEquals(first, second)
        assertEquals(1, grants.created)
    }

    @Test
    fun `the issue body names the service client as requestedBy, and keeps the holder out of the body`() {
        port.issue(request)

        val sent = MAPPER.readTree(grants.bodies.single())
        assertEquals(SERVICE_CLIENT, sent.path("requestedBy").asString())
        assertEquals("factory", sent.path("suborg").asString())
        assertFalse("agent-runtime-lead" in grants.bodies.single(), grants.bodies.single())
    }

    @Test
    fun `an issued identity is logged in one line with its worker identity id, its sandbox id and its holder`() {
        val (_, lines) = logged { port.issue(request) }

        assertEquals(
            listOf("Grants issued the worker identity wid-1 for the sandbox sbx-1 held by agent-runtime-lead"),
            lines,
        )
    }

    @Test
    fun `a grant that Grants answers as empty is refused, its identity is revoked, and the text names the secrets`() {
        grants.answeredSecrets = { emptyList() }

        val refused = assertInstanceOf(IdentityAnswer.Refused::class.java, port.issue(request))

        assertEquals(GRANT_MISMATCH, refused.code)
        assertTrue("recording-api" in refused.message, refused.message)
        assertTrue("secrets" in refused.message, refused.message)
        assertEquals(
            listOf("POST /api/v1/worker-identities", "DELETE /api/v1/worker-identities/wid-1"),
            grants.calls,
        )
    }

    @Test
    fun `an egress name that Grants does not answer is named as egress, and not as secrets`() {
        val egressless = GrantsWorkerIdentityPort(
            GrantsTransport { method, _, _, _ ->
                if (method == "DELETE") GrantsReply(204, "") else GrantsReply(201, identityJson())
            },
            GrantsSignIn { TOKEN },
            SERVICE_CLIENT,
            fixedSuborg = "factory",
        )

        val refused = assertInstanceOf(IdentityAnswer.Refused::class.java, egressless.issue(request.copy(egress = listOf("api-example"))))

        assertEquals(GRANT_MISMATCH, refused.code)
        assertTrue("egress" in refused.message, refused.message)
        assertFalse("secrets" in refused.message, refused.message)
    }

    @Test
    fun `a worker identity for another sandbox is refused without a revoke, and the message names no foreign value`() {
        val (port, calls) = portAnswering(identityJson().replace("sbx-1", "sbx-2"))

        val (refused, lines) = logged { assertInstanceOf(IdentityAnswer.Refused::class.java, port.issue(request)) }

        assertEquals(GRANT_MISMATCH, refused.code)
        assertEquals(listOf("POST /api/v1/worker-identities"), calls)
        assertEquals(OTHER_AGENT_SANDBOX_MESSAGE, refused.message)
        assertFalse("sbx-2" in refused.message, refused.message)
        assertFalse("wid-1" in refused.message, refused.message)
        assertEquals(
            listOf(
                "Grants answered the worker identity wid-1 for the sandbox sbx-2 in suborg factory, which this start did not ask for. " +
                    "This service did not revoke it. Ask the owner of Grants to read the log.",
            ),
            lines,
        )
    }

    @Test
    fun `a worker identity for another suborg is refused without a revoke, and the message names no foreign value`() {
        val (port, calls) = portAnswering(identityJson(suborg = "acme"))

        val (refused, lines) = logged { assertInstanceOf(IdentityAnswer.Refused::class.java, port.issue(request)) }

        assertEquals(GRANT_MISMATCH, refused.code)
        assertEquals(listOf("POST /api/v1/worker-identities"), calls)
        assertEquals(OTHER_AGENT_SANDBOX_MESSAGE, refused.message)
        assertFalse("acme" in refused.message, refused.message)
        assertFalse("wid-1" in refused.message, refused.message)
        assertEquals(
            listOf(
                "Grants answered the worker identity wid-1 for the sandbox sbx-1 in suborg acme, which this start did not ask for. " +
                    "This service did not revoke it. Ask the owner of Grants to read the log.",
            ),
            lines,
        )
    }

    @Test
    fun `a worker identity for another sandbox that is not active is refused without a revoke`() {
        val (port, calls) = portAnswering(identityJson(state = "expired").replace("sbx-1", "sbx-2"))

        val (refused, lines) = logged { assertInstanceOf(IdentityAnswer.Refused::class.java, port.issue(request)) }

        assertEquals(GRANT_MISMATCH, refused.code)
        assertEquals(listOf("POST /api/v1/worker-identities"), calls)
        assertEquals(OTHER_AGENT_SANDBOX_MESSAGE, refused.message)
        assertEquals(
            listOf(
                "Grants answered the worker identity wid-1 for the sandbox sbx-2 in suborg factory, which this start did not ask for. " +
                    "This service did not revoke it. Ask the owner of Grants to read the log.",
            ),
            lines,
        )
    }

    @Test
    fun `an identity that Grants answers as not active is revoked, and the start is refused with its state`() {
        val calls = mutableListOf<String>()
        val expired = GrantsWorkerIdentityPort(
            GrantsTransport { method, path, _, _ ->
                calls.add("$method $path")
                if (method == "DELETE") GrantsReply(204, "") else GrantsReply(201, identityJson(state = "expired"))
            },
            GrantsSignIn { TOKEN },
            SERVICE_CLIENT,
            fixedSuborg = "factory",
        )

        val refused = assertInstanceOf(IdentityAnswer.Refused::class.java, expired.issue(request))

        assertEquals(IDENTITY_NOT_ACTIVE, refused.code)
        assertTrue("wid-1 in state expired, not active" in refused.message, refused.message)
        assertTrue("new Idempotency-Key" in refused.message, refused.message)
        assertEquals(listOf("POST /api/v1/worker-identities", "DELETE /api/v1/worker-identities/wid-1"), calls)
    }

    @Test
    fun `a start with no answer or a 503 throws, and no identity reaches the caller`() {
        grants.fails = HttpTimeoutException("The call timed out.")
        assertThrows(WorkerIdentityUnavailable::class.java) { port.issue(request) }

        grants.fails = null
        grants.forced = GrantsReply(503, problem(503, "KEY_SET_UNREACHABLE"))
        assertThrows(WorkerIdentityUnavailable::class.java) { port.issue(request) }
    }

    @Test
    fun `a timeout says that Grants may hold an identity until the end time, and that the same start takes it up again until a restart`() {
        grants.fails = HttpTimeoutException("The call timed out.")

        val failure = assertThrows(WorkerIdentityUnavailable::class.java) { port.issue(request) }

        assertTrue("Grants may hold a worker identity until ${request.expiresAt}." in failure.message!!, failure.message)
        assertTrue(
            "The same start with the same Idempotency-Key takes it up again unless the service has restarted. " +
                "After a `SANDBOX_CONFLICT` answer, send a new Idempotency-Key." in failure.message!!,
            failure.message,
        )
    }

    @Test
    fun `an answer that cannot be read says that Grants may hold an identity until the end time`() {
        grants.forced = GrantsReply(201, "not json")

        val failure = assertThrows(WorkerIdentityUnavailable::class.java) { port.issue(request) }

        assertTrue("Grants may hold a worker identity until ${request.expiresAt}." in failure.message!!, failure.message)
        assertTrue(
            "The same start with the same Idempotency-Key takes it up again unless the service has restarted. " +
                "After a `SANDBOX_CONFLICT` answer, send a new Idempotency-Key." in failure.message!!,
            failure.message,
        )
    }

    @Test
    fun `a repeat after a timeout sends the same body`() {
        grants.fails = HttpTimeoutException("The call timed out.")
        assertThrows(WorkerIdentityUnavailable::class.java) { port.issue(request) }

        grants.fails = null
        assertInstanceOf(IdentityAnswer.Issued::class.java, port.issue(request))

        assertEquals(2, grants.bodies.size)
        assertEquals(grants.bodies[0], grants.bodies[1])
    }

    @Test
    fun `a 401 from Grants is a service fault that answers unavailable, logs one line with its code and no token`() {
        grants.forced = GrantsReply(401, problem(401, "TOKEN_REJECTED", "The token $TOKEN is not valid."))

        val (failure, lines) = logged { assertThrows(WorkerIdentityUnavailable::class.java) { port.issue(request) } }

        assertFalse(TOKEN in failure.message!!, failure.message)
        assertEquals(1, lines.size, lines.toString())
        assertTrue("status 401" in lines.single() && "TOKEN_REJECTED" in lines.single(), lines.single())
        assertFalse(TOKEN in lines.single(), lines.single())
    }

    @Test
    fun `a 403 from Grants is a service fault that answers unavailable, logs one line with its code and no token`() {
        grants.forced = GrantsReply(403, problem(403, detail = "The token $TOKEN may not issue."))

        val (failure, lines) = logged { assertThrows(WorkerIdentityUnavailable::class.java) { port.issue(request) } }

        assertFalse(TOKEN in failure.message!!, failure.message)
        assertEquals(1, lines.size, lines.toString())
        assertTrue("status 403" in lines.single() && "GRANTS_FORBIDDEN" in lines.single(), lines.single())
        assertFalse(TOKEN in lines.single(), lines.single())
    }

    @Test
    fun `a BODY_NOT_THE_CALLER answer is a service fault at any status, and logs its code`() {
        grants.forced = GrantsReply(409, problem(409, "BODY_NOT_THE_CALLER"))

        val (failure, lines) = logged { assertThrows(WorkerIdentityUnavailable::class.java) { port.issue(request) } }

        assertTrue("BODY_NOT_THE_CALLER" in failure.message!!, failure.message)
        assertEquals(1, lines.size, lines.toString())
        assertTrue("BODY_NOT_THE_CALLER" in lines.single(), lines.single())
    }

    @Test
    fun `a CALLER_NOT_LISTED answer is a service fault at any status, and logs its code`() {
        grants.forced = GrantsReply(422, problem(422, "CALLER_NOT_LISTED"))

        val (failure, lines) = logged { assertThrows(WorkerIdentityUnavailable::class.java) { port.issue(request) } }

        assertTrue("CALLER_NOT_LISTED" in failure.message!!, failure.message)
        assertEquals(1, lines.size, lines.toString())
        assertTrue("CALLER_NOT_LISTED" in lines.single(), lines.single())
    }

    @Test
    fun `a BODY_NOT_THE_CALLER answer at status 400 is a service fault too, and logs its code and no token`() {
        grants.forced = GrantsReply(400, problem(400, "BODY_NOT_THE_CALLER", "The token $TOKEN is not valid."))

        val (failure, lines) = logged { assertThrows(WorkerIdentityUnavailable::class.java) { port.issue(request) } }

        assertEquals(
            "Grants refused the service, not the start (status 400, code BODY_NOT_THE_CALLER). Nothing started. " +
                "Ask the owner of agent-runtime to check its client in Grants, then send the start again.",
            failure.message,
        )
        assertEquals(
            listOf(
                "Grants refused the service with status 400 and code BODY_NOT_THE_CALLER. That is a fault of the sign-in or the client of " +
                    "agent-runtime, not of the start. Check the client in Grants, then send the start again.",
            ),
            lines,
        )
    }

    @Test
    fun `a CALLER_NOT_LISTED answer at status 400 is a service fault too, and logs its code and no token`() {
        grants.forced = GrantsReply(400, problem(400, "CALLER_NOT_LISTED", "The token $TOKEN is not valid."))

        val (failure, lines) = logged { assertThrows(WorkerIdentityUnavailable::class.java) { port.issue(request) } }

        assertEquals(
            "Grants refused the service, not the start (status 400, code CALLER_NOT_LISTED). Nothing started. " +
                "Ask the owner of agent-runtime to check its client in Grants, then send the start again.",
            failure.message,
        )
        assertEquals(
            listOf(
                "Grants refused the service with status 400 and code CALLER_NOT_LISTED. That is a fault of the sign-in or the client of " +
                    "agent-runtime, not of the start. Check the client in Grants, then send the start again.",
            ),
            lines,
        )
    }

    @Test
    fun `a start for another suborg than the fixed suborg of the client is refused before any call to Grants`() {
        var signIns = 0
        val fixed = GrantsWorkerIdentityPort(grants, GrantsSignIn { signIns++; TOKEN }, SERVICE_CLIENT, fixedSuborg = "acme")

        val refused = assertInstanceOf(IdentityAnswer.Refused::class.java, fixed.issue(request))

        assertEquals(GRANT_SUBORG_FIXED, refused.code)
        assertTrue("`acme`" in refused.message && "`factory`" in refused.message, refused.message)
        assertEquals(emptyList<String>(), grants.calls)
        assertEquals(0, signIns, "The start for another suborg signed in to Grants before it was refused.")
    }

    @Test
    fun `a port with a blank client id is not built, and names the client id setting`() {
        val failure = assertThrows(IllegalArgumentException::class.java) {
            GrantsWorkerIdentityPort(grants, GrantsSignIn { TOKEN }, clientId = "", fixedSuborg = "factory")
        }

        assertTrue("agent-runtime.grants.client-id" in failure.message.orEmpty(), failure.message)
    }

    @Test
    fun `a port with a blank fixed suborg is not built, and names the suborg setting`() {
        val failure = assertThrows(IllegalArgumentException::class.java) {
            GrantsWorkerIdentityPort(grants, GrantsSignIn { TOKEN }, SERVICE_CLIENT, fixedSuborg = "")
        }

        assertTrue("agent-runtime.grants.suborg" in failure.message.orEmpty(), failure.message)
    }

    @Test
    fun `a start for the fixed suborg of the client is sent with the start suborg in its body`() {
        val fixed = GrantsWorkerIdentityPort(grants, GrantsSignIn { TOKEN }, SERVICE_CLIENT, fixedSuborg = "factory")

        fixed.issue(request)

        assertEquals("factory", MAPPER.readTree(grants.bodies.single()).path("suborg").asString())
    }

    @Test
    fun `a failed revoke throws and names the identity to revoke`() {
        grants.forced = GrantsReply(503, problem(503, "KEY_SET_UNREACHABLE"))

        val failure = assertThrows(WorkerIdentityUnavailable::class.java) { port.revoke("wid-1") }

        assertTrue("wid-1" in failure.message!!, failure.message)
    }

    @Test
    fun `no token reaches a fault, a failure or a revoke error`() {
        grants.forced = GrantsReply(403, problem(403, detail = "The token $TOKEN may not issue."))
        val fault = assertThrows(WorkerIdentityUnavailable::class.java) { port.issue(request) }
        assertFalse(TOKEN in fault.message!!, fault.message)

        grants.forced = GrantsReply(503, problem(503, detail = "Grants read $TOKEN."))
        val failure = assertThrows(WorkerIdentityUnavailable::class.java) { port.issue(request) }
        assertFalse(TOKEN in failure.message!!, failure.message)

        grants.forced = GrantsReply(401, problem(401, detail = "The token $TOKEN is not valid."))
        val revoke = assertThrows(WorkerIdentityUnavailable::class.java) { port.revoke("wid-1") }
        assertFalse(TOKEN in revoke.message!!, revoke.message)
    }

    @Test
    fun `with no Grants sign-in each start is refused at first use, and no call reaches Grants`() {
        val unsigned = GrantsWorkerIdentityPort(grants, NO_GRANTS_SIGN_IN, SERVICE_CLIENT, fixedSuborg = "factory")

        val failure = assertThrows(WorkerIdentityUnavailable::class.java) { unsigned.issue(request) }

        assertTrue("agent-runtime.grants.client-id" in failure.message!!, failure.message)
        assertEquals(emptyList<String>(), grants.calls)
    }
}
