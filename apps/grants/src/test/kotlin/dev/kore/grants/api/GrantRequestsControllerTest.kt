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
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post
import org.springframework.test.web.servlet.result.MockMvcResultMatchers.content
import org.springframework.test.web.servlet.result.MockMvcResultMatchers.header
import org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath
import org.springframework.test.web.servlet.result.MockMvcResultMatchers.status
import org.springframework.test.web.servlet.setup.MockMvcBuilders
import tools.jackson.databind.json.JsonMapper
import java.time.Clock
import java.util.UUID

class GrantRequestsControllerTest {
    private val service =
        GrantService(
            store = InMemoryGrantStore(),
            policies = InMemoryPolicyStore(),
            provider = RecordingIdentityProvider(),
            notices = RecordingNoticeSink(),
            clock = Clock.systemUTC(),
        )

    private val mockMvc: MockMvc =
        MockMvcBuilders.standaloneSetup(GrantRequestsController(service))
            .setControllerAdvice(ApiErrors())
            .build()

    private val json = JsonMapper.builder().build()

    @Test
    fun `create answers 201 with the state waiting`() {
        mockMvc.perform(
            post(GRANT_REQUESTS)
                .header("Idempotency-Key", newKey())
                .contentType(MediaType.APPLICATION_JSON)
                .content(requestBody(provider = newName())),
        )
            .andExpect(status().isCreated())
            .andExpect(jsonPath("$.state").value("waiting"))
    }

    @Test
    fun `create with an empty scope list answers 400 with a problem body`() {
        mockMvc.perform(
            post(GRANT_REQUESTS)
                .header("Idempotency-Key", newKey())
                .contentType(MediaType.APPLICATION_JSON)
                .content(requestBody(provider = newName(), scopes = "")),
        )
            .andExpect(status().isBadRequest())
            .andExpect(content().contentTypeCompatibleWith(PROBLEM_JSON))
            .andExpect(jsonPath("$.type").exists())
            .andExpect(jsonPath("$.title").exists())
            .andExpect(jsonPath("$.status").value(400))
            .andExpect(jsonPath("$.detail").exists())
    }

    @Test
    fun `read answers 200`() {
        val id = createWaiting(newName())

        mockMvc.perform(get("$GRANT_REQUESTS/$id"))
            .andExpect(status().isOk())
            .andExpect(header().string("ETag", "\"1\""))
    }

    @Test
    fun `read of an unknown id answers 404 with a problem body`() {
        mockMvc.perform(get("$GRANT_REQUESTS/${newName()}"))
            .andExpect(status().isNotFound())
            .andExpect(content().contentTypeCompatibleWith(PROBLEM_JSON))
            .andExpect(jsonPath("$.status").value(404))
    }

    @Test
    fun `list filters by provider`() {
        val wanted = newName()
        createWaiting(wanted)
        createWaiting(newName())

        mockMvc.perform(get(GRANT_REQUESTS).param("provider", wanted))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.length()").value(1))
            .andExpect(jsonPath("$[0].provider").value(wanted))
    }

    @Test
    fun `remove answers 204`() {
        val id = createWaiting(newName())

        mockMvc.perform(delete("$GRANT_REQUESTS/$id").header("If-Match", "\"1\""))
            .andExpect(status().isNoContent())

        mockMvc.perform(get("$GRANT_REQUESTS/$id"))
            .andExpect(jsonPath("$.state").value("removed"))
    }

    @Test
    fun `create with the same key and the same body returns the first request`() {
        val key = newKey()
        val body = requestBody(provider = newName())

        val first = create(key, body)
        val second = create(key, body)

        assertEquals(idOf(first), idOf(second))
    }

    @Test
    fun `remove with a stale version answers 412 with a problem body`() {
        val id = createWaiting(newName())

        mockMvc.perform(delete("$GRANT_REQUESTS/$id").header("If-Match", "\"9\""))
            .andExpect(status().isPreconditionFailed())
            .andExpect(content().contentTypeCompatibleWith(PROBLEM_JSON))
            .andExpect(jsonPath("$.status").value(412))

        mockMvc.perform(get("$GRANT_REQUESTS/$id"))
            .andExpect(jsonPath("$.state").value("waiting"))
    }

    private fun createWaiting(provider: String): String = idOf(create(newKey(), requestBody(provider = provider)))

    private fun create(key: String, body: String): String =
        mockMvc.perform(
            post(GRANT_REQUESTS)
                .header("Idempotency-Key", key)
                .contentType(MediaType.APPLICATION_JSON)
                .content(body),
        )
            .andExpect(status().isCreated())
            .andReturn()
            .response
            .contentAsString

    private fun idOf(responseBody: String): String = json.readTree(responseBody).path("id").asString()

    private fun requestBody(provider: String, scopes: String = "\"read\""): String =
        """{"caller":"client-a","provider":"$provider","component":"billing","scopes":[$scopes]}"""

    private fun newKey(): String = UUID.randomUUID().toString()

    private fun newName(): String = "name-${UUID.randomUUID()}"

    private companion object {
        const val GRANT_REQUESTS = "/api/v1/grant-requests"
        val PROBLEM_JSON = MediaType.parseMediaType("application/problem+json")
    }
}
