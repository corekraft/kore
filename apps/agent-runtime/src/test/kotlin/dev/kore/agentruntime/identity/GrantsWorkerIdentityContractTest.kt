package dev.kore.agentruntime.identity

import java.io.File
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertInstanceOf
import org.junit.jupiter.api.Assertions.assertThrows
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.DynamicTest
import org.junit.jupiter.api.DynamicTest.dynamicTest
import org.junit.jupiter.api.Test
import org.junit.jupiter.api.TestFactory

class GrantsWorkerIdentityContractTest {
    private val document = MAPPER.readTree(File("../grants/openapi/grants.openapi.json").readText())
    private val issuePath = "/api/v1/worker-identities"
    private val revokePath = "/api/v1/worker-identities/{workerIdentityId}"

    private fun answersOf(path: String, method: String): Set<String> =
        document.path("paths").path(path).path(method).path("responses").properties().map { (code, _) -> code }.toSet()

    private fun portAnswering(status: Int, body: String): GrantsWorkerIdentityPort =
        GrantsWorkerIdentityPort(GrantsTransport { _, _, _, _ -> GrantsReply(status, body) }, GrantsSignIn { TOKEN })

    @Test
    fun `the adapter calls each operation of the API file, with its method and path`() {
        val sent = mutableListOf<Pair<String, String>>()
        val grants = GrantsTransport { method, path, _, _ ->
            sent.add(method to path)
            if (method == "DELETE") GrantsReply(204, "") else GrantsReply(201, identityJson())
        }
        val port = GrantsWorkerIdentityPort(grants, GrantsSignIn { TOKEN })

        port.issue(request)
        port.revoke("wid-1")

        assertEquals("POST" to issuePath, sent[0])
        assertEquals("DELETE", sent[1].first)
        assertTrue(sent[1].second.startsWith("$issuePath/"), sent[1].second)
        assertTrue(document.path("paths").has(issuePath))
        assertTrue(document.path("paths").has(revokePath))
        assertEquals("issueWorkerIdentity", document.at("/paths/~1api~1v1~1worker-identities/post/operationId").asString())
        assertEquals("revokeWorkerIdentity", document.at("/paths/~1api~1v1~1worker-identities~1{workerIdentityId}/delete/operationId").asString())
    }

    @Test
    fun `the issue body holds each field that WorkerIdentityInput requires`() {
        val sent = MAPPER.readTree(workerIdentityBody(request))
        val required = document.at("/components/schemas/WorkerIdentityInput/required").values().map { it.asString() }

        required.forEach { assertTrue(sent.has(it), "The issue body has no $it. Add it to workerIdentityBody.") }
    }

    @TestFactory
    fun `each answer code of issueWorkerIdentity gets the outcome that the adapter names`(): List<DynamicTest> {
        val covered = setOf("201", "200", "400", "409", "422", "401", "403", "503")
        assertEquals(covered, answersOf(issuePath, "post"), "The answers of issueWorkerIdentity changed. Cover each new code.")
        return listOf(
            dynamicTest("201 issues the identity") {
                val issued = assertInstanceOf(IdentityAnswer.Issued::class.java, portAnswering(201, identityJson()).issue(request))
                assertEquals("wid-1", issued.workerIdentityId)
            },
            dynamicTest("200 gives the first identity for a repeat of the same body") {
                val issued = assertInstanceOf(IdentityAnswer.Issued::class.java, portAnswering(200, identityJson()).issue(request))
                assertEquals("wid-1", issued.workerIdentityId)
            },
            dynamicTest("400 fails the start") {
                assertThrows(WorkerIdentityUnavailable::class.java) { portAnswering(400, problem(400)).issue(request) }
            },
            dynamicTest("409 refuses with the code of Grants") {
                val refused = assertInstanceOf(IdentityAnswer.Refused::class.java, portAnswering(409, problem(409, "SANDBOX_CONFLICT")).issue(request))
                assertEquals("SANDBOX_CONFLICT", refused.code)
            },
            dynamicTest("422 refuses with GRANT_NOT_APPROVED and names the grant") {
                val refused = assertInstanceOf(IdentityAnswer.Refused::class.java, portAnswering(422, problem(422, GRANT_NOT_APPROVED, "made-up-payments")).issue(request))
                assertEquals(GRANT_NOT_APPROVED, refused.code)
                assertTrue("made-up-payments" in refused.message, refused.message)
            },
            dynamicTest("401 refuses with a code named for the status when Grants names none") {
                val refused = assertInstanceOf(IdentityAnswer.Refused::class.java, portAnswering(401, problem(401)).issue(request))
                assertEquals("GRANTS_UNAUTHORIZED", refused.code)
            },
            dynamicTest("403 refuses with a code named for the status when Grants names none") {
                val refused = assertInstanceOf(IdentityAnswer.Refused::class.java, portAnswering(403, problem(403)).issue(request))
                assertEquals("GRANTS_FORBIDDEN", refused.code)
            },
            dynamicTest("503 fails the start") {
                assertThrows(WorkerIdentityUnavailable::class.java) { portAnswering(503, problem(503, "KEY_SET_UNREACHABLE")).issue(request) }
            },
        )
    }

    @TestFactory
    fun `each answer code of revokeWorkerIdentity gets the outcome that the adapter names`(): List<DynamicTest> {
        val covered = setOf("204", "401", "403", "503")
        assertEquals(covered, answersOf(revokePath, "delete"), "The answers of revokeWorkerIdentity changed. Cover each new code.")
        return listOf(
            dynamicTest("204 revokes the identity") {
                portAnswering(204, "").revoke("wid-1")
            },
            dynamicTest("401 fails the revoke, so the sandbox stays") {
                assertThrows(WorkerIdentityUnavailable::class.java) { portAnswering(401, problem(401)).revoke("wid-1") }
            },
            dynamicTest("403 fails the revoke, so the sandbox stays") {
                assertThrows(WorkerIdentityUnavailable::class.java) { portAnswering(403, problem(403)).revoke("wid-1") }
            },
            dynamicTest("503 fails the revoke, so the sandbox stays") {
                assertThrows(WorkerIdentityUnavailable::class.java) { portAnswering(503, problem(503)).revoke("wid-1") }
            },
        )
    }
}
