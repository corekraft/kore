package dev.kore.grants.worker

import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test
import org.springframework.boot.test.context.runner.ApplicationContextRunner
import org.springframework.http.HttpHeaders
import org.springframework.http.MediaType
import org.springframework.security.oauth2.jwt.BadJwtException
import org.springframework.security.oauth2.jwt.Jwt
import org.springframework.security.oauth2.jwt.JwtDecoder
import org.springframework.security.oauth2.jwt.JwtException
import org.springframework.test.web.servlet.MockMvc
import org.springframework.test.web.servlet.ResultActions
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
private const val ROUTE = "/api/v1/worker-identities"
private const val TOKEN_AGENT_7 = "token-agent-7"
private const val TOKEN_AGENT_9 = "token-agent-9"
private const val TOKEN_CDN = "token-cdn"
private const val TOKEN_NO_SUBORG = "token-no-suborg"
private const val TOKEN_KEY_SET_DOWN = "token-key-set-down"

private fun signedInAs(value: String, azp: String, suborg: String?): Jwt {
    val builder = Jwt.withTokenValue(value)
        .header("alg", "RS256")
        .subject(value)
        .issuedAt(START.minusSeconds(10))
        .expiresAt(START.plusSeconds(300))
        .claim("azp", azp)
    suborg?.let { builder.claim("kore_suborg", it) }
    return builder.build()
}

class WorkerIdentityRouteTest {
    private val acmeApprovals = mapOf(
        "acme" to SuborgApprovals(egress = setOf("api-example"), secrets = setOf("github-token")),
    )
    private var approved = acmeApprovals

    private val logLines = mutableListOf<String>()

    private val tokens = listOf(
        signedInAs(TOKEN_AGENT_7, azp = "agent-7", suborg = "acme"),
        signedInAs(TOKEN_AGENT_9, azp = "agent-9", suborg = "globex"),
        signedInAs(TOKEN_CDN, azp = "cdn-client", suborg = "acme"),
        signedInAs(TOKEN_NO_SUBORG, azp = "agent-7", suborg = null),
    ).associateBy { it.tokenValue }

    private val service = WorkerIdentityService(
        clock = Clock.fixed(START, ZoneOffset.UTC),
        approvals = { approved },
        issuingClients = setOf("agent-7", "agent-9"),
        newId = { "wid-route-1" },
        generation = 1L,
        log = { logLines += it },
    )

    private val callers = WorkerCallers(
        JwtDecoder { value ->
            if (value == TOKEN_KEY_SET_DOWN) throw JwtException("The key set could not be read.")
            tokens[value] ?: throw BadJwtException("The token is not known.")
        },
    )

    private val mockMvc: MockMvc =
        MockMvcBuilders.standaloneSetup(WorkerIdentityController(service, callers)).build()

    @Test
    fun `issue answers 201 for a new identity, then 200 for a repeat of the same body`() {
        issue()
            .andExpect(status().isCreated())
            .andExpect(jsonPath("$.workerIdentityId").value("wid-route-1"))
            .andExpect(jsonPath("$.state").value("active"))
            .andExpect(jsonPath("$.egress[0]").value("api-example"))
            .andExpect(jsonPath("$.role").doesNotExist())

        issue()
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.workerIdentityId").value("wid-route-1"))
    }

    @Test
    fun `issue answers 409 with the sandbox conflict code for a different body on the same sandbox id`() {
        issue().andExpect(status().isCreated())

        issue(issueJson(egress = "\"cdn-example\""))
            .andExpect(status().isConflict())
            .andExpect(jsonPath("$.code").value("SANDBOX_CONFLICT"))
            .andExpect(jsonPath("$.fix").isNotEmpty())
    }

    @Test
    fun `issue answers 409 with the sandbox ended code for a sandbox whose identity was revoked`() {
        issue().andExpect(status().isCreated())
        revoke("wid-route-1").andExpect(status().isNoContent())

        issue()
            .andExpect(status().isConflict())
            .andExpect(jsonPath("$.code").value("SANDBOX_ENDED"))
    }

    @Test
    fun `issue answers 422 and names the grant that is not approved for the suborg`() {
        val response = issue(issueJson(egress = "\"cdn-example\"", sandboxId = "sandbox-2"))
            .andExpect(status().isUnprocessableEntity())
            .andExpect(jsonPath("$.code").value("GRANT_NOT_APPROVED"))
            .andReturn()
            .response
            .contentAsString

        assertTrue(response.contains("cdn-example"), response)
    }

    @Test
    fun `issue answers 400 with the invalid expiry code for an end time more than 24 hours ahead`() {
        issue(issueJson(expiresAt = "2026-12-23T10:00:01Z"))
            .andExpect(status().isBadRequest())
            .andExpect(jsonPath("$.code").value("INVALID_EXPIRY"))
    }

    @Test
    fun `issue answers 400 for a list of more than 20 names and names the list`() {
        val names = (1..21).joinToString(",") { "\"name-$it\"" }

        val response = issue(issueJson(egress = names))
            .andExpect(status().isBadRequest())
            .andReturn()
            .response
            .contentAsString

        assertTrue(response.contains("`egress`"), response)
        assertTrue(response.contains("20 names"), response)
    }

    @Test
    fun `issue answers 400 for a name that does not match the name pattern`() {
        val response = issue(issueJson(egress = "\"Api_Example\""))
            .andExpect(status().isBadRequest())
            .andReturn()
            .response
            .contentAsString

        assertTrue(response.contains("name pattern"), response)
    }

    @Test
    fun `issue answers 400 for a null name in a list and names the list`() {
        val response = issue(issueJson(egress = "null"))
            .andExpect(status().isBadRequest())
            .andReturn()
            .response
            .contentAsString

        assertTrue(response.contains("`egress`"), response)
    }

    @Test
    fun `issue answers 400 for a text field longer than 128 characters before it is logged`() {
        val longSandbox = "a".repeat(129)

        val response = issue(issueJson(sandboxId = longSandbox))
            .andExpect(status().isBadRequest())
            .andReturn()
            .response
            .contentAsString

        assertTrue(response.contains("`sandboxId`"), response)
        assertTrue(logLines.none { it.contains(longSandbox) }, "the long sandbox id was logged: $logLines")
    }

    @Test
    fun `issue answers 400 for a list that names one name twice, and no identity exists after it`() {
        val response = issue(issueJson(egress = "\"api-example\",\"api-example\""))
            .andExpect(status().isBadRequest())
            .andReturn()
            .response
            .contentAsString

        assertTrue(response.contains("`egress`"), response)
        assertTrue(response.contains("names one name twice"), response)
        read("wid-route-1").andExpect(status().isNotFound())
    }

    @Test
    fun `issue answers 400 that the body is not a JSON object for a body that cannot be read, and holds no content of it`() {
        val unreadable = "{\"sandboxId\":\"sandbox-secret-name\""

        val response = issue(unreadable)
            .andExpect(status().isBadRequest())
            .andExpect(jsonPath("$.detail").value("The body is not a JSON object."))
            .andExpect(jsonPath("$.fix").isNotEmpty())
            .andReturn()
            .response
            .contentAsString

        assertFalse(response.contains("sandbox-secret-name"), response)
        read("wid-route-1").andExpect(status().isNotFound())
    }

    @Test
    fun `issue answers 400 that names the expiresAt field and its date form, and holds no content of the body`() {
        val response = issue(issueJson(expiresAt = "tomorrow-ish"))
            .andExpect(status().isBadRequest())
            .andReturn()
            .response
            .contentAsString

        assertTrue(response.contains("`expiresAt`"), response)
        assertTrue(response.contains("2026-12-22T12:00:00Z"), response)
        assertFalse(response.contains("tomorrow-ish"), response)
        assertFalse(response.contains("deserialize"), response)
        read("wid-route-1").andExpect(status().isNotFound())
    }

    @Test
    fun `issue answers 400 that names the sandboxId field when the field is missing`() {
        val missing = "{\"suborg\":\"acme\",\"product\":\"kore\",\"lane\":\"lane-a\",\"idea\":\"idea-1\"," +
            "\"requestedBy\":\"agent-7\",\"egress\":[\"api-example\"],\"secrets\":[\"github-token\"],\"expiresAt\":\"2026-12-22T12:00:00Z\"}"

        val response = issue(missing)
            .andExpect(status().isBadRequest())
            .andReturn()
            .response
            .contentAsString

        assertTrue(response.contains("`sandboxId`"), response)
        assertFalse(response.contains("deserialize"), response)
        read("wid-route-1").andExpect(status().isNotFound())
    }

    @Test
    fun `read answers 200 with the state and 404 for an unknown id`() {
        issue().andExpect(status().isCreated())

        read("wid-route-1")
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.state").value("active"))

        read("wid-unknown")
            .andExpect(status().isNotFound())
            .andExpect(jsonPath("$.fix").isNotEmpty())
    }

    @Test
    fun `revoke answers 204, and a repeat of the call and a call for an unknown id answer 204 too`() {
        issue().andExpect(status().isCreated())

        revoke("wid-route-1").andExpect(status().isNoContent())
        revoke("wid-route-1").andExpect(status().isNoContent())
        revoke("wid-unknown").andExpect(status().isNoContent())
    }

    @Test
    fun `a call without a valid token gets 401`() {
        issue().andExpect(status().isCreated())

        val withoutToken = mockMvc.perform(post(ROUTE).contentType(MediaType.APPLICATION_JSON).content(issueJson(sandboxId = "sandbox-2")))
            .andExpect(status().isUnauthorized())
            .andExpect(jsonPath("$.code").value("NO_VALID_TOKEN"))
            .andExpect(jsonPath("$.fix").isNotEmpty())
            .andReturn()
            .response
            .contentAsString
        assertTrue(withoutToken.contains("Authorization"), withoutToken)

        mockMvc.perform(get("$ROUTE/wid-route-1")).andExpect(status().isUnauthorized())
        mockMvc.perform(delete("$ROUTE/wid-route-1")).andExpect(status().isUnauthorized())
        issue(token = "token-unknown").andExpect(status().isUnauthorized())

        val noSuborg = issue(token = TOKEN_NO_SUBORG)
            .andExpect(status().isUnauthorized())
            .andReturn()
            .response
            .contentAsString
        assertTrue(noSuborg.contains("kore_suborg"), noSuborg)

        read("wid-route-1").andExpect(jsonPath("$.state").value("active"))
    }

    @Test
    fun `a call that cannot reach the key set gets 503 that can be retried, and creates nothing`() {
        issue(token = TOKEN_KEY_SET_DOWN)
            .andExpect(status().isServiceUnavailable())
            .andExpect(jsonPath("$.code").value("KEY_SET_UNREACHABLE"))
            .andExpect(jsonPath("$.retryable").value(true))
        read("wid-route-1").andExpect(status().isNotFound())
    }

    @Test
    fun `a client that is not on the list gets 403 on issue`() {
        val response = issue(token = TOKEN_CDN)
            .andExpect(status().isForbidden())
            .andExpect(jsonPath("$.code").value("CALLER_NOT_LISTED"))
            .andReturn()
            .response
            .contentAsString

        assertTrue(response.contains("cdn-client"), response)
        read("wid-route-1").andExpect(status().isNotFound())
    }

    @Test
    fun `a caller of another suborg gets the answer of an unknown id, byte for byte, and changes nothing`() {
        val readUnknown = answerOf(read("wid-route-1", token = TOKEN_AGENT_9))
        val revokeUnknown = answerOf(revoke("wid-route-1", token = TOKEN_AGENT_9))

        issue().andExpect(status().isCreated())
        issue(issueJson(sandboxId = "sandbox-2", requestedBy = "agent-9"), token = TOKEN_AGENT_9)
            .andExpect(status().isForbidden())
            .andExpect(jsonPath("$.code").value("BODY_NOT_THE_CALLER"))

        val readOtherSuborg = answerOf(read("wid-route-1", token = TOKEN_AGENT_9))
        val revokeOtherSuborg = answerOf(revoke("wid-route-1", token = TOKEN_AGENT_9))

        assertTrue(readOtherSuborg.startsWith("404 "), readOtherSuborg)
        assertEquals(readUnknown, readOtherSuborg)
        assertEquals(revokeUnknown, revokeOtherSuborg)
        read("wid-route-1")
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.state").value("active"))
    }

    @Test
    fun `the routes set requestedBy from the signed-in caller and refuse a body that names another`() {
        issue(issueJson(requestedBy = "agent-9"))
            .andExpect(status().isForbidden())
            .andExpect(jsonPath("$.code").value("BODY_NOT_THE_CALLER"))

        issue()
            .andExpect(status().isCreated())
            .andExpect(jsonPath("$.requestedBy").value("agent-7"))
    }

    @Test
    fun `only a permitted signed-in caller can revoke`() {
        issue().andExpect(status().isCreated())

        revoke("wid-route-1", token = TOKEN_CDN)
            .andExpect(status().isForbidden())
            .andExpect(jsonPath("$.code").value("CALLER_NOT_LISTED"))
        revoke("wid-route-1", token = TOKEN_AGENT_9).andExpect(status().isNoContent())
        read("wid-route-1").andExpect(jsonPath("$.state").value("active"))

        revoke("wid-route-1").andExpect(status().isNoContent())
        read("wid-route-1").andExpect(jsonPath("$.state").value("revoked"))
    }

    @Test
    fun `a withdrawn approval gives the state revoked`() {
        issue().andExpect(status().isCreated())

        approved = emptyMap()
        read("wid-route-1")
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.state").value("revoked"))

        approved = acmeApprovals
        read("wid-route-1").andExpect(jsonPath("$.state").value("revoked"))
        issue()
            .andExpect(status().isConflict())
            .andExpect(jsonPath("$.code").value("SANDBOX_ENDED"))
    }

    @Test
    fun `a sandbox id that another suborg holds gets 409 and the answer names no detail of that identity`() {
        issue().andExpect(status().isCreated())

        val answer = issue(issueJson(suborg = "globex", requestedBy = "agent-9"), token = TOKEN_AGENT_9)
            .andExpect(status().isConflict())
            .andExpect(jsonPath("$.code").value("SANDBOX_CONFLICT"))
            .andReturn()
            .response
            .contentAsString

        assertFalse(answer.contains("acme"), answer)
        assertFalse(answer.contains("globex"), answer)
        assertFalse(answer.contains("wid-route-1"), answer)
        assertFalse(answer.contains("active"), answer)
    }

    @Test
    fun `the worker identity routes are absent while the flag is off`() {
        ApplicationContextRunner()
            .withUserConfiguration(WorkerIdentityController::class.java)
            .withBean(WorkerIdentityService::class.java, { service })
            .withBean(WorkerCallers::class.java, { callers })
            .run { context ->
                assertFalse(context.containsBean("workerIdentityController"))
            }
    }

    @Test
    fun `the worker identity routes are present when the flag is on`() {
        ApplicationContextRunner()
            .withUserConfiguration(WorkerIdentityController::class.java)
            .withBean(WorkerIdentityService::class.java, { service })
            .withBean(WorkerCallers::class.java, { callers })
            .withPropertyValues("grants.worker-identity.enabled=true")
            .run { context ->
                assertTrue(context.containsBean("workerIdentityController"))
            }
    }

    private fun issue(body: String = issueJson(), token: String = TOKEN_AGENT_7): ResultActions =
        mockMvc.perform(
            post(ROUTE)
                .header(HttpHeaders.AUTHORIZATION, "Bearer $token")
                .contentType(MediaType.APPLICATION_JSON)
                .content(body),
        )

    private fun read(workerIdentityId: String, token: String = TOKEN_AGENT_7): ResultActions =
        mockMvc.perform(get("$ROUTE/$workerIdentityId").header(HttpHeaders.AUTHORIZATION, "Bearer $token"))

    private fun revoke(workerIdentityId: String, token: String = TOKEN_AGENT_7): ResultActions =
        mockMvc.perform(delete("$ROUTE/$workerIdentityId").header(HttpHeaders.AUTHORIZATION, "Bearer $token"))

    private fun answerOf(call: ResultActions): String =
        call.andReturn().response.let { "${it.status} ${it.contentAsString}" }

    private fun issueJson(
        sandboxId: String = "sandbox-1",
        suborg: String = "acme",
        requestedBy: String = "agent-7",
        egress: String = "\"api-example\"",
        expiresAt: String = "2026-12-22T12:00:00Z",
    ): String =
        """{"sandboxId":"$sandboxId","suborg":"$suborg","product":"kore","lane":"lane-a","idea":"idea-1",""" +
            """"requestedBy":"$requestedBy","egress":[$egress],"secrets":["github-token"],"expiresAt":"$expiresAt"}"""
}
