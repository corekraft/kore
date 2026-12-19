package dev.kore.grants.api

import dev.kore.grants.decisions.InMemoryPolicyStore
import dev.kore.grants.provider.RecordingIdentityProvider
import dev.kore.grants.service.GrantService
import dev.kore.grants.service.InMemoryGrantStore
import dev.kore.grants.service.RecordingNoticeSink
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Test
import org.springframework.http.MediaType
import org.springframework.test.web.servlet.MockMvc
import org.springframework.test.web.servlet.ResultActions
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post
import org.springframework.test.web.servlet.result.MockMvcResultMatchers.content
import org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath
import org.springframework.test.web.servlet.result.MockMvcResultMatchers.status
import org.springframework.test.web.servlet.setup.MockMvcBuilders
import tools.jackson.databind.json.JsonMapper
import java.time.Clock
import java.util.UUID

class DecisionsControllerTest {
    private val service =
        GrantService(
            store = InMemoryGrantStore(),
            policies = InMemoryPolicyStore(),
            provider = RecordingIdentityProvider(),
            notices = RecordingNoticeSink(),
            clock = Clock.systemUTC(),
        )

    private val mockMvc: MockMvc =
        MockMvcBuilders.standaloneSetup(DecisionsController(service))
            .setControllerAdvice(ApiErrors())
            .build()

    private val json = JsonMapper.builder().build()

    @Test
    fun `approve answers 200 and the grant exists`() {
        val provider = newName()
        val id = waitingRequest(provider)

        decide(id, "approve")
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.state").value("granted"))

        mockMvc.perform(get(GRANTS).param("provider", provider))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.length()").value(1))
            .andExpect(jsonPath("$[0].requestId").value(id))
            .andExpect(jsonPath("$[0].grantedAt").isNotEmpty())
    }

    @Test
    fun `refuse answers 200 with the state refused`() {
        val id = waitingRequest(newName())

        decide(id, "refuse")
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.state").value("refused"))
    }

    @Test
    fun `a decision by the caller answers 403`() {
        val provider = newName()
        val id = waitingRequest(provider)
        val before = service.read(id)

        decide(id, "approve", decidedBy = CALLER)
            .andExpect(status().isForbidden())
            .andExpect(content().contentTypeCompatibleWith(PROBLEM_JSON))
            .andExpect(jsonPath("$.status").value(403))

        assertEquals(before, service.read(id))
        mockMvc.perform(get(GRANTS).param("provider", provider))
            .andExpect(jsonPath("$.length()").value(0))
    }

    @Test
    fun `a decision on an unknown id answers 404`() {
        decide(newName(), "approve")
            .andExpect(status().isNotFound())
            .andExpect(jsonPath("$.status").value(404))
    }

    @Test
    fun `a decision with another outcome than the stored one answers 409`() {
        val id = waitingRequest(newName())
        decide(id, "approve").andExpect(status().isOk())
        val before = service.read(id)

        decide(id, "refuse")
            .andExpect(status().isConflict())
            .andExpect(content().contentTypeCompatibleWith(PROBLEM_JSON))
            .andExpect(jsonPath("$.status").value(409))

        assertEquals(before, service.read(id))
    }

    @Test
    fun `a repeat decision with the same outcome answers 200 and changes nothing`() {
        val id = waitingRequest(newName())
        decide(id, "approve").andExpect(status().isOk())
        val before = service.read(id)

        decide(id, "approve")
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.state").value("granted"))

        assertEquals(before, service.read(id))
    }

    @Test
    fun `a decision with a stale version answers 412 and changes nothing`() {
        val id = waitingRequest(newName())
        val before = service.read(id)

        decide(id, "approve", ifMatch = "\"9\"")
            .andExpect(status().isPreconditionFailed())
            .andExpect(content().contentTypeCompatibleWith(PROBLEM_JSON))
            .andExpect(jsonPath("$.status").value(412))

        assertEquals(before, service.read(id))
    }

    @Test
    fun `revoke answers 200 and sets revokedAt`() {
        val id = waitingRequest(newName())
        decide(id, "approve").andExpect(status().isOk())

        revoke(id, "left the team")
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.revokedAt").isNotEmpty())
    }

    @Test
    fun `a repeat revoke answers 200 and changes nothing`() {
        val id = waitingRequest(newName())
        decide(id, "approve").andExpect(status().isOk())
        val first = revokedAtOf(revoke(id, "left the team"))

        val second = revokedAtOf(revoke(id, "left the team"))

        assertEquals(first, second)
    }

    @Test
    fun `revoke of an unknown id answers 404`() {
        revoke(newName(), "left the team")
            .andExpect(status().isNotFound())
            .andExpect(jsonPath("$.status").value(404))
    }

    @Test
    fun `list of grants filters by provider and by caller`() {
        val provider = newName()
        val other = newName()
        decide(waitingRequest(provider, caller = "client-a"), "approve").andExpect(status().isOk())
        decide(waitingRequest(provider, caller = "client-b"), "approve").andExpect(status().isOk())
        decide(waitingRequest(other, caller = "client-a"), "approve").andExpect(status().isOk())

        mockMvc.perform(get(GRANTS).param("provider", provider))
            .andExpect(jsonPath("$.length()").value(2))

        mockMvc.perform(get(GRANTS).param("provider", provider).param("caller", "client-a"))
            .andExpect(jsonPath("$.length()").value(1))
            .andExpect(jsonPath("$[0].caller").value("client-a"))
    }

    @Test
    fun `a decision without decidedBy answers 400 and changes nothing`() {
        val id = waitingRequest(newName())
        val before = service.read(id)

        mockMvc.perform(
            post("$GRANT_REQUESTS/$id/decision")
                .contentType(MediaType.APPLICATION_JSON)
                .content("""{"decision":"approve"}"""),
        )
            .andExpect(status().isBadRequest())
            .andExpect(content().contentTypeCompatibleWith(PROBLEM_JSON))
            .andExpect(jsonPath("$.status").value(400))

        assertEquals(before, service.read(id))
    }

    @Test
    fun `a decision with a malformed If-Match answers 400 and changes nothing`() {
        val id = waitingRequest(newName())
        val before = service.read(id)

        decide(id, "approve", ifMatch = "\"abc\"")
            .andExpect(status().isBadRequest())
            .andExpect(content().contentTypeCompatibleWith(PROBLEM_JSON))
            .andExpect(jsonPath("$.status").value(400))

        assertEquals(before, service.read(id))
    }

    private fun waitingRequest(provider: String, caller: String = CALLER): String =
        service.create(newKey(), caller, provider, "billing", setOf("read")).id

    private fun decide(id: String, decision: String, decidedBy: String = DECIDER, ifMatch: String? = null): ResultActions {
        val call =
            post("$GRANT_REQUESTS/$id/decision")
                .contentType(MediaType.APPLICATION_JSON)
                .content("""{"decision":"$decision","decidedBy":"$decidedBy"}""")
        ifMatch?.let { call.header("If-Match", it) }
        return mockMvc.perform(call)
    }

    private fun revoke(id: String, reason: String): ResultActions =
        mockMvc.perform(
            post("$GRANTS/$id/revoke")
                .contentType(MediaType.APPLICATION_JSON)
                .content("""{"reason":"$reason"}"""),
        )

    private fun revokedAtOf(result: ResultActions): String =
        json.readTree(result.andReturn().response.contentAsString).path("revokedAt").asString()

    private fun newKey(): String = UUID.randomUUID().toString()

    private fun newName(): String = "name-${UUID.randomUUID()}"

    private companion object {
        const val CALLER = "client-a"
        const val DECIDER = "reviewer-b"
        const val GRANT_REQUESTS = "/api/v1/grant-requests"
        const val GRANTS = "/api/v1/grants"
        val PROBLEM_JSON = MediaType.parseMediaType("application/problem+json")
    }
}
