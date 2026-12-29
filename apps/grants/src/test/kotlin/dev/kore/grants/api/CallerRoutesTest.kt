package dev.kore.grants.api

import dev.kore.grants.approvers.ApprovalRights
import dev.kore.grants.approvers.Approvers
import dev.kore.grants.approvers.ProviderApprovers
import dev.kore.grants.audit.AuditLog
import dev.kore.grants.caller.CallerCheck
import dev.kore.grants.caller.CallerCheckInterceptor
import dev.kore.grants.decisions.InMemoryPolicyStore
import dev.kore.grants.provider.RecordingIdentityProvider
import dev.kore.grants.service.GrantService
import dev.kore.grants.service.InMemoryGrantStore
import dev.kore.grants.service.RecordingNoticeSink
import org.hamcrest.Matchers.containsString
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertNull
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test
import org.springframework.http.HttpHeaders
import org.springframework.http.MediaType
import org.springframework.security.oauth2.jwt.BadJwtException
import org.springframework.security.oauth2.jwt.Jwt
import org.springframework.security.oauth2.jwt.JwtDecoder
import org.springframework.test.web.servlet.MockMvc
import org.springframework.test.web.servlet.ResultActions
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put
import org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath
import org.springframework.test.web.servlet.result.MockMvcResultMatchers.status
import org.springframework.test.web.servlet.setup.MockMvcBuilders
import java.time.Clock
import java.time.Instant
import java.util.UUID

private val NOW: Instant = Instant.parse("2026-12-29T10:00:00Z")
private const val PROVIDER = "provider-a"
private const val PERSON_CLIENT = "kore-terminal"
private const val REVIEWER = "token-reviewer"
private const val DESK = "token-desk"
private const val AGENT = "token-agent"
private const val OTHER_AGENT = "token-other-agent"

class CallerRoutesTest {
    private val tokens: Map<String, Jwt> =
        mapOf(
            REVIEWER to token(REVIEWER, azp = PERSON_CLIENT, sub = "reviewer-b"),
            DESK to token(DESK, azp = "grant-desk", suborg = "acme"),
            AGENT to token(AGENT, azp = "agent-7", suborg = "acme"),
            OTHER_AGENT to token(OTHER_AGENT, azp = "agent-8", suborg = "acme"),
        )

    private val check =
        CallerCheck(
            JwtDecoder { value -> tokens[value] ?: throw BadJwtException("The token is not known.") },
            personClients = setOf(PERSON_CLIENT),
        )

    private val policies = InMemoryPolicyStore()

    private val service =
        GrantService(
            store = InMemoryGrantStore(),
            policies = policies,
            provider = RecordingIdentityProvider(),
            notices = RecordingNoticeSink(),
            clock = Clock.systemUTC(),
        )

    private val audit = mutableListOf<String>()

    private val rights =
        ApprovalRights(
            Approvers(
                mapOf(PROVIDER to ProviderApprovers(persons = setOf("reviewer-b"), clients = setOf("grant-desk"))),
            ),
        )

    private val mockMvc: MockMvc =
        MockMvcBuilders.standaloneSetup(
            GrantRequestsController(service),
            DecisionsController(service, rights = rights, audit = AuditLog { audit += it }),
            PoliciesController(policies, rights = rights, audit = AuditLog { audit += it }),
        )
            .setControllerAdvice(ApiErrors())
            .addInterceptors(CallerCheckInterceptor(check))
            .build()

    @Test
    fun `a request holds the caller of its token as its requester`() {
        createRequest(AGENT, bodyCaller = "agent-7").andExpect(status().isCreated())

        assertEquals("agent-7", service.list(PROVIDER).single().caller)
    }

    @Test
    fun `a request that names another caller in its body answers 403 and stores nothing`() {
        createRequest(AGENT, bodyCaller = "agent-8")
            .andExpect(status().isForbidden())
            .andExpect(jsonPath("$.status").value(403))

        assertTrue(service.list(PROVIDER).isEmpty())
    }

    @Test
    fun `a request by a person answers 403 and stores nothing`() {
        createRequest(REVIEWER, bodyCaller = "reviewer-b").andExpect(status().isForbidden())

        assertTrue(service.list(PROVIDER).isEmpty())
    }

    @Test
    fun `an approver that made a request answers 403 when it decides the request`() {
        createRequest(DESK, bodyCaller = "grant-desk").andExpect(status().isCreated())
        val id = service.list(PROVIDER).single().id
        val before = service.read(id)

        decide(id, "approve", DESK).andExpect(status().isForbidden())

        assertEquals(before, service.read(id))
        assertTrue(service.listGrants(PROVIDER, null).isEmpty())
    }

    @Test
    fun `a decision by a person approver answers 200 and names the subject of its token as decidedBy`() {
        val id = waitingRequest()

        decide(id, "approve", REVIEWER).andExpect(status().isOk())

        assertEquals("reviewer-b", service.listGrants(PROVIDER, null).single().decidedBy)
    }

    @Test
    fun `a decision that names another decidedBy than its token answers 403 and changes nothing`() {
        val id = waitingRequest()
        val before = service.read(id)

        decide(id, "approve", REVIEWER, decidedBy = "reviewer-c")
            .andExpect(status().isForbidden())
            .andExpect(jsonPath("$.status").value(403))

        assertEquals(before, service.read(id))
    }

    @Test
    fun `a decision by a caller that is neither approver nor requester answers 404 as for an unknown id and changes nothing`() {
        val id = waitingRequest()
        val unknown = UUID.randomUUID().toString()
        val unknownBody = refusalBody(decide(unknown, "approve", OTHER_AGENT).andExpect(status().isNotFound()), unknown)
        audit.clear()
        val before = service.read(id)

        val body = refusalBody(decide(id, "approve", OTHER_AGENT).andExpect(status().isNotFound()), id)

        assertEquals(unknownBody, body)
        assertEquals(before, service.read(id))
        assertTrue(service.listGrants(PROVIDER, null).isEmpty())
        assertEquals(1, audit.size, audit.toString())
        assertTrue(audit.single().contains("caller=agent-8"), audit.single())
        assertTrue(audit.single().contains("request=$id"), audit.single())
        assertTrue(audit.single().contains("cause=not approver, not requester"), audit.single())
    }

    @Test
    fun `a decision by the requester answers 403, though the requester is an approver`() {
        val id = waitingRequest(caller = "grant-desk")
        val before = service.read(id)

        decide(id, "approve", DESK)
            .andExpect(status().isForbidden())
            .andExpect(jsonPath("$.fix").value(containsString("Ask another approver")))

        assertEquals(before, service.read(id))
        assertTrue(service.listGrants(PROVIDER, null).isEmpty())
    }

    @Test
    fun `a decision writes one audit line that names the caller`() {
        val id = waitingRequest()

        decide(id, "approve", REVIEWER).andExpect(status().isOk())

        assertEquals(1, audit.size, audit.toString())
        assertTrue(audit.single().contains("caller=reviewer-b"), audit.single())
    }

    @Test
    fun `a revoke by the requester of the grant answers 200`() {
        val id = waitingRequest()
        decide(id, "approve", REVIEWER).andExpect(status().isOk())

        revoke(id, AGENT).andExpect(status().isOk())
    }

    @Test
    fun `a revoke by a caller that is neither approver nor requester answers 404 as for an unknown id and changes nothing`() {
        val id = waitingRequest(caller = "agent-8")
        decide(id, "approve", REVIEWER).andExpect(status().isOk())
        val unknown = UUID.randomUUID().toString()
        val unknownBody = refusalBody(revoke(unknown, AGENT).andExpect(status().isNotFound()), unknown)
        val before = service.listGrants(PROVIDER, null).single()

        val body = refusalBody(revoke(id, AGENT).andExpect(status().isNotFound()), id)

        assertEquals(unknownBody, body)
        assertEquals(before, service.listGrants(PROVIDER, null).single())
    }

    @Test
    fun `a revoke by the requester of the grant writes one audit line that names the caller`() {
        val id = waitingRequest()
        decide(id, "approve", REVIEWER).andExpect(status().isOk())
        audit.clear()

        revoke(id, AGENT).andExpect(status().isOk())

        assertEquals(1, audit.size, audit.toString())
        assertTrue(audit.single().contains("caller=agent-7"), audit.single())
    }

    @Test
    fun `a revoke by a caller that is neither approver nor requester writes one audit line that names the cause`() {
        val id = waitingRequest(caller = "agent-8")
        decide(id, "approve", REVIEWER).andExpect(status().isOk())
        audit.clear()

        revoke(id, AGENT).andExpect(status().isNotFound())

        assertEquals(1, audit.size, audit.toString())
        assertTrue(audit.single().contains("caller=agent-7"), audit.single())
        assertTrue(audit.single().contains("request=$id"), audit.single())
        assertTrue(audit.single().contains("cause=not approver, not requester"), audit.single())
    }

    @Test
    fun `a refused policy write names a token of a person in the persons list of its provider`() {
        put(serviceName = "service-b", DESK, policy = "review")
            .andExpect(status().isForbidden())
            .andExpect(jsonPath("$.fix").value(containsString("grants.providers.provider-a.approvers.persons")))
    }

    @Test
    fun `a policy read by a caller that approves no provider answers 403`() {
        read(serviceName = "service-b", AGENT).andExpect(status().isForbidden())
    }

    @Test
    fun `a policy write by a client approver answers 403 and the policy stays unset`() {
        put(serviceName ="service-b", DESK, policy = "review").andExpect(status().isForbidden())

        assertNull(policies.stored(PROVIDER, "service-b"))
    }

    @Test
    fun `a policy write with the wildcard by a client approver answers 403 and the policy stays unset`() {
        put(serviceName ="*", DESK, policy = "review").andExpect(status().isForbidden())

        assertNull(policies.stored(PROVIDER, "*"))
    }

    @Test
    fun `a policy write with the wildcard by a person approver answers 200`() {
        put(serviceName ="*", REVIEWER, policy = "review").andExpect(status().isOk())

        assertEquals("review", policies.stored(PROVIDER, "*")?.policy?.name?.lowercase())
    }

    @Test
    fun `a policy change writes one audit line that names the caller`() {
        put(serviceName ="*", REVIEWER, policy = "review").andExpect(status().isOk())

        assertEquals(1, audit.size, audit.toString())
        assertTrue(audit.single().contains("caller=reviewer-b"), audit.single())
    }

    private fun waitingRequest(caller: String = "agent-7"): String =
        service.create(UUID.randomUUID().toString(), caller, PROVIDER, "billing", setOf("read")).id

    private fun decide(id: String, decision: String, token: String, decidedBy: String? = null): ResultActions {
        val body =
            decidedBy?.let { """{"decision":"$decision","decidedBy":"$it"}""" }
                ?: """{"decision":"$decision"}"""
        return mockMvc.perform(
            post("/api/v1/grant-requests/$id/decision")
                .header(HttpHeaders.AUTHORIZATION, "Bearer $token")
                .contentType(MediaType.APPLICATION_JSON)
                .content(body),
        )
    }

    private fun createRequest(token: String, bodyCaller: String): ResultActions =
        mockMvc.perform(
            post("/api/v1/grant-requests")
                .header(HttpHeaders.AUTHORIZATION, "Bearer $token")
                .header("Idempotency-Key", UUID.randomUUID().toString())
                .contentType(MediaType.APPLICATION_JSON)
                .content("""{"caller":"$bodyCaller","provider":"$PROVIDER","component":"billing","scopes":["read"]}"""),
        )

    private fun revoke(id: String, token: String): ResultActions =
        mockMvc.perform(
            post("/api/v1/grants/$id/revoke")
                .header(HttpHeaders.AUTHORIZATION, "Bearer $token")
                .contentType(MediaType.APPLICATION_JSON)
                .content("""{"reason":"left the team"}"""),
        )

    private fun refusalBody(result: ResultActions, id: String): String =
        result.andReturn().response.contentAsString.replace(id, "<id>")

    private fun read(serviceName: String, token: String): ResultActions =
        mockMvc.perform(
            get("/api/v1/approval-policies/$PROVIDER/$serviceName")
                .header(HttpHeaders.AUTHORIZATION, "Bearer $token"),
        )

    private fun put(serviceName: String, token: String, policy: String): ResultActions =
        mockMvc.perform(
            put("/api/v1/approval-policies/$PROVIDER/$serviceName")
                .header(HttpHeaders.AUTHORIZATION, "Bearer $token")
                .header(HttpHeaders.IF_MATCH, "\"0\"")
                .contentType(MediaType.APPLICATION_JSON)
                .content("""{"policy":"$policy"}"""),
        )

    private companion object {
        fun token(value: String, azp: String, sub: String = value, suborg: String? = null): Jwt {
            val builder =
                Jwt.withTokenValue(value)
                    .header("alg", "RS256")
                    .subject(sub)
                    .issuedAt(NOW.minusSeconds(10))
                    .expiresAt(NOW.plusSeconds(300))
                    .claim("azp", azp)
            suborg?.let { builder.claim("kore_suborg", it) }
            return builder.build()
        }
    }
}
