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
    fun `a new request with no policy answers 201 with the state waiting`() {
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
    fun `a request with an empty scope list answers 400 with a problem body`() {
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
    fun `a stored request reads back with 200 and its ETag holding the version`() {
        val id = createWaiting(newName())

        mockMvc.perform(get("$GRANT_REQUESTS/$id"))
            .andExpect(status().isOk())
            .andExpect(header().string("ETag", "\"1\""))
    }

    @Test
    fun `a read of an unknown id answers 404 with a problem body`() {
        mockMvc.perform(get("$GRANT_REQUESTS/${newName()}"))
            .andExpect(status().isNotFound())
            .andExpect(content().contentTypeCompatibleWith(PROBLEM_JSON))
            .andExpect(jsonPath("$.status").value(404))
    }

    @Test
    fun `a list returns only the requests of the provider it names`() {
        val wanted = newName()
        createWaiting(wanted)
        createWaiting(newName())

        mockMvc.perform(get(GRANT_REQUESTS).param("provider", wanted))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.length()").value(1))
            .andExpect(jsonPath("$[0].provider").value(wanted))
    }

    @Test
    fun `a list without the provider query value answers 400 with a problem body`() {
        mockMvc.perform(get(GRANT_REQUESTS))
            .andExpect(status().isBadRequest())
            .andExpect(content().contentTypeCompatibleWith(PROBLEM_JSON))
            .andExpect(jsonPath("$.status").value(400))
    }

    @Test
    fun `a remove with the current version answers 204 and marks the request removed`() {
        val id = createWaiting(newName())

        mockMvc.perform(delete("$GRANT_REQUESTS/$id").header("If-Match", "\"1\""))
            .andExpect(status().isNoContent())

        mockMvc.perform(get("$GRANT_REQUESTS/$id"))
            .andExpect(jsonPath("$.state").value("removed"))
    }

    @Test
    fun `a remove without If-Match answers 400 with a problem body`() {
        val id = createWaiting(newName())

        mockMvc.perform(delete("$GRANT_REQUESTS/$id"))
            .andExpect(status().isBadRequest())
            .andExpect(content().contentTypeCompatibleWith(PROBLEM_JSON))
            .andExpect(jsonPath("$.status").value(400))
    }

    @Test
    fun `a remove with a non-numeric If-Match answers 400 with a problem body`() {
        val id = createWaiting(newName())

        mockMvc.perform(delete("$GRANT_REQUESTS/$id").header("If-Match", "\"abc\""))
            .andExpect(status().isBadRequest())
            .andExpect(content().contentTypeCompatibleWith(PROBLEM_JSON))
            .andExpect(jsonPath("$.status").value(400))
    }

    @Test
    fun `a repeated create with the same key and body returns the first request`() {
        val key = newKey()
        val body = requestBody(provider = newName())

        val first = create(key, body)
        val second = create(key, body)

        assertEquals(idOf(first), idOf(second))
    }

    @Test
    fun `a reused key with another body answers 409 and keeps the first request`() {
        val key = newKey()
        val provider = newName()
        create(key, requestBody(provider = provider))

        mockMvc.perform(
            post(GRANT_REQUESTS)
                .header("Idempotency-Key", key)
                .contentType(MediaType.APPLICATION_JSON)
                .content(requestBody(provider = provider, scopes = "\"write\"")),
        )
            .andExpect(status().isConflict())
            .andExpect(content().contentTypeCompatibleWith(PROBLEM_JSON))
            .andExpect(jsonPath("$.status").value(409))

        mockMvc.perform(get(GRANT_REQUESTS).param("provider", provider))
            .andExpect(jsonPath("$.length()").value(1))
            .andExpect(jsonPath("$[0].scopes[0]").value("read"))
    }

    @Test
    fun `a remove with a stale version answers 412 and leaves the request waiting`() {
        val id = createWaiting(newName())

        mockMvc.perform(delete("$GRANT_REQUESTS/$id").header("If-Match", "\"9\""))
            .andExpect(status().isPreconditionFailed())
            .andExpect(content().contentTypeCompatibleWith(PROBLEM_JSON))
            .andExpect(jsonPath("$.status").value(412))

        mockMvc.perform(get("$GRANT_REQUESTS/$id"))
            .andExpect(jsonPath("$.state").value("waiting"))
    }

    @Test
    fun `a repeat remove answers success and changes nothing`() {
        val id = createWaiting(newName())

        mockMvc.perform(delete("$GRANT_REQUESTS/$id").header("If-Match", "\"1\""))
            .andExpect(status().isNoContent())

        mockMvc.perform(delete("$GRANT_REQUESTS/$id").header("If-Match", "\"1\""))
            .andExpect(status().isNoContent())

        mockMvc.perform(get("$GRANT_REQUESTS/$id"))
            .andExpect(jsonPath("$.state").value("removed"))
            .andExpect(header().string("ETag", "\"2\""))
    }

    @Test
    fun `a remove of an unknown id answers 204`() {
        mockMvc.perform(delete("$GRANT_REQUESTS/${newName()}").header("If-Match", "\"1\""))
            .andExpect(status().isNoContent())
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
