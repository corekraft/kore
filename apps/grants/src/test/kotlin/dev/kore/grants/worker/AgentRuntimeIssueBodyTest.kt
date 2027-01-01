package dev.kore.grants.worker

import java.time.Clock
import java.time.Instant
import java.time.ZoneOffset
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertThrows
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test
import tools.jackson.databind.JsonNode
import tools.jackson.databind.json.JsonMapper

private const val SERVICE_CLIENT = "spiffe://cluster.local/ns/agent-runtime--nonprod/sa/agent-runtime"

class AgentRuntimeIssueBodyTest {
    private val json = JsonMapper.builder().build()
    private val body: JsonNode = json.readTree(
        checkNotNull(javaClass.getResource("/worker-identity/agent-runtime-issue-body.json")) {
            "The Grants contract fixture of the agent-runtime issue body is missing from the test resources."
        }.readText(),
    )
    private val caller = WorkerCaller(azp = SERVICE_CLIENT, suborg = "acme")
    private val clock = Clock.fixed(Instant.parse("2026-12-31T08:00:00Z"), ZoneOffset.UTC)

    private fun service() = WorkerIdentityService(
        clock = clock,
        approvals = { mapOf("acme" to SuborgApprovals(secrets = setOf("made-up-payments"))) },
        issuingClients = setOf(SERVICE_CLIENT),
        newId = { "wid-1" },
        log = {},
        generation = 1L,
    )

    private fun asked(requestedBy: String = body.path("requestedBy").asString()) = WorkerIdentityRequest(
        sandboxId = body.path("sandboxId").asString(),
        suborg = body.path("suborg").asString(),
        product = body.path("product").asString(),
        lane = body.path("lane").asString(),
        idea = body.path("idea").asString(),
        requestedBy = requestedBy,
        egress = body.path("egress").values().map { it.asString() }.toSet(),
        secrets = body.path("secrets").values().map { it.asString() }.toSet(),
        expiresAt = Instant.parse(body.path("expiresAt").asString()),
    )

    @Test
    fun `the body that agent-runtime sends is issued by the real Grants check for the token of agent-runtime`() {
        val outcome = service().issue(caller, asked())

        assertTrue(outcome.created)
        assertEquals("wid-1", outcome.identity.workerIdentityId)
    }

    @Test
    fun `the body of agent-runtime names the token client as requestedBy, and the token suborg`() {
        assertEquals(caller.azp, body.path("requestedBy").asString())
        assertEquals(caller.suborg, body.path("suborg").asString())
    }

    @Test
    fun `a body that names the holder as requestedBy is refused as not the caller, which the service body avoids`() {
        val refusal = assertThrows(WorkerIdentityRefused::class.java) {
            service().issue(caller, asked(requestedBy = "agent-runtime-lead"))
        }

        assertEquals(RefusalCode.BODY_NOT_THE_CALLER, refusal.code)
    }
}
