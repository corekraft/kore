package dev.kore.agentruntime.api

import com.nimbusds.jose.JWSAlgorithm
import com.nimbusds.jose.JWSHeader
import com.nimbusds.jose.crypto.RSASSASigner
import com.nimbusds.jose.jwk.JWKSet
import com.nimbusds.jose.jwk.RSAKey
import com.nimbusds.jose.jwk.gen.RSAKeyGenerator
import com.nimbusds.jwt.JWTClaimsSet
import com.nimbusds.jwt.SignedJWT
import com.sun.net.httpserver.HttpServer
import dev.kore.agentruntime.access.PersonValues
import dev.kore.agentruntime.config.AgentRuntimeConfiguration
import dev.kore.agentruntime.consent.ConsentWork
import dev.kore.agentruntime.flags.CALLER_TOKENS
import dev.kore.agentruntime.flags.CREDENTIAL_FILTER
import dev.kore.agentruntime.flags.FlagSource
import dev.kore.agentruntime.flags.KEY_SET_TIME_LIMIT
import dev.kore.agentruntime.flags.SANDBOX_API
import dev.kore.agentruntime.flags.TICKET_WORK
import dev.kore.agentruntime.work.TicketWork
import dev.kore.agentruntime.sandbox.ArchivePort
import dev.kore.agentruntime.sandbox.ArchiveResult
import dev.kore.agentruntime.sandbox.FakeSandboxCluster
import dev.kore.agentruntime.sandbox.SandboxCluster
import dev.kore.agentruntime.undercurrent.SandboxReports
import java.net.InetAddress
import java.net.InetSocketAddress
import java.net.ServerSocket
import java.time.Duration
import java.time.Instant
import java.util.Date
import java.util.UUID
import org.hamcrest.Matchers.containsString
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertThrows
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test
import org.junit.jupiter.api.extension.ExtendWith
import org.junit.jupiter.params.ParameterizedTest
import org.junit.jupiter.params.provider.ValueSource
import org.springframework.boot.test.system.CapturedOutput
import org.springframework.boot.test.system.OutputCaptureExtension
import org.springframework.http.MediaType
import org.springframework.test.web.servlet.ResultActions
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post
import org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath
import org.springframework.test.web.servlet.result.MockMvcResultMatchers.status

private const val ISSUER = "https://keycloak.invalid/realms/platform"
private const val SANDBOXES = "/api/v1/agent-sandboxes"
private const val NO_TOKEN = "The call has no token. Send the header Authorization: Bearer <token>, " +
    "with a token of the realm platform for the audience agent-runtime."
private const val NOT_VALID = "The token is not valid for agent-runtime: its signature, issuer, audience " +
    "or expiry fails. Ask the realm platform for a new token for the audience agent-runtime."

private val realmKey: RSAKey = RSAKeyGenerator(2048).keyID("realm").generate()
private val otherKey: RSAKey = RSAKeyGenerator(2048).keyID("realm").generate()

internal fun token(key: RSAKey = realmKey, change: JWTClaimsSet.Builder.() -> Unit = {}): String {
    val claims = JWTClaimsSet.Builder()
        .issuer(ISSUER)
        .audience("agent-runtime")
        .expirationTime(Date.from(Instant.now().plusSeconds(300)))
        .claim("azp", "lane-writer")
        .claim("kore_suborg", "factory")
        .apply(change)
        .build()
    return SignedJWT(JWSHeader.Builder(JWSAlgorithm.RS256).keyID(key.keyID).build(), claims)
        .apply { sign(RSASSASigner(key)) }
        .serialize()
}

internal fun withRealm(
    onlyFor: String? = null,
    keysStatus: Int = 200,
    person: PersonValues = PersonValues(),
    cluster: SandboxCluster = FakeSandboxCluster(),
    archive: ArchivePort = ArchivePort { ArchiveResult.Confirmed("https://t.invalid/a", "https://t.invalid/b") },
    ticketFlags: FlagSource = FlagSource { flag, _ -> flag == SANDBOX_API || flag == CREDENTIAL_FILTER || flag == TICKET_WORK },
    tickets: TicketWork? = null,
    consent: ConsentWork? = null,
    reports: SandboxReports? = null,
    check: Api.() -> Unit,
) {
    val keys = HttpServer.create(InetSocketAddress("127.0.0.1", 0), 0)
    keys.createContext("/certs") { exchange ->
        val body = JWKSet(realmKey.toPublicJWK()).toString().toByteArray()
        exchange.sendResponseHeaders(keysStatus, body.size.toLong())
        exchange.responseBody.use { it.write(body) }
    }
    keys.start()
    try {
        val flags = FlagSource { flag, subject -> flag == CALLER_TOKENS && (onlyFor == null || subject == onlyFor) }
        val url = "http://127.0.0.1:${keys.address.port}/certs"
        val callers = AgentRuntimeConfiguration().callerResolver(flags, ISSUER, url, person)
        withApi(
            callers = callers,
            cluster = cluster,
            archive = archive,
            flags = ticketFlags,
            tickets = tickets,
            consent = consent,
            reports = reports,
            check = check,
        )
    } finally {
        keys.stop(0)
    }
}

internal fun withSilentRealm(check: Api.() -> Unit) {
    ServerSocket(0, 50, InetAddress.getLoopbackAddress()).use { silent ->
        val url = "http://127.0.0.1:${silent.localPort}/certs"
        val flags = FlagSource { flag, _ -> flag == CALLER_TOKENS || flag == KEY_SET_TIME_LIMIT }
        val callers = AgentRuntimeConfiguration().callerResolver(flags, ISSUER, url, PersonValues())
        withApi(callers = callers, check = check)
    }
}

internal fun withSlowRealm(keySetTimeLimit: Boolean, check: Api.() -> Unit) {
    val keys = HttpServer.create(InetSocketAddress("127.0.0.1", 0), 0)
    keys.createContext("/certs") { exchange ->
        Thread.sleep(Duration.ofSeconds(4).toMillis())
        val body = JWKSet(realmKey.toPublicJWK()).toString().toByteArray()
        exchange.sendResponseHeaders(200, body.size.toLong())
        exchange.responseBody.use { it.write(body) }
    }
    keys.start()
    try {
        val flags = FlagSource { flag, _ -> flag == CALLER_TOKENS || (keySetTimeLimit && flag == KEY_SET_TIME_LIMIT) }
        val url = "http://127.0.0.1:${keys.address.port}/certs"
        val callers = AgentRuntimeConfiguration().callerResolver(flags, ISSUER, url, PersonValues())
        withApi(callers = callers, check = check)
    } finally {
        keys.stop(0)
    }
}

private fun Api.send(token: String?, request: MockHttpServletRequestBuilder): ResultActions {
    if (token != null) request.header("Authorization", "Bearer $token")
    return mvc.perform(request)
}

private fun list() = get(SANDBOXES).param("suborg", "factory")

private const val RUN_CALL = """{"requestId": "req-1", "runVersion": 0}"""

private fun route(action: String, one: String) = when (action) {
    "read" -> get(one)
    "list" -> list()
    "stop" -> delete(one)
    "suspend" -> post("$one/suspend").contentType(MediaType.APPLICATION_JSON).content(RUN_CALL)
    "resume" -> post("$one/resume").contentType(MediaType.APPLICATION_JSON).content(RUN_CALL)
    "open a terminal in" -> get("$one/terminal").upgrading()
    else -> post("$one/commands").contentType(MediaType.APPLICATION_JSON).content("""{"command": "id"}""")
}

private fun Api.startAs(token: String, holder: String = "lane-writer", suborg: String = "factory") = send(
    token,
    post(SANDBOXES).contentType(MediaType.APPLICATION_JSON).content(startBody(suborg, holder))
        .header("Idempotency-Key", UUID.randomUUID().toString()),
)

@ExtendWith(OutputCaptureExtension::class)
class AgentSandboxCallerTokenTest {
    @Test
    fun `a valid token gives the caller id of azp and the suborg of kore_suborg`() = withRealm {
        startAs(token())
            .andExpect(status().isCreated)
            .andExpect(jsonPath("$.holder").value("lane-writer"))
            .andExpect(jsonPath("$.suborg").value("factory"))
        startAs(token(), suborg = "elsewhere").refuses(
            400,
            "FIELD_INVALID",
            "The caller is in the suborg factory, not elsewhere. Send factory as suborg.",
        )
    }

    @Test
    fun `the session claim goes to the audit and is no part of the caller id`(output: CapturedOutput) = withRealm {
        val first = token { claim("kore_session", "writer-first") }
        startAs(first).andExpect(status().isCreated)

        send(token { claim("kore_session", "writer-second") }, get("$SANDBOXES/sbx-1")).andExpect(status().isOk)

        assertTrue("writer-first" in output.all && "writer-second" in output.all)
        assertFalse(first in output.all)
    }

    @ParameterizedTest(name = "refuses a call with {0}")
    @ValueSource(
        strings = [
            "no token", "a wrong issuer", "a wrong audience", "an expired token", "no expiry",
            "a wrong signature", "no azp", "no kore_suborg",
        ],
    )
    fun refusedCalls(case: String, output: CapturedOutput) = withRealm {
        val sent = when (case) {
            "no token" -> null
            "a wrong issuer" -> token { issuer("https://keycloak.invalid/realms/other") }
            "a wrong audience" -> token { audience("flagger") }
            "an expired token" -> token { expirationTime(Date.from(Instant.now().minusSeconds(120))) }
            "no expiry" -> token { expirationTime(null) }
            "a wrong signature" -> token(otherKey)
            "no azp" -> token { claim("azp", null) }
            else -> token { claim("kore_suborg", null) }
        }
        val message = when (case) {
            "no token" -> NO_TOKEN
            "no azp", "no kore_suborg" -> "The token has no claim ${case.removePrefix("no ")}. " +
                "Ask identity-lead to add the claim to the client of this caller in the realm platform."
            else -> NOT_VALID
        }

        val answer = send(sent, list()).refuses(401, "CALLER_UNKNOWN", message)

        if (sent != null) {
            assertFalse(sent in answer.andReturn().response.contentAsString)
            assertFalse(sent in output.all)
        }
    }

    @ParameterizedTest(name = "a second role of the suborg gets a refusal to {0} a sandbox of the first")
    @ValueSource(strings = ["read", "stop", "suspend", "resume", "run a command in", "open a terminal in"])
    fun secondRole(action: String) = withRealm {
        startAs(token()).andExpect(status().isCreated)
        val one = "$SANDBOXES/sbx-1"
        val request = route(action, one)
        val judge = token { claim("azp", "judge") }

        send(judge, request).andExpect(status().isNotFound).andExpect(jsonPath("$.code").value("SANDBOX_NOT_FOUND"))

        send(judge, list()).andExpect(jsonPath("$.sandboxes").isEmpty)
        send(token(), get(one)).andExpect(status().isOk)
    }

    @ParameterizedTest(name = "in a marked agent sandbox, {0} takes the token first, then the rule of the mark")
    @ValueSource(
        strings = ["read", "list", "stop", "suspend", "resume", "run a command in", "open a terminal in"],
    )
    fun markedSandbox(action: String) {
        val cluster = ActingCluster()
        withRealm(cluster = cluster) {
            val marked = startBody(holder = "lane-writer")
                .replace("\"live\":false", "\"live\":false,\"signIn\":true")
            val start = post(SANDBOXES).contentType(MediaType.APPLICATION_JSON).content(marked)
                .header("Idempotency-Key", UUID.randomUUID().toString())
            send(token(), start).andExpect(jsonPath("$.signIn").value(true))
            val one = "$SANDBOXES/sbx-1"

            send(null, route(action, one))
                .andExpect(status().isUnauthorized)
                .andExpect(jsonPath("$.code").value("CALLER_UNKNOWN"))
            if (action != "list") {
                send(token { claim("azp", "judge") }, route(action, one)).andExpect(status().isNotFound)
            }
            assertEquals(emptyList<String>(), cluster.done)

            val answer = send(token(), route(action, one))

            when (action) {
                "suspend" -> answer.andExpect(status().isUnprocessableContent)
                    .andExpect(jsonPath("$.code").value("ACTION_NOT_AVAILABLE"))
                "run a command in", "open a terminal in" -> answer.andExpect(status().isForbidden)
                    .andExpect(jsonPath("$.code").value("SANDBOX_MARKED"))
                else -> answer.andExpect(status().isOk)
            }
            assertEquals(if (action == "resume") listOf("resume sbx-1") else emptyList<String>(), cluster.done)
        }
    }

    @Test
    fun `the flag admits one caller and refuses each other one`() = withRealm(onlyFor = "lane-writer") {
        send(token(), list()).andExpect(status().isOk)

        send(token { claim("azp", "judge") }, list())
            .andExpect(status().isUnauthorized)
            .andExpect(jsonPath("$.message", containsString("its caller check is off")))
    }

    @Test
    fun `a key set that cannot be read refuses the call, and the call may be sent again`() =
        withRealm(keysStatus = 503) {
            send(token(), list()).refuses(
                401,
                "CALLER_UNKNOWN",
                "The service could not read the key set of the realm, so it cannot check the token. " +
                    "Send the call again. If it fails again, ask the owner of agent-runtime.",
                retry = true,
            )
        }

    @Test
    fun `a key server that never answers refuses the call with 503 within ten seconds`(output: CapturedOutput) =
        withSilentRealm {
            val started = System.nanoTime()

            send(token(), list()).refuses(
                503,
                "KEY_SET_TIMEOUT",
                "The service could not read the key set of the realm in time, so it cannot check the token. " +
                    "Send the call again. If it fails again, ask the owner of agent-runtime.",
                retry = true,
            )

            assertTrue(System.nanoTime() - started < Duration.ofSeconds(10).toNanos())
            assertTrue("java.net.SocketTimeoutException" in output.all)
        }

    @Test
    fun `with the key set time limit off, a key server that answers after the read limit still checks the token`() =
        withSlowRealm(keySetTimeLimit = false) {
            send(token(), list()).andExpect(status().isOk)
        }

    @ParameterizedTest(name = "with one realm setting and no {0}, the service does not start")
    @ValueSource(strings = ["issuer", "jwk-set-uri"])
    fun missingSetting(setting: String) {
        val failure = assertThrows(IllegalStateException::class.java) {
            AgentRuntimeConfiguration().callerResolver(
                FlagSource { _, _ -> true },
                if (setting == "issuer") "" else ISSUER,
                if (setting == "jwk-set-uri") "" else "https://keycloak.invalid/certs",
                PersonValues(),
            )
        }

        assertTrue("Set both agent-runtime.caller-tokens.issuer" in failure.message.orEmpty())
    }
}
