package dev.kore.agentruntime.api

import ch.qos.logback.classic.Level
import ch.qos.logback.classic.Logger
import ch.qos.logback.classic.LoggerContext
import ch.qos.logback.classic.turbo.TurboFilter
import ch.qos.logback.core.spi.FilterReply
import com.nimbusds.jwt.JWTClaimsSet
import dev.kore.agentruntime.access.PersonValues
import dev.kore.agentruntime.config.AgentRuntimeConfiguration
import dev.kore.agentruntime.flags.FlagSource
import dev.kore.agentruntime.sandbox.SandboxActionFailed
import dev.kore.agentruntime.sandbox.SandboxActionUnavailable
import dev.kore.agentruntime.sandbox.SandboxActions
import dev.kore.agentruntime.sandbox.SandboxCluster
import dev.kore.agentruntime.sandbox.SandboxEnd
import dev.kore.agentruntime.sandbox.SandboxRecord
import dev.kore.agentruntime.sandbox.SandboxRequest
import dev.kore.agentruntime.sandbox.SandboxState
import dev.kore.agentruntime.sandbox.SandboxTerminal
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertThrows
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test
import org.junit.jupiter.api.extension.ExtendWith
import org.junit.jupiter.params.ParameterizedTest
import org.junit.jupiter.params.provider.ValueSource
import org.slf4j.LoggerFactory
import org.slf4j.Marker
import org.springframework.boot.test.system.CapturedOutput
import org.springframework.boot.test.system.OutputCaptureExtension
import org.springframework.http.MediaType
import org.springframework.mock.web.MockHttpServletRequest
import org.springframework.test.web.servlet.ResultActions
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post
import org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath
import org.springframework.test.web.servlet.result.MockMvcResultMatchers.status

private const val SANDBOXES = "/api/v1/agent-sandboxes"
private const val PERSON = "made-up-person"
private const val PERSON_CLIENT = "kore-terminal"

private val person = PersonValues(PERSON_CLIENT, PERSON)

private fun personToken(change: JWTClaimsSet.Builder.() -> Unit = {}) = token {
    claim("azp", PERSON_CLIENT)
    claim("kore_suborg", null)
    subject(PERSON)
    change()
}

private fun Api.sandbox(signIn: Boolean = true) =
    service.start(SandboxRequest("factory", "a6", "agent-runtime", "trial", "lane-writer", false, signIn = signIn)).id

private fun terminal(id: String) = get("$SANDBOXES/$id/terminal").upgrading()

private fun Api.with(token: String, request: MockHttpServletRequestBuilder): ResultActions =
    mvc.perform(request.header("Authorization", "Bearer $token"))

@ExtendWith(OutputCaptureExtension::class)
class AgentSandboxPersonTest {
    private val cluster = ActingCluster()

    @Test
    fun `the person reads a marked agent sandbox by its id`(output: CapturedOutput) =
        withRealm(person = person, cluster = cluster) {
            val id = sandbox()

            with(personToken(), get("$SANDBOXES/$id"))
                .andExpect(status().isOk)
                .andExpect(jsonPath("$.id").value(id))
                .andExpect(jsonPath("$.signIn").value(true))

            assertFalse(PERSON in output.all, output.all)
        }

    @Test
    fun `the person reads no agent sandbox without the mark`() = withRealm(person = person, cluster = cluster) {
        val id = sandbox(signIn = false)

        with(personToken(), get("$SANDBOXES/$id")).refuses(
            403,
            "SANDBOX_NOT_MARKED",
            "The agent sandbox $id is not marked for sign-in, so a person has no right in it. " +
                "Send the id of a marked agent sandbox.",
        )
    }

    @Test
    fun `does not read a failed token check as a caller that is not the person`() {
        val callers = PlatformTokenCallers({ error("made-up decoder failure") }, person)
        val request = MockHttpServletRequest().apply { addHeader("Authorization", "Bearer made-up") }

        assertThrows(IllegalStateException::class.java) { callers.isPerson(request) }
    }

    @ParameterizedTest(name = "refuses the token of the person to {0}")
    @ValueSource(strings = ["list", "read the owner notices", "start", "stop", "suspend", "resume", "run a command"])
    fun onlyRead(action: String, output: CapturedOutput) = withRealm(person = person, cluster = cluster) {
        val id = sandbox()
        val one = "$SANDBOXES/$id"
        val request = when (action) {
            "list" -> get(SANDBOXES).param("suborg", "factory")
            "read the owner notices" -> get("$SANDBOXES/owner-notices")
            "start" -> post(SANDBOXES).contentType(MediaType.APPLICATION_JSON).content(startBody())
                .header("Idempotency-Key", "made-up-key")
            "stop" -> delete(one)
            "suspend" -> post("$one/suspend")
            "resume" -> post("$one/resume")
            else -> post("$one/commands").contentType(MediaType.APPLICATION_JSON).content("""{"command": "id"}""")
        }

        with(personToken(), request).refuses(
            403,
            "PERSON_NOT_ALLOWED",
            "The token is of a person. A person only reads a marked agent sandbox by its id, opens its terminal " +
                "and sends it a ticket at POST .../{id}/work. Send each other call with the token of an agent client.",
        )

        assertEquals(emptyList<String>(), cluster.done)
        assertEquals(listOf(id), service.list("factory").map { it.id })
        assertEquals("HELD", service.get(id) {}.state.name)
        assertTrue("caller=person refused call=" in output.all, output.all)
        assertTrue("cause=not-a-read-call" in output.all, output.all)
        assertFalse(PERSON in output.all, output.all)
    }

    @ParameterizedTest(name = "refuses a token of the client of the person with {0}")
    @ValueSource(strings = ["another sub", "no sub", "a kore_suborg"])
    fun notThePerson(case: String, output: CapturedOutput) = withRealm(person = person, cluster = cluster) {
        val id = sandbox()
        val sent = when (case) {
            "another sub" -> personToken { subject("made-up-second-person") }
            "no sub" -> personToken { subject(null) }
            else -> personToken { claim("kore_suborg", "factory") }
        }
        val message = if (case == "a kore_suborg") {
            "The token of a person holds no claim kore_suborg, and this one does. " +
                "Ask identity-lead to remove the claim from the client of the person."
        } else {
            "This person has no right on an agent sandbox. Sign in as the person that agent-runtime admits, " +
                "or ask the owner of agent-runtime to set that person."
        }

        with(sent, get("$SANDBOXES/$id")).refuses(403, "PERSON_REFUSED", message)
        val cause = if (case == "a kore_suborg") "kore_suborg" else "not-the-person"
        assertTrue("caller=person refused call=GET $SANDBOXES/$id cause=$cause" in output.all, output.all)
        assertFalse("made-up-second-person" in output.all, output.all)
        assertFalse(PERSON in output.all, output.all)
    }

    @Test
    fun `the subject of the person under another client is not the person`() =
        withRealm(person = person, cluster = cluster) {
            val id = sandbox()

            with(personToken { claim("azp", "kore-cli") }, get("$SANDBOXES/$id"))
                .andExpect(status().isUnauthorized)
                .andExpect(jsonPath("$.code").value("CALLER_UNKNOWN"))
        }

    @Test
    fun `an agent token with the subject of the person stays an agent of its own suborg`() =
        withRealm(person = person, cluster = cluster) {
            val id = sandbox()
            val agent = token {
                claim("azp", "judge")
                claim("kore_suborg", "elsewhere")
                subject(PERSON)
            }

            with(agent, get("$SANDBOXES/$id")).andExpect(status().isNotFound)
        }

    @ParameterizedTest(name = "with an empty person subject, a token with {0} is refused")
    @ValueSource(strings = ["the sub of the person", "an empty sub", "no sub"])
    fun emptySubject(case: String) =
        withRealm(person = PersonValues(PERSON_CLIENT, ""), cluster = cluster) {
            val id = sandbox()
            val sent = when (case) {
                "the sub of the person" -> personToken()
                "an empty sub" -> personToken { subject("") }
                else -> personToken { subject(null) }
            }

            with(sent, get("$SANDBOXES/$id"))
                .andExpect(status().isForbidden)
                .andExpect(jsonPath("$.code").value("PERSON_REFUSED"))
        }

    @Test
    fun `with the caller check off for the client of the person, the person is refused`(output: CapturedOutput) =
        withRealm(onlyFor = "lane-writer", person = person, cluster = cluster) {
            val id = sandbox()

            with(personToken(), get("$SANDBOXES/$id"))
                .andExpect(status().isUnauthorized)
                .andExpect(jsonPath("$.code").value("CALLER_UNKNOWN"))

            assertTrue("caller=person refused call=GET $SANDBOXES/$id cause=caller-check-off" in output.all, output.all)
            assertFalse("caller=person call=" in output.all, output.all)
            assertFalse(PERSON in output.all, output.all)
        }

    @Test
    fun `with the caller check set up and off, the owner notices give no caller an answer`() =
        withRealm(onlyFor = "nobody", person = person, cluster = cluster) {
            sandbox()

            with(token(), get("$SANDBOXES/owner-notices"))
                .andExpect(status().isUnauthorized)
                .andExpect(jsonPath("$.code").value("CALLER_UNKNOWN"))
                .andExpect(jsonPath("$.sandboxes").doesNotExist())
            with(personToken(), get("$SANDBOXES/owner-notices"))
                .andExpect(status().isForbidden)
                .andExpect(jsonPath("$.code").value("PERSON_NOT_ALLOWED"))
                .andExpect(jsonPath("$.sandboxes").doesNotExist())
        }

    @Test
    fun `with no values for the caller check, the owner notices give no caller an answer`() {
        val unset = AgentRuntimeConfiguration().callerResolver(FlagSource { _, _ -> true }, "", "", person)

        withApi(callers = unset, cluster = cluster) {
            sandbox()

            listOf(token(), personToken()).forEach {
                with(it, get("$SANDBOXES/owner-notices"))
                    .andExpect(status().isUnauthorized)
                    .andExpect(jsonPath("$.code").value("CALLER_UNKNOWN"))
                    .andExpect(jsonPath("$.sandboxes").doesNotExist())
            }
        }
    }

    @Test
    fun `the person opens a terminal of a marked agent sandbox, and a failed upgrade closes it`() =
        withRealm(person = person, cluster = cluster) {
            val id = sandbox()
            cluster.opens = true

            repeat(2) { runCatching { with(personToken(), terminal(id)) } }

            val attempt = listOf("terminal $id main", "closed $id")
            assertEquals(attempt + attempt, cluster.done)
        }

    @Test
    fun `a GET of the person that is no websocket upgrade opens no terminal`() =
        withRealm(person = person, cluster = cluster) {
            val id = sandbox()
            cluster.opens = true

            with(personToken(), get("$SANDBOXES/$id/terminal"))
                .andExpect(status().isBadRequest)
                .andExpect(jsonPath("$.code").value("FIELD_INVALID"))
                .andExpect(jsonPath("$.detail.field").value("Upgrade"))

            assertEquals(emptyList<String>(), cluster.done)
        }

    @Test
    fun `a second terminal of the person in one agent sandbox is refused`() =
        withRealm(person = person, cluster = cluster) {
            val id = sandbox()
            cluster.opens = true
            service.openPersonTerminal(id, "main", "made-up-key", 24, 80)

            with(personToken(), terminal(id))
                .andExpect(status().isConflict)
                .andExpect(jsonPath("$.code").value("PERSON_TERMINAL_OPEN"))
        }

    @Test
    fun `with the audit log off, the person opens no terminal`() = withRealm(person = person, cluster = cluster) {
        val id = sandbox()
        val audit = LoggerFactory.getLogger("dev.kore.agentruntime.audit") as Logger
        val level = audit.level
        audit.level = Level.WARN

        try {
            with(personToken(), terminal(id))
                .andExpect(status().isServiceUnavailable)
                .andExpect(jsonPath("$.code").value("AUDIT_NOT_WRITTEN"))
        } finally {
            audit.level = level
        }

        assertEquals(emptyList<String>(), cluster.done)
    }

    @Test
    fun `the person opens no terminal in an agent sandbox without the mark`() =
        withRealm(person = person, cluster = cluster) {
            val id = sandbox(signIn = false)

            with(personToken(), terminal(id))
                .andExpect(status().isForbidden)
                .andExpect(jsonPath("$.code").value("SANDBOX_NOT_MARKED"))

            assertEquals(emptyList<String>(), cluster.done)
        }

    @ParameterizedTest(name = "the person who reads {0} is told who knows the id")
    @ValueSource(strings = ["sbx-99", "-x"])
    fun unknownId(id: String) = withRealm(person = person, cluster = cluster) {
        with(personToken(), get("$SANDBOXES/$id")).refuses(
            404,
            "SANDBOX_NOT_FOUND",
            "No agent sandbox with id $id. Ask the agent client that holds the marked agent sandbox for its id. " +
                "Then send the call again with that id.",
        )
    }

    @Test
    fun `the person who reads an expired agent sandbox is told who starts a new one`() {
        val failing = FailingCluster(cluster)
        withRealm(person = person, cluster = failing) {
            val id = sandbox()
            failing.expired = true

            with(personToken(), get("$SANDBOXES/$id")).refuses(
                410,
                "SANDBOX_EXPIRED",
                "blocked: agent sandbox expired. The agent client that held it starts a new marked agent sandbox. " +
                    "Then attach to the new one with its id.",
            )
        }
    }

    @Test
    fun `a terminal failure that stays names no step that only an agent client can do`() {
        val failing = FailingCluster(cluster)
        withRealm(person = person, cluster = failing) {
            val id = sandbox()
            failing.onAttach = SandboxActionFailed("made-up attach failure", retry = false)

            with(personToken(), terminal(id)).refuses(
                502,
                "ACTION_FAILED",
                "The sandbox cluster did not do the call, and the same call gets the same answer. " +
                    "Ask the owner of agent-runtime; the service log names the cause.",
            )
        }
    }

    @Test
    fun `another sub opens no terminal`() = withRealm(person = person, cluster = cluster) {
        val id = sandbox()

        with(personToken { subject("made-up-second-person") }, terminal(id))
            .andExpect(status().isForbidden)
            .andExpect(jsonPath("$.code").value("PERSON_REFUSED"))

        assertEquals(emptyList<String>(), cluster.done)
    }

    @ParameterizedTest(name = "a refused call of the person writes one audit line: {0}")
    @ValueSource(
        strings = [
            "SANDBOX_NOT_MARKED on a read",
            "SANDBOX_NOT_MARKED on a terminal",
            "SANDBOX_NOT_FOUND on a read",
            "SANDBOX_NOT_FOUND on a terminal",
            "SANDBOX_EXPIRED on a read",
            "SANDBOX_NOT_HELD on a terminal",
            "PERSON_TERMINAL_OPEN on a terminal",
            "TERMINALS_FULL on a terminal",
            "ACTION_FAILED on a read",
            "ACTION_FAILED on a terminal",
            "ACTION_NOT_AVAILABLE on a terminal",
            "FIELD_INVALID on a request that is no websocket upgrade",
            "FIELD_INVALID on a name that is not valid",
            "FIELD_INVALID on a row count that is not a number",
        ],
    )
    fun refusalIsAudited(case: String, output: CapturedOutput) {
        val failing = FailingCluster(cluster)
        withRealm(person = person, cluster = failing) {
            cluster.opens = true
            val id = sandbox(signIn = !case.startsWith("SANDBOX_NOT_MARKED"))
            val one = "$SANDBOXES/$id"
            val missing = "$SANDBOXES/sbx-99"
            val (path, request) = when (case) {
                "SANDBOX_NOT_FOUND on a read" -> missing to get(missing)
                "SANDBOX_NOT_FOUND on a terminal" -> "$missing/terminal" to terminal("sbx-99")
                "FIELD_INVALID on a request that is no websocket upgrade" -> "$one/terminal" to get("$one/terminal")
                "FIELD_INVALID on a name that is not valid" -> "$one/terminal" to terminal(id).param("name", "-x")
                "FIELD_INVALID on a row count that is not a number" ->
                    "$one/terminal" to terminal(id).param("rows", "many")
                else -> if (case.endsWith("on a read")) one to get(one) else "$one/terminal" to terminal(id)
            }
            when (case) {
                "SANDBOX_EXPIRED on a read" -> failing.expired = true
                "SANDBOX_NOT_HELD on a terminal" -> failing.setState(id, SandboxState.ARCHIVING, "lane-writer")
                "PERSON_TERMINAL_OPEN on a terminal" -> service.openPersonTerminal(id, "main", "made-up-key", 24, 80)
                "TERMINALS_FULL on a terminal" -> cluster.full = true
                "ACTION_FAILED on a read" -> failing.onFind = SandboxActionFailed("made-up read failure")
                "ACTION_FAILED on a terminal" -> cluster.opens = false
                "ACTION_NOT_AVAILABLE on a terminal" ->
                    failing.onAttach = SandboxActionUnavailable("made-up: no terminal here")
            }
            val code = case.substringBefore(' ')

            with(personToken(), request).andExpect(jsonPath("$.code").value(code))

            assertEquals(listOf("caller=person refused call=GET $path cause=$code"), refusals(output))
        }
    }

    @Test
    fun `a call of the person that fails with no answer code writes an audit line`(output: CapturedOutput) {
        val failing = FailingCluster(cluster)
        withRealm(person = person, cluster = failing) {
            val id = sandbox()
            failing.onFind = IllegalStateException("made-up cluster failure")

            assertThrows(Exception::class.java) { with(personToken(), get("$SANDBOXES/$id")) }

            assertEquals(listOf("caller=person refused call=GET $SANDBOXES/$id cause=HTTP_500"), refusals(output))
        }
    }

    @Test
    fun `the audit line of a refusal holds no message text and no name`(output: CapturedOutput) =
        withRealm(person = person, cluster = cluster) {
            val id = sandbox(signIn = false)

            with(personToken(), terminal(id)).andExpect(status().isForbidden)

            val line = refusals(output).single()
            assertFalse("is not marked for sign-in" in line, line)
            assertFalse(PERSON in line, line)
        }

    @Test
    fun `with the audit log off, a refusal of the person stays the same refusal`(output: CapturedOutput) =
        withRealm(person = person, cluster = cluster) {
            val id = sandbox(signIn = false)
            val audit = LoggerFactory.getLogger("dev.kore.agentruntime.audit") as Logger
            val level = audit.level
            audit.level = Level.WARN

            try {
                with(personToken(), get("$SANDBOXES/$id")).refuses(
                    403,
                    "SANDBOX_NOT_MARKED",
                    "The agent sandbox $id is not marked for sign-in, so a person has no right in it. " +
                        "Send the id of a marked agent sandbox.",
                )
                with(personToken(), terminal(id))
                    .andExpect(status().isForbidden)
                    .andExpect(jsonPath("$.code").value("SANDBOX_NOT_MARKED"))
            } finally {
                audit.level = level
            }

            assertEquals(emptyList<String>(), refusals(output))
        }

    @Test
    fun `an audit line that fails does not change the answer of a refusal`(output: CapturedOutput) =
        withRealm(person = person, cluster = cluster) {
            val id = sandbox(signIn = false)
            val context = LoggerFactory.getILoggerFactory() as LoggerContext
            val failing = object : TurboFilter() {
                override fun decide(
                    marker: Marker?,
                    logger: Logger?,
                    level: Level?,
                    format: String?,
                    params: Array<out Any>?,
                    t: Throwable?,
                ): FilterReply {
                    if (format?.startsWith("caller=person refused") == true) error("made-up appender failure")
                    return FilterReply.NEUTRAL
                }
            }
            context.addTurboFilter(failing)

            try {
                with(personToken(), get("$SANDBOXES/$id"))
                    .andExpect(status().isForbidden)
                    .andExpect(jsonPath("$.code").value("SANDBOX_NOT_MARKED"))
            } finally {
                context.turboFilterList.remove(failing)
            }

            assertTrue("Check the log appenders of agent-runtime." in output.all, output.all)
            assertFalse("made-up appender failure" in output.all, output.all)
        }

    @Test
    fun `a refused call of an agent client writes no audit line of the person`(output: CapturedOutput) =
        withRealm(person = person, cluster = cluster) {
            val id = sandbox()
            val agent = token {
                claim("azp", "judge")
                claim("kore_suborg", "elsewhere")
            }

            with(agent, get("$SANDBOXES/$id")).andExpect(status().isNotFound)

            assertEquals(emptyList<String>(), refusals(output))
        }
}

private fun refusals(output: CapturedOutput) =
    output.all.lines().filter { "caller=person refused" in it }.map { it.substring(it.indexOf("caller=person")) }

private class FailingCluster(private val cluster: ActingCluster) : SandboxCluster by cluster, SandboxActions by cluster {
    var onFind: RuntimeException? = null
    var onAttach: RuntimeException? = null
    var expired = false

    override fun find(id: String): SandboxRecord? {
        onFind?.let { throw it }
        val record = cluster.find(id)
        return if (expired) record?.copy(state = SandboxState.ARCHIVING, endedBy = SandboxEnd.EXPIRY) else record
    }

    override fun terminal(
        id: String,
        name: String,
        key: String,
        rows: Int,
        cols: Int,
        person: Boolean,
    ): SandboxTerminal = onAttach?.let { throw it } ?: cluster.terminal(id, name, key, rows, cols, person)
}
