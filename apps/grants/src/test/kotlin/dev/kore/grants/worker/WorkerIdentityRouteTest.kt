package dev.kore.grants.worker

import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test
import org.springframework.boot.test.context.runner.ApplicationContextRunner
import org.springframework.http.MediaType
import org.springframework.test.web.servlet.MockMvc
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post
import org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath
import org.springframework.test.web.servlet.result.MockMvcResultMatchers.status
import org.springframework.test.web.servlet.setup.MockMvcBuilders
import java.time.Clock
import java.time.Instant
import java.time.ZoneOffset

private val START: Instant = Instant.parse("2026-12-22T10:00:00Z")

class WorkerIdentityRouteTest {
    private val approved = mapOf(
        "acme" to SuborgApprovals(egress = setOf("api-example"), secrets = setOf("github-token")),
    )

    private val logLines = mutableListOf<String>()

    private val service = WorkerIdentityService(
        clock = Clock.fixed(START, ZoneOffset.UTC),
        approvals = approved,
        newId = { "wid-route-1" },
        log = { logLines += it },
    )

    private val mockMvc: MockMvc =
        MockMvcBuilders.standaloneSetup(WorkerIdentityController(service)).build()

    @Test
    fun `issue answers 201 for a new identity, then 200 for a repeat of the same body`() {
        mockMvc.perform(post(ROUTE).contentType(MediaType.APPLICATION_JSON).content(issueJson()))
            .andExpect(status().isCreated())
            .andExpect(jsonPath("$.workerIdentityId").value("wid-route-1"))
            .andExpect(jsonPath("$.state").value("active"))
            .andExpect(jsonPath("$.egress[0]").value("api-example"))
            .andExpect(jsonPath("$.role").doesNotExist())

        mockMvc.perform(post(ROUTE).contentType(MediaType.APPLICATION_JSON).content(issueJson()))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.workerIdentityId").value("wid-route-1"))
    }

    @Test
    fun `issue answers 409 with the sandbox conflict code for a different body on the same sandbox id`() {
        mockMvc.perform(post(ROUTE).contentType(MediaType.APPLICATION_JSON).content(issueJson()))
            .andExpect(status().isCreated())

        mockMvc.perform(post(ROUTE).contentType(MediaType.APPLICATION_JSON).content(issueJson(egress = "\"cdn-example\"")))
            .andExpect(status().isConflict())
            .andExpect(jsonPath("$.code").value("SANDBOX_CONFLICT"))
            .andExpect(jsonPath("$.fix").isNotEmpty())
    }

    @Test
    fun `issue answers 409 with the sandbox ended code for a sandbox whose identity was revoked`() {
        mockMvc.perform(post(ROUTE).contentType(MediaType.APPLICATION_JSON).content(issueJson()))
            .andExpect(status().isCreated())
        mockMvc.perform(delete("$ROUTE/wid-route-1")).andExpect(status().isNoContent())

        mockMvc.perform(post(ROUTE).contentType(MediaType.APPLICATION_JSON).content(issueJson()))
            .andExpect(status().isConflict())
            .andExpect(jsonPath("$.code").value("SANDBOX_ENDED"))
    }

    @Test
    fun `issue answers 422 and names the grant that is not approved for the suborg`() {
        val response = mockMvc.perform(
            post(ROUTE).contentType(MediaType.APPLICATION_JSON).content(issueJson(egress = "\"cdn-example\"", sandboxId = "sandbox-2")),
        )
            .andExpect(status().isUnprocessableEntity())
            .andExpect(jsonPath("$.code").value("GRANT_NOT_APPROVED"))
            .andReturn()
            .response
            .contentAsString

        assertTrue(response.contains("cdn-example"), response)
    }

    @Test
    fun `issue answers 400 with the invalid expiry code for an end time more than 24 hours ahead`() {
        mockMvc.perform(post(ROUTE).contentType(MediaType.APPLICATION_JSON).content(issueJson(expiresAt = "2026-12-23T10:00:01Z")))
            .andExpect(status().isBadRequest())
            .andExpect(jsonPath("$.code").value("INVALID_EXPIRY"))
    }

    @Test
    fun `issue answers 400 for a list of more than 20 names and names the list`() {
        val names = (1..21).joinToString(",") { "\"name-$it\"" }

        val response = mockMvc.perform(post(ROUTE).contentType(MediaType.APPLICATION_JSON).content(issueJson(egress = names)))
            .andExpect(status().isBadRequest())
            .andReturn()
            .response
            .contentAsString

        assertTrue(response.contains("`egress`"), response)
        assertTrue(response.contains("20 names"), response)
    }

    @Test
    fun `issue answers 400 for a name that does not match the name pattern`() {
        val response = mockMvc.perform(post(ROUTE).contentType(MediaType.APPLICATION_JSON).content(issueJson(egress = "\"Api_Example\"")))
            .andExpect(status().isBadRequest())
            .andReturn()
            .response
            .contentAsString

        assertTrue(response.contains("name pattern"), response)
    }

    @Test
    fun `issue answers 400 for a null name in a list and names the list`() {
        val response = mockMvc.perform(post(ROUTE).contentType(MediaType.APPLICATION_JSON).content(issueJson(egress = "null")))
            .andExpect(status().isBadRequest())
            .andReturn()
            .response
            .contentAsString

        assertTrue(response.contains("`egress`"), response)
    }

    @Test
    fun `issue answers 400 for a text field longer than 128 characters before it is logged`() {
        val longSandbox = "a".repeat(129)

        val response = mockMvc.perform(post(ROUTE).contentType(MediaType.APPLICATION_JSON).content(issueJson(sandboxId = longSandbox)))
            .andExpect(status().isBadRequest())
            .andReturn()
            .response
            .contentAsString

        assertTrue(response.contains("`sandboxId`"), response)
        assertTrue(logLines.none { it.contains(longSandbox) }, "the long sandbox id was logged: $logLines")
    }

    @Test
    fun `issue answers 400 for a list that names one name twice, and no identity exists after it`() {
        val response = mockMvc.perform(
            post(ROUTE).contentType(MediaType.APPLICATION_JSON).content(issueJson(egress = "\"api-example\",\"api-example\"")),
        )
            .andExpect(status().isBadRequest())
            .andReturn()
            .response
            .contentAsString

        assertTrue(response.contains("`egress`"), response)
        assertTrue(response.contains("names one name twice"), response)
        mockMvc.perform(get("$ROUTE/wid-route-1")).andExpect(status().isNotFound())
    }

    @Test
    fun `issue answers 400 that the body is not a JSON object for a body that cannot be read, and holds no content of it`() {
        val unreadable = "{\"sandboxId\":\"sandbox-secret-name\""

        val response = mockMvc.perform(post(ROUTE).contentType(MediaType.APPLICATION_JSON).content(unreadable))
            .andExpect(status().isBadRequest())
            .andExpect(jsonPath("$.detail").value("The body is not a JSON object."))
            .andExpect(jsonPath("$.fix").isNotEmpty())
            .andReturn()
            .response
            .contentAsString

        assertFalse(response.contains("sandbox-secret-name"), response)
        mockMvc.perform(get("$ROUTE/wid-route-1")).andExpect(status().isNotFound())
    }

    @Test
    fun `issue answers 400 that names the expiresAt field and its date form, and holds no content of the body`() {
        val response = mockMvc.perform(post(ROUTE).contentType(MediaType.APPLICATION_JSON).content(issueJson(expiresAt = "tomorrow-ish")))
            .andExpect(status().isBadRequest())
            .andReturn()
            .response
            .contentAsString

        assertTrue(response.contains("`expiresAt`"), response)
        assertTrue(response.contains("2026-12-22T12:00:00Z"), response)
        assertFalse(response.contains("tomorrow-ish"), response)
        assertFalse(response.contains("deserialize"), response)
        mockMvc.perform(get("$ROUTE/wid-route-1")).andExpect(status().isNotFound())
    }

    @Test
    fun `issue answers 400 that names the sandboxId field when the field is missing`() {
        val missing = "{\"suborg\":\"acme\",\"product\":\"kore\",\"lane\":\"lane-a\",\"idea\":\"idea-1\"," +
            "\"requestedBy\":\"agent-7\",\"egress\":[\"api-example\"],\"secrets\":[\"github-token\"],\"expiresAt\":\"2026-12-22T12:00:00Z\"}"

        val response = mockMvc.perform(post(ROUTE).contentType(MediaType.APPLICATION_JSON).content(missing))
            .andExpect(status().isBadRequest())
            .andReturn()
            .response
            .contentAsString

        assertTrue(response.contains("`sandboxId`"), response)
        assertFalse(response.contains("deserialize"), response)
        mockMvc.perform(get("$ROUTE/wid-route-1")).andExpect(status().isNotFound())
    }

    @Test
    fun `read answers 200 with the state and 404 for an unknown id`() {
        mockMvc.perform(post(ROUTE).contentType(MediaType.APPLICATION_JSON).content(issueJson()))
            .andExpect(status().isCreated())

        mockMvc.perform(get("$ROUTE/wid-route-1"))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.state").value("active"))

        mockMvc.perform(get("$ROUTE/wid-unknown"))
            .andExpect(status().isNotFound())
            .andExpect(jsonPath("$.fix").isNotEmpty())
    }

    @Test
    fun `revoke answers 204, and a repeat of the call and a call for an unknown id answer 204 too`() {
        mockMvc.perform(post(ROUTE).contentType(MediaType.APPLICATION_JSON).content(issueJson()))
            .andExpect(status().isCreated())

        mockMvc.perform(delete("$ROUTE/wid-route-1")).andExpect(status().isNoContent())
        mockMvc.perform(delete("$ROUTE/wid-route-1")).andExpect(status().isNoContent())
        mockMvc.perform(delete("$ROUTE/wid-unknown")).andExpect(status().isNoContent())
    }

    @Test
    fun `the worker identity routes are absent while the flag is off`() {
        ApplicationContextRunner()
            .withUserConfiguration(WorkerIdentityController::class.java)
            .withBean(WorkerIdentityService::class.java, { service })
            .run { context ->
                assertFalse(context.containsBean("workerIdentityController"))
            }
    }

    @Test
    fun `the worker identity routes are present when the flag is on`() {
        ApplicationContextRunner()
            .withUserConfiguration(WorkerIdentityController::class.java)
            .withBean(WorkerIdentityService::class.java, { service })
            .withPropertyValues("grants.worker-identity.enabled=true")
            .run { context ->
                assertTrue(context.containsBean("workerIdentityController"))
            }
    }

    private fun issueJson(
        sandboxId: String = "sandbox-1",
        egress: String = "\"api-example\"",
        expiresAt: String = "2026-12-22T12:00:00Z",
    ): String =
        """{"sandboxId":"$sandboxId","suborg":"acme","product":"kore","lane":"lane-a","idea":"idea-1",""" +
            """"requestedBy":"agent-7","egress":[$egress],"secrets":["github-token"],"expiresAt":"$expiresAt"}"""

    private companion object {
        const val ROUTE = "/api/v1/worker-identities"
    }
}
